import {
  buildIngredientLookup,
  findRecipeRestrictionViolations,
  ingredientMatchesExclusionTerm,
} from '../../src/domain/catalogue.ts';
import type { RetrievedSourceChunk } from '../../src/domain/aiTypes.ts';
import type {
  CanonicalIngredient,
  CanonicalUnit,
  CuisineOption,
  DemoRecipe,
  MealSlot,
  PlannedCookingEvent,
  RecipeNutritionStatus,
  RecipeOriginType,
  RecipeSourceRef,
  SpiceLevel,
  SupportedInputUnit,
  UserPreferences,
} from '../../src/domain/types.ts';
import { convertToCanonical } from '../../src/domain/units.ts';
import { RAG_CORPUS_DOCUMENTS } from '../rag/corpusData.ts';
import { isCategoryADocCompatibleWithCuisine } from '../rag/vectorStore.ts';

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
const VALID_CANONICAL_UNITS = new Set<CanonicalUnit>(['g', 'ml', 'count']);
const VALID_INPUT_UNITS = new Set<SupportedInputUnit>(['g', 'kg', 'ml', 'l', 'count']);

const SPICE_RANK: Record<SpiceLevel, number> = {
  Mild: 0,
  Medium: 1,
  Hot: 2,
  'Extra Hot': 3,
};

const DAY_LABELS = [
  'Day 1',
  'Day 2',
  'Day 3',
  'Day 4',
  'Day 5',
  'Day 6',
  'Day 7',
];

export interface RawAiRecipePayload {
  id: string;
  title: string;
  cuisine: string;
  customCuisineLabel?: string | null;
  mealSlot: string;
  baseServings: number;
  prepMinutes: number;
  spiceLevel: string;
  dietaryTags: string[];
  originType: string;
  supportingSourceIds: string[];
  originNote?: string | null;
  ingredients: Array<{
    ingredientId: string;
    quantity: number;
    unit: string;
  }>;
  steps: string[];
  nutritionPerServing?: {
    calories: number | null;
    proteinG: number | null;
    carbsG: number | null;
    fatG: number | null;
  } | null;
  nutritionStatus?: string;
}

export interface RawAiPlanResponse {
  newCustomIngredients?: Array<{
    id: string;
    name: string;
    canonicalUnit: string;
    category: string;
  }>;
  recipes: RawAiRecipePayload[];
  schedule: Array<{
    dayIndex: number;
    mealSlot: string;
    recipeId: string;
  }>;
  notices?: string[];
}

export interface RawAiReplaceMealResponse {
  newCustomIngredients?: Array<{
    id: string;
    name: string;
    canonicalUnit: string;
    category: string;
  }>;
  recipe: RawAiRecipePayload;
}

export interface ValidatedWeeklyPlanResult {
  ok: true;
  recipes: DemoRecipe[];
  events: PlannedCookingEvent[];
  newCustomIngredients: CanonicalIngredient[];
  notices: string[];
  exclusionViolations: string[];
}

export interface ValidationFailureResult {
  ok: false;
  errors: string[];
  exclusionViolations: string[];
}

function normalizeCuisineOption(rawCuisine: string, prefs: UserPreferences): {
  cuisine: CuisineOption;
  customCuisineLabel?: string;
} {
  const trimmed = rawCuisine.trim();
  for (const opt of VALID_CUISINES) {
    if (opt.toLowerCase() === trimmed.toLowerCase()) {
      return { cuisine: opt };
    }
  }
  const matchingCustom = (prefs.customCuisines ?? []).find(
    (c) => c.trim().toLowerCase() === trimmed.toLowerCase(),
  );
  if (matchingCustom) {
    return { cuisine: 'Other', customCuisineLabel: matchingCustom.trim() };
  }
  return { cuisine: 'Other', customCuisineLabel: trimmed || undefined };
}

function matchesRequestedCuisines(
  recipe: DemoRecipe,
  prefs: UserPreferences,
): boolean {
  const customLower = (prefs.customCuisines ?? [])
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
  if (
    prefs.cuisines.includes('Mixed') ||
    (prefs.cuisines.length === 0 && customLower.length === 0)
  ) {
    return true;
  }
  if (prefs.cuisines.includes(recipe.cuisine)) {
    return true;
  }
  const label = (recipe.customCuisineLabel ?? recipe.cuisine).trim().toLowerCase();
  return customLower.includes(label);
}

function findTextRestrictionLeaks(recipe: DemoRecipe, prefs: UserPreferences): string[] {
  const leaks: string[] = [];
  const haystack = `${recipe.title}\n${recipe.steps.join('\n')}`.toLowerCase();
  const terms = [...prefs.allergiesExcluded, ...prefs.dislikes]
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  for (const term of terms) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}s?\\b`, 'i');
    if (regex.test(haystack)) {
      leaks.push(`Recipe text mentions excluded term "${term}" in "${recipe.title}".`);
    }
  }
  return leaks;
}

function validateAndBuildSingleRecipe(
  raw: RawAiRecipePayload,
  prefs: UserPreferences,
  ingLookup: Map<string, CanonicalIngredient>,
  retrievedDocsMap: Map<string, RetrievedSourceChunk>,
  corpusById: Map<string, (typeof RAG_CORPUS_DOCUMENTS)[number]>,
  options?: { expectedMealSlot?: MealSlot; idPrefix?: string },
): { ok: true; recipe: DemoRecipe } | { ok: false; errors: string[]; exclusions: string[] } {
  const errors: string[] = [];
  const exclusions: string[] = [];

  if (!raw || typeof raw !== 'object') {
    return { ok: false, errors: ['Recipe object is malformed.'], exclusions: [] };
  }

  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (!title) {
    errors.push('Recipe title is required.');
  }

  const mealSlot = VALID_MEAL_SLOTS.has(raw.mealSlot as MealSlot)
    ? (raw.mealSlot as MealSlot)
    : null;
  if (!mealSlot) {
    errors.push(`Recipe "${title || raw.id}" has invalid mealSlot "${raw.mealSlot}".`);
  } else if (options?.expectedMealSlot && mealSlot !== options.expectedMealSlot) {
    errors.push(
      `Recipe "${title}" has mealSlot "${mealSlot}", expected "${options.expectedMealSlot}".`,
    );
  }

  const baseServings =
    typeof raw.baseServings === 'number' && Number.isFinite(raw.baseServings) && raw.baseServings >= 1
      ? Math.round(raw.baseServings)
      : 0;
  if (baseServings < 1) {
    errors.push(`Recipe "${title}" must have baseServings >= 1.`);
  }

  const prepMinutes =
    typeof raw.prepMinutes === 'number' && Number.isFinite(raw.prepMinutes) && raw.prepMinutes >= 1
      ? Math.round(raw.prepMinutes)
      : 0;
  if (prepMinutes < 1) {
    errors.push(`Recipe "${title}" must have prepMinutes >= 1.`);
  } else if (prepMinutes > prefs.maxCookingMinutes) {
    errors.push(
      `Recipe "${title}" takes ${prepMinutes} min, exceeding maxCookingMinutes (${prefs.maxCookingMinutes} min).`,
    );
  }

  const spiceLevel = VALID_SPICE_LEVELS.has(raw.spiceLevel as SpiceLevel)
    ? (raw.spiceLevel as SpiceLevel)
    : 'Medium';
  if (!VALID_SPICE_LEVELS.has(raw.spiceLevel as SpiceLevel)) {
    errors.push(`Recipe "${title}" has invalid spiceLevel "${raw.spiceLevel}".`);
  } else if (SPICE_RANK[spiceLevel] > SPICE_RANK[prefs.spiceLevel]) {
    errors.push(
      `Recipe "${title}" spice level (${spiceLevel}) exceeds preference (${prefs.spiceLevel}).`,
    );
  }

  if (!Array.isArray(raw.ingredients) || raw.ingredients.length === 0) {
    errors.push(`Recipe "${title}" has no ingredients.`);
  }

  const normalizedIngredients: DemoRecipe['ingredients'] = [];
  for (const item of raw.ingredients ?? []) {
    const ingId = typeof item.ingredientId === 'string' ? item.ingredientId.trim() : '';
    const ing = ingLookup.get(ingId);
    if (!ing) {
      errors.push(`Recipe "${title}" references unknown canonical ingredientId "${ingId}".`);
      continue;
    }
    if (
      typeof item.quantity !== 'number' ||
      !Number.isFinite(item.quantity) ||
      item.quantity <= 0
    ) {
      errors.push(`Recipe "${title}" ingredient "${ing.name}" must have quantity > 0.`);
      continue;
    }
    if (!VALID_INPUT_UNITS.has(item.unit as SupportedInputUnit)) {
      errors.push(
        `Recipe "${title}" ingredient "${ing.name}" uses unsupported unit "${item.unit}". Allowed: g, kg, ml, l, count.`,
      );
      continue;
    }
    const conv = convertToCanonical(
      item.quantity,
      item.unit as SupportedInputUnit,
      ing.canonicalUnit,
    );
    if (!conv.ok) {
      errors.push(
        `Recipe "${title}" ingredient "${ing.name}" unit "${item.unit}" is incompatible with canonical "${ing.canonicalUnit}".`,
      );
      continue;
    }
    normalizedIngredients.push({
      ingredientId: ing.id,
      quantity: item.quantity,
      unit: item.unit as SupportedInputUnit,
    });
  }

  const steps = Array.isArray(raw.steps)
    ? raw.steps.map((s) => (typeof s === 'string' ? s.trim() : '')).filter(Boolean)
    : [];
  if (steps.length === 0) {
    errors.push(`Recipe "${title}" must include at least one preparation step.`);
  }

  const rawOrigin = raw.originType;
  let originType: RecipeOriginType = 'ai_generated';
  if (rawOrigin === 'source_based' || rawOrigin === 'ai_adapted' || rawOrigin === 'ai_generated') {
    originType = rawOrigin;
  } else {
    errors.push(
      `Recipe "${title}" has invalid originType "${rawOrigin}". Expected source_based, ai_adapted, or ai_generated.`,
    );
  }

  const { cuisine, customCuisineLabel } = normalizeCuisineOption(
    typeof raw.cuisine === 'string' ? raw.cuisine : 'Other',
    prefs,
  );

  const rawSourceIds = Array.isArray(raw.supportingSourceIds)
    ? raw.supportingSourceIds.map((s) => String(s).trim()).filter(Boolean)
    : [];

  const supportingSources: RecipeSourceRef[] = [];
  const validSourceIds: string[] = [];
  for (const docId of rawSourceIds) {
    const retrieved = retrievedDocsMap.get(docId);
    const fullDoc = corpusById.get(docId);
    if (!retrieved && !fullDoc) {
      errors.push(
        `Recipe "${title}" cited unknown supportingSourceId "${docId}" not present in retrieved RAG context.`,
      );
      continue;
    }
    const refDoc = fullDoc ?? retrieved!;
    if (
      refDoc.category === 'A_RECIPE' &&
      !isCategoryADocCompatibleWithCuisine(refDoc, cuisine, customCuisineLabel)
    ) {
      if (originType === 'source_based') {
        errors.push(
          `Recipe "${title}" (${customCuisineLabel ?? cuisine}) cannot cite unrelated cuisine recipe "${refDoc.title}" (${refDoc.docId}) as its source.`,
        );
      }
      // Drop incompatible Category A source reference rather than falsely substantiating another cuisine
      continue;
    }

    validSourceIds.push(docId);
    supportingSources.push({
      docId: refDoc.docId,
      title: refDoc.title,
      publisher: refDoc.publisher,
      url: refDoc.url,
      accessedAt: refDoc.accessedAt,
    });
  }

  // Provenance honesty guard: source_based and ai_adapted MUST reference at least one cuisine-compatible Category A recipe doc
  const hasCategoryASupport = validSourceIds.some(
    (id) => corpusById.get(id)?.category === 'A_RECIPE',
  );
  if ((originType === 'source_based' || originType === 'ai_adapted') && !hasCategoryASupport) {
    if (originType === 'source_based') {
      errors.push(
        `Recipe "${title}" is labeled "source_based" without a cuisine-compatible Category A recipe source ID.`,
      );
    } else {
      originType = 'ai_generated';
    }
  }

  // Honest nutrition status
  let nutritionPerServing: DemoRecipe['nutritionPerServing'] = null;
  let nutritionStatus: RecipeNutritionStatus = 'unknown';

  if (raw.nutritionPerServing && typeof raw.nutritionPerServing === 'object') {
    const n = raw.nutritionPerServing;
    const cal =
      typeof n.calories === 'number' && Number.isFinite(n.calories) && n.calories >= 0
        ? Math.round(n.calories)
        : null;
    const pro =
      typeof n.proteinG === 'number' && Number.isFinite(n.proteinG) && n.proteinG >= 0
        ? Math.round(n.proteinG)
        : null;
    const carb =
      typeof n.carbsG === 'number' && Number.isFinite(n.carbsG) && n.carbsG >= 0
        ? Math.round(n.carbsG)
        : null;
    const fat =
      typeof n.fatG === 'number' && Number.isFinite(n.fatG) && n.fatG >= 0
        ? Math.round(n.fatG)
        : null;

    if (cal !== null || pro !== null || carb !== null || fat !== null) {
      nutritionPerServing = { calories: cal, proteinG: pro, carbsG: carb, fatG: fat };
      const allPresent = cal !== null && pro !== null && carb !== null && fat !== null;
      if (
        originType === 'source_based' &&
        validSourceIds.some(
          (id) => id === 'kb_recipe_fish_tacos' || id === 'kb_recipe_kale_cranberry_stir_fry',
        )
      ) {
        nutritionStatus = allPresent ? 'source_verified' : 'partial';
      } else {
        nutritionStatus = allPresent ? 'estimated_ai' : 'partial';
      }
    }
  }

  const safeIdBase =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_]+/g, '_')
      : `ai_recipe_${Date.now().toString(36)}`;

  const built: DemoRecipe = {
    id: options?.idPrefix ? `${options.idPrefix}_${safeIdBase}` : safeIdBase,
    title,
    cuisine,
    customCuisineLabel,
    mealSlot: mealSlot ?? 'Dinner',
    baseServings: Math.max(1, baseServings),
    prepMinutes: Math.max(1, prepMinutes),
    spiceLevel,
    dietaryTags: Array.isArray(raw.dietaryTags)
      ? raw.dietaryTags.map((t) => String(t).trim()).filter(Boolean)
      : [],
    ingredients: normalizedIngredients,
    steps,
    nutritionPerServing,
    sampleNote:
      originType === 'source_based'
        ? 'Source-based recipe grounded in retrieved reference documents.'
        : originType === 'ai_adapted'
          ? 'AI-adapted recipe based on retrieved source recipe and culinary guides.'
          : 'AI-generated recipe (not backed by a verified recipe document in the corpus).',
    originType,
    supportingSourceIds: validSourceIds,
    supportingSources,
    originNote: typeof raw.originNote === 'string' && raw.originNote.trim() ? raw.originNote.trim() : undefined,
    nutritionStatus,
    nutritionSourceNote:
      nutritionStatus === 'source_verified'
        ? 'Nutrition reported by cited source.'
        : nutritionStatus === 'estimated_ai'
          ? 'Estimated by Gemini — unverified approximate values.'
          : nutritionStatus === 'partial'
            ? 'Partial nutrition reported; missing fields remain unavailable.'
            : 'Nutrition unavailable.',
  };

  if (!matchesRequestedCuisines(built, prefs)) {
    errors.push(
      `Recipe "${built.title}" cuisine "${built.customCuisineLabel ?? built.cuisine}" does not match saved cuisine preferences.`,
    );
  }

  // Structural allergen/exclusion/dislike + dietary checks
  const ingredientViolations = findRecipeRestrictionViolations(built, prefs, ingLookup);
  const textLeaks = findTextRestrictionLeaks(built, prefs);
  const allExclusions = Array.from(new Set([...ingredientViolations, ...textLeaks]));
  if (allExclusions.length > 0) {
    exclusions.push(...allExclusions);
    errors.push(...allExclusions);
  }

  // Dietary restriction tags match check for explicit tags
  for (const r of prefs.dietaryRestrictions) {
    const norm = r.trim().toLowerCase();
    if (!norm || norm === 'none') continue;
    if (norm === 'vegetarian') {
      const hasMeatOrFish = built.ingredients.some((i) =>
        ['chicken_breast', 'chicken_thigh', 'beef_strips', 'salmon_fillet', 'prawn_shrimp', 'cod_fillet'].includes(
          i.ingredientId,
        ),
      );
      if (hasMeatOrFish) {
        const msg = `Recipe "${built.title}" contains meat or fish despite Vegetarian restriction.`;
        exclusions.push(msg);
        errors.push(msg);
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors, exclusions };
  }
  return { ok: true, recipe: built };
}

export function validateAiWeeklyPlanResponse(
  raw: RawAiPlanResponse,
  context: {
    preferences: UserPreferences;
    existingCustomIngredients: CanonicalIngredient[];
    reservedCookedSlots: Array<{ dayIndex: number; mealSlot: MealSlot }>;
    retrievedDocs: RetrievedSourceChunk[];
    idPrefix?: string;
  },
): ValidatedWeeklyPlanResult | ValidationFailureResult {
  const errors: string[] = [];
  const exclusionViolations: string[] = [];

  if (!raw || typeof raw !== 'object') {
    return { ok: false, errors: ['AI response was not a valid JSON object.'], exclusionViolations: [] };
  }

  const newCustomIngredients: CanonicalIngredient[] = [];
  const tempCustomPool = [...context.existingCustomIngredients];
  const baseIngLookup = buildIngredientLookup(tempCustomPool);

  for (const item of raw.newCustomIngredients ?? []) {
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const unit = item.canonicalUnit as CanonicalUnit;
    const category = typeof item.category === 'string' && item.category.trim() ? item.category.trim() : 'Pantry & Other';
    if (!id || !name || !VALID_CANONICAL_UNITS.has(unit)) {
      errors.push(`Invalid newCustomIngredient "${id || name}".`);
      continue;
    }
    // Never allow AI to introduce an excluded allergen as a "new custom ingredient"
    const excludedHit = [
      ...context.preferences.allergiesExcluded,
      ...context.preferences.dislikes,
    ].find((term) => ingredientMatchesExclusionTerm(term, id, name));
    if (excludedHit) {
      const msg = `New custom ingredient "${name}" matches excluded item "${excludedHit}".`;
      exclusionViolations.push(msg);
      errors.push(msg);
      continue;
    }
    if (!baseIngLookup.has(id)) {
      const created: CanonicalIngredient = {
        id,
        name,
        canonicalUnit: unit,
        category,
        // Intentionally NO samplePackagePriceUsd or sampleUnitValueUsd: never invent prices!
      };
      newCustomIngredients.push(created);
      tempCustomPool.push(created);
      baseIngLookup.set(id, created);
    }
  }

  const retrievedMap = new Map(context.retrievedDocs.map((d) => [d.docId, d]));
  const corpusMap = new Map(RAG_CORPUS_DOCUMENTS.map((d) => [d.docId, d]));

  if (!Array.isArray(raw.recipes) || raw.recipes.length === 0) {
    errors.push('AI response did not include any recipes.');
  }
  if (!Array.isArray(raw.schedule) || raw.schedule.length === 0) {
    errors.push('AI response did not include a weekly schedule.');
  }

  const validatedRecipeMap = new Map<string, DemoRecipe>();
  const rawIdToBuiltId = new Map<string, string>();

  for (const rawRec of raw.recipes ?? []) {
    const res = validateAndBuildSingleRecipe(
      rawRec,
      context.preferences,
      baseIngLookup,
      retrievedMap,
      corpusMap,
      { idPrefix: context.idPrefix },
    );
    if (!res.ok) {
      errors.push(...res.errors);
      exclusionViolations.push(...res.exclusions);
    } else {
      validatedRecipeMap.set(res.recipe.id, res.recipe);
      if (typeof rawRec.id === 'string' && rawRec.id.trim()) {
        rawIdToBuiltId.set(rawRec.id.trim(), res.recipe.id);
      }
    }
  }

  const days = Math.max(1, Math.min(7, context.preferences.plannedDays || 5));
  const coverage =
    context.preferences.mealCoverage.length > 0
      ? context.preferences.mealCoverage
      : (['Lunch', 'Dinner'] as MealSlot[]);
  const reservedKeys = new Set(
    context.reservedCookedSlots.map((s) => `${s.dayIndex}:${s.mealSlot}`),
  );

  const expectedKeys = new Set<string>();
  for (let d = 1; d <= days; d++) {
    for (const slot of coverage) {
      const key = `${d}:${slot}`;
      if (!reservedKeys.has(key)) {
        expectedKeys.add(key);
      }
    }
  }

  const seenScheduleKeys = new Set<string>();
  const events: PlannedCookingEvent[] = [];
  const servings = Math.max(1, context.preferences.peopleCount || 2);

  for (let i = 0; i < (raw.schedule ?? []).length; i++) {
    const entry = raw.schedule[i];
    if (!entry || typeof entry !== 'object') continue;
    const dayIndex = Number(entry.dayIndex);
    const mealSlot = entry.mealSlot as MealSlot;
    const key = `${dayIndex}:${mealSlot}`;

    if (!Number.isInteger(dayIndex) || dayIndex < 1 || dayIndex > days) {
      errors.push(`Schedule entry has invalid dayIndex "${entry.dayIndex}" (expected 1..${days}).`);
      continue;
    }
    if (!VALID_MEAL_SLOTS.has(mealSlot) || !coverage.includes(mealSlot)) {
      errors.push(`Schedule entry has unselected mealSlot "${entry.mealSlot}".`);
      continue;
    }
    if (reservedKeys.has(key)) {
      continue;
    }
    if (seenScheduleKeys.has(key)) {
      errors.push(`Duplicate schedule entry for Day ${dayIndex} ${mealSlot}.`);
      continue;
    }

    const rawId = typeof entry.recipeId === 'string' ? entry.recipeId.trim() : '';
    const builtId = rawIdToBuiltId.get(rawId) ?? rawId;
    const recipe = validatedRecipeMap.get(builtId);
    if (!recipe) {
      errors.push(`Schedule Day ${dayIndex} ${mealSlot} references invalid or unvalidated recipeId "${rawId}".`);
      continue;
    }
    if (recipe.mealSlot !== mealSlot) {
      errors.push(
        `Schedule Day ${dayIndex} ${mealSlot} assigned recipe "${recipe.title}" whose mealSlot is "${recipe.mealSlot}".`,
      );
      continue;
    }

    seenScheduleKeys.add(key);
    events.push({
      id: `ai_cook_${Date.now().toString(36)}_${i + 1}`,
      dayIndex,
      dayLabel: DAY_LABELS[(dayIndex - 1) % DAY_LABELS.length],
      mealSlot,
      recipeId: recipe.id,
      plannedServings: servings,
      status: 'planned',
    });
  }

  for (const missingKey of expectedKeys) {
    if (!seenScheduleKeys.has(missingKey)) {
      errors.push(`Missing planned meal for ${missingKey}.`);
    }
  }

  if (errors.length > 0) {
    return {
      ok: false,
      errors: Array.from(new Set(errors)),
      exclusionViolations: Array.from(new Set(exclusionViolations)),
    };
  }

  const usedIds = new Set(events.map((e) => e.recipeId));
  const usedRecipes = Array.from(validatedRecipeMap.values()).filter((r) => usedIds.has(r.id));

  const notices: string[] = Array.isArray(raw.notices)
    ? raw.notices.map((n) => String(n).trim()).filter(Boolean)
    : [];

  if (newCustomIngredients.length > 0) {
    notices.push(
      `Added ${newCustomIngredients.length} ingredient(s) without supermarket price data (${newCustomIngredients.map((i) => i.name).join(', ')}); checkout estimates will mark those items unavailable.`,
    );
  }

  return {
    ok: true,
    recipes: usedRecipes,
    events,
    newCustomIngredients,
    notices: Array.from(new Set(notices)),
    exclusionViolations: [],
  };
}

export function validateSingleReplacementResponse(
  raw: RawAiReplaceMealResponse,
  context: {
    preferences: UserPreferences;
    existingCustomIngredients: CanonicalIngredient[];
    expectedMealSlot: MealSlot;
    retrievedDocs: RetrievedSourceChunk[];
    idPrefix?: string;
  },
):
  | { ok: true; recipe: DemoRecipe; newCustomIngredients: CanonicalIngredient[] }
  | ValidationFailureResult {
  const errors: string[] = [];
  const exclusionViolations: string[] = [];

  if (!raw || typeof raw !== 'object' || !raw.recipe) {
    return {
      ok: false,
      errors: ['AI replacement response did not contain a valid recipe object.'],
      exclusionViolations: [],
    };
  }

  const newCustomIngredients: CanonicalIngredient[] = [];
  const tempPool = [...context.existingCustomIngredients];
  const ingLookup = buildIngredientLookup(tempPool);

  for (const item of raw.newCustomIngredients ?? []) {
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const unit = item.canonicalUnit as CanonicalUnit;
    const category = typeof item.category === 'string' && item.category.trim() ? item.category.trim() : 'Pantry & Other';
    if (!id || !name || !VALID_CANONICAL_UNITS.has(unit)) {
      errors.push(`Invalid newCustomIngredient "${id || name}".`);
      continue;
    }
    const excludedHit = [
      ...context.preferences.allergiesExcluded,
      ...context.preferences.dislikes,
    ].find((term) => ingredientMatchesExclusionTerm(term, id, name));
    if (excludedHit) {
      const msg = `New custom ingredient "${name}" matches excluded item "${excludedHit}".`;
      exclusionViolations.push(msg);
      errors.push(msg);
      continue;
    }
    if (!ingLookup.has(id)) {
      const created: CanonicalIngredient = { id, name, canonicalUnit: unit, category };
      newCustomIngredients.push(created);
      tempPool.push(created);
      ingLookup.set(id, created);
    }
  }

  const retrievedMap = new Map(context.retrievedDocs.map((d) => [d.docId, d]));
  const corpusMap = new Map(RAG_CORPUS_DOCUMENTS.map((d) => [d.docId, d]));

  const res = validateAndBuildSingleRecipe(
    raw.recipe,
    context.preferences,
    ingLookup,
    retrievedMap,
    corpusMap,
    { expectedMealSlot: context.expectedMealSlot, idPrefix: context.idPrefix },
  );

  if (!res.ok) {
    return {
      ok: false,
      errors: Array.from(new Set([...errors, ...res.errors])),
      exclusionViolations: Array.from(new Set([...exclusionViolations, ...res.exclusions])),
    };
  }

  if (errors.length > 0) {
    return { ok: false, errors, exclusionViolations };
  }

  return {
    ok: true,
    recipe: res.recipe,
    newCustomIngredients,
  };
}
