import { buildIngredientLookup, buildRecipeLookup } from './catalogue.ts';
import {
  deductFromIngredientLots,
  generateId,
  getIngredientStockSummary,
  getTodayDateString,
} from './inventory.ts';
import { recomputeNotifications } from './notifications.ts';
import type {
  CanonicalUnit,
  DemoRecipe,
  HaulEState,
  InventoryTransaction,
  LeftoverPortionBatch,
  PlannedCookingEvent,
  RecipeIngredient,
} from './types.ts';
import {
  convertToCanonical,
  isValidNonNegativeNumber,
  isValidPositiveNumber,
  roundQuantity,
} from './units.ts';

export interface CookingIngredientPreview {
  ingredientId: string;
  ingredientName: string;
  canonicalUnit: CanonicalUnit;
  inputQty: number;
  inputUnit: string;
  amountUsedCanonical: number | null;
  stockBefore: number;
  stockAfter: number | null;
  expiredStock: number;
  compatible: boolean;
  sufficient: boolean;
  error?: string;
}

export interface CookingPreviewResult {
  canConfirm: boolean;
  items: CookingIngredientPreview[];
  shortages: string[];
  leftoverPortionsToCreate: number;
  validationError?: string;
}

export function buildScaledRecipeIngredients(
  recipeId: string,
  servings: number,
  extraRecipes: DemoRecipe[] = [],
): RecipeIngredient[] {
  const recipe = buildRecipeLookup(extraRecipes).get(recipeId);
  if (!recipe) return [];
  const scale = servings / Math.max(1, recipe.baseServings);
  return recipe.ingredients.map((item) => ({
    ingredientId: item.ingredientId,
    quantity: roundQuantity(item.quantity * scale),
    unit: item.unit,
  }));
}

export function previewCookingEvent(
  state: HaulEState,
  input: {
    actualServingsProduced: number;
    servingsEatenAtCook: number;
    ingredients: RecipeIngredient[];
  },
  referenceDate: string = getTodayDateString(),
): CookingPreviewResult {
  if (!isValidPositiveNumber(input.actualServingsProduced)) {
    return {
      canConfirm: false,
      items: [],
      shortages: [],
      leftoverPortionsToCreate: 0,
      validationError: 'Actual servings produced must be a finite number greater than zero.',
    };
  }
  if (
    !isValidNonNegativeNumber(input.servingsEatenAtCook) ||
    input.servingsEatenAtCook > input.actualServingsProduced
  ) {
    return {
      canConfirm: false,
      items: [],
      shortages: [],
      leftoverPortionsToCreate: 0,
      validationError: 'Portions eaten right away must be between 0 and actual servings produced.',
    };
  }

  const ingLookup = buildIngredientLookup(state.customIngredients);
  const items: CookingIngredientPreview[] = [];
  const shortages: string[] = [];

  // Aggregate duplicate ingredient rows if user edited/substituted to same ingredient
  const cumulativeNeeded = new Map<string, number>();

  for (const row of input.ingredients) {
    const ing = ingLookup.get(row.ingredientId);
    if (!ing) {
      items.push({
        ingredientId: row.ingredientId,
        ingredientName: row.ingredientId,
        canonicalUnit: 'g',
        inputQty: row.quantity,
        inputUnit: row.unit,
        amountUsedCanonical: null,
        stockBefore: 0,
        stockAfter: null,
        expiredStock: 0,
        compatible: false,
        sufficient: false,
        error: `Unknown ingredient "${row.ingredientId}".`,
      });
      shortages.push(`Unknown ingredient "${row.ingredientId}"`);
      continue;
    }

    const summary = getIngredientStockSummary(state.lots, ing.id, referenceDate);
    if (!isValidPositiveNumber(row.quantity)) {
      items.push({
        ingredientId: ing.id,
        ingredientName: ing.name,
        canonicalUnit: ing.canonicalUnit,
        inputQty: row.quantity,
        inputUnit: row.unit,
        amountUsedCanonical: null,
        stockBefore: summary.availableQty,
        stockAfter: null,
        expiredStock: summary.expiredQty,
        compatible: false,
        sufficient: false,
        error: 'Quantity must be a finite positive number.',
      });
      shortages.push(`${ing.name}: invalid quantity`);
      continue;
    }

    const conv = convertToCanonical(row.quantity, row.unit, ing.canonicalUnit);
    if (!conv.ok) {
      items.push({
        ingredientId: ing.id,
        ingredientName: ing.name,
        canonicalUnit: ing.canonicalUnit,
        inputQty: row.quantity,
        inputUnit: row.unit,
        amountUsedCanonical: null,
        stockBefore: summary.availableQty,
        stockAfter: null,
        expiredStock: summary.expiredQty,
        compatible: false,
        sufficient: false,
        error: conv.error,
      });
      shortages.push(`${ing.name}: ${conv.error}`);
      continue;
    }

    const prevUsed = cumulativeNeeded.get(ing.id) ?? 0;
    const totalNeededForIng = roundQuantity(prevUsed + conv.canonicalQty);
    cumulativeNeeded.set(ing.id, totalNeededForIng);

    const remainingAfter = roundQuantity(summary.availableQty - totalNeededForIng);
    const sufficient = remainingAfter >= -1e-9;

    let error: string | undefined;
    if (!sufficient) {
      const deficit = roundQuantity(totalNeededForIng - summary.availableQty);
      error =
        summary.expiredQty > 0
          ? `Short by ${deficit} ${ing.canonicalUnit} (${summary.expiredQty} ${ing.canonicalUnit} in expired lots excluded)`
          : `Short by ${deficit} ${ing.canonicalUnit} (need ${totalNeededForIng} ${ing.canonicalUnit}, have ${summary.availableQty} ${ing.canonicalUnit})`;
      shortages.push(`${ing.name}: ${error}`);
    }

    items.push({
      ingredientId: ing.id,
      ingredientName: ing.name,
      canonicalUnit: ing.canonicalUnit,
      inputQty: row.quantity,
      inputUnit: row.unit,
      amountUsedCanonical: conv.canonicalQty,
      stockBefore: roundQuantity(summary.availableQty - prevUsed),
      stockAfter: sufficient ? Math.max(0, remainingAfter) : null,
      expiredStock: summary.expiredQty,
      compatible: true,
      sufficient,
      error,
    });
  }

  const leftoverPortionsToCreate = roundQuantity(
    Math.max(0, input.actualServingsProduced - input.servingsEatenAtCook),
  );

  return {
    canConfirm: shortages.length === 0 && items.length > 0,
    items,
    shortages,
    leftoverPortionsToCreate,
  };
}

export interface ConfirmCookingInput {
  cookingEventId: string;
  actualServingsProduced: number;
  servingsEatenAtCook: number;
  ingredients: RecipeIngredient[];
}

export type ConfirmCookingResult =
  | { ok: true; duplicate: boolean; state: HaulEState }
  | { ok: false; error: string; preview: CookingPreviewResult };

export function confirmCookingEvent(
  state: HaulEState,
  input: ConfirmCookingInput,
  referenceDate: string = getTodayDateString(),
): ConfirmCookingResult {
  const event = state.plannedEvents.find((e) => e.id === input.cookingEventId);
  if (!event) {
    return {
      ok: false,
      error: 'Cooking event not found.',
      preview: { canConfirm: false, items: [], shortages: [], leftoverPortionsToCreate: 0 },
    };
  }

  // Idempotency guard: never deduct twice for the same cooking event ID
  if (state.processedCookingIds.includes(input.cookingEventId) || event.status === 'cooked') {
    return { ok: true, duplicate: true, state };
  }

  const preview = previewCookingEvent(
    state,
    {
      actualServingsProduced: input.actualServingsProduced,
      servingsEatenAtCook: input.servingsEatenAtCook,
      ingredients: input.ingredients,
    },
    referenceDate,
  );

  if (preview.validationError) {
    return { ok: false, error: preview.validationError, preview };
  }
  if (!preview.canConfirm) {
    return {
      ok: false,
      error: `Cannot confirm cooking due to shortages or unsupported units: ${preview.shortages.join('; ')}`,
      preview,
    };
  }

  // Atomic deduction across all ingredients
  const ingLookup = buildIngredientLookup(state.customIngredients);
  const recipe = buildRecipeLookup(state.generatedRecipes ?? []).get(event.recipeId);
  let workingLots = [...state.lots];
  const newTransactions: InventoryTransaction[] = [];
  const now = new Date().toISOString();

  for (const item of preview.items) {
    if (item.amountUsedCanonical === null || item.amountUsedCanonical <= 0) continue;
    const ing = ingLookup.get(item.ingredientId)!;
    const dedRes = deductFromIngredientLots(
      workingLots,
      item.ingredientId,
      item.amountUsedCanonical,
      referenceDate,
    );
    if (!dedRes.ok) {
      // Atomic guarantee: return original state untouched
      return { ok: false, error: `${ing.name}: ${dedRes.error}`, preview };
    }
    workingLots = dedRes.updatedLots;

    newTransactions.unshift({
      transactionId: generateId('tx'),
      type: 'COOK_DEDUCT',
      timestamp: now,
      ingredientId: item.ingredientId,
      canonicalUnit: item.canonicalUnit,
      deltaQty: -item.amountUsedCanonical,
      balanceBefore: dedRes.balanceBefore,
      balanceAfter: dedRes.balanceAfter,
      lotDeductions: dedRes.deductions,
      referenceId: event.id,
      note: `Cooked ${recipe?.title ?? event.recipeId} (${input.actualServingsProduced} servings)`,
    });
  }

  const updatedEvents = state.plannedEvents.map((e) =>
    e.id === event.id
      ? {
          ...e,
          status: 'cooked' as const,
          cookedAt: now,
          actualServingsProduced: input.actualServingsProduced,
          servingsEatenAtCook: input.servingsEatenAtCook,
          lastConfirmationId: event.id,
          undoAvailable: true,
        }
      : e,
  );

  const updatedLeftovers = [...state.leftovers];
  if (preview.leftoverPortionsToCreate > 0) {
    const batch: LeftoverPortionBatch = {
      batchId: generateId('leftover'),
      cookingEventId: event.id,
      recipeId: event.recipeId,
      recipeTitle: recipe?.title ?? event.recipeId,
      portionsProduced: preview.leftoverPortionsToCreate,
      portionsRemaining: preview.leftoverPortionsToCreate,
      cookedDate: referenceDate,
      createdAt: now,
    };
    updatedLeftovers.unshift(batch);
  }

  const nextState: HaulEState = {
    ...state,
    plannedEvents: updatedEvents,
    lots: workingLots,
    transactions: [...newTransactions, ...state.transactions],
    processedCookingIds: state.processedCookingIds.includes(event.id)
      ? state.processedCookingIds
      : [...state.processedCookingIds, event.id],
    undoneCookingIds: state.undoneCookingIds.filter((id) => id !== event.id),
    leftovers: updatedLeftovers,
  };

  return {
    ok: true,
    duplicate: false,
    state: recomputeNotifications(nextState, referenceDate),
  };
}

export type UndoCookingResult =
  | { ok: true; duplicate: boolean; state: HaulEState }
  | { ok: false; error: string };

export function undoCookingEvent(
  state: HaulEState,
  cookingEventId: string,
  referenceDate: string = getTodayDateString(),
): UndoCookingResult {
  const event = state.plannedEvents.find((e) => e.id === cookingEventId);
  if (!event) {
    return { ok: false, error: 'Cooking event not found.' };
  }

  // Idempotency guard: undo cannot restore twice
  if (state.undoneCookingIds.includes(cookingEventId) || !event.undoAvailable) {
    return { ok: true, duplicate: true, state };
  }

  const deductTxs = state.transactions.filter(
    (t) => t.type === 'COOK_DEDUCT' && t.referenceId === cookingEventId && !t.undoneByTransactionId,
  );

  if (deductTxs.length === 0) {
    return { ok: false, error: 'No active cooking deductions found for this event.' };
  }

  const now = new Date().toISOString();
  let workingLots = [...state.lots];
  const undoTransactions: InventoryTransaction[] = [];
  const undoIdByTxId = new Map<string, string>();
  const recipe = buildRecipeLookup(state.generatedRecipes ?? []).get(event.recipeId);

  for (const tx of deductTxs) {
    const summaryBefore = getIngredientStockSummary(workingLots, tx.ingredientId, referenceDate);
    const restoreMap = new Map<string, number>();

    for (const d of tx.lotDeductions ?? []) {
      restoreMap.set(d.lotId, roundQuantity((restoreMap.get(d.lotId) ?? 0) + d.deductedQty));
    }

    workingLots = workingLots.map((lot) => {
      const addBack = restoreMap.get(lot.lotId);
      if (!addBack) return lot;
      return {
        ...lot,
        remainingQty: roundQuantity(lot.remainingQty + addBack),
      };
    });

    const restoredAmount = roundQuantity(Math.abs(tx.deltaQty));
    const summaryAfter = getIngredientStockSummary(workingLots, tx.ingredientId, referenceDate);
    const undoTxId = generateId('tx');
    undoIdByTxId.set(tx.transactionId, undoTxId);

    undoTransactions.unshift({
      transactionId: undoTxId,
      type: 'COOK_UNDO',
      timestamp: now,
      ingredientId: tx.ingredientId,
      canonicalUnit: tx.canonicalUnit,
      deltaQty: restoredAmount,
      balanceBefore: summaryBefore.availableQty,
      balanceAfter: summaryAfter.availableQty,
      lotDeductions: tx.lotDeductions,
      referenceId: cookingEventId,
      note: `Undid cooking of ${recipe?.title ?? event.recipeId}`,
    });
  }

  const updatedTransactions = state.transactions.map((t) => {
    const undoId = undoIdByTxId.get(t.transactionId);
    return undoId ? { ...t, undoneByTransactionId: undoId } : t;
  });

  const updatedEvents = state.plannedEvents.map((e) => {
    if (e.id !== cookingEventId) return e;
    const {
      cookedAt: _cookedAt,
      actualServingsProduced: _actualServingsProduced,
      servingsEatenAtCook: _servingsEatenAtCook,
      ...rest
    } = e;
    return {
      ...rest,
      status: 'planned' as const,
      undoAvailable: false,
      undoneAt: now,
    };
  });

  // Remove any leftover portions created by this undone cooking event
  const updatedLeftovers = state.leftovers.filter((b) => b.cookingEventId !== cookingEventId);

  const nextState: HaulEState = {
    ...state,
    plannedEvents: updatedEvents,
    lots: workingLots,
    transactions: [...undoTransactions, ...updatedTransactions],
    processedCookingIds: state.processedCookingIds.filter((id) => id !== cookingEventId),
    undoneCookingIds: state.undoneCookingIds.includes(cookingEventId)
      ? state.undoneCookingIds
      : [...state.undoneCookingIds, cookingEventId],
    leftovers: updatedLeftovers,
  };

  return {
    ok: true,
    duplicate: false,
    state: recomputeNotifications(nextState, referenceDate),
  };
}

export function createNewBatchEvent(
  state: HaulEState,
  sourceEventId: string,
): { ok: true; state: HaulEState; newEvent: PlannedCookingEvent } | { ok: false; error: string } {
  const source = state.plannedEvents.find((e) => e.id === sourceEventId);
  if (!source) {
    return { ok: false, error: 'Original cooking event not found.' };
  }

  const newEvent: PlannedCookingEvent = {
    id: generateId('cook'),
    dayIndex: source.dayIndex,
    dayLabel: source.dayLabel,
    mealSlot: source.mealSlot,
    recipeId: source.recipeId,
    plannedServings: source.plannedServings,
    status: 'planned',
  };

  const idx = state.plannedEvents.findIndex((e) => e.id === sourceEventId);
  const updatedEvents = [...state.plannedEvents];
  updatedEvents.splice(idx + 1, 0, newEvent);

  return {
    ok: true,
    state: {
      ...state,
      plannedEvents: updatedEvents,
    },
    newEvent,
  };
}

export function eatLeftoverPortion(
  state: HaulEState,
  batchId: string,
  portionsToEat: number = 1,
): { ok: true; state: HaulEState } | { ok: false; error: string } {
  if (!isValidPositiveNumber(portionsToEat)) {
    return { ok: false, error: 'Portions to eat must be a finite positive number.' };
  }
  const batch = state.leftovers.find((b) => b.batchId === batchId);
  if (!batch) {
    return { ok: false, error: 'Prepared leftover batch not found.' };
  }
  if (batch.portionsRemaining + 1e-9 < portionsToEat) {
    return { ok: false, error: `Only ${batch.portionsRemaining} portion(s) remaining.` };
  }

  // Strictly decrements ONLY prepared portions — never touches raw inventory lots or transactions
  const updatedLeftovers = state.leftovers.map((b) =>
    b.batchId === batchId
      ? { ...b, portionsRemaining: roundQuantity(Math.max(0, b.portionsRemaining - portionsToEat)) }
      : b,
  );

  return {
    ok: true,
    state: {
      ...state,
      leftovers: updatedLeftovers,
    },
  };
}

export interface MealShortageDetail {
  ingredientId: string;
  ingredientName: string;
  canonicalUnit: CanonicalUnit;
  neededQty: number;
  availableQty: number;
  missingQty: number;
  expiredQty: number;
}

export interface MealReadinessItem {
  event: PlannedCookingEvent;
  recipeTitle: string;
  prepMinutes: number;
  cuisine: string;
  ready: boolean;
  shortages: MealShortageDetail[];
}

export interface PlannedMealsReadinessSummary {
  readyMeals: MealReadinessItem[];
  missingMeals: MealReadinessItem[];
  cookedMeals: PlannedCookingEvent[];
}

export function assessPlannedMealsReadiness(
  state: HaulEState,
  referenceDate: string = getTodayDateString(),
): PlannedMealsReadinessSummary {
  const extraRecipes = state.generatedRecipes ?? [];
  const recipesMap = buildRecipeLookup(extraRecipes);
  const readyMeals: MealReadinessItem[] = [];
  const missingMeals: MealReadinessItem[] = [];
  const cookedMeals: PlannedCookingEvent[] = [];

  for (const event of state.plannedEvents) {
    if (event.status === 'cooked') {
      cookedMeals.push(event);
      continue;
    }

    const recipe = recipesMap.get(event.recipeId);
    const scaledIngredients = buildScaledRecipeIngredients(
      event.recipeId,
      event.plannedServings,
      extraRecipes,
    );
    const preview = previewCookingEvent(
      state,
      {
        actualServingsProduced: event.plannedServings,
        servingsEatenAtCook: event.plannedServings,
        ingredients: scaledIngredients,
      },
      referenceDate,
    );

    const shortages: MealShortageDetail[] = preview.items
      .filter((item) => !item.sufficient)
      .map((item) => {
        const needed = item.amountUsedCanonical ?? 0;
        const missing = roundQuantity(Math.max(0, needed - item.stockBefore));
        return {
          ingredientId: item.ingredientId,
          ingredientName: item.ingredientName,
          canonicalUnit: item.canonicalUnit,
          neededQty: needed,
          availableQty: item.stockBefore,
          missingQty: missing,
          expiredQty: item.expiredStock,
        };
      });

    const entry: MealReadinessItem = {
      event,
      recipeTitle: recipe?.title ?? event.recipeId,
      prepMinutes: recipe?.prepMinutes ?? 0,
      cuisine: recipe?.cuisine ?? 'Mixed',
      ready: preview.canConfirm && shortages.length === 0,
      shortages,
    };

    if (entry.ready) {
      readyMeals.push(entry);
    } else {
      missingMeals.push(entry);
    }
  }

  return { readyMeals, missingMeals, cookedMeals };
}

