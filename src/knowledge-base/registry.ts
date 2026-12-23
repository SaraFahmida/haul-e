import { SAMPLE_RECIPES } from '../domain/catalogue';
import type { CanonicalIngredient } from '../domain/types';
import type {
  KnowledgeBaseValidationResult,
  VerifiedRecipe,
} from './types';
import { validateVerifiedKnowledgeBase } from './validator';

/** Source-checked records, with explicit adaptations and review status. */
export { SOURCE_CHECKED_RECIPES } from './sourceRecipes.ts';
import { SOURCE_CHECKED_RECIPES } from './sourceRecipes.ts';
// Compatibility name retained for existing consumers; reviewStatus is authoritative.
export const VERIFIED_RECIPE_KNOWLEDGE_BASE: VerifiedRecipe[] = SOURCE_CHECKED_RECIPES;

export function getVerifiedRecipes(): VerifiedRecipe[] {
  return [...VERIFIED_RECIPE_KNOWLEDGE_BASE];
}

export function buildVerifiedRecipeLookup(
  recipes: VerifiedRecipe[] = VERIFIED_RECIPE_KNOWLEDGE_BASE,
  customIngredients: CanonicalIngredient[] = [],
): {
  lookup: Map<string, VerifiedRecipe>;
  validation: KnowledgeBaseValidationResult;
} {
  const validation = validateVerifiedKnowledgeBase(recipes, { customIngredients });
  const invalidIndices = new Set(validation.issues.map((issue) => issue.recipeIndex));
  const lookup = new Map<string, VerifiedRecipe>();

  recipes.forEach((recipe, index) => {
    if (!invalidIndices.has(index) && !lookup.has(recipe.id)) {
      lookup.set(recipe.id, recipe);
    }
  });

  return { lookup, validation };
}

export interface RecipeKnowledgeBaseStatus {
  sampleCatalogueCount: number;
  verifiedKnowledgeBaseCount: number;
  validation: KnowledgeBaseValidationResult;
}

export function getRecipeKnowledgeBaseStatus(
  customIngredients: CanonicalIngredient[] = [],
): RecipeKnowledgeBaseStatus {
  return {
    sampleCatalogueCount: SAMPLE_RECIPES.length,
    verifiedKnowledgeBaseCount: VERIFIED_RECIPE_KNOWLEDGE_BASE.length,
    validation: validateVerifiedKnowledgeBase(VERIFIED_RECIPE_KNOWLEDGE_BASE, {
      customIngredients,
    }),
  };
}
