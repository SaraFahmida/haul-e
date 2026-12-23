import { RecipeArtwork } from './RecipeArtwork';
import { buildRecipeLookup } from '../domain/catalogue';
import { RecipeNutrition } from './RecipeNutrition';
import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  CalendarDays,
  CheckCircle2,
  ChefHat,
  Clock,
  ShoppingBasket,
  SlidersHorizontal,
  Utensils,
} from 'lucide-react';
import { assessPlannedMealsReadiness } from '../domain/cooking';
import { assessGroceryCompletion } from '../domain/grocery';
import type { HaulEState, PlannedCookingEvent, RecipeIngredient } from '../domain/types';
import { formatQuantity } from '../domain/units';
import { CookConfirmModal } from './CookConfirmModal';

export type AppSection =
  | 'nutrition'
  | 'home'
  | 'preferences'
  | 'plan'
  | 'groceries'
  | 'cook'
  | 'kitchen'
  | 'notifications'
  | 'privacy';

interface HomeViewProps {
  state: HaulEState;
  onNavigate: (section: AppSection) => void;
  onConfirmCook: (payload: {
    cookingEventId: string;
    actualServingsProduced: number;
    servingsEatenAtCook: number;
    ingredients: RecipeIngredient[];
  }) => { ok: boolean; error?: string };
  onUndoCook: (cookingEventId: string) => void;
  onEatLeftover: (batchId: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  state,
  onNavigate,
  onConfirmCook,
  onUndoCook,
  onEatLeftover,
}) => {
  const [cookModalEvent, setCookModalEvent] = useState<PlannedCookingEvent | null>(null);
  const [lastCookedUndoId, setLastCookedUndoId] = useState<string | null>(null);

  const readiness = useMemo(() => assessPlannedMealsReadiness(state), [state]);
  const groceryStatus = useMemo(() => assessGroceryCompletion(state), [state]);
  const hasRecordedGroceries =
    state.processedPurchaseIds.length > 0 || state.lots.some((lot) => lot.remainingQty > 0);
  const activeLeftovers = useMemo(
    () => state.leftovers.filter((b) => b.portionsRemaining > 0),
    [state.leftovers],
  );
  const unreadCount = useMemo(
    () => state.notifications.filter((n) => !n.read).length,
    [state.notifications],
  );

  const remainingPlannedCount = readiness.readyMeals.length + readiness.missingMeals.length;
  const allPlannedCooked = state.plannedEvents.length > 0 && remainingPlannedCount === 0;

  let nextStepHeading = '';
  let nextStepBody = '';
  let nextStepActionLabel = '';
  let nextStepTarget: AppSection = 'preferences';

  if (!state.preferences.saved) {
    nextStepHeading = 'Set my preferences';
    nextStepBody =
      'Start by saving your household size, preferred cuisines, budget, and food restrictions.';
    nextStepActionLabel = 'Set my preferences';
    nextStepTarget = 'preferences';
  } else if (state.plannedEvents.length === 0) {
    nextStepHeading = 'Plan my week';
    nextStepBody = `Your preferences are saved (${state.preferences.peopleCount} ${
      state.preferences.peopleCount === 1 ? 'person' : 'people'
    } · ${state.preferences.plannedDays} days). Load a sample week matched to your choices.`;
    nextStepActionLabel = 'Plan my week';
    nextStepTarget = 'plan';
  } else if (allPlannedCooked) {
    nextStepHeading = 'All planned meals cooked';
    nextStepBody = `You have cooked all ${readiness.cookedMeals.length} meal(s) in this plan. Load a fresh sample week or manage kitchen stock anytime.`;
    nextStepActionLabel = 'Plan next week';
    nextStepTarget = 'plan';
  } else if (!hasRecordedGroceries && groceryStatus.remainingShortageCount > 0) {
    nextStepHeading = 'Review groceries';
    nextStepBody = `You have ${state.plannedEvents.length} planned meal(s). Review the full ingredient list and record what you buy before cooking.`;
    nextStepActionLabel = 'Review groceries';
    nextStepTarget = 'groceries';
  } else if (readiness.readyMeals.length > 0) {
    nextStepHeading = `${readiness.readyMeals.length} meal${
      readiness.readyMeals.length === 1 ? '' : 's'
    } ready to cook`;
    nextStepBody =
      readiness.missingMeals.length > 0
        ? `${readiness.readyMeals.length} meal(s) can be cooked with ingredients currently in My Kitchen, and ${readiness.missingMeals.length} still need groceries.`
        : groceryStatus.remainingShortageCount > 0
          ? 'Your kitchen covers individual meals now, though buying remaining combined weekly items is still needed for the whole week.'
          : 'All remaining planned meals have enough ingredients in My Kitchen.';
    nextStepActionLabel = 'Go to Cook';
    nextStepTarget = 'cook';
  } else {
    nextStepHeading = 'Record missing groceries';
    nextStepBody = `You recorded some groceries, and ${readiness.missingMeals.length} planned meal(s) still need ingredients before cooking.`;
    nextStepActionLabel = 'Review groceries';
    nextStepTarget = 'groceries';
  }

  const lastCookedEvent = lastCookedUndoId
    ? state.plannedEvents.find((e) => e.id === lastCookedUndoId && e.undoAvailable)
    : undefined;

  return (
    <div className="space-y-8">
      <section className="home-hero rounded-3xl overflow-hidden grid md:grid-cols-[1.4fr_1fr]">
        <div className="p-7 sm:p-9 space-y-3"><p className="eyebrow">A little planning. A happier kitchen.</p><h1 className="font-display text-3xl sm:text-4xl font-semibold text-balance">Welcome to Haul-E</h1><p className="text-sm text-[#55645A] max-w-md leading-relaxed">Make a meal plan, shop for what’s missing, and cook with what you have.</p><button className="primary-action" onClick={() => onNavigate(nextStepTarget)}>{nextStepActionLabel}<ArrowRight size={17}/></button></div>
        <RecipeArtwork large />
      </section>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">{[
        {label: 'Meals planned', value: state.plannedEvents.length, target: 'plan'},
        {label: 'Ready to cook', value: readiness.readyMeals.length, target: 'cook'},
        {label: 'Items to buy', value: groceryStatus.remainingShortageCount, target: 'groceries'},
        {label: 'Nutrition & sources', value: 'Explore', target: 'nutrition'},
      ].map(item => <button key={item.target} className="home-stat rounded-2xl border border-[#E2DBD0] bg-white p-4 text-left" onClick={() => onNavigate(item.target as AppSection)}><span className="text-xs text-[#55645A]">{item.label}</span><strong className="block mt-2 text-xl font-display">{item.value}</strong></button>)}</div>

      {lastCookedEvent && (
        <div
          role="status"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#1E4431]/25 bg-[#EAF2EC] px-4 py-3 text-sm text-[#143022]"
        >
          <span>
            Cooking recorded for {lastCookedEvent.dayLabel} {lastCookedEvent.mealSlot}. Stock in My
            Kitchen was updated.
          </span>
          <button
            type="button"
            onClick={() => {
              onUndoCook(lastCookedEvent.id);
              setLastCookedUndoId(null);
            }}
            className="self-start sm:self-auto rounded-lg border border-[#1E4431] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1E4431] hover:bg-[#FAF7F2] whitespace-nowrap shrink-0"
          >
            Undo cooking
          </button>
        </div>
      )}

      {state.plannedEvents.length > 0 && <section className="space-y-3"><div className="flex justify-between items-center"><h2 className="font-display text-xl font-semibold">On your menu</h2><button className="text-sm font-semibold text-[#1E4431]" onClick={() => onNavigate('plan')}>See all meals →</button></div><div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">{state.plannedEvents.filter(e => e.status !== 'cooked').slice(0,3).map(event => {const recipe = buildRecipeLookup(state.generatedRecipes).get(event.recipeId); if(!recipe) return null; return <button key={event.id} className="recipe-preview text-left bg-white rounded-2xl border border-[#E2DBD0] overflow-hidden" onClick={() => onNavigate('plan')}><RecipeArtwork recipe={recipe}/><div className="p-4 space-y-2"><p className="text-xs text-[#55645A]">{event.dayLabel} · {recipe.prepMinutes} min · {event.plannedServings} servings</p><h3 className="font-semibold">{recipe.title}</h3><RecipeNutrition recipe={recipe} compact/></div></button>;})}</div></section>}
      {/* Dominant Focal Anchor: Your next step */}
      <section className="rounded-2xl border border-[#1E4431]/25 bg-white p-6 sm:p-7 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold text-[#C86432]">Your next step</p>
            <h2 className="font-display text-2xl font-semibold text-[#1A2820] text-balance">
              {nextStepHeading}
            </h2>
            <p className="text-sm text-[#55645A] leading-relaxed">{nextStepBody}</p>
          </div>

          <button
            type="button"
            onClick={() => onNavigate(nextStepTarget)}
            className="inline-flex items-center justify-center gap-2 self-start lg:self-center rounded-xl bg-[#1E4431] px-5 py-3 text-sm font-semibold text-[#FAF7F2] hover:bg-[#143022] transition-colors whitespace-nowrap shrink-0"
          >
            {nextStepActionLabel}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        {/* Groceries recorded state: show ready to cook vs needs ingredients */}
        {state.plannedEvents.length > 0 && hasRecordedGroceries && !allPlannedCooked && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 border-t border-[#E2DBD0] pt-5">
            {/* Ready to cook */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-[#1A2820] flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#1E4431] shrink-0" />
                  Ready to cook ({readiness.readyMeals.length})
                </h3>
              </div>

              {readiness.readyMeals.length === 0 ? (
                <p className="rounded-xl border border-[#E2DBD0] bg-[#FAF7F2] px-4 py-3 text-xs text-[#55645A]">
                  No planned meals have every required ingredient in stock yet.
                </p>
              ) : (
                <ul className="divide-y divide-[#F3EDE2] rounded-xl border border-[#E2DBD0] bg-[#FAF7F2]">
                  {readiness.readyMeals.map((item) => (
                    <li
                      key={item.event.id}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#1A2820] truncate">
                          {item.recipeTitle}
                        </p>
                        <p className="text-xs text-[#55645A]">
                          {item.event.dayLabel} · {item.event.mealSlot} · {item.event.plannedServings}{' '}
                          servings
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCookModalEvent(item.event)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E4431] px-3 py-1.5 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022] whitespace-nowrap shrink-0"
                      >
                        <ChefHat className="h-3.5 w-3.5" />
                        Cook
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Still needs ingredients */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-[#1A2820] flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-[#C86432] shrink-0" />
                  Still needs ingredients ({readiness.missingMeals.length})
                </h3>
                {readiness.missingMeals.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('groceries')}
                    className="text-xs font-semibold text-[#C86432] hover:underline whitespace-nowrap"
                  >
                    Record missing groceries
                  </button>
                )}
              </div>

              {readiness.missingMeals.length === 0 ? (
                <p className="rounded-xl border border-[#E2DBD0] bg-[#FAF7F2] px-4 py-3 text-xs text-[#55645A]">
                  Every remaining planned meal is ready to cook.
                </p>
              ) : (
                <ul className="divide-y divide-[#F3EDE2] rounded-xl border border-[#E2DBD0] bg-[#FAF7F2]">
                  {readiness.missingMeals.map((item) => (
                    <li key={item.event.id} className="px-4 py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium text-[#1A2820]">{item.recipeTitle}</p>
                        <span className="text-xs text-[#55645A] whitespace-nowrap">
                          {item.event.dayLabel} · {item.event.mealSlot}
                        </span>
                      </div>
                      <p className="text-xs text-[#7D3512]">
                        Missing:{' '}
                        {item.shortages
                          .map((s) => `${s.ingredientName} (${formatQuantity(s.missingQty, s.canonicalUnit)})`)
                          .join(', ')}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Revisit any step */}
      <section className="space-y-3">
        <h3 className="font-display text-base font-semibold text-[#1A2820]">Your meal workflow</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => onNavigate('preferences')}
            className="text-left rounded-2xl border border-[#E2DBD0] bg-white p-4 hover:border-[#1E4431]/50 transition-colors space-y-1.5"
          >
            <div className="flex items-center justify-between text-xs text-[#55645A]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#1A2820]">
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#1E4431]" />
                1. Preferences
              </span>
              <span>{state.preferences.saved ? 'Saved' : 'Not set'}</span>
            </div>
            <p className="text-xs text-[#55645A]">
              {state.preferences.saved
                ? `${state.preferences.peopleCount} people · ${state.preferences.plannedDays} days · ${state.preferences.cuisines.join(', ')}`
                : 'Set household size, cuisines, and exclusions'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('plan')}
            className="text-left rounded-2xl border border-[#E2DBD0] bg-white p-4 hover:border-[#1E4431]/50 transition-colors space-y-1.5"
          >
            <div className="flex items-center justify-between text-xs text-[#55645A]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#1A2820]">
                <CalendarDays className="h-3.5 w-3.5 text-[#1E4431]" />
                2. Weekly Plan
              </span>
              <span className="tabular-nums">
                {state.plannedEvents.length > 0 ? `${state.plannedEvents.length} meals` : 'Empty'}
              </span>
            </div>
            <p className="text-xs text-[#55645A]">
              {state.plannedEvents.length > 0
                ? 'Inspect sample recipes and adjust planned servings'
                : 'Load a sample week matched to your preferences'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('groceries')}
            className="text-left rounded-2xl border border-[#E2DBD0] bg-white p-4 hover:border-[#1E4431]/50 transition-colors space-y-1.5"
          >
            <div className="flex items-center justify-between text-xs text-[#55645A]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#1A2820]">
                <ShoppingBasket className="h-3.5 w-3.5 text-[#1E4431]" />
                3. Groceries
              </span>
              <span className="tabular-nums">
                {state.processedPurchaseIds.length > 0
                  ? `${state.processedPurchaseIds.length} trip(s)`
                  : 'Pending'}
              </span>
            </div>
            <p className="text-xs text-[#55645A]">
              Review what is needed and confirm what you bought
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('cook')}
            className="text-left rounded-2xl border border-[#E2DBD0] bg-white p-4 hover:border-[#1E4431]/50 transition-colors space-y-1.5"
          >
            <div className="flex items-center justify-between text-xs text-[#55645A]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#1A2820]">
                <ChefHat className="h-3.5 w-3.5 text-[#1E4431]" />
                4. Cook
              </span>
              <span className="tabular-nums">{readiness.cookedMeals.length} cooked</span>
            </div>
            <p className="text-xs text-[#55645A]">
              {remainingPlannedCount > 0
                ? `${readiness.readyMeals.length} ready now · ${readiness.missingMeals.length} need groceries`
                : 'Confirm cooked meals and track leftovers'}
            </p>
          </button>
        </div>
      </section>

      {/* Prepared Leftovers & Alerts quick cards */}
      {(activeLeftovers.length > 0 || unreadCount > 0) && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {activeLeftovers.length > 0 && (
            <div className="rounded-2xl border border-[#E2DBD0] bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-[#1A2820] flex items-center gap-2">
                  <Utensils className="h-4 w-4 text-[#1E4431]" />
                  Prepared leftovers ({activeLeftovers.length})
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('cook')}
                  className="text-xs font-medium text-[#1E4431] hover:underline"
                >
                  Open Cook view
                </button>
              </div>
              <div className="divide-y divide-[#F3EDE2]">
                {activeLeftovers.slice(0, 3).map((batch) => (
                  <div key={batch.batchId} className="flex items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#1A2820] truncate">
                        {batch.recipeTitle}
                      </p>
                      <p className="text-[11px] text-[#55645A] tabular-nums">
                        {batch.portionsRemaining} portion(s) left
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onEatLeftover(batch.batchId)}
                      className="rounded-lg border border-[#1E4431] bg-[#FAF7F2] px-2.5 py-1 text-[11px] font-medium text-[#1E4431] hover:bg-[#1E4431] hover:text-[#FAF7F2] whitespace-nowrap shrink-0"
                    >
                      Eat 1 portion
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {unreadCount > 0 && (
            <div className="rounded-2xl border border-[#C86432]/35 bg-white p-5 flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <h3 className="font-display text-base font-semibold text-[#1A2820] flex items-center gap-2">
                  <Bell className="h-4 w-4 text-[#C86432]" />
                  {unreadCount} kitchen reminder{unreadCount === 1 ? '' : 's'}
                </h3>
                <p className="text-xs text-[#55645A]">
                  Low-stock or entered label expiry reminders are ready for review.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="self-start inline-flex items-center gap-1.5 rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2]"
              >
                <Clock className="h-3.5 w-3.5" />
                View notifications
              </button>
            </div>
          )}
        </section>
      )}

      {cookModalEvent && (
        <CookConfirmModal
          state={state}
          event={cookModalEvent}
          onClose={() => setCookModalEvent(null)}
          onConfirmCook={(payload) => {
            const res = onConfirmCook(payload);
            if (res.ok) {
              setLastCookedUndoId(payload.cookingEventId);
            }
            return res;
          }}
          onGoToGroceries={() => {
            setCookModalEvent(null);
            onNavigate('groceries');
          }}
        />
      )}
    </div>
  );
};
