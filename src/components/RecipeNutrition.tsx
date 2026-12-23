import React from 'react';
import { estimateRecipeNutrition, formatNutrient, NUTRIENT_KEYS, NUTRITION_SOURCE, USDA_NUTRITION_SOURCE, getNutritionFoodSource } from '../domain/nutrition';
import { buildIngredientLookup } from '../domain/catalogue';
import type { DemoRecipe, CanonicalIngredient } from '../domain/types';

export const NUTRIENT_LABELS = {calories: 'Energy', proteinG: 'Protein', carbsG: 'Carbohydrate', fatG: 'Fat', fiberG: 'Fibre', sodiumMg: 'Sodium'};
export function RecipeNutrition({recipe, customIngredients = [], compact = false}: {recipe: DemoRecipe; customIngredients?: CanonicalIngredient[]; compact?: boolean}) {
  const estimate = estimateRecipeNutrition(recipe);
  if (compact) return <p className="text-xs text-[#55645A]">{estimate.status === 'estimated' ? `${formatNutrient(estimate.perServing.calories, 'calories')} · Protein ${formatNutrient(estimate.perServing.proteinG, 'proteinG')} / serving` : estimate.status === 'partial' ? `Nutrition incomplete · ${estimate.matchedCount}/${estimate.totalCount} ingredients matched` : 'Nutrition not available yet'} <span className="block text-[10px]">{estimate.status === 'estimated' ? 'MEXT / USDA estimate' : 'View Nutrition for sources and missing ingredients'}</span></p>;
  const lookup = buildIngredientLookup(customIngredients);
  return <section className="rounded-2xl border border-[#E2DBD0] bg-[#FAF7F2] p-4 space-y-3">
    <div><h3 className="font-semibold">Nutrition per serving</h3><p className="text-xs text-[#55645A]">{estimate.status === 'estimated' ? 'Ingredient-based estimate' : estimate.status === 'partial' ? 'Incomplete estimate — known ingredients only' : 'Unavailable'} · {estimate.matchedCount}/{estimate.totalCount} ingredients matched</p></div>
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{NUTRIENT_KEYS.map(key => <div key={key} className="rounded-xl bg-white p-3"><p className="text-[11px] text-[#55645A]">{NUTRIENT_LABELS[key]}</p><p className="font-semibold tabular-nums">{formatNutrient(estimate.perServing[key], key)}</p>{estimate.perServing[key] === null && estimate.knownSubtotalPerServing[key] !== null && <p className="text-[10px]">Known subtotal: {formatNutrient(estimate.knownSubtotalPerServing[key], key)}</p>}</div>)}</div>
    <p className="text-xs text-[#55645A]">Calculated from listed ingredient weights ÷ {recipe.baseServings} servings. These are recipe estimates, not measured intake. Cooking losses, brands and unlisted ingredients can change the result.</p>
    <details className="text-xs"><summary className="cursor-pointer font-semibold text-[#1E4431]">Sources, food matches &amp; assumptions</summary>
      <p className="mt-3"><a className="underline" href={NUTRITION_SOURCE.url} target="_blank" rel="noreferrer">MEXT food-composition tables, Supplement 2023</a> · corrected March 2026 · accessed {NUTRITION_SOURCE.accessedAt}. Values per 100 g edible portion; selected and processed by Haul-E. Mustard oil uses <a className="underline" href={USDA_NUTRITION_SOURCE.url} target="_blank" rel="noreferrer">USDA SR Legacy, NDB 04583</a>.</p>
      <ul className="divide-y divide-[#E2DBD0] mt-2">{estimate.ingredients.map((item, index) => <li className="py-2" key={`${item.ingredientId}-${index}`}><strong>{lookup.get(item.ingredientId)?.name ?? item.ingredientId}</strong> · {item.quantity} {item.unit}
        {item.food && !item.issue ? <><p>{item.food.sourceId === 'usda' ? 'USDA NDB' : 'MEXT'} {item.food.foodCode}: {item.food.foodName} · {item.grams?.toLocaleString('en-US', {maximumFractionDigits: 1})} g edible portion.</p><p className="text-[#55645A]">{item.food.originalFoodName} · <a className="underline" href={getNutritionFoodSource(item.food).url} target="_blank" rel="noreferrer">Open food data source</a></p><p>Per 100 g: {NUTRIENT_KEYS.map(k => `${NUTRIENT_LABELS[k]} ${formatNutrient(item.food!.per100g[k],k)}`).join(' · ')}</p>{item.food.assumptionNote && <p className="text-[#9A3D12]">App assumption: {item.food.assumptionNote}</p>}</> : <p className="text-[#9A3D12]">{item.issue}</p>}</li>)}</ul>
      <p>Parenthesized source numbers are retained estimates. Trace or missing source cells remain unavailable. A matched recipe is still an estimate; food varieties and portion conversions are approximate.</p>
    </details>
  </section>;
}
