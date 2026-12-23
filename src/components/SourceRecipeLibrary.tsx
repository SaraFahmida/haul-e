import React, { useState } from 'react';
import { SOURCE_CHECKED_RECIPES } from '../knowledge-base/sourceRecipes';

export function SourceRecipeLibrary({ onPlanRecipe }: {
  onPlanRecipe?: (id: string) => { ok: boolean; error?: string };
}) {
  const [message, setMessage] = useState('');
  return <section className="rounded-2xl border border-[#E2DBD0] bg-white p-5 space-y-4" aria-label="Source recipe library">
    <h3 className="font-display text-xl font-semibold text-[#1E4431]">Source-checked recipes ({SOURCE_CHECKED_RECIPES.length})</h3>
    <p className="text-sm text-[#55645A]">Browse recipes with ingredients, steps and original sources. Add one to an empty plan slot without an AI request.</p>
    {message && <p role="status" className="text-sm text-[#1E4431]">{message}</p>}
    <div className="grid gap-4 md:grid-cols-3">{SOURCE_CHECKED_RECIPES.map(recipe => <article key={recipe.id} className="rounded-xl border border-[#E2DBD0] bg-[#FAF7F2] p-4 space-y-3">
      <h4 className="font-semibold text-[#1A2820]">{recipe.title}</h4>
      <p className="text-xs text-[#55645A]">{recipe.mealCategory} · {recipe.servings} servings · {recipe.cookingTimeMinutes} min</p>
      <a className="text-sm underline text-[#1E4431]" href={recipe.source.url} target="_blank" rel="noopener noreferrer">Original recipe source</a>
      <details><summary className="cursor-pointer text-sm font-medium">Ingredients and steps</summary>
        <ul className="list-disc pl-5 text-sm mt-3">{recipe.ingredients.map((i,j) => <li key={j}>{i.sourceOriginalText} → {i.quantity} {i.unit}</li>)}</ul>
        <ol className="list-decimal pl-5 text-sm mt-3 space-y-2">{recipe.steps.map((s,j) => <li key={j}>{s}</li>)}</ol>
        <p className="text-xs mt-3 text-[#55645A]">Source checked {recipe.source.accessedAt}. Nutrition and allergy suitability are not certified.</p>
        <details className="text-xs mt-2"><summary>Adaptations and review</summary><ul className="list-disc pl-4">{recipe.provenance.projectAdaptations.map((s,j)=><li key={j}>{s}</li>)}</ul><p>AI-assisted source comparison; independent human sign-off pending.</p></details>
      </details>
      {onPlanRecipe && <button type="button" className="rounded-lg bg-[#1E4431] px-3 py-2 text-sm text-white" onClick={() => {const result=onPlanRecipe(recipe.id);setMessage(result.ok ? `${recipe.title} added to an empty plan slot.` : result.error ?? 'Could not add recipe.');}}>Add {recipe.title} to plan</button>}
    </article>)}</div>
    <p className="text-xs text-[#55645A]">Contains public sector information licensed under the <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/" className="underline" target="_blank" rel="noopener noreferrer">Open Government Licence v3.0</a>. Haul-E adaptations; no publisher endorsement.</p>
  </section>;
}
