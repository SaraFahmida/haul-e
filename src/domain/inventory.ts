import { buildIngredientLookup } from './catalogue.ts';
import { recomputeNotifications } from './notifications.ts';
import type {
  CurrencyCode,
  HaulEState,
  InventoryLot,
  InventoryTransaction,
  LotDeductionRecord,
  SupportedInputUnit,
} from './types.ts';
import {
  convertToCanonical,
  isValidNonNegativeNumber,
  isValidPositiveNumber,
  roundQuantity,
} from './units.ts';

export function getTodayDateString(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function isLotExpired(lot: InventoryLot, referenceDate: string = getTodayDateString()): boolean {
  return lot.expiryDate !== null && lot.expiryDate !== '' && lot.expiryDate < referenceDate;
}

export interface IngredientStockSummary {
  ingredientId: string;
  availableQty: number;
  expiredQty: number;
  totalQty: number;
  activeLots: InventoryLot[];
  expiredLots: InventoryLot[];
}

export function getIngredientStockSummary(
  lots: InventoryLot[],
  ingredientId: string,
  referenceDate: string = getTodayDateString(),
): IngredientStockSummary {
  const matching = lots.filter((l) => l.ingredientId === ingredientId && l.remainingQty > 0);
  const activeLots: InventoryLot[] = [];
  const expiredLots: InventoryLot[] = [];
  let availableQty = 0;
  let expiredQty = 0;

  for (const lot of matching) {
    if (isLotExpired(lot, referenceDate)) {
      expiredLots.push(lot);
      expiredQty = roundQuantity(expiredQty + lot.remainingQty);
    } else {
      activeLots.push(lot);
      availableQty = roundQuantity(availableQty + lot.remainingQty);
    }
  }

  return {
    ingredientId,
    availableQty,
    expiredQty,
    totalQty: roundQuantity(availableQty + expiredQty),
    activeLots: sortLotsForConsumption(activeLots),
    expiredLots,
  };
}

export function sortLotsForConsumption(lots: InventoryLot[]): InventoryLot[] {
  return [...lots].sort((a, b) => {
    const aExp = a.expiryDate && a.expiryDate !== '' ? a.expiryDate : '9999-12-31';
    const bExp = b.expiryDate && b.expiryDate !== '' ? b.expiryDate : '9999-12-31';
    if (aExp !== bExp) return aExp.localeCompare(bExp);
    if (a.purchaseDate !== b.purchaseDate) return a.purchaseDate.localeCompare(b.purchaseDate);
    return a.createdAt.localeCompare(b.createdAt);
  });
}

export interface LotDeductionResult {
  ok: true;
  updatedLots: InventoryLot[];
  deductions: LotDeductionRecord[];
  balanceBefore: number;
  balanceAfter: number;
}

export interface LotDeductionFailure {
  ok: false;
  error: string;
  availableQty: number;
  expiredQty: number;
}

export function deductFromIngredientLots(
  lots: InventoryLot[],
  ingredientId: string,
  amountCanonical: number,
  referenceDate: string = getTodayDateString(),
): LotDeductionResult | LotDeductionFailure {
  if (!isValidPositiveNumber(amountCanonical)) {
    return {
      ok: false,
      error: 'Deduction quantity must be a finite positive number.',
      availableQty: 0,
      expiredQty: 0,
    };
  }

  const summary = getIngredientStockSummary(lots, ingredientId, referenceDate);
  if (summary.availableQty + 1e-9 < amountCanonical) {
    return {
      ok: false,
      error:
        summary.expiredQty > 0
          ? `Insufficient non-expired stock (${summary.availableQty} available; ${summary.expiredQty} in expired lots excluded).`
          : `Insufficient stock (${summary.availableQty} available, ${amountCanonical} needed).`,
      availableQty: summary.availableQty,
      expiredQty: summary.expiredQty,
    };
  }

  let remainingToDeduct = amountCanonical;
  const deductions: LotDeductionRecord[] = [];
  const deductionByLot = new Map<string, number>();

  for (const lot of summary.activeLots) {
    if (remainingToDeduct <= 0) break;
    const take = roundQuantity(Math.min(lot.remainingQty, remainingToDeduct));
    if (take > 0) {
      deductionByLot.set(lot.lotId, take);
      deductions.push({ lotId: lot.lotId, deductedQty: take });
      remainingToDeduct = roundQuantity(remainingToDeduct - take);
    }
  }

  const updatedLots = lots.map((lot) => {
    const taken = deductionByLot.get(lot.lotId);
    if (!taken) return lot;
    return {
      ...lot,
      remainingQty: roundQuantity(Math.max(0, lot.remainingQty - taken)),
    };
  });

  const balanceAfter = roundQuantity(Math.max(0, summary.availableQty - amountCanonical));

  return {
    ok: true,
    updatedLots,
    deductions,
    balanceBefore: summary.availableQty,
    balanceAfter,
  };
}

export type InventoryActionResult =
  | { ok: true; state: HaulEState; transaction: InventoryTransaction }
  | { ok: false; error: string };

export function quickAddInventoryLot(
  state: HaulEState,
  input: {
    ingredientId: string;
    quantity: number;
    unit: SupportedInputUnit;
    purchaseDate?: string;
    expiryDate?: string | null;
    totalPrice?: number | null;
    currency?: CurrencyCode;
    note?: string;
  },
  referenceDate: string = getTodayDateString(),
): InventoryActionResult {
  const ing = buildIngredientLookup(state.customIngredients).get(input.ingredientId);
  if (!ing) {
    return { ok: false, error: `Unknown ingredient "${input.ingredientId}".` };
  }
  if (!isValidPositiveNumber(input.quantity)) {
    return { ok: false, error: 'Quick add quantity must be a finite number greater than zero.' };
  }
  if (input.totalPrice !== undefined && input.totalPrice !== null && !isValidNonNegativeNumber(input.totalPrice)) {
    return { ok: false, error: 'Price must be a finite non-negative number.' };
  }

  const conv = convertToCanonical(input.quantity, input.unit, ing.canonicalUnit);
  if (!conv.ok) {
    return { ok: false, error: conv.error };
  }

  const now = new Date().toISOString();
  const purchaseDate = input.purchaseDate || referenceDate;
  const expiryDate = input.expiryDate && input.expiryDate.trim() !== '' ? input.expiryDate.trim() : null;
  const summaryBefore = getIngredientStockSummary(state.lots, input.ingredientId, referenceDate);

  const newLot: InventoryLot = {
    lotId: generateId('lot'),
    ingredientId: input.ingredientId,
    canonicalUnit: ing.canonicalUnit,
    initialQty: conv.canonicalQty,
    remainingQty: conv.canonicalQty,
    purchaseDate,
    expiryDate,
    totalPrice: input.totalPrice ?? null,
    currency: input.currency ?? state.preferences.currency,
    source: 'quick_add',
    createdAt: now,
  };

  const newLots = [...state.lots, newLot];
  const summaryAfter = getIngredientStockSummary(newLots, input.ingredientId, referenceDate);

  const transaction: InventoryTransaction = {
    transactionId: generateId('tx'),
    type: 'QUICK_ADD',
    timestamp: now,
    ingredientId: input.ingredientId,
    canonicalUnit: ing.canonicalUnit,
    deltaQty: conv.canonicalQty,
    balanceBefore: summaryBefore.availableQty,
    balanceAfter: summaryAfter.availableQty,
    lotId: newLot.lotId,
    note: input.note?.trim() || `Quick added ${conv.canonicalQty} ${ing.canonicalUnit} of ${ing.name}`,
  };

  const nextState: HaulEState = {
    ...state,
    lots: newLots,
    transactions: [transaction, ...state.transactions],
  };
  return {
    ok: true,
    state: recomputeNotifications(nextState, referenceDate),
    transaction,
  };
}

export function correctIngredientStock(
  state: HaulEState,
  input: {
    ingredientId: string;
    newQuantity: number;
    unit: SupportedInputUnit;
    note?: string;
  },
  referenceDate: string = getTodayDateString(),
): InventoryActionResult {
  const ing = buildIngredientLookup(state.customIngredients).get(input.ingredientId);
  if (!ing) {
    return { ok: false, error: `Unknown ingredient "${input.ingredientId}".` };
  }
  if (!isValidNonNegativeNumber(input.newQuantity)) {
    return { ok: false, error: 'Corrected quantity must be a finite non-negative number (0 or greater).' };
  }

  const conv = convertToCanonical(input.newQuantity, input.unit, ing.canonicalUnit);
  if (!conv.ok) {
    return { ok: false, error: conv.error };
  }

  const targetQty = conv.canonicalQty;
  const summaryBefore = getIngredientStockSummary(state.lots, input.ingredientId, referenceDate);
  const delta = roundQuantity(targetQty - summaryBefore.availableQty);

  if (delta === 0) {
    return { ok: false, error: 'New quantity matches current non-expired stock.' };
  }

  const now = new Date().toISOString();
  let updatedLots = [...state.lots];
  let lotDeductions: LotDeductionRecord[] | undefined;
  let createdLotId: string | undefined;

  if (delta < 0) {
    const res = deductFromIngredientLots(updatedLots, input.ingredientId, Math.abs(delta), referenceDate);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    updatedLots = res.updatedLots;
    lotDeductions = res.deductions;
  } else {
    // Increase: add a correction lot (or restore most recent non-expired lot? Creating a clean lot keeps purchase dates pure)
    const lotId = generateId('lot');
    createdLotId = lotId;
    updatedLots.push({
      lotId,
      ingredientId: input.ingredientId,
      canonicalUnit: ing.canonicalUnit,
      initialQty: delta,
      remainingQty: delta,
      purchaseDate: referenceDate,
      expiryDate: null,
      totalPrice: null,
      currency: state.preferences.currency,
      source: 'quick_add',
      createdAt: now,
    });
  }

  const transaction: InventoryTransaction = {
    transactionId: generateId('tx'),
    type: 'CORRECTION',
    timestamp: now,
    ingredientId: input.ingredientId,
    canonicalUnit: ing.canonicalUnit,
    deltaQty: delta,
    balanceBefore: summaryBefore.availableQty,
    balanceAfter: targetQty,
    lotId: createdLotId,
    lotDeductions,
    note:
      input.note?.trim() ||
      `Corrected ${ing.name} stock from ${summaryBefore.availableQty} to ${targetQty} ${ing.canonicalUnit}`,
  };

  const nextState: HaulEState = {
    ...state,
    lots: updatedLots,
    transactions: [transaction, ...state.transactions],
  };

  return {
    ok: true,
    state: recomputeNotifications(nextState, referenceDate),
    transaction,
  };
}

export function recordUsedElsewhere(
  state: HaulEState,
  input: {
    ingredientId: string;
    quantity: number;
    unit: SupportedInputUnit;
    note?: string;
  },
  referenceDate: string = getTodayDateString(),
): InventoryActionResult {
  const ing = buildIngredientLookup(state.customIngredients).get(input.ingredientId);
  if (!ing) {
    return { ok: false, error: `Unknown ingredient "${input.ingredientId}".` };
  }
  if (!isValidPositiveNumber(input.quantity)) {
    return { ok: false, error: 'Quantity used must be a finite positive number.' };
  }

  const conv = convertToCanonical(input.quantity, input.unit, ing.canonicalUnit);
  if (!conv.ok) {
    return { ok: false, error: conv.error };
  }

  const res = deductFromIngredientLots(state.lots, input.ingredientId, conv.canonicalQty, referenceDate);
  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  const now = new Date().toISOString();
  const transaction: InventoryTransaction = {
    transactionId: generateId('tx'),
    type: 'USED_ELSEWHERE',
    timestamp: now,
    ingredientId: input.ingredientId,
    canonicalUnit: ing.canonicalUnit,
    deltaQty: -conv.canonicalQty,
    balanceBefore: res.balanceBefore,
    balanceAfter: res.balanceAfter,
    lotDeductions: res.deductions,
    note: input.note?.trim() || `Used ${conv.canonicalQty} ${ing.canonicalUnit} of ${ing.name} elsewhere`,
  };

  const nextState: HaulEState = {
    ...state,
    lots: res.updatedLots,
    transactions: [transaction, ...state.transactions],
  };

  return {
    ok: true,
    state: recomputeNotifications(nextState, referenceDate),
    transaction,
  };
}

export function discardFromLot(
  state: HaulEState,
  input: {
    lotId: string;
    quantity?: number;
    note?: string;
  },
  referenceDate: string = getTodayDateString(),
): InventoryActionResult {
  const lot = state.lots.find((l) => l.lotId === input.lotId);
  if (!lot) {
    return { ok: false, error: 'Lot not found.' };
  }
  if (lot.remainingQty <= 0) {
    return { ok: false, error: 'Lot is already empty.' };
  }

  const qtyToDiscard = input.quantity ?? lot.remainingQty;
  if (!isValidPositiveNumber(qtyToDiscard)) {
    return { ok: false, error: 'Discard quantity must be a finite positive number.' };
  }
  if (qtyToDiscard > lot.remainingQty + 1e-9) {
    return { ok: false, error: `Cannot discard more than remaining lot quantity (${lot.remainingQty} ${lot.canonicalUnit}).` };
  }

  const ing = buildIngredientLookup(state.customIngredients).get(lot.ingredientId);
  const summaryBefore = getIngredientStockSummary(state.lots, lot.ingredientId, referenceDate);
  const updatedLots = state.lots.map((l) =>
    l.lotId === lot.lotId
      ? { ...l, remainingQty: roundQuantity(Math.max(0, l.remainingQty - qtyToDiscard)) }
      : l,
  );
  const summaryAfter = getIngredientStockSummary(updatedLots, lot.ingredientId, referenceDate);
  const now = new Date().toISOString();

  const transaction: InventoryTransaction = {
    transactionId: generateId('tx'),
    type: 'DISCARD',
    timestamp: now,
    ingredientId: lot.ingredientId,
    canonicalUnit: lot.canonicalUnit,
    deltaQty: -roundQuantity(qtyToDiscard),
    balanceBefore: summaryBefore.availableQty,
    balanceAfter: summaryAfter.availableQty,
    lotDeductions: [{ lotId: lot.lotId, deductedQty: roundQuantity(qtyToDiscard) }],
    note:
      input.note?.trim() ||
      `Discarded ${roundQuantity(qtyToDiscard)} ${lot.canonicalUnit} of ${ing?.name ?? lot.ingredientId}`,
  };

  const nextState: HaulEState = {
    ...state,
    lots: updatedLots,
    transactions: [transaction, ...state.transactions],
  };

  return {
    ok: true,
    state: recomputeNotifications(nextState, referenceDate),
    transaction,
  };
}

export function undoManualInventoryTransaction(
  state: HaulEState,
  transactionId: string,
  referenceDate: string = getTodayDateString(),
): InventoryActionResult {
  const target = state.transactions.find((t) => t.transactionId === transactionId);
  if (!target) {
    return { ok: false, error: 'Transaction not found.' };
  }
  if (target.undoneByTransactionId) {
    return { ok: false, error: 'This transaction has already been undone.' };
  }
  if (!['QUICK_ADD', 'CORRECTION', 'USED_ELSEWHERE', 'DISCARD'].includes(target.type)) {
    return { ok: false, error: `Transaction type "${target.type}" cannot be undone here.` };
  }

  const now = new Date().toISOString();
  const undoTxId = generateId('tx');
  const summaryBefore = getIngredientStockSummary(state.lots, target.ingredientId, referenceDate);
  let updatedLots = [...state.lots];

  if (target.lotDeductions && target.lotDeductions.length > 0) {
    // Restore exact lots that were deducted
    const restoreMap = new Map<string, number>();
    for (const d of target.lotDeductions) {
      restoreMap.set(d.lotId, roundQuantity((restoreMap.get(d.lotId) ?? 0) + d.deductedQty));
    }
    updatedLots = updatedLots.map((lot) => {
      const addBack = restoreMap.get(lot.lotId);
      if (!addBack) return lot;
      return { ...lot, remainingQty: roundQuantity(lot.remainingQty + addBack) };
    });
  } else if (target.lotId && target.deltaQty > 0) {
    // Undo an addition lot only if enough remains in that lot
    const targetLot = updatedLots.find((l) => l.lotId === target.lotId);
    if (!targetLot || targetLot.remainingQty + 1e-9 < target.deltaQty) {
      return {
        ok: false,
        error: 'Cannot undo this addition because part of the lot has already been consumed.',
      };
    }
    updatedLots = updatedLots.map((l) =>
      l.lotId === target.lotId
        ? { ...l, remainingQty: roundQuantity(Math.max(0, l.remainingQty - target.deltaQty)) }
        : l,
    );
  } else {
    return { ok: false, error: 'Transaction lacks lot traceability to undo safely.' };
  }

  const summaryAfter = getIngredientStockSummary(updatedLots, target.ingredientId, referenceDate);

  const undoTx: InventoryTransaction = {
    transactionId: undoTxId,
    type: 'TRANSACTION_UNDO',
    timestamp: now,
    ingredientId: target.ingredientId,
    canonicalUnit: target.canonicalUnit,
    deltaQty: roundQuantity(-target.deltaQty),
    balanceBefore: summaryBefore.availableQty,
    balanceAfter: summaryAfter.availableQty,
    referenceId: target.transactionId,
    note: `Undid ${target.type.toLowerCase().replace('_', ' ')}: ${target.note}`,
  };

  const updatedTransactions = state.transactions.map((t) =>
    t.transactionId === target.transactionId ? { ...t, undoneByTransactionId: undoTxId } : t,
  );

  const nextState: HaulEState = {
    ...state,
    lots: updatedLots,
    transactions: [undoTx, ...updatedTransactions],
  };

  return {
    ok: true,
    state: recomputeNotifications(nextState, referenceDate),
    transaction: undoTx,
  };
}
