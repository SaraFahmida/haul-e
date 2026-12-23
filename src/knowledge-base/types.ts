import type {
  CanonicalUnit,
  CuisineOption,
  MealSlot,
  SpiceLevel,
  SupportedInputUnit,
} from '../domain/types';

export type RecipeKnowledgeBaseKind = 'verified_source_grounded' | 'source_checked';

export type MetadataKnowledgeStatus = 'known' | 'unknown';

export type NutritionKnowledgeStatus = 'known' | 'partial' | 'unknown';

export interface VerifiedRecipeIngredient {
  /** Must reference a canonical ingredient ID in the canonical ingredient lookup */
  ingredientId: string;
  /** Positive finite quantity in `unit` */
  quantity: number;
  /** Input unit compatible with the referenced canonical ingredient's canonicalUnit */
  unit: SupportedInputUnit;
  /** Optional verbatim ingredient line from the original source before canonical mapping */
  sourceOriginalText?: string;
}

export interface VerifiedDietaryAndAllergenMetadata {
  /** Explicit completeness status — never treat omitted metadata as verified safe */
  dietaryStatus: MetadataKnowledgeStatus;
  /** Dietary classifications confirmed by source (empty when dietaryStatus is 'unknown') */
  confirmedDietaryTags: string[];
  /** Dietary classifications explicitly ruled out by source */
  excludedDietaryTags?: string[];
  /** Explicit allergen verification status — 'unknown' when allergens were not verified */
  allergenStatus: MetadataKnowledgeStatus;
  /** Allergens confirmed present (empty when allergenStatus is 'unknown') */
  containsAllergens: string[];
  /** Allergens explicitly confirmed absent by source */
  freeFromAllergens?: string[];
  /** Optional provenance/caution notes on dietary or allergen claims */
  notes?: string;
}

export interface VerifiedNutritionInfo {
  /** 'unknown' keeps all nutrient numbers strictly null — never coerced to 0 */
  status: NutritionKnowledgeStatus;
  /** Required when status is 'known' or 'partial' (e.g. 'per 1 serving', 'per 100 g') */
  servingBasis: string | null;
  /** Required when status is 'known' or 'partial' (e.g. 'USDA FoodData Central FDC #...', 'Publisher nutrition table') */
  sourceAttribution: string | null;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  fiberG?: number | null;
  sodiumMg?: number | null;
  notes?: string;
}

export interface VerifiedRecipeSource {
  title: string;
  publisher: string;
  url: string;
  /** ISO calendar date YYYY-MM-DD when the source was accessed */
  accessedAt: string;
  /** License, attribution terms, or permitted academic/educational reuse notes */
  reuseLicenseNotes: string;
}

export interface VerifiedRecipeProvenance {
  reviewStatus?: 'source_checked' | 'human_verified';
  /** Facts directly supported by the cited source without invention */
  sourcedFacts: string[];
  /** Distinguishes unmodified source records from records adapted to Haul-E's canonical units/servings */
  adaptationStatus: 'unmodified_from_source' | 'adapted_for_haul_e';
  /** Documented adaptations (e.g., metric gram/ml conversions, canonical ingredient normalization) */
  projectAdaptations: string[];
  /** ISO calendar date YYYY-MM-DD when the recorded source check was completed */
  verifiedAt: string;
  verifiedBy?: string;
}

export interface VerifiedRecipe {
  id: string;
  knowledgeBaseType: RecipeKnowledgeBaseKind;
  title: string;
  cuisine: CuisineOption;
  mealCategory: MealSlot;
  servings: number;
  cookingTimeMinutes: number;
  spiceLevel?: SpiceLevel | 'Unknown';
  ingredients: VerifiedRecipeIngredient[];
  steps: string[];
  dietaryAndAllergens: VerifiedDietaryAndAllergenMetadata;
  /** Optional nutrition info; omitted/null or status='unknown' means unknown (never zero) */
  nutrition?: VerifiedNutritionInfo | null;
  source: VerifiedRecipeSource;
  provenance: VerifiedRecipeProvenance;
}

export type ValidationSeverity = 'error';

export type KnowledgeBaseValidationErrorCode =
  | 'MISSING_RECIPE_ID'
  | 'INVALID_RECIPE_ID_FORMAT'
  | 'DUPLICATE_RECIPE_ID'
  | 'SAMPLE_CATALOGUE_ID_COLLISION'
  | 'INVALID_KNOWLEDGE_BASE_TYPE'
  | 'MISSING_RECIPE_TITLE'
  | 'INVALID_CUISINE'
  | 'INVALID_MEAL_CATEGORY'
  | 'INVALID_SERVINGS'
  | 'INVALID_COOKING_TIME'
  | 'INVALID_SPICE_LEVEL'
  | 'EMPTY_INGREDIENTS'
  | 'MISSING_INGREDIENT_ID'
  | 'MISSING_INGREDIENT_REFERENCE'
  | 'INVALID_INGREDIENT_QUANTITY'
  | 'INVALID_INGREDIENT_UNIT'
  | 'EMPTY_STEPS'
  | 'EMPTY_STEP_TEXT'
  | 'MISSING_DIETARY_ALLERGEN_METADATA'
  | 'INVALID_DIETARY_STATUS'
  | 'INVALID_ALLERGEN_STATUS'
  | 'CONTRADICTORY_DIETARY_METADATA'
  | 'CONTRADICTORY_ALLERGEN_METADATA'
  | 'INVALID_DIETARY_TAG'
  | 'INVALID_ALLERGEN_TAG'
  | 'INVALID_NUTRITION_STATUS'
  | 'UNKNOWN_NUTRITION_MUST_NOT_CONTAIN_NUMBERS'
  | 'MISSING_NUTRITION_SERVING_BASIS'
  | 'MISSING_NUTRITION_SOURCE'
  | 'INVALID_NUTRITION_VALUE'
  | 'INCOMPLETE_KNOWN_NUTRITION'
  | 'EMPTY_PARTIAL_NUTRITION'
  | 'SUSPICIOUS_ALL_ZERO_NUTRITION'
  | 'INCONSISTENT_ZERO_CALORIES'
  | 'MISSING_SOURCE_ATTRIBUTION'
  | 'MISSING_SOURCE_TITLE'
  | 'MISSING_SOURCE_PUBLISHER'
  | 'INVALID_SOURCE_URL'
  | 'INVALID_ACCESS_DATE'
  | 'MISSING_REUSE_LICENSE_NOTES'
  | 'MISSING_PROVENANCE'
  | 'MISSING_SOURCED_FACTS'
  | 'INVALID_ADAPTATION_STATUS'
  | 'MISSING_PROJECT_ADAPTATIONS'
  | 'CONTRADICTORY_ADAPTATION_STATUS'
  | 'INVALID_VERIFIED_DATE';

export interface KnowledgeBaseValidationIssue {
  recipeIndex: number;
  recipeId: string | null;
  field: string;
  code: KnowledgeBaseValidationErrorCode;
  severity: ValidationSeverity;
  message: string;
}

export interface KnowledgeBaseValidationResult {
  valid: boolean;
  recipeCount: number;
  issues: KnowledgeBaseValidationIssue[];
}

export interface NormalizedNutritionSummary {
  status: NutritionKnowledgeStatus;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  knownRecipeCount: number;
  unknownRecipeCount: number;
  partialRecipeCount: number;
}

export type CanonicalUnitReference = CanonicalUnit;
