import React, {useMemo, useState} from 'react';
import {ArrowRight, Leaf, Info} from 'lucide-react';
import {buildRecipeLookup} from '../domain/catalogue';
import {estimateRecipeNutrition, formatNutrient, NUTRIENT_KEYS, NUTRITION_SOURCE, USDA_NUTRITION_SOURCE} from '../domain/nutrition';
import type {HaulEState} from '../domain/types';
import {NUTRIENT_LABELS, RecipeNutrition} from './RecipeNutrition';

export function NutritionView({state, onGoToPlan}: {state: HaulEState; onGoToPlan: () => void}) {
  const [filter, setFilter] = useState<'all'|'remaining'|'cooked'>('all');
  const recipes = useMemo(() => buildRecipeLookup(state.generatedRecipes), [state.generatedRecipes]);
  const entries = state.plannedEvents.filter(e => filter === 'all' || (filter === 'cooked' ? e.status === 'cooked' : e.status !== 'cooked')).map(event => {
    const recipe = recipes.get(event.recipeId);
    return {event, recipe, estimate: recipe ? estimateRecipeNutrition(recipe) : null, servings: event.status === 'cooked' ? event.actualServingsProduced ?? event.plannedServings : event.plannedServings};
  });
  const complete = entries.filter(e => e.estimate?.status === 'estimated');
  const totalServings = entries.reduce((a,e) => a+e.servings,0);
  return <div className="space-y-6">
    <header className="flex flex-wrap justify-between items-start gap-4"><div><p className="eyebrow">Know your meals</p><h1 className="font-display text-3xl font-semibold">Nutrition</h1><p className="text-sm text-[#55645A] mt-2 max-w-xl">Calories and macros from your meal plan, with ingredient sources you can inspect.</p></div><button className="secondary-action" onClick={onGoToPlan}>Weekly Plan <ArrowRight size={16}/></button></header>
    <div className="flex flex-wrap gap-2" aria-label="Nutrition meal filter">{([['all','Whole plan'],['remaining','Still to cook'],['cooked','Prepared meals']] as const).map(([id,label]) => <button className={`rounded-full px-4 py-2 text-sm font-semibold ${filter === id ? 'bg-[#1E4431] text-white' : 'border border-[#E2DBD0] bg-white'}`} aria-pressed={filter===id} key={id} onClick={()=>setFilter(id)}>{label}</button>)}</div>
    {entries.length === 0 ? <div className="rounded-3xl border border-[#E2DBD0] bg-white px-6 py-12 text-center"><Leaf className="mx-auto text-[#1E4431] mb-3" size={36}/><h2 className="text-xl font-semibold">{filter === 'cooked' ? 'No meals prepared yet' : 'Your meals will appear here'}</h2><p className="text-sm text-[#55645A] mt-2 mb-5">{filter === 'cooked' ? 'Confirm cooking a meal to see its recipe estimate here.' : 'Add a meal in Weekly Plan to see its nutrition and sources.'}</p><button className="primary-action" onClick={onGoToPlan}>Open Weekly Plan <ArrowRight size={16}/></button></div> : <>
      <section className="rounded-3xl bg-[#1E4431] p-6 text-white space-y-4"><div><p className="text-xs uppercase tracking-widest text-[#C4DCC7]">Estimated recipe totals · all household portions</p><h2 className="text-xl font-semibold mt-1">{entries.length} meals · {totalServings} portions</h2><p className="text-xs text-[#D4E4D5] mt-1">{complete.length}/{entries.length} meals have every listed ingredient matched. Incomplete and missing recipes are excluded from totals below.</p></div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">{NUTRIENT_KEYS.map(key => {
        const covered = complete.filter(e=>e.estimate!.perServing[key]!==null);
        const total = covered.length ? covered.reduce((s,e)=>s+e.estimate!.perServing[key]!*e.servings,0) : null;
        return <div key={key} className="rounded-2xl bg-white/10 p-4"><p className="text-xs text-[#D4E4D5]">{NUTRIENT_LABELS[key]}</p><p className="text-xl font-semibold tabular-nums mt-1">{formatNutrient(total,key)}</p><p className="text-[10px] mt-1 text-[#D4E4D5]">{covered.length}/{entries.length} meals included</p></div>;
      })}</div></section>
      <div className="flex gap-2 rounded-2xl border border-[#E2DBD0] bg-white p-4 text-xs text-[#55645A]"><Info size={17} className="shrink-0"/><p>Recipe estimates, not a food diary or full-day diet assessment. Prepared meals use the recipe proportions and recorded portions produced; manual ingredient changes and leftover consumption are not reflected. Meals outside this plan are not included.</p></div>
      <div className="grid gap-4 xl:grid-cols-2">{entries.map(({event,recipe,estimate,servings})=><article className="rounded-3xl border border-[#E2DBD0] bg-white p-5 space-y-4" key={event.id}><div><p className="text-xs text-[#55645A]">{event.dayLabel} · {event.mealSlot} · {servings} portions · {event.status === 'cooked' ? 'Prepared' : 'Planned'}</p><h2 className="font-display font-semibold text-lg mt-1">{recipe?.title ?? 'Recipe unavailable'}</h2></div>{recipe ? <RecipeNutrition recipe={recipe} customIngredients={state.customIngredients}/> : <p className="text-sm">No nutrition calculated because this recipe could not be found.</p>}</article>)}</div>
    </>}
    <footer className="rounded-2xl bg-[#EDF2E8] p-5 text-xs text-[#55645A] space-y-2"><h2 className="font-semibold text-[#1A2820]">Where do the numbers come from?</h2><p><a className="underline font-semibold" href={NUTRITION_SOURCE.url} target="_blank" rel="noreferrer">Japan’s MEXT food-composition tables, Supplement 2023</a> (corrected March 2026). Mustard oil uses <a className="underline" href={USDA_NUTRITION_SOURCE.url} target="_blank" rel="noreferrer">USDA SR Legacy (2018), NDB 04583</a>. Nutrient values are per 100 g edible food, multiplied by ingredient weight and divided by recipe servings.</p><p>Food varieties, brands, cooking losses and portion sizes vary. Household weights and liquid densities are explicit app assumptions. No match means unavailable, not zero. The calculations run on your device and use no Gemini tokens.</p><p><a className="underline" href={NUTRITION_SOURCE.usageUrl} target="_blank" rel="noreferrer">Source reuse policy</a> · Checked {NUTRITION_SOURCE.accessedAt} · Values selected and processed by Haul-E; not endorsed by MEXT.</p></footer>
  </div>;
}
