import { buildIngredientLookup, SAMPLE_RECIPES } from '../domain/catalogue';
import type {
  CanonicalIngredient,
  CuisineOption,
  MealSlot,
  SpiceLevel,
} from '../domain/types';
import {
  convertToCanonical,
  isValidNonNegativeNumber,
  isValidPositiveNumber,
  roundQuantity,
} from '../domain/units';
import type {
  KnowledgeBaseValidationErrorCode,
  KnowledgeBaseValidationIssue,
  KnowledgeBaseValidationResult,
  NormalizedNutritionSummary,
  VerifiedNutritionInfo,
  VerifiedRecipe,
} from './types';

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

const VALID_MEAL_CATEGORIES = new Set<MealSlot>([
  'Breakfast',
  'Lunch',
  'Dinner',
  'Snacks',
]);

const VALID_SPICE_LEVELS = new Set<SpiceLevel | 'Unknown'>([
  'Mild',
  'Medium',
  'Hot',
  'Extra Hot',
  'Unknown',
]);

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidIsoCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [yStr, mStr, dStr] = value.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) {
    return false;
  }
  if (m < 1 || m > 12 || d < 1 || d > 31) {
    return false;
  }
  const probe = new Date(Date.UTC(y, m - 1, d));
  return (
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() === m - 1 &&
    probe.getUTCDate() === d
  );
}

function isValidHttpUrl(value: unknown): value is string {
  if (!isNonEmptyString(value)) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export interface ValidateKnowledgeBaseOptions {
  ingredientsLookup?: Map<string, CanonicalIngredient>;
  customIngredients?: CanonicalIngredient[];
  sampleRecipeIds?: Set<string>;
}

export function createUnknownNutrition(notes?: string): VerifiedNutritionInfo {
  return {
    status: 'unknown',
    servingBasis: null,
    sourceAttribution: null,
    calories: null,
    proteinG: null,
    carbsG: null,
    fatG: null,
    fiberG: null,
    sodiumMg: null,
    ...(notes ? { notes } : {}),
  };
}

export function formatVerifiedNutritionValue(
  value: number | null | undefined,
  unit: string,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Unknown';
  }
  return `${roundQuantity(value)} ${unit}`.trim();
}

export function summarizeVerifiedNutrition(
  recipes: VerifiedRecipe[],
): NormalizedNutritionSummary {
  let knownCount = 0;
  let partialCount = 0;
  let unknownCount = 0;

  let calSum: number | null = recipes.length > 0 ? 0 : null;
  let proSum: number | null = recipes.length > 0 ? 0 : null;
  let carbSum: number | null = recipes.length > 0 ? 0 : null;
  let fatSum: number | null = recipes.length > 0 ? 0 : null;

  for (const recipe of recipes) {
    const nut = recipe.nutrition;
    if (!nut || nut.status === 'unknown') {
      unknownCount += 1;
      calSum = null;
      proSum = null;
      carbSum = null;
      fatSum = null;
      continue;
    }

    if (nut.status === 'known') {
      knownCount += 1;
    } else {
      partialCount += 1;
    }

    if (nut.calories !== null && Number.isFinite(nut.calories) && calSum !== null) {
      calSum = roundQuantity(calSum + nut.calories);
    } else {
      calSum = null;
    }

    if (nut.proteinG !== null && Number.isFinite(nut.proteinG) && proSum !== null) {
      proSum = roundQuantity(proSum + nut.proteinG);
    } else {
      proSum = null;
    }

    if (nut.carbsG !== null && Number.isFinite(nut.carbsG) && carbSum !== null) {
      carbSum = roundQuantity(carbSum + nut.carbsG);
    } else {
      carbSum = null;
    }

    if (nut.fatG !== null && Number.isFinite(nut.fatG) && fatSum !== null) {
      fatSum = roundQuantity(fatSum + nut.fatG);
    } else {
      fatSum = null;
    }
  }

  let status: NormalizedNutritionSummary['status'] = 'unknown';
  if (recipes.length > 0 && knownCount === recipes.length) {
    status = 'known';
  } else if (knownCount > 0 || partialCount > 0) {
    status = 'partial';
  }

  return {
    status,
    calories: calSum,
    proteinG: proSum,
    carbsG: carbSum,
    fatG: fatSum,
    knownRecipeCount: knownCount,
    unknownRecipeCount: unknownCount,
    partialRecipeCount: partialCount,
  };
}

export function validateVerifiedRecipe(
  recipe: VerifiedRecipe,
  recipeIndex: number = 0,
  options: ValidateKnowledgeBaseOptions = {},
): KnowledgeBaseValidationIssue[] {
  const issues: KnowledgeBaseValidationIssue[] = [];
  const ingredientsLookup =
    options.ingredientsLookup ?? buildIngredientLookup(options.customIngredients ?? []);
  const sampleIds = options.sampleRecipeIds ?? new Set(SAMPLE_RECIPES.map((r) => r.id));

  const rawId = typeof recipe?.id === 'string' ? recipe.id : '';
  const trimmedId = rawId.trim();
  const recipeIdForIssue = trimmedId.length > 0 ? trimmedId : null;

  const pushIssue = (
    field: string,
    code: KnowledgeBaseValidationErrorCode,
    message: string,
  ) => {
    issues.push({
      recipeIndex,
      recipeId: recipeIdForIssue,
      field,
      code,
      severity: 'error',
      message,
    });
  };

  // 1. Unique ID, format, and sample-catalogue separation
  if (!isNonEmptyString(recipe?.id)) {
    pushIssue('id', 'MISSING_RECIPE_ID', 'Recipe ID is required and cannot be empty.');
  } else {
    if (/\s/.test(recipe.id)) {
      pushIssue(
        'id',
        'INVALID_RECIPE_ID_FORMAT',
        `Recipe ID "${recipe.id}" must not contain whitespace.`,
      );
    }
    if (sampleIds.has(trimmedId)) {
      pushIssue(
        'id',
        'SAMPLE_CATALOGUE_ID_COLLISION',
        `Recipe ID "${trimmedId}" collides with an unverified sample recipe ID. Verified recipes must remain separate from sample recipes.`,
      );
    }
  }

  if (!['verified_source_grounded', 'source_checked'].includes(recipe?.knowledgeBaseType)) {
    pushIssue(
      'knowledgeBaseType',
      'INVALID_KNOWLEDGE_BASE_TYPE',
      'Verified recipe must set knowledgeBaseType to "verified_source_grounded".',
    );
  }

  if (!isNonEmptyString(recipe?.title)) {
    pushIssue('title', 'MISSING_RECIPE_TITLE', 'Recipe title is required.');
  }

  if (!VALID_CUISINES.has(recipe?.cuisine)) {
    pushIssue(
      'cuisine',
      'INVALID_CUISINE',
      `Unsupported cuisine "${String(recipe?.cuisine)}".`,
    );
  }

  if (!VALID_MEAL_CATEGORIES.has(recipe?.mealCategory)) {
    pushIssue(
      'mealCategory',
      'INVALID_MEAL_CATEGORY',
      `Unsupported meal category "${String(recipe?.mealCategory)}".`,
    );
  }

  if (!isValidPositiveNumber(recipe?.servings)) {
    pushIssue(
      'servings',
      'INVALID_SERVINGS',
      'Servings must be a finite number greater than zero.',
    );
  }

  if (!isValidPositiveNumber(recipe?.cookingTimeMinutes)) {
    pushIssue(
      'cookingTimeMinutes',
      'INVALID_COOKING_TIME',
      'Cooking time (minutes) must be a finite number greater than zero.',
    );
  }

  if (
    recipe?.spiceLevel !== undefined &&
    !VALID_SPICE_LEVELS.has(recipe.spiceLevel)
  ) {
    pushIssue(
      'spiceLevel',
      'INVALID_SPICE_LEVEL',
      `Invalid spice level "${String(recipe.spiceLevel)}".`,
    );
  }

  // 2. Canonical ingredients, quantities, and unit compatibility
  if (!Array.isArray(recipe?.ingredients) || recipe.ingredients.length === 0) {
    pushIssue(
      'ingredients',
      'EMPTY_INGREDIENTS',
      'Verified recipe must list at least one canonical ingredient.',
    );
  } else {
    recipe.ingredients.forEach((item, idx) => {
      const prefix = `ingredients[${idx}]`;
      if (!isNonEmptyString(item?.ingredientId)) {
        pushIssue(
          `${prefix}.ingredientId`,
          'MISSING_INGREDIENT_ID',
          `Ingredient at index ${idx} is missing an ingredientId.`,
        );
        return;
      }

      const canonicalIng = ingredientsLookup.get(item.ingredientId.trim());
      if (!canonicalIng) {
        pushIssue(
          `${prefix}.ingredientId`,
          'MISSING_INGREDIENT_REFERENCE',
          `Ingredient ID "${item.ingredientId}" does not exist in the canonical ingredient lookup.`,
        );
      }

      if (!isValidPositiveNumber(item?.quantity)) {
        pushIssue(
          `${prefix}.quantity`,
          'INVALID_INGREDIENT_QUANTITY',
          `Ingredient "${item.ingredientId}" quantity must be a finite number greater than zero.`,
        );
      }

      if (!isNonEmptyString(item?.unit)) {
        pushIssue(
          `${prefix}.unit`,
          'INVALID_INGREDIENT_UNIT',
          `Ingredient "${item.ingredientId}" is missing a unit.`,
        );
      } else if (canonicalIng) {
        const qtyForUnitCheck = isValidPositiveNumber(item?.quantity) ? item.quantity : 1;
        const conv = convertToCanonical(
          qtyForUnitCheck,
          item.unit,
          canonicalIng.canonicalUnit,
        );
        if (!conv.ok) {
          pushIssue(
            `${prefix}.unit`,
            'INVALID_INGREDIENT_UNIT',
            `Ingredient "${item.ingredientId}": ${conv.error}`,
          );
        }
      }
    });
  }

  // 3. Preparation steps
  if (!Array.isArray(recipe?.steps) || recipe.steps.length === 0) {
    pushIssue(
      'steps',
      'EMPTY_STEPS',
      'Verified recipe must include at least one preparation step.',
    );
  } else {
    recipe.steps.forEach((step, idx) => {
      if (!isNonEmptyString(step)) {
        pushIssue(
          `steps[${idx}]`,
          'EMPTY_STEP_TEXT',
          `Preparation step ${idx + 1} cannot be blank.`,
        );
      }
    });
  }

  // 4. Dietary & allergen metadata (including 'unknown')
  const dietary = recipe?.dietaryAndAllergens;
  if (!dietary || typeof dietary !== 'object') {
    pushIssue(
      'dietaryAndAllergens',
      'MISSING_DIETARY_ALLERGEN_METADATA',
      'Dietary and allergen metadata is required (use status "unknown" if unverified).',
    );
  } else {
    if (dietary.dietaryStatus !== 'known' && dietary.dietaryStatus !== 'unknown') {
      pushIssue(
        'dietaryAndAllergens.dietaryStatus',
        'INVALID_DIETARY_STATUS',
        'dietaryStatus must be "known" or "unknown".',
      );
    }
    if (dietary.allergenStatus !== 'known' && dietary.allergenStatus !== 'unknown') {
      pushIssue(
        'dietaryAndAllergens.allergenStatus',
        'INVALID_ALLERGEN_STATUS',
        'allergenStatus must be "known" or "unknown".',
      );
    }

    const confirmedTags = Array.isArray(dietary.confirmedDietaryTags)
      ? dietary.confirmedDietaryTags
      : [];
    const excludedTags = Array.isArray(dietary.excludedDietaryTags)
      ? dietary.excludedDietaryTags
      : [];

    if (
      dietary.dietaryStatus === 'unknown' &&
      (confirmedTags.length > 0 || excludedTags.length > 0)
    ) {
      pushIssue(
        'dietaryAndAllergens',
        'CONTRADICTORY_DIETARY_METADATA',
        'dietaryStatus is "unknown" so confirmedDietaryTags and excludedDietaryTags must be empty.',
      );
    }

    for (const tag of [...confirmedTags, ...excludedTags]) {
      if (!isNonEmptyString(tag)) {
        pushIssue(
          'dietaryAndAllergens.confirmedDietaryTags',
          'INVALID_DIETARY_TAG',
          'Dietary tags cannot contain blank strings.',
        );
        break;
      }
    }

    const containsAllergens = Array.isArray(dietary.containsAllergens)
      ? dietary.containsAllergens
      : [];
    const freeFromAllergens = Array.isArray(dietary.freeFromAllergens)
      ? dietary.freeFromAllergens
      : [];

    if (
      dietary.allergenStatus === 'unknown' &&
      (containsAllergens.length > 0 || freeFromAllergens.length > 0)
    ) {
      pushIssue(
        'dietaryAndAllergens',
        'CONTRADICTORY_ALLERGEN_METADATA',
        'allergenStatus is "unknown" so containsAllergens and freeFromAllergens must be empty.',
      );
    }

    for (const allergen of [...containsAllergens, ...freeFromAllergens]) {
      if (!isNonEmptyString(allergen)) {
        pushIssue(
          'dietaryAndAllergens.containsAllergens',
          'INVALID_ALLERGEN_TAG',
          'Allergen entries cannot contain blank strings.',
        );
        break;
      }
    }

    const containsLower = new Set(containsAllergens.map((a) => a.trim().toLowerCase()));
    const freeLower = freeFromAllergens.map((a) => a.trim().toLowerCase());
    if (freeLower.some((a) => containsLower.has(a))) {
      pushIssue(
        'dietaryAndAllergens',
        'CONTRADICTORY_ALLERGEN_METADATA',
        'An allergen cannot appear in both containsAllergens and freeFromAllergens.',
      );
    }
  }

  // 5. Optional nutrition values: strict unknown != zero & source/serving basis check
  const nut = recipe?.nutrition;
  if (nut !== undefined && nut !== null) {
    if (nut.status !== 'known' && nut.status !== 'partial' && nut.status !== 'unknown') {
      pushIssue(
        'nutrition.status',
        'INVALID_NUTRITION_STATUS',
        'Nutrition status must be "known", "partial", or "unknown".',
      );
    } else if (nut.status === 'unknown') {
      const numericFields: Array<[keyof VerifiedNutritionInfo, unknown]> = [
        ['calories', nut.calories],
        ['proteinG', nut.proteinG],
        ['carbsG', nut.carbsG],
        ['fatG', nut.fatG],
        ['fiberG', nut.fiberG],
        ['sodiumMg', nut.sodiumMg],
      ];
      for (const [fieldName, fieldVal] of numericFields) {
        if (fieldVal !== null && fieldVal !== undefined) {
          pushIssue(
            `nutrition.${fieldName}`,
            'UNKNOWN_NUTRITION_MUST_NOT_CONTAIN_NUMBERS',
            `Unknown nutrition field "${fieldName}" must be null (got ${String(fieldVal)}); unknown nutrition must remain unknown, never zero.`,
          );
        }
      }
    } else {
      // 'known' or 'partial'
      if (!isNonEmptyString(nut.servingBasis)) {
        pushIssue(
          'nutrition.servingBasis',
          'MISSING_NUTRITION_SERVING_BASIS',
          'Serving basis (e.g. "per 1 serving") is required when nutrition values are provided.',
        );
      }
      if (!isNonEmptyString(nut.sourceAttribution)) {
        pushIssue(
          'nutrition.sourceAttribution',
          'MISSING_NUTRITION_SOURCE',
          'Nutrition source attribution is required when nutrition values are provided.',
        );
      }

      const nutrientPairs: Array<[string, number | null | undefined]> = [
        ['calories', nut.calories],
        ['proteinG', nut.proteinG],
        ['carbsG', nut.carbsG],
        ['fatG', nut.fatG],
        ['fiberG', nut.fiberG],
        ['sodiumMg', nut.sodiumMg],
      ];

      for (const [key, val] of nutrientPairs) {
        if (val !== null && val !== undefined && !isValidNonNegativeNumber(val)) {
          pushIssue(
            `nutrition.${key}`,
            'INVALID_NUTRITION_VALUE',
            `Nutrition field "${key}" must be null or a finite non-negative number.`,
          );
        }
      }

      if (nut.status === 'known') {
        const coreFields: Array<[string, number | null | undefined]> = [
          ['calories', nut.calories],
          ['proteinG', nut.proteinG],
          ['carbsG', nut.carbsG],
          ['fatG', nut.fatG],
        ];
        const missingCore = coreFields
          .filter(([, val]) => val === null || val === undefined)
          .map(([k]) => k);
        if (missingCore.length > 0) {
          pushIssue(
            'nutrition',
            'INCOMPLETE_KNOWN_NUTRITION',
            `Nutrition status is "known", but ${missingCore.join(', ')} is null. Use status "partial" or "unknown" instead of substituting zero.`,
          );
        } else if (
          nut.calories === 0 &&
          nut.proteinG === 0 &&
          nut.carbsG === 0 &&
          nut.fatG === 0
        ) {
          pushIssue(
            'nutrition',
            'SUSPICIOUS_ALL_ZERO_NUTRITION',
            'All core nutrition values are 0; if nutrition is unavailable, set status to "unknown" with null fields rather than 0.',
          );
        }
      } else {
        // status === 'partial'
        const hasAnyNumeric = nutrientPairs.some(
          ([, val]) => typeof val === 'number' && Number.isFinite(val),
        );
        if (!hasAnyNumeric) {
          pushIssue(
            'nutrition',
            'EMPTY_PARTIAL_NUTRITION',
            'Partial nutrition status requires at least one known numeric nutrient value; otherwise mark status "unknown".',
          );
        }
      }

      if (
        nut.calories === 0 &&
        ((typeof nut.proteinG === 'number' && nut.proteinG > 0) ||
          (typeof nut.carbsG === 'number' && nut.carbsG > 0) ||
          (typeof nut.fatG === 'number' && nut.fatG > 0))
      ) {
        pushIssue(
          'nutrition.calories',
          'INCONSISTENT_ZERO_CALORIES',
          'Calories cannot be 0 when protein, carbs, or fat is greater than zero (use null if calories are unknown).',
        );
      }
    }
  }

  // 6. Source attribution
  const src = recipe?.source;
  if (!src || typeof src !== 'object') {
    pushIssue(
      'source',
      'MISSING_SOURCE_ATTRIBUTION',
      'Source attribution metadata is required for every verified recipe.',
    );
  } else {
    if (!isNonEmptyString(src.title)) {
      pushIssue('source.title', 'MISSING_SOURCE_TITLE', 'Source title is required.');
    }
    if (!isNonEmptyString(src.publisher)) {
      pushIssue(
        'source.publisher',
        'MISSING_SOURCE_PUBLISHER',
        'Source publisher is required.',
      );
    }
    if (!isValidHttpUrl(src.url)) {
      pushIssue(
        'source.url',
        'INVALID_SOURCE_URL',
        'Source URL must be a valid http:// or https:// URL.',
      );
    }
    if (!isValidIsoCalendarDate(src.accessedAt)) {
      pushIssue(
        'source.accessedAt',
        'INVALID_ACCESS_DATE',
        'Source access date must be a valid calendar date in YYYY-MM-DD format.',
      );
    }
    if (!isNonEmptyString(src.reuseLicenseNotes)) {
      pushIssue(
        'source.reuseLicenseNotes',
        'MISSING_REUSE_LICENSE_NOTES',
        'Source reuse/license notes are required.',
      );
    }
  }

  // 7. Clear distinction between sourced facts and project adaptations
  const prov = recipe?.provenance;
  if (!prov || typeof prov !== 'object') {
    pushIssue(
      'provenance',
      'MISSING_PROVENANCE',
      'Provenance block distinguishing sourced facts from project adaptations is required.',
    );
  } else {
    if (
      !Array.isArray(prov.sourcedFacts) ||
      prov.sourcedFacts.length === 0 ||
      prov.sourcedFacts.some((f) => !isNonEmptyString(f))
    ) {
      pushIssue(
        'provenance.sourcedFacts',
        'MISSING_SOURCED_FACTS',
        'At least one non-empty sourcedFacts statement is required.',
      );
    }

    if (
      prov.adaptationStatus !== 'unmodified_from_source' &&
      prov.adaptationStatus !== 'adapted_for_haul_e'
    ) {
      pushIssue(
        'provenance.adaptationStatus',
        'INVALID_ADAPTATION_STATUS',
        'adaptationStatus must be "unmodified_from_source" or "adapted_for_haul_e".',
      );
    } else {
      const adaptations = Array.isArray(prov.projectAdaptations)
        ? prov.projectAdaptations
        : [];
      if (
        prov.adaptationStatus === 'adapted_for_haul_e' &&
        (adaptations.length === 0 || adaptations.some((a) => !isNonEmptyString(a)))
      ) {
        pushIssue(
          'provenance.projectAdaptations',
          'MISSING_PROJECT_ADAPTATIONS',
          'Documented projectAdaptations are required when adaptationStatus is "adapted_for_haul_e".',
        );
      }
      if (prov.adaptationStatus === 'unmodified_from_source' && adaptations.length > 0) {
        pushIssue(
          'provenance.projectAdaptations',
          'CONTRADICTORY_ADAPTATION_STATUS',
          'adaptationStatus is "unmodified_from_source", so projectAdaptations must be empty.',
        );
      }
    }

    if (!isValidIsoCalendarDate(prov.verifiedAt)) {
      pushIssue(
        'provenance.verifiedAt',
        'INVALID_VERIFIED_DATE',
        'provenance.verifiedAt must be a valid calendar date in YYYY-MM-DD format.',
      );
    }
  }

  return issues;
}

export function validateVerifiedKnowledgeBase(
  recipes: VerifiedRecipe[],
  options: ValidateKnowledgeBaseOptions = {},
): KnowledgeBaseValidationResult {
  const ingredientsLookup =
    options.ingredientsLookup ?? buildIngredientLookup(options.customIngredients ?? []);
  const sampleRecipeIds =
    options.sampleRecipeIds ?? new Set(SAMPLE_RECIPES.map((r) => r.id));

  const issues: KnowledgeBaseValidationIssue[] = [];
  const seenIds = new Map<string, number>();

  recipes.forEach((recipe, idx) => {
    const recipeIssues = validateVerifiedRecipe(recipe, idx, {
      ingredientsLookup,
      sampleRecipeIds,
    });
    issues.push(...recipeIssues);

    const normalizedId = typeof recipe?.id === 'string' ? recipe.id.trim() : '';
    if (normalizedId.length > 0) {
      const firstIndex = seenIds.get(normalizedId);
      if (firstIndex !== undefined) {
        issues.push({
          recipeIndex: idx,
          recipeId: normalizedId,
          field: 'id',
          code: 'DUPLICATE_RECIPE_ID',
          severity: 'error',
          message: `Duplicate verified recipe ID "${normalizedId}" (first seen at index ${firstIndex}).`,
        });
      } else {
        seenIds.set(normalizedId, idx);
      }
    }
  });

  return {
    valid: issues.length === 0,
    recipeCount: recipes.length,
    issues,
  };
}
