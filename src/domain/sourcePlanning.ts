import { buildRecipeLookup, findRecipeRestrictionViolations } from './catalogue.ts';
import { SOURCE_PLANNABLE_RECIPES } from '../knowledge-base/sourceRecipes.ts';
import type { HaulEState } from './types.ts';

export function planSourceRecipe(state: HaulEState, recipeId: string, eventId: string):
  { ok: true; state: HaulEState } | { ok: false; error: string } {
  const recipe = SOURCE_PLANNABLE_RECIPES.find(r => r.id === recipeId);
  if (!recipe || !buildRecipeLookup().has(recipeId)) return { ok: false, error: 'Source recipe not found.' };
  if (!state.preferences.saved) return { ok: false, error: 'Save your preferences first.' };
  if (!state.preferences.mealCoverage.includes(recipe.mealSlot)) return { ok: false, error: `Enable ${recipe.mealSlot} in Preferences first.` };
  if (recipe.prepMinutes > state.preferences.maxCookingMinutes) return {ok:false,error:'This recipe exceeds your saved cooking-time limit.'};
  const spice = ['Mild','Medium','Hot','Extra Hot'];
  if (spice.indexOf(recipe.spiceLevel) > spice.indexOf(state.preferences.spiceLevel)) return {ok:false,error:'This recipe exceeds your saved spice preference. Review Preferences first.'};
  const problems = findRecipeRestrictionViolations(recipe, state.preferences);
  if (problems.length) return { ok: false, error: problems[0] };
  let day = 1;
  while (day <= state.preferences.plannedDays && state.plannedEvents.some(e => e.dayIndex === day && e.mealSlot === recipe.mealSlot)) day++;
  if (day > state.preferences.plannedDays) return { ok: false, error: 'No empty slot is available. Your existing meals have been kept.' };
  if (state.plannedEvents.some(e => e.id === eventId)) return { ok: false, error: 'This selection was already added.' };
  return { ok: true, state: { ...state,
    plannedEvents: [...state.plannedEvents, { id: eventId, dayIndex: day,
      dayLabel: ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][day - 1], mealSlot: recipe.mealSlot,
      recipeId, plannedServings: state.preferences.peopleCount, status: 'planned' }],
    planLoadedAt: new Date().toISOString(),
    planPreferencesSnapshotUpdatedAt: state.preferences.updatedAt,
  } };
}
