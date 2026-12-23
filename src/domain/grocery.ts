import { buildIngredientLookup, buildRecipeLookup } from './catalogue.ts';
import { generateId, getIngredientStockSummary, getTodayDateString } from './inventory.ts';
import { recomputeNotifications } from './notifications.ts';
import type {
  CanonicalIngredient,
  CanonicalUnit,
  DemoRecipe,
  HaulEState,
  InventoryLot,
  InventoryTransaction,
  PlannedCookingEvent,
  PurchaseReceipt,
  PurchaseReceiptItem,
  SupportedInputUnit,
} from './types.ts';
import {
  convertToCanonical,
  isValidNonNegativeNumber,
  isValidPositiveNumber,
  roundQuantity,
} from './units.ts';

export interface AggregatedIngredientRequirement {
  ingredientId: string;
  name: string;
  category: string;
  canonicalUnit: CanonicalUnit;
  /** Full-week requirement across all planned and already-cooked meals. */
  totalRequired: number;
  /** Remaining requirement across uncooked meals (status === 'planned') only. */
  remainingRequired: number;
  /** Current available, non-expired stock in My Kitchen. */
  recordedStock: number;
  expiredStock: number;
  /** Additional amount to buy: max(0, remainingRequired - recordedStock). */
  additionalRequired: number;
  samplePackageSize?: number;
  samplePackagePriceUsd?: number;
  estimatedPacksNeeded: number | null;
  estimatedCheckoutCostUsd: number | null;
  estimatedPortionValueUsd: number | null;
  remainingPortionValueUsd: number | null;
}

export interface EstimateSummary {
  totalUsd: number;
  complete: boolean;
  missingItemNames: string[];
}

export interface WeeklyAggregationResult {
  items: AggregatedIngredientRequirement[];
  weeklyCheckoutEstimate: EstimateSummary;
  weeklyPortionValue: EstimateSummary;
  remainingPortionValue: EstimateSummary;
}

export function aggregateWeeklyIngredients(
  events: PlannedCookingEvent[],
  recipesMap: Map<string, DemoRecipe>,
  ingredientsMap: Map<string, CanonicalIngredient>,
  lots: InventoryLot[],
  referenceDate: string = getTodayDateString(),
): WeeklyAggregationResult {
  const totalRequiredByIngredient = new Map<string, number>();
  const remainingRequiredByIngredient = new Map<string, number>();

  for (const event of events) {
    const recipe = recipesMap.get(event.recipeId);
    if (!recipe) continue;

    const scale = event.plannedServings / Math.max(1, recipe.baseServings);
    const isUncooked = event.status === 'planned';

    for (const item of recipe.ingredients) {
      const ing = ingredientsMap.get(item.ingredientId);
      if (!ing) continue;
      const conv = convertToCanonical(item.quantity * scale, item.unit, ing.canonicalUnit);
      if (!conv.ok) continue;

      const prevTotal = totalRequiredByIngredient.get(item.ingredientId) ?? 0;
      totalRequiredByIngredient.set(
        item.ingredientId,
        roundQuantity(prevTotal + conv.canonicalQty),
      );

      if (isUncooked) {
        const prevRemaining = remainingRequiredByIngredient.get(item.ingredientId) ?? 0;
        remainingRequiredByIngredient.set(
          item.ingredientId,
          roundQuantity(prevRemaining + conv.canonicalQty),
        );
      }
    }
  }

  const items: AggregatedIngredientRequirement[] = [];
  let checkoutUsd = 0;
  let checkoutComplete = true;
  const missingCheckoutItems: string[] = [];

  let portionUsd = 0;
  let portionComplete = true;
  const missingPortionItems: string[] = [];

  let remainingPortionUsd = 0;
  let remainingPortionComplete = true;
  const missingRemainingPortionItems: string[] = [];

  for (const [ingredientId, totalRequired] of totalRequiredByIngredient.entries()) {
    const ing = ingredientsMap.get(ingredientId);
    if (!ing) continue;

    const remainingRequired = remainingRequiredByIngredient.get(ingredientId) ?? 0;
    const stock = getIngredientStockSummary(lots, ingredientId, referenceDate);
    const additionalRequired = roundQuantity(Math.max(0, remainingRequired - stock.availableQty));

    let estimatedPacksNeeded: number | null = null;
    let estimatedCheckoutCostUsd: number | null = null;
    if (additionalRequired === 0) {
      estimatedPacksNeeded = 0;
      estimatedCheckoutCostUsd = 0;
    } else if (
      typeof ing.samplePackageSize === 'number' &&
      ing.samplePackageSize > 0 &&
      typeof ing.samplePackagePriceUsd === 'number'
    ) {
      estimatedPacksNeeded = Math.ceil(additionalRequired / ing.samplePackageSize);
      estimatedCheckoutCostUsd = roundQuantity(estimatedPacksNeeded * ing.samplePackagePriceUsd);
      checkoutUsd = roundQuantity(checkoutUsd + estimatedCheckoutCostUsd);
    } else {
      checkoutComplete = false;
      missingCheckoutItems.push(ing.name);
    }

    let estimatedPortionValueUsd: number | null = null;
    let remainingPortionValueUsd: number | null = null;
    if (typeof ing.sampleUnitValueUsd === 'number') {
      estimatedPortionValueUsd = roundQuantity(totalRequired * ing.sampleUnitValueUsd);
      portionUsd = roundQuantity(portionUsd + estimatedPortionValueUsd);

      remainingPortionValueUsd = roundQuantity(remainingRequired * ing.sampleUnitValueUsd);
      remainingPortionUsd = roundQuantity(remainingPortionUsd + remainingPortionValueUsd);
    } else {
      portionComplete = false;
      missingPortionItems.push(ing.name);

      if (remainingRequired > 0) {
        remainingPortionComplete = false;
        missingRemainingPortionItems.push(ing.name);
      } else {
        remainingPortionValueUsd = 0;
      }
    }

    items.push({
      ingredientId,
      name: ing.name,
      category: ing.category,
      canonicalUnit: ing.canonicalUnit,
      totalRequired,
      remainingRequired,
      recordedStock: stock.availableQty,
      expiredStock: stock.expiredQty,
      additionalRequired,
      samplePackageSize: ing.samplePackageSize,
      samplePackagePriceUsd: ing.samplePackagePriceUsd,
      estimatedPacksNeeded,
      estimatedCheckoutCostUsd,
      estimatedPortionValueUsd,
      remainingPortionValueUsd,
    });
  }

  items.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));

  return {
    items,
    weeklyCheckoutEstimate: {
      totalUsd: roundQuantity(checkoutUsd),
      complete: checkoutComplete,
      missingItemNames: missingCheckoutItems,
    },
    weeklyPortionValue: {
      totalUsd: roundQuantity(portionUsd),
      complete: portionComplete,
      missingItemNames: missingPortionItems,
    },
    remainingPortionValue: {
      totalUsd: roundQuantity(remainingPortionUsd),
      complete: remainingPortionComplete,
      missingItemNames: missingRemainingPortionItems,
    },
  };
}

export interface GroceryCompletionStatus {
  hasPlannedWeek: boolean;
  allCovered: boolean;
  partial: boolean;
  remainingShortageCount: number;
  aggregation: WeeklyAggregationResult;
}

export function assessGroceryCompletion(
  state: HaulEState,
  referenceDate: string = getTodayDateString(),
): GroceryCompletionStatus {
  const recipesMap = buildRecipeLookup(state.generatedRecipes ?? []);
  const ingLookup = buildIngredientLookup(state.customIngredients);
  const aggregation = aggregateWeeklyIngredients(
    state.plannedEvents,
    recipesMap,
    ingLookup,
    state.lots,
    referenceDate,
  );
  const hasPlannedWeek = state.plannedEvents.length > 0;
  const remainingShortageCount = aggregation.items.filter(
    (item) => item.additionalRequired > 0,
  ).length;
  const hasAnyActivity =
    state.processedPurchaseIds.length > 0 ||
    state.lots.some((lot) => lot.remainingQty > 0) ||
    state.plannedEvents.some((ev) => ev.status === 'cooked');

  const allCovered = hasPlannedWeek && remainingShortageCount === 0;
  const partial = hasPlannedWeek && remainingShortageCount > 0 && hasAnyActivity;

  return {
    hasPlannedWeek,
    allCovered,
    partial,
    remainingShortageCount,
    aggregation,
  };
}

export interface GroceryPurchaseDraftItem {
  ingredientId: string;
  quantity: number;
  unit: SupportedInputUnit;
  packCount?: number | null;
  packSize?: number | null;
  totalPrice?: number | null;
  purchaseDate: string;
  expiryDate?: string | null;
}

export interface ConfirmGroceryPurchaseInput {
  purchaseConfirmationId: string;
  items: GroceryPurchaseDraftItem[];
  customIngredientsToAdd?: CanonicalIngredient[];
}

export type ConfirmGroceryPurchaseResult =
  | {
      ok: true;
      duplicate: boolean;
      state: HaulEState;
      receipt: PurchaseReceipt | null;
    }
  | {
      ok: false;
      error: string;
    };

export function resolvePurchasedQuantity(item: GroceryPurchaseDraftItem): {
  ok: true;
  inputQty: number;
} | {
  ok: false;
  error: string;
} {
  if (
    item.packCount !== undefined &&
    item.packCount !== null &&
    item.packSize !== undefined &&
    item.packSize !== null
  ) {
    if (!isValidPositiveNumber(item.packCount) || !isValidPositiveNumber(item.packSize)) {
      return { ok: false, error: 'Package count and package size must both be finite positive numbers.' };
    }
    return { ok: true, inputQty: roundQuantity(item.packCount * item.packSize) };
  }

  if (!isValidPositiveNumber(item.quantity)) {
    return { ok: false, error: 'Purchased quantity must be a finite positive number.' };
  }
  return { ok: true, inputQty: item.quantity };
}

export function confirmGroceryPurchase(
  state: HaulEState,
  input: ConfirmGroceryPurchaseInput,
  referenceDate: string = getTodayDateString(),
): ConfirmGroceryPurchaseResult {
  if (!input.purchaseConfirmationId || input.purchaseConfirmationId.trim() === '') {
    return { ok: false, error: 'Missing purchase confirmation ID.' };
  }

  // Idempotency guard: duplicate confirmation ID must never add stock twice
  if (state.processedPurchaseIds.includes(input.purchaseConfirmationId)) {
    return {
      ok: true,
      duplicate: true,
      state,
      receipt: state.lastPurchaseReceipt,
    };
  }

  if (input.items.length === 0) {
    return { ok: false, error: 'Select at least one purchased item before confirming.' };
  }

  const mergedCustomIngredients = [...state.customIngredients];
  for (const custom of input.customIngredientsToAdd ?? []) {
    if (!mergedCustomIngredients.some((c) => c.id === custom.id)) {
      mergedCustomIngredients.push(custom);
    }
  }

  const ingLookup = buildIngredientLookup(mergedCustomIngredients);
  const validatedItems: Array<{
    ingredient: CanonicalIngredient;
    canonicalQty: number;
    purchaseDate: string;
    expiryDate: string | null;
    totalPrice: number | null;
  }> = [];

  for (const draft of input.items) {
    const ing = ingLookup.get(draft.ingredientId);
    if (!ing) {
      return { ok: false, error: `Unknown ingredient "${draft.ingredientId}".` };
    }
    const qtyRes = resolvePurchasedQuantity(draft);
    if (!qtyRes.ok) {
      return { ok: false, error: `${ing.name}: ${qtyRes.error}` };
    }
    const conv = convertToCanonical(qtyRes.inputQty, draft.unit, ing.canonicalUnit);
    if (!conv.ok) {
      return { ok: false, error: `${ing.name}: ${conv.error}` };
    }
    if (draft.totalPrice !== undefined && draft.totalPrice !== null && !isValidNonNegativeNumber(draft.totalPrice)) {
      return { ok: false, error: `${ing.name}: Price must be a finite non-negative number.` };
    }
    if (!draft.purchaseDate || !/^\d{4}-\d{2}-\d{2}$/.test(draft.purchaseDate)) {
      return { ok: false, error: `${ing.name}: Valid purchase date (YYYY-MM-DD) is required.` };
    }
    if (draft.expiryDate && draft.expiryDate.trim() !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(draft.expiryDate.trim())) {
      return { ok: false, error: `${ing.name}: Expiry date must use YYYY-MM-DD format.` };
    }

    validatedItems.push({
      ingredient: ing,
      canonicalQty: conv.canonicalQty,
      purchaseDate: draft.purchaseDate,
      expiryDate: draft.expiryDate && draft.expiryDate.trim() !== '' ? draft.expiryDate.trim() : null,
      totalPrice: draft.totalPrice ?? null,
    });
  }

  const now = new Date().toISOString();
  let workingLots = [...state.lots];
  const newTransactions: InventoryTransaction[] = [];
  const receiptItems: PurchaseReceiptItem[] = [];

  for (const item of validatedItems) {
    const summaryBefore = getIngredientStockSummary(workingLots, item.ingredient.id, referenceDate);
    const lotId = generateId('lot');
    const newLot: InventoryLot = {
      lotId,
      ingredientId: item.ingredient.id,
      canonicalUnit: item.ingredient.canonicalUnit,
      initialQty: item.canonicalQty,
      remainingQty: item.canonicalQty,
      purchaseDate: item.purchaseDate,
      expiryDate: item.expiryDate,
      totalPrice: item.totalPrice,
      currency: state.preferences.currency,
      source: 'purchase',
      purchaseConfirmationId: input.purchaseConfirmationId,
      createdAt: now,
    };

    workingLots = [...workingLots, newLot];
    const summaryAfter = getIngredientStockSummary(workingLots, item.ingredient.id, referenceDate);

    const tx: InventoryTransaction = {
      transactionId: generateId('tx'),
      type: 'PURCHASE',
      timestamp: now,
      ingredientId: item.ingredient.id,
      canonicalUnit: item.ingredient.canonicalUnit,
      deltaQty: item.canonicalQty,
      balanceBefore: summaryBefore.availableQty,
      balanceAfter: summaryAfter.availableQty,
      lotId,
      referenceId: input.purchaseConfirmationId,
      note: `Purchased ${item.canonicalQty} ${item.ingredient.canonicalUnit} of ${item.ingredient.name}`,
    };

    newTransactions.unshift(tx);
    receiptItems.push({
      ingredientId: item.ingredient.id,
      ingredientName: item.ingredient.name,
      lotId,
      addedQty: item.canonicalQty,
      canonicalUnit: item.ingredient.canonicalUnit,
      balanceBefore: summaryBefore.availableQty,
      balanceAfter: summaryAfter.availableQty,
      totalPrice: item.totalPrice,
      expiryDate: item.expiryDate,
    });
  }

  const receipt: PurchaseReceipt = {
    purchaseConfirmationId: input.purchaseConfirmationId,
    confirmedAt: now,
    items: receiptItems,
  };

  const nextState: HaulEState = {
    ...state,
    customIngredients: mergedCustomIngredients,
    lots: workingLots,
    transactions: [...newTransactions, ...state.transactions],
    processedPurchaseIds: [...state.processedPurchaseIds, input.purchaseConfirmationId],
    lastPurchaseReceipt: receipt,
  };

  return {
    ok: true,
    duplicate: false,
    state: recomputeNotifications(nextState, referenceDate),
    receipt,
  };
}
