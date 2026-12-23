import { recomputeNotifications } from './notifications.ts';
import type {
  CanonicalUnit,
  CurrencyCode,
  CuisineOption,
  DietaryGoal,
  HaulEState,
  MealSlot,
  SpiceLevel,
  UserPreferences,
} from './types.ts';

export interface StorageAdapter {
  load(): HaulEState | null;
  save(state: HaulEState): { ok: true } | { ok: false; error: string };
  clear(): { ok: true } | { ok: false; error: string };
}

export const LOCAL_STORAGE_KEY = 'haul_e_milestone1_state_v1';

const VALID_CANONICAL_UNITS = new Set<CanonicalUnit>(['g', 'ml', 'count']);
const VALID_CURRENCIES = new Set<CurrencyCode>(['USD', 'BDT', 'GBP', 'EUR', 'JPY', 'INR']);
const VALID_CUISINES = new Set<CuisineOption>([
  'Bangladeshi',
  'Japanese',
  'Indian',
  'Mexican',
  'Italian',
  'Chinese',
  'Korean',
  'Mediterranean',
  'Other',
  'Mixed',
]);
const VALID_MEAL_SLOTS = new Set<MealSlot>(['Breakfast', 'Lunch', 'Dinner', 'Snacks']);
const VALID_SPICE_LEVELS = new Set<SpiceLevel>(['Mild', 'Medium', 'Hot', 'Extra Hot']);
const VALID_GOALS = new Set<DietaryGoal>([
  'Balanced eating',
  'High protein',
  'Lighter meals',
  'Budget-friendly',
  'Home-style comfort',
]);

export function createDefaultPreferences(): UserPreferences {
  return {
    saved: false,
    cuisines: ['Bangladeshi', 'Japanese'],
    customCuisines: [],
    weeklyBudget: 80,
    currency: 'USD',
    peopleCount: 2,
    plannedDays: 5,
    mealCoverage: ['Lunch', 'Dinner'],
    dietaryGoal: 'Balanced eating',
    dietaryRestrictions: [],
    allergiesExcluded: [],
    dislikes: [],
    spiceLevel: 'Medium',
    maxCookingMinutes: 45,
    nutritionTargets: {
      caloriesPerDay: null,
      proteinGPerDay: null,
      carbsGPerDay: null,
      fatGPerDay: null,
    },
    lowStockThresholds: {
      g: 200,
      ml: 200,
      count: 2,
    },
    expiryWarningDays: 3,
    updatedAt: null,
  };
}

export function createInitialState(): HaulEState {
  return {
    schemaVersion: 1,
    preferences: createDefaultPreferences(),
    planLoadedAt: null,
    planPreferencesSnapshotUpdatedAt: null,
    planNotices: [],
    customIngredients: [],
    generatedRecipes: [],
    proposedPlan: null,
    lastPlanEvidence: null,
    chatHistory: [],
    lastPromptComparison: null,
    plannedEvents: [],
    lots: [],
    transactions: [],
    processedPurchaseIds: [],
    processedCookingIds: [],
    undoneCookingIds: [],
    processedAiProposalIds: [],
    leftovers: [],
    lastPurchaseReceipt: null,
    notifications: [],
  };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isFiniteNonNeg(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

function isNullableFiniteNonNeg(v: unknown): v is number | null {
  return v === null || isFiniteNonNeg(v);
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === 'string');
}

export function validateHaulEState(
  raw: unknown,
): { ok: true; state: HaulEState } | { ok: false; error: string } {
  if (!isObject(raw)) {
    return { ok: false, error: 'Root JSON value must be an object.' };
  }
  if (raw.schemaVersion !== 1) {
    return { ok: false, error: 'Unsupported or missing schemaVersion (expected 1).' };
  }

  // Validate preferences
  const prefs = raw.preferences;
  if (!isObject(prefs)) {
    return { ok: false, error: 'Missing or invalid preferences object.' };
  }
  if (typeof prefs.saved !== 'boolean') {
    return { ok: false, error: 'preferences.saved must be a boolean.' };
  }
  if (
    !Array.isArray(prefs.cuisines) ||
    !prefs.cuisines.every((c) => typeof c === 'string' && VALID_CUISINES.has(c as CuisineOption))
  ) {
    return { ok: false, error: 'preferences.cuisines contains an invalid cuisine option.' };
  }
  if (prefs.customCuisines !== undefined && !isStringArray(prefs.customCuisines)) {
    return { ok: false, error: 'preferences.customCuisines must be an array of strings.' };
  }
  if (!isNullableFiniteNonNeg(prefs.weeklyBudget)) {
    return { ok: false, error: 'preferences.weeklyBudget must be null or a non-negative number.' };
  }
  if (typeof prefs.currency !== 'string' || !VALID_CURRENCIES.has(prefs.currency as CurrencyCode)) {
    return { ok: false, error: 'preferences.currency is invalid.' };
  }
  if (
    typeof prefs.peopleCount !== 'number' ||
    !Number.isFinite(prefs.peopleCount) ||
    prefs.peopleCount < 1
  ) {
    return { ok: false, error: 'preferences.peopleCount must be at least 1.' };
  }
  if (
    typeof prefs.plannedDays !== 'number' ||
    !Number.isFinite(prefs.plannedDays) ||
    prefs.plannedDays < 1 ||
    prefs.plannedDays > 7
  ) {
    return { ok: false, error: 'preferences.plannedDays must be between 1 and 7.' };
  }
  if (
    !Array.isArray(prefs.mealCoverage) ||
    !prefs.mealCoverage.every((m) => typeof m === 'string' && VALID_MEAL_SLOTS.has(m as MealSlot))
  ) {
    return { ok: false, error: 'preferences.mealCoverage contains an invalid meal slot.' };
  }
  if (typeof prefs.dietaryGoal !== 'string' || !VALID_GOALS.has(prefs.dietaryGoal as DietaryGoal)) {
    return { ok: false, error: 'preferences.dietaryGoal is invalid.' };
  }
  if (
    !isStringArray(prefs.dietaryRestrictions) ||
    !isStringArray(prefs.allergiesExcluded) ||
    !isStringArray(prefs.dislikes)
  ) {
    return { ok: false, error: 'Dietary restrictions, allergies, and dislikes must be string arrays.' };
  }
  if (typeof prefs.spiceLevel !== 'string' || !VALID_SPICE_LEVELS.has(prefs.spiceLevel as SpiceLevel)) {
    return { ok: false, error: 'preferences.spiceLevel is invalid.' };
  }
  if (!isFiniteNonNeg(prefs.maxCookingMinutes)) {
    return { ok: false, error: 'preferences.maxCookingMinutes must be a non-negative number.' };
  }
  if (!isObject(prefs.nutritionTargets)) {
    return { ok: false, error: 'preferences.nutritionTargets must be an object.' };
  }
  if (
    !isNullableFiniteNonNeg(prefs.nutritionTargets.caloriesPerDay) ||
    !isNullableFiniteNonNeg(prefs.nutritionTargets.proteinGPerDay) ||
    !isNullableFiniteNonNeg(prefs.nutritionTargets.carbsGPerDay) ||
    !isNullableFiniteNonNeg(prefs.nutritionTargets.fatGPerDay)
  ) {
    return { ok: false, error: 'Nutrition targets must be null or finite non-negative numbers.' };
  }
  if (
    !isObject(prefs.lowStockThresholds) ||
    !isFiniteNonNeg(prefs.lowStockThresholds.g) ||
    !isFiniteNonNeg(prefs.lowStockThresholds.ml) ||
    !isFiniteNonNeg(prefs.lowStockThresholds.count)
  ) {
    return { ok: false, error: 'Invalid lowStockThresholds.' };
  }
  if (!isFiniteNonNeg(prefs.expiryWarningDays)) {
    return { ok: false, error: 'preferences.expiryWarningDays must be a non-negative number.' };
  }

  // Validate arrays
  if (
    !Array.isArray(raw.customIngredients) ||
    !Array.isArray(raw.plannedEvents) ||
    !Array.isArray(raw.lots) ||
    !Array.isArray(raw.transactions) ||
    !isStringArray(raw.processedPurchaseIds) ||
    !isStringArray(raw.processedCookingIds) ||
    !isStringArray(raw.undoneCookingIds) ||
    !Array.isArray(raw.leftovers) ||
    !Array.isArray(raw.notifications)
  ) {
    return { ok: false, error: 'One or more required state collections are missing or malformed.' };
  }

  for (const ing of raw.customIngredients) {
    if (
      !isObject(ing) ||
      typeof ing.id !== 'string' ||
      typeof ing.name !== 'string' ||
      typeof ing.canonicalUnit !== 'string' ||
      !VALID_CANONICAL_UNITS.has(ing.canonicalUnit as CanonicalUnit) ||
      typeof ing.category !== 'string'
    ) {
      return { ok: false, error: 'Invalid entry in customIngredients.' };
    }
  }

  for (const ev of raw.plannedEvents) {
    if (
      !isObject(ev) ||
      typeof ev.id !== 'string' ||
      typeof ev.recipeId !== 'string' ||
      typeof ev.dayIndex !== 'number' ||
      typeof ev.dayLabel !== 'string' ||
      typeof ev.mealSlot !== 'string' ||
      !VALID_MEAL_SLOTS.has(ev.mealSlot as MealSlot) ||
      typeof ev.plannedServings !== 'number' ||
      !Number.isFinite(ev.plannedServings) ||
      ev.plannedServings <= 0 ||
      (ev.status !== 'planned' && ev.status !== 'cooked')
    ) {
      return { ok: false, error: 'Invalid entry in plannedEvents.' };
    }
  }

  for (const lot of raw.lots) {
    if (
      !isObject(lot) ||
      typeof lot.lotId !== 'string' ||
      typeof lot.ingredientId !== 'string' ||
      typeof lot.canonicalUnit !== 'string' ||
      !VALID_CANONICAL_UNITS.has(lot.canonicalUnit as CanonicalUnit) ||
      !isFiniteNonNeg(lot.initialQty) ||
      !isFiniteNonNeg(lot.remainingQty) ||
      typeof lot.purchaseDate !== 'string' ||
      (lot.expiryDate !== null && typeof lot.expiryDate !== 'string') ||
      !isNullableFiniteNonNeg(lot.totalPrice)
    ) {
      return { ok: false, error: 'Invalid entry in lots (check quantities, units, and dates).' };
    }
  }

  for (const tx of raw.transactions) {
    if (
      !isObject(tx) ||
      typeof tx.transactionId !== 'string' ||
      typeof tx.type !== 'string' ||
      typeof tx.ingredientId !== 'string' ||
      typeof tx.canonicalUnit !== 'string' ||
      !VALID_CANONICAL_UNITS.has(tx.canonicalUnit as CanonicalUnit) ||
      typeof tx.deltaQty !== 'number' ||
      !Number.isFinite(tx.deltaQty) ||
      !isFiniteNonNeg(tx.balanceBefore) ||
      !isFiniteNonNeg(tx.balanceAfter) ||
      typeof tx.note !== 'string'
    ) {
      return { ok: false, error: 'Invalid entry in transactions.' };
    }
  }

  for (const batch of raw.leftovers) {
    if (
      !isObject(batch) ||
      typeof batch.batchId !== 'string' ||
      typeof batch.cookingEventId !== 'string' ||
      typeof batch.recipeId !== 'string' ||
      typeof batch.recipeTitle !== 'string' ||
      !isFiniteNonNeg(batch.portionsProduced) ||
      !isFiniteNonNeg(batch.portionsRemaining) ||
      typeof batch.cookedDate !== 'string'
    ) {
      return { ok: false, error: 'Invalid entry in leftovers.' };
    }
  }

  if (raw.planNotices !== undefined && !isStringArray(raw.planNotices)) {
    return { ok: false, error: 'planNotices must be an array of strings.' };
  }

  if (raw.generatedRecipes !== undefined) {
    if (!Array.isArray(raw.generatedRecipes)) {
      return { ok: false, error: 'generatedRecipes must be an array.' };
    }
    for (const rec of raw.generatedRecipes) {
      if (
        !isObject(rec) ||
        typeof rec.id !== 'string' ||
        typeof rec.title !== 'string' ||
        !Array.isArray(rec.ingredients) ||
        !Array.isArray(rec.steps)
      ) {
        return { ok: false, error: 'Invalid entry in generatedRecipes.' };
      }
    }
  }

  if (raw.chatHistory !== undefined && !Array.isArray(raw.chatHistory)) {
    return { ok: false, error: 'chatHistory must be an array.' };
  }

  if (
    raw.processedAiProposalIds !== undefined &&
    !isStringArray(raw.processedAiProposalIds)
  ) {
    return { ok: false, error: 'processedAiProposalIds must be an array of strings.' };
  }

  return { ok: true, state: raw as unknown as HaulEState };
}

export function exportStateToJson(state: HaulEState): string {
  return JSON.stringify(state, null, 2);
}

export function importStateFromJson(
  jsonText: string,
  referenceDate?: string,
): { ok: true; state: HaulEState } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax. Please provide a valid Haul-E JSON export file.' };
  }

  const validation = validateHaulEState(parsed);
  if (!validation.ok) {
    return validation;
  }

  return {
    ok: true,
    state: recomputeNotifications(validation.state, referenceDate),
  };
}

export class LocalStorageAdapter implements StorageAdapter {
  private readonly key: string;

  constructor(key: string = LOCAL_STORAGE_KEY) {
    this.key = key;
  }

  load(): HaulEState | null {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    try {
      const raw = window.localStorage.getItem(this.key);
      if (!raw) return null;
      const parsed = importStateFromJson(raw);
      return parsed.ok ? parsed.state : null;
    } catch {
      return null;
    }
  }

  save(state: HaulEState): { ok: true } | { ok: false; error: string } {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ok: false, error: 'Browser localStorage is unavailable.' };
    }
    try {
      window.localStorage.setItem(this.key, JSON.stringify(state));
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to save to localStorage.',
      };
    }
  }

  clear(): { ok: true } | { ok: false; error: string } {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ok: false, error: 'Browser localStorage is unavailable.' };
    }
    try {
      window.localStorage.removeItem(this.key);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to clear localStorage.',
      };
    }
  }
}
