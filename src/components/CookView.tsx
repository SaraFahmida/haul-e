import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Plus,
  RotateCcw,
  Utensils,
  X,
} from 'lucide-react';
import { buildIngredientLookup, buildRecipeLookup } from '../domain/catalogue';
import { assessPlannedMealsReadiness } from '../domain/cooking';
import type { HaulEState, PlannedCookingEvent, RecipeIngredient } from '../domain/types';
import { formatQuantity, roundQuantity } from '../domain/units';
import { CookConfirmModal } from './CookConfirmModal';

interface CookViewProps {
  state: HaulEState;
  onConfirmCook: (payload: {
    cookingEventId: string;
    actualServingsProduced: number;
    servingsEatenAtCook: number;
    ingredients: RecipeIngredient[];
  }) => { ok: boolean; error?: string };
  onUndoCook: (cookingEventId: string) => void;
  onCreateNewBatch: (sourceEventId: string) => void;
  onEatLeftover: (batchId: string) => void;
  onGoToPlan: () => void;
  onGoToGroceries: () => void;
  onGoToKitchen: () => void;
}

export const CookView: React.FC<CookViewProps> = ({
  state,
  onConfirmCook,
  onUndoCook,
  onCreateNewBatch,
  onEatLeftover,
  onGoToPlan,
  onGoToGroceries,
  onGoToKitchen,
}) => {
  const recipesMap = useMemo(
    () => buildRecipeLookup(state.generatedRecipes ?? []),
    [state.generatedRecipes],
  );
  const ingLookup = useMemo(
    () => buildIngredientLookup(state.customIngredients),
    [state.customIngredients],
  );
  const readiness = useMemo(() => assessPlannedMealsReadiness(state), [state]);
  const activeLeftovers = useMemo(
    () => state.leftovers.filter((b) => b.portionsRemaining > 0),
    [state.leftovers],
  );

  const [cookModalEvent, setCookModalEvent] = useState<PlannedCookingEvent | null>(null);
  const [inspectEvent, setInspectEvent] = useState<PlannedCookingEvent | null>(null);
  const [lastCookedUndoId, setLastCookedUndoId] = useState<string | null>(null);

  const lastCookedEvent = lastCookedUndoId
    ? state.plannedEvents.find((e) => e.id === lastCookedUndoId && e.undoAvailable)
    : undefined;
  const lastCookedRecipe = lastCookedEvent ? recipesMap.get(lastCookedEvent.recipeId) : undefined;
  const inspectRecipe = inspectEvent ? recipesMap.get(inspectEvent.recipeId) ?? null : null;

  return (
    <div className="space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E2DBD0] pb-5">
        <div>
          <p className="text-xs font-semibold text-[#C86432]">Step 4 of 4 · Cook</p>
          <h2 className="font-display text-2xl font-semibold text-[#1A2820] mt-0.5">Cook</h2>
          <p className="mt-1 text-sm text-[#55645A]">
            See which planned meals can be cooked now with ingredients in My Kitchen, and record
            when you cook them.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={onGoToGroceries}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2DBD0] bg-white px-3.5 py-2 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2] whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Groceries
          </button>
          {state.plannedEvents.length > 0 && (
            <button
              type="button"
              onClick={onGoToKitchen}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E4431] px-4 py-2 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022] transition-colors whitespace-nowrap shrink-0"
            >
              View My Kitchen
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {lastCookedEvent && (
        <div
          role="status"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#1E4431]/25 bg-[#EAF2EC] px-4 py-3 text-sm text-[#143022]"
        >
          <span>
            Cooked <strong>{lastCookedRecipe?.title ?? lastCookedEvent.recipeId}</strong>. Stock in
            My Kitchen was updated.
          </span>
          <button
            type="button"
            onClick={() => {
              onUndoCook(lastCookedEvent.id);
              setLastCookedUndoId(null);
            }}
            className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-lg border border-[#1E4431] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1E4431] hover:bg-[#FAF7F2] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Undo cooking
          </button>
        </div>
      )}

      {state.plannedEvents.length === 0 ? (
        <div className="rounded-2xl border border-[#E2DBD0] bg-white p-8 text-center space-y-3">
          <ChefHat className="mx-auto h-8 w-8 text-[#1E4431]" />
          <h3 className="font-display text-lg font-semibold text-[#1A2820]">
            No planned meals yet
          </h3>
          <p className="text-sm text-[#55645A] max-w-md mx-auto">
            Load a sample week in Weekly Plan first to see which meals are ready to cook.
          </p>
          <button
            type="button"
            onClick={onGoToPlan}
            className="rounded-xl bg-[#1E4431] px-5 py-2.5 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022]"
          >
            Go to Weekly Plan
          </button>
        </div>
      ) : (
        <>
          {/* Ready to Cook */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#1E4431]" />
              <h3 className="font-display text-lg font-semibold text-[#1A2820]">
                Ready to cook ({readiness.readyMeals.length})
              </h3>
            </div>

            {readiness.readyMeals.length === 0 ? (
              <div className="rounded-2xl border border-[#E2DBD0] bg-white p-5 text-xs text-[#55645A] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span>
                  None of your remaining planned meals have all ingredients in My Kitchen yet.
                </span>
                <button
                  type="button"
                  onClick={onGoToGroceries}
                  className="self-start sm:self-auto rounded-lg bg-[#1E4431] px-3.5 py-2 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022] whitespace-nowrap shrink-0"
                >
                  Record missing groceries
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {readiness.readyMeals.map((item) => (
                  <article
                    key={item.event.id}
                    className="rounded-2xl border border-[#E2DBD0] bg-white p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <p className="text-xs text-[#55645A]">
                        {item.event.dayLabel} · {item.event.mealSlot} · {item.cuisine} ·{' '}
                        <Clock className="inline h-3 w-3" /> {item.prepMinutes} min
                      </p>
                      <h4 className="font-display text-base font-semibold text-[#1A2820]">
                        {item.recipeTitle}
                      </h4>
                      <p className="text-xs text-[#1E4431] font-medium">
                        All ingredients in My Kitchen for {item.event.plannedServings} servings
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-[#F3EDE2] pt-3">
                      <button
                        type="button"
                        onClick={() => setInspectEvent(item.event)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2]"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        View recipe
                      </button>
                      <button
                        type="button"
                        onClick={() => setCookModalEvent(item.event)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E4431] px-4 py-1.5 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022]"
                      >
                        <ChefHat className="h-3.5 w-3.5" />
                        Cooked it
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Missing Ingredients */}
          {readiness.missingMeals.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-[#C86432]" />
                  <h3 className="font-display text-lg font-semibold text-[#1A2820]">
                    Still needs ingredients ({readiness.missingMeals.length})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={onGoToGroceries}
                  className="rounded-lg border border-[#C86432] bg-[#F9EDE6] px-3 py-1.5 text-xs font-semibold text-[#7D3512] hover:bg-[#F3DFD2] whitespace-nowrap shrink-0"
                >
                  Record missing groceries
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {readiness.missingMeals.map((item) => (
                  <article
                    key={item.event.id}
                    className="rounded-2xl border border-[#E2DBD0] bg-white p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <p className="text-xs text-[#55645A]">
                        {item.event.dayLabel} · {item.event.mealSlot} · {item.event.plannedServings}{' '}
                        servings
                      </p>
                      <h4 className="font-display text-base font-semibold text-[#1A2820]">
                        {item.recipeTitle}
                      </h4>
                      <div className="rounded-xl bg-[#F9EDE6] px-3 py-2 text-xs text-[#7D3512]">
                        <span className="font-semibold">Missing: </span>
                        {item.shortages
                          .map((s) => `${s.ingredientName} (${formatQuantity(s.missingQty, s.canonicalUnit)})`)
                          .join(', ')}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F3EDE2] pt-3">
                      <button
                        type="button"
                        onClick={() => setInspectEvent(item.event)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2]"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        View recipe
                      </button>
                      <button
                        type="button"
                        onClick={() => setCookModalEvent(item.event)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2DBD0] bg-white px-3 py-1.5 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2]"
                      >
                        Review ingredients
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* Prepared Leftovers */}
          {activeLeftovers.length > 0 && (
            <section className="rounded-2xl border border-[#E2DBD0] bg-white p-5 space-y-3">
              <div>
                <h3 className="font-display text-base font-semibold text-[#1A2820]">
                  Prepared leftover portions
                </h3>
                <p className="text-xs text-[#55645A]">
                  Eating a leftover portion updates only prepared servings — never raw ingredients.
                </p>
              </div>
              <div className="divide-y divide-[#F3EDE2]">
                {activeLeftovers.map((batch) => (
                  <div
                    key={batch.batchId}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2.5"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#1A2820]">{batch.recipeTitle}</p>
                      <p className="text-xs text-[#55645A] tabular-nums">
                        Cooked {batch.cookedDate} · {batch.portionsRemaining} of{' '}
                        {batch.portionsProduced} portion(s) remaining
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onEatLeftover(batch.batchId)}
                      className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-lg border border-[#1E4431] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#1E4431] hover:bg-[#1E4431] hover:text-[#FAF7F2] whitespace-nowrap shrink-0"
                    >
                      <Utensils className="h-3.5 w-3.5" />
                      Mark 1 portion eaten
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Cooked Meals History */}
          {readiness.cookedMeals.length > 0 && (
            <section className="rounded-2xl border border-[#E2DBD0] bg-white p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-[#1A2820]">
                Cooked this week ({readiness.cookedMeals.length})
              </h3>
              <div className="divide-y divide-[#F3EDE2]">
                {readiness.cookedMeals.map((ev) => {
                  const recipe = recipesMap.get(ev.recipeId);
                  return (
                    <div
                      key={ev.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2.5"
                    >
                      <div>
                        <p className="text-sm font-medium text-[#1A2820] flex items-center gap-1.5">
                          <Check className="h-3.5 w-3.5 text-[#1E4431]" />
                          {recipe?.title ?? ev.recipeId}
                        </p>
                        <p className="text-xs text-[#55645A] tabular-nums">
                          {ev.dayLabel} · {ev.mealSlot} ·{' '}
                          {ev.actualServingsProduced ?? ev.plannedServings} servings
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {ev.undoAvailable && (
                          <button
                            type="button"
                            onClick={() => onUndoCook(ev.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#C86432]/50 bg-[#F9EDE6] px-3 py-1.5 text-xs font-medium text-[#7D3512] hover:bg-[#F2DFD3]"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Undo cooking
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onCreateNewBatch(ev.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Cook new batch
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      {/* Recipe Detail Modal */}
      {inspectEvent && inspectRecipe && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#143022]/45 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E2DBD0] bg-white shadow-xl">
            <div className="sticky top-0 flex items-start justify-between gap-4 border-b border-[#E2DBD0] bg-white px-6 py-4">
              <div>
                <p className="text-xs text-[#55645A]">
                  {inspectEvent.dayLabel} · {inspectEvent.mealSlot} · {inspectRecipe.cuisine} ·{' '}
                  {inspectRecipe.prepMinutes} min
                </p>
                <h3 className="font-display text-xl font-semibold text-[#1A2820] mt-0.5">
                  {inspectRecipe.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectEvent(null)}
                aria-label="Close recipe"
                className="rounded-lg p-2 text-[#55645A] hover:bg-[#F3EDE2]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6 space-y-5">
              <div>
                <h4 className="text-sm font-semibold text-[#1A2820] mb-2">
                  Ingredients ({inspectEvent.plannedServings} servings)
                </h4>
                <ul className="divide-y divide-[#F3EDE2] rounded-xl border border-[#E2DBD0]">
                  {inspectRecipe.ingredients.map((item) => {
                    const ing = ingLookup.get(item.ingredientId);
                    const scale =
                      inspectEvent.plannedServings / Math.max(1, inspectRecipe.baseServings);
                    const scaledQty = roundQuantity(item.quantity * scale);
                    return (
                      <li
                        key={item.ingredientId}
                        className="flex items-center justify-between px-4 py-2 text-sm"
                      >
                        <span className="text-[#1A2820]">{ing?.name ?? item.ingredientId}</span>
                        <span className="font-mono tabular-nums text-xs text-[#55645A]">
                          {formatQuantity(scaledQty, item.unit)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
              <div>
                <h4 className="text-sm font-semibold text-[#1A2820] mb-2">Steps</h4>
                <ol className="space-y-2 text-sm text-[#1A2820] list-decimal list-inside">
                  {inspectRecipe.steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </div>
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
            onGoToGroceries();
          }}
        />
      )}
    </div>
  );
};
