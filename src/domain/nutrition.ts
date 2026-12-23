import foodData from '../data/nutritionFoods.json';
import type { DemoRecipe } from './types';

export const NUTRITION_SOURCE = foodData.source;
export const USDA_NUTRITION_SOURCE = foodData.additionalSources.usda;
export function getNutritionFoodSource(food: NutritionFood) { return food.sourceId === 'usda' ? USDA_NUTRITION_SOURCE : NUTRITION_SOURCE; }
export const NUTRIENT_KEYS = ['calories', 'proteinG', 'carbsG', 'fatG', 'fiberG', 'sodiumMg'] as const;
export type NutrientKey = typeof NUTRIENT_KEYS[number];
export type NutrientValues = Record<NutrientKey, number | null>;
export interface NutritionFood {
  sourceId: 'mext' | 'usda'; foodCode: string; foodName: string; originalFoodName: string;
  inputUnit: string; gramsPerUnit: number; assumptionNote: string;
  per100g: NutrientValues;
}
export const NUTRITION_FOODS = foodData.foods as Record<string, NutritionFood>;
export interface IngredientNutrition {
  ingredientId: string; quantity: number; unit: string; grams: number | null;
  food: NutritionFood | null; values: NutrientValues; issue: string | null;
}
export interface RecipeNutritionEstimate {
  perServing: NutrientValues;
  knownSubtotalPerServing: NutrientValues;
  ingredients: IngredientNutrition[];
  matchedCount: number; totalCount: number;
  status: 'estimated' | 'partial' | 'unavailable';
}
const empty = (): NutrientValues => Object.fromEntries(NUTRIENT_KEYS.map(k => [k, null])) as NutrientValues;

/** Numeric source values only. No AI-generated nutrition, silent name matching or assumed zeroes. */
export function estimateRecipeNutrition(recipe: DemoRecipe): RecipeNutritionEstimate {
  const validServings = Number.isFinite(recipe.baseServings) && recipe.baseServings > 0;
  const ingredients = recipe.ingredients.map(ingredient => {
    const food = NUTRITION_FOODS[ingredient.ingredientId] ?? null;
    let grams: number | null = null;
    let issue: string | null = null;
    if (!food) issue = 'No checked food-composition match. Not included in the estimate.';
    else if (!Number.isFinite(ingredient.quantity) || ingredient.quantity < 0) issue = 'Invalid quantity.';
    else if (food.inputUnit === 'g' && (ingredient.unit === 'g' || ingredient.unit === 'kg')) grams = ingredient.quantity * (ingredient.unit === 'kg' ? 1000 : 1);
    else if (food.inputUnit === 'ml' && (ingredient.unit === 'ml' || ingredient.unit === 'l')) grams = ingredient.quantity * (ingredient.unit === 'l' ? 1000 : 1) * food.gramsPerUnit;
    else if (food.inputUnit === 'count' && ingredient.unit === 'count') grams = ingredient.quantity * food.gramsPerUnit;
    else issue = 'No checked conversion for this quantity unit.';
    const values = empty();
    if (food && grams !== null && validServings) {
      for (const key of NUTRIENT_KEYS) {
        const n = food.per100g[key];
        values[key] = n === null ? null : n * grams / 100;
      }
    }
    return { ...ingredient, food, grams, values, issue };
  });
  const perServing = empty();
  const knownSubtotalPerServing = empty();
  for (const key of NUTRIENT_KEYS) {
    const known = ingredients.filter(i => i.values[key] !== null);
    const sum = known.reduce((total, i) => total + i.values[key]!, 0);
    if (validServings && known.length > 0) knownSubtotalPerServing[key] = sum / recipe.baseServings;
    if (validServings && ingredients.length > 0 && known.length === ingredients.length) perServing[key] = sum / recipe.baseServings;
  }
  const matchedCount = ingredients.filter(i => !i.issue && i.grams !== null).length;
  return { perServing, knownSubtotalPerServing, ingredients, matchedCount, totalCount: ingredients.length,
    status: !validServings || matchedCount === 0 ? 'unavailable' : matchedCount === ingredients.length && perServing.calories !== null ? 'estimated' : 'partial' };
}

export function formatNutrient(value: number | null, key: NutrientKey): string {
  if (value === null || !Number.isFinite(value)) return 'Unavailable';
  return `${value.toLocaleString('en-US', { maximumFractionDigits: key === 'calories' || key === 'sodiumMg' ? 0 : 1 })}${key === 'calories' ? ' kcal' : key === 'sodiumMg' ? ' mg' : ' g'}`;
}
