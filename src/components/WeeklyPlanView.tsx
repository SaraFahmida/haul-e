import { RecipeNutrition } from './RecipeNutrition';
import { RecipeArtwork } from './RecipeArtwork';
import { estimateRecipeNutrition } from '../domain/nutrition';
import { FEW_SHOT_EXAMPLES } from '../knowledge-base/promptExamples';
import { SourceRecipeLibrary } from './SourceRecipeLibrary';
import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  FlaskConical,
  MessageSquare,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  ShoppingBasket,
  Sparkles,
  Utensils,
  X,
} from 'lucide-react';
import {
  buildIngredientLookup,
  buildRecipeLookup,
  formatIllustrativeMoney,
} from '../domain/catalogue';
import type {
  DemoRecipe,
  HaulEState,
  PlannedCookingEvent,
  RecipeIngredient,
  RecipeOriginType,
} from '../domain/types';
import { convertToCanonical, formatQuantity, roundQuantity } from '../domain/units';
import { CookConfirmModal } from './CookConfirmModal';

interface WeeklyPlanViewProps {
  state: HaulEState;
  preferencesChangedSincePlan: boolean;
  preferencesSavedMessage?: string | null;
  onDismissPreferencesSaved?: () => void;
  onLoadSampleWeek: () => void;
  onAdjustServings: (eventId: string, newServings: number) => void;
  onConfirmCook: (payload: {
    cookingEventId: string;
    actualServingsProduced: number;
    servingsEatenAtCook: number;
    ingredients: RecipeIngredient[];
  }) => { ok: boolean; error?: string };
  onUndoCook: (cookingEventId: string) => void;
  onCreateNewBatch: (sourceEventId: string) => void;
  onEatLeftover: (batchId: string) => void;
  onBackToPreferences: () => void;
  onGoToKitchen: () => void;
  onGoToGroceries: () => void;
  onGenerateAiPlan?: (options?: { forceFresh?: boolean }) => Promise<void> | void;
  isGeneratingAiPlan?: boolean;
  aiPlanError?: string | null;
  onAcceptProposedPlan?: () => void;
  onDiscardProposedPlan?: () => void;
  onReplaceSingleMeal?: (event: PlannedCookingEvent) => Promise<{ ok: boolean; error?: string }>;
  isReplacingMealId?: string | null;
  replaceMealError?: string | null;
  onRunPromptComparison?: (mode?: 'evolution' | 'shots') => Promise<void> | void;
  onPlanSourceRecipe?: (id: string) => { ok: boolean; error?: string };
  isRunningPromptComparison?: boolean;
  promptComparisonError?: string | null;
  onAskAboutRecipe?: (recipe: DemoRecipe) => void;
}

const ORIGIN_BADGE: Record<RecipeOriginType, { label: string; className: string }> = {
  sample: {
    label: 'Sample',
    className: 'bg-[#F3EDE2] text-[#55645A] border-[#E2DBD0]',
  },
  source_based: {
    label: 'Source-Based',
    className: 'bg-[#EAF2EC] text-[#143022] border-[#1E4431]/30',
  },
  ai_adapted: {
    label: 'AI-Adapted',
    className: 'bg-[#EAF2EC] text-[#1E4431] border-[#1E4431]/25',
  },
  ai_generated: {
    label: 'AI-Generated',
    className: 'bg-[#F9EDE6] text-[#7D3512] border-[#C86432]/35',
  },
};

export const WeeklyPlanView: React.FC<WeeklyPlanViewProps> = ({
  state,
  preferencesChangedSincePlan,
  preferencesSavedMessage,
  onDismissPreferencesSaved,
  onLoadSampleWeek,
  onAdjustServings,
  onConfirmCook,
  onUndoCook,
  onCreateNewBatch,
  onEatLeftover,
  onBackToPreferences,
  onGoToKitchen,
  onGoToGroceries,
  onGenerateAiPlan,
  isGeneratingAiPlan = false,
  aiPlanError = null,
  onAcceptProposedPlan,
  onDiscardProposedPlan,
  onReplaceSingleMeal,
  isReplacingMealId = null,
  replaceMealError = null,
  onPlanSourceRecipe,
  onRunPromptComparison,
  isRunningPromptComparison = false,
  promptComparisonError = null,
  onAskAboutRecipe,
}) => {
  const recipesMap = useMemo(
    () => buildRecipeLookup(state.generatedRecipes ?? []),
    [state.generatedRecipes],
  );
  const ingLookup = useMemo(
    () => buildIngredientLookup(state.customIngredients),
    [state.customIngredients],
  );

  const [mealSearch, setMealSearch] = useState('');
  const [selectedDay, setSelectedDay] = useState<number | 'all'>('all');
  const [inspectEventId, setInspectEventId] = useState<string | null>(null);
  const [cookModalEvent, setCookModalEvent] = useState<PlannedCookingEvent | null>(null);
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);
  const [lastCookedUndoId, setLastCookedUndoId] = useState<string | null>(null);
  const [evidenceOpen, setEvidenceOpen] = useState(false);

  const daysPresent = useMemo(() => {
    const map = new Map<number, string>();
    for (const ev of state.plannedEvents) {
      map.set(ev.dayIndex, ev.dayLabel);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [state.plannedEvents]);

  const filteredEvents = useMemo(() => state.plannedEvents.filter(event => {
    const recipe = recipesMap.get(event.recipeId);
    const matchesDay = selectedDay === 'all' || event.dayIndex === selectedDay;
    const query = mealSearch.trim().toLowerCase();
    return matchesDay && (!query || `${recipe?.title ?? ''} ${recipe?.cuisine ?? ''} ${(recipe?.ingredients ?? []).map(i => ingLookup.get(i.ingredientId)?.name ?? i.ingredientId).join(' ')}`.toLowerCase().includes(query));
  }), [state.plannedEvents, selectedDay, mealSearch, recipesMap, ingLookup]);

  const activeLeftovers = useMemo(
    () => state.leftovers.filter((b) => b.portionsRemaining > 0),
    [state.leftovers],
  );

  const uncookedCount = useMemo(
    () => state.plannedEvents.filter((e) => e.status === 'planned').length,
    [state.plannedEvents],
  );
  const cookedCount = useMemo(
    () => state.plannedEvents.filter((e) => e.status === 'cooked').length,
    [state.plannedEvents],
  );

  const computeIllustrativeRecipeUsd = (recipe: DemoRecipe, servings: number): number | null => {
    const scale = servings / Math.max(1, recipe.baseServings);
    let total = 0;
    for (const item of recipe.ingredients) {
      const ing = ingLookup.get(item.ingredientId);
      if (!ing || typeof ing.sampleUnitValueUsd !== 'number') {
        return null;
      }
      const conv = convertToCanonical(item.quantity * scale, item.unit, ing.canonicalUnit);
      if (!conv.ok) return null;
      total += conv.canonicalQty * ing.sampleUnitValueUsd;
    }
    return total;
  };

  const handleRequestLoadSampleWeek = () => {
    if (state.plannedEvents.length > 0) {
      setConfirmReplaceOpen(true);
      return;
    }
    setSelectedDay('all');
    onLoadSampleWeek();
  };

  const handleConfirmReplace = () => {
    setConfirmReplaceOpen(false);
    setSelectedDay('all');
    onLoadSampleWeek();
  };

  const inspectEvent = inspectEventId
    ? state.plannedEvents.find((e) => e.id === inspectEventId) ?? null
    : null;
  const inspectRecipe = inspectEvent ? recipesMap.get(inspectEvent.recipeId) ?? null : null;
  const lastCookedEvent = lastCookedUndoId
    ? state.plannedEvents.find((e) => e.id === lastCookedUndoId && e.undoAvailable)
    : undefined;

  const hasAiRecipesInPlan = useMemo(
    () =>
      state.plannedEvents.some((ev) => {
        const rec = recipesMap.get(ev.recipeId);
        return rec?.originType && rec.originType !== 'sample';
      }),
    [state.plannedEvents, recipesMap],
  );

  const weeklySummary = useMemo(() => {
    const uniqueRecipes = new Set<string>();
    let totalPortions = 0;
    let portionCostUsd = 0;
    let portionCostComplete = true;

    let totalCalories = 0;
    let totalProteinG = 0;
    let totalCarbsG = 0;
    let totalFatG = 0;
    let mealsWithCal = 0;
    let mealsWithMacros = 0;

    for (const ev of state.plannedEvents) {
      const recipe = recipesMap.get(ev.recipeId);
      if (!recipe) continue;
      uniqueRecipes.add(recipe.id);
      totalPortions += ev.plannedServings;

      const scale = ev.plannedServings / Math.max(1, recipe.baseServings);
      let recipeCostOk = true;
      let recipeUsd = 0;
      for (const item of recipe.ingredients) {
        const ing = ingLookup.get(item.ingredientId);
        if (!ing || typeof ing.sampleUnitValueUsd !== 'number') {
          recipeCostOk = false;
          break;
        }
        const conv = convertToCanonical(item.quantity * scale, item.unit, ing.canonicalUnit);
        if (!conv.ok) {
          recipeCostOk = false;
          break;
        }
        recipeUsd += conv.canonicalQty * ing.sampleUnitValueUsd;
      }
      if (recipeCostOk) {
        portionCostUsd += recipeUsd;
      } else {
        portionCostComplete = false;
      }

      const n = estimateRecipeNutrition(recipe).perServing;
      if (n && n.calories !== null) {
        totalCalories += n.calories * ev.plannedServings;
        mealsWithCal += 1;
      }
      if (n && n.proteinG !== null && n.carbsG !== null && n.fatG !== null) {
        totalProteinG += n.proteinG * ev.plannedServings;
        totalCarbsG += n.carbsG * ev.plannedServings;
        totalFatG += n.fatG * ev.plannedServings;
        mealsWithMacros += 1;
      }
    }

    return {
      totalMeals: state.plannedEvents.length,
      uniqueRecipeCount: uniqueRecipes.size,
      totalPortions,
      portionCostUsd,
      portionCostComplete,
      totalCalories: Math.round(totalCalories),
      totalProteinG: Math.round(totalProteinG),
      totalCarbsG: Math.round(totalCarbsG),
      totalFatG: Math.round(totalFatG),
      mealsWithCal,
      mealsWithMacros,
    };
  }, [state.plannedEvents, recipesMap, ingLookup]);

  const proposedRecipesMap = useMemo(() => {
    const map = new Map<string, DemoRecipe>();
    for (const r of state.proposedPlan?.recipes ?? []) {
      map.set(r.id, r);
    }
    return map;
  }, [state.proposedPlan]);

  return (
    <div className="space-y-6">
      {/* Header & Step Navigation */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2DBD0] pb-5">
        <div>
          <p className="text-xs font-semibold text-[#C86432]">Step 2 of 4 · Weekly Plan</p>
          <h2 className="font-display text-2xl font-semibold text-[#1A2820] mt-0.5">
            Weekly Plan
          </h2>
          <p className="mt-1 text-sm text-[#55645A]">
            Generate an AI weekly plan grounded in Vector RAG and your saved preferences, or load
            the demonstration sample week.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToPreferences}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2DBD0] bg-white px-3.5 py-2 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Preferences
          </button>

          {onGenerateAiPlan && (
            <button
              type="button"
              disabled={isGeneratingAiPlan}
              onClick={() => onGenerateAiPlan({ forceFresh: false })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#1E4431] bg-[#EAF2EC] px-4 py-2 text-xs font-semibold text-[#143022] hover:bg-[#DCE9DF] disabled:cursor-not-allowed disabled:opacity-55 transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isGeneratingAiPlan ? 'Generating AI Plan...' : 'Generate AI Plan'}
            </button>
          )}

          {state.plannedEvents.length > 0 ? (
            <>
              <button
                type="button"
                onClick={handleRequestLoadSampleWeek}
                className="rounded-xl border border-[#E2DBD0] bg-white px-4 py-2 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2] transition-colors whitespace-nowrap shrink-0"
              >
                Load sample week
              </button>
              <button
                type="button"
                onClick={onGoToGroceries}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E4431] px-4 py-2 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022] transition-colors whitespace-nowrap shrink-0"
              >
                <ShoppingBasket className="h-3.5 w-3.5" />
                Continue to Groceries
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleRequestLoadSampleWeek}
              className="rounded-xl bg-[#1E4431] px-4 py-2 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022] transition-colors whitespace-nowrap shrink-0"
            >
              Load sample week
            </button>
          )}
        </div>
      </div>

      {preferencesSavedMessage && (
        <div
          role="status"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#1E4431]/25 bg-[#EAF2EC] px-4 py-3 text-sm text-[#143022]"
        >
          <span className="font-medium">{preferencesSavedMessage}</span>
          {onDismissPreferencesSaved && (
            <button
              type="button"
              onClick={onDismissPreferencesSaved}
              aria-label="Dismiss saved notice"
              className="self-start sm:self-auto rounded-lg p-1 text-[#143022] hover:bg-[#D5E6D9]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {aiPlanError && (
        <div
          role="alert"
          className="rounded-xl border border-[#C86432]/40 bg-[#F9EDE6] px-4 py-3 text-xs text-[#7D3512] space-y-1"
        >
          <p className="font-semibold">AI Plan Generation Failed (existing plan kept unchanged)</p>
          <p>{aiPlanError}</p>
        </div>
      )}

      <SourceRecipeLibrary onPlanRecipe={onPlanSourceRecipe} />

      {/* Proposed AI Weekly Plan Review Card (Propose Before Accepting) */}
      {state.proposedPlan && (
        <section
          role="region"
          aria-label="Proposed AI Weekly Plan Review"
          className="rounded-2xl border-2 border-[#1E4431]/35 bg-white p-5 sm:p-6 space-y-4 shadow-sm"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2DBD0] pb-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E4431]">
                <Sparkles className="h-4 w-4" />
                <span>Proposed AI Weekly Plan Ready for Review</span>
              </div>
              <p className="text-xs text-[#55645A]">
                Accepting replaces only your {uncookedCount} uncooked planned meal(s) and keeps all{' '}
                {cookedCount} cooked record(s), leftovers, and kitchen inventory intact.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onGenerateAiPlan && (
                <button
                  type="button"
                  disabled={isGeneratingAiPlan}
                  onClick={() => onGenerateAiPlan({ forceFresh: true })}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2DBD0] bg-[#FAF7F2] px-3.5 py-2 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2] disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Regenerate
                </button>
              )}
              {onDiscardProposedPlan && (
                <button
                  type="button"
                  onClick={onDiscardProposedPlan}
                  className="rounded-xl border border-[#E2DBD0] bg-white px-3.5 py-2 text-xs font-medium text-[#55645A] hover:text-[#1A2820]"
                >
                  Discard proposal
                </button>
              )}
              {onAcceptProposedPlan && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDay('all');
                    onAcceptProposedPlan();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E4431] px-4 py-2 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022]"
                >
                  <Check className="h-3.5 w-3.5" />
                  Accept AI Plan
                </button>
              )}
            </div>
          </div>

          {state.proposedPlan.notices.length > 0 && (
            <details className="rounded-xl border border-[#E2DBD0] bg-[#FAF7F2] px-4 py-3 text-xs text-[#55645A]">
              <summary className="cursor-pointer font-medium">Plan details &amp; sources</summary>
              <ul className="mt-3 space-y-1 list-disc pl-4">
                {state.proposedPlan.notices.map((notice, idx) => <li key={idx}>{notice}</li>)}
              </ul>
            </details>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {state.proposedPlan.events.map((ev) => {
              const rec = proposedRecipesMap.get(ev.recipeId);
              if (!rec) return null;
              return (
                <div
                  key={ev.id}
                  className="rounded-xl border border-[#E2DBD0] bg-[#FAF7F2] p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#55645A]">
                    <span>
                      {ev.dayLabel} · {ev.mealSlot}
                    </span>

                  </div>
                  <p className="font-display text-sm font-semibold text-[#1A2820]">{rec.title}</p>
                  <p className="text-[11px] text-[#55645A]">
                    {rec.customCuisineLabel ?? rec.cuisine} · {rec.prepMinutes} min ·{' '}
                    {rec.ingredients.length} ingredients
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Confirmation explanation before replacing an existing plan with sample week */}
      {confirmReplaceOpen && (
        <div
          role="dialog"
          aria-modal="false"
          aria-labelledby="replace-plan-title"
          className="rounded-2xl border border-[#C86432]/40 bg-[#F9EDE6] p-5 space-y-3 text-xs text-[#7D3512]"
        >
          <div className="space-y-1.5">
            <h3 id="replace-plan-title" className="font-display text-base font-semibold">
              {hasAiRecipesInPlan
                ? 'Replace your current planned meals with the sample week?'
                : 'Replace your current sample week?'}
            </h3>
            <p className="leading-relaxed">
              This will replace your <strong>{uncookedCount} planned, uncooked meal(s)</strong>{' '}
              using your current saved preferences and the demonstration sample catalogue.
            </p>
            <p className="leading-relaxed">
              <strong>What stays safe:</strong>{' '}
              {cookedCount > 0 ? `your ${cookedCount} already-cooked meal record(s), ` : 'any '}
              prepared leftovers, kitchen stock, and shopping history will be preserved.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleConfirmReplace}
              className="rounded-lg bg-[#C86432] px-4 py-2 text-xs font-semibold text-white hover:bg-[#AD5124]"
            >
              Replace planned meals
            </button>
            <button
              type="button"
              onClick={() => setConfirmReplaceOpen(false)}
              className="rounded-lg border border-[#E2DBD0] bg-white px-4 py-2 text-xs font-medium text-[#1A2820] hover:bg-[#FAF7F2]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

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
            className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-lg border border-[#1E4431] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1E4431] hover:bg-[#FAF7F2] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Undo cooking
          </button>
        </div>
      )}

      {!preferencesSavedMessage &&
        preferencesChangedSincePlan &&
        state.plannedEvents.length > 0 &&
        !confirmReplaceOpen && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#C86432]/35 bg-[#F9EDE6] px-4 py-3 text-xs text-[#7D3512]">
            <span>
              Your saved preferences changed after this plan was loaded. Your existing plan was
              preserved so no cooking records are lost.
            </span>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onGenerateAiPlan && (
                <button
                  type="button"
                  disabled={isGeneratingAiPlan}
                  onClick={() => onGenerateAiPlan({ forceFresh: true })}
                  className="rounded-lg bg-[#1E4431] px-3 py-1.5 text-xs font-medium text-[#FAF7F2] hover:bg-[#143022] whitespace-nowrap"
                >
                  Generate new AI plan
                </button>
              )}
              <button
                type="button"
                onClick={handleRequestLoadSampleWeek}
                className="rounded-lg border border-[#C86432] bg-white px-3 py-1.5 text-xs font-medium text-[#7D3512] hover:bg-[#FAF7F2] whitespace-nowrap"
              >
                Reload sample week
              </button>
            </div>
          </div>
        )}

      {(state.planNotices ?? []).length > 0 && (
        <details className="rounded-xl border border-[#E2DBD0] bg-white px-4 py-3 text-xs text-[#55645A]">
          <summary className="cursor-pointer font-medium">About this plan</summary>
          <ul className="mt-3 space-y-1 pl-4 list-disc">
            {(state.planNotices ?? []).map((notice, idx) => <li key={idx}>{notice}</li>)}
          </ul>
        </details>
      )}

      {/* Recalculated Week Totals */}
      {state.plannedEvents.length > 0 && (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl border border-[#E2DBD0] bg-white p-4 space-y-1">
            <p className="text-xs font-medium text-[#55645A]">
              {hasAiRecipesInPlan ? 'Weekly Plan Variety' : 'Sample Week Variety'}
            </p>
            <p className="font-display text-lg font-semibold tabular-nums text-[#1A2820]">
              {weeklySummary.uniqueRecipeCount} unique of {weeklySummary.totalMeals} planned meals
            </p>
            <p className="text-[11px] text-[#55645A] tabular-nums">
              {weeklySummary.totalPortions} total planned servings across {daysPresent.length} day(s)
            </p>
          </div>

          <div className="rounded-xl border border-[#E2DBD0] bg-white p-4 space-y-1">
            <p className="text-xs font-medium text-[#55645A]">
              Sample Portion Value (Selected Meals)
            </p>
            <p className="font-display text-lg font-semibold tabular-nums text-[#1A2820]">
              {weeklySummary.portionCostComplete
                ? formatIllustrativeMoney(
                    weeklySummary.portionCostUsd,
                    state.preferences.currency,
                  )
                : `${formatIllustrativeMoney(
                    weeklySummary.portionCostUsd,
                    state.preferences.currency,
                  )} (partial / unpriced items)`}
            </p>
            <p className="text-[11px] text-[#55645A]">
              Illustrative ingredient values where available — items without store prices are not
              invented.
            </p>
          </div>

          <div className="rounded-xl border border-[#E2DBD0] bg-white p-4 space-y-1">
            <p className="text-xs font-medium text-[#55645A]">
              {'MEXT / USDA Nutrition (Matched Meals)'}
            </p>
            <p className="font-display text-lg font-semibold tabular-nums text-[#1A2820]">
              {weeklySummary.mealsWithCal > 0
                ? `${weeklySummary.totalCalories.toLocaleString()} kcal`
                : 'Unavailable'}
            </p>
            <p className="text-[11px] text-[#55645A] tabular-nums">
              {weeklySummary.mealsWithMacros > 0
                ? `Protein ${weeklySummary.totalProteinG}g · Carbs ${weeklySummary.totalCarbsG}g · Fat ${weeklySummary.totalFatG}g (${weeklySummary.mealsWithMacros}/${weeklySummary.totalMeals} meals included; incomplete recipes excluded)`
                : 'Macro totals unavailable for selected meals.'}
            </p>
            {state.preferences.mealCoverage.length < 3 && (
              <p className="text-[11px] text-[#55645A]">
                Meal coverage ({state.preferences.mealCoverage.join(', ')} only): totals apply to these meals, rather than a full day.
              </p>
            )}
          </div>
        </section>
      )}

      {/* Prepared Leftovers Section */}
      {activeLeftovers.length > 0 && (
        <section className="rounded-2xl border border-[#E2DBD0] bg-white p-5 space-y-3">
          <div>
            <h3 className="font-display text-base font-semibold text-[#1A2820]">
              Prepared Leftover Portions
            </h3>
            <p className="text-xs text-[#55645A]">
              Stored separately from raw pantry stock. Marking a leftover eaten updates prepared
              portions only and never deducts raw ingredients again.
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
                  className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-lg border border-[#1E4431] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#1E4431] hover:bg-[#1E4431] hover:text-[#FAF7F2] transition-colors whitespace-nowrap shrink-0"
                >
                  <Utensils className="h-3.5 w-3.5" />
                  Mark 1 portion eaten
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Empty State */}
      {state.plannedEvents.length === 0 ? (
        <div className="rounded-2xl border border-[#E2DBD0] bg-white p-8 sm:p-12 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#F3EDE2] text-[#1E4431]">
            <ChefHat className="h-6 w-6" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h3 className="font-display text-lg font-semibold text-[#1A2820]">
              No meals planned yet
            </h3>
            <p className="text-sm text-[#55645A]">
              Generate an AI weekly plan with Gemini + Vector RAG or load the demonstration sample
              week matched to your preferences ({state.preferences.peopleCount}{' '}
              {state.preferences.peopleCount === 1 ? 'person' : 'people'} ·{' '}
              {state.preferences.plannedDays} days).
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {onGenerateAiPlan && (
              <button
                type="button"
                disabled={isGeneratingAiPlan}
                onClick={() => onGenerateAiPlan({ forceFresh: false })}
                className="inline-flex items-center gap-2 rounded-xl border border-[#1E4431] bg-[#EAF2EC] px-5 py-2.5 text-sm font-semibold text-[#143022] hover:bg-[#DCE9DF] disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" />
                {isGeneratingAiPlan ? 'Generating AI Plan...' : 'Generate AI Plan'}
              </button>
            )}
            <button
              type="button"
              onClick={handleRequestLoadSampleWeek}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1E4431] px-5 py-2.5 text-sm font-semibold text-[#FAF7F2] hover:bg-[#143022] transition-colors"
            >
              Load sample week
            </button>
          </div>
        </div>
      ) : (
        <>
          <label className="block text-xs font-semibold text-[#55645A]">Find a meal or ingredient<input className="mt-2 w-full rounded-2xl border border-[#E2DBD0] bg-white px-4 py-3 text-sm" placeholder="Search your menu, e.g. chicken, rice, tofu…" value={mealSearch} onChange={e => setMealSearch(e.target.value)} /></label>
          {/* Day Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedDay('all')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                selectedDay === 'all'
                  ? 'bg-[#1E4431] text-[#FAF7F2]'
                  : 'border border-[#E2DBD0] bg-white text-[#55645A] hover:text-[#1A2820]'
              }`}
            >
              All Days ({state.plannedEvents.length})
            </button>
            {daysPresent.map(([dayIndex, dayLabel]) => (
              <button
                key={dayIndex}
                type="button"
                onClick={() => setSelectedDay(dayIndex)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  selectedDay === dayIndex
                    ? 'bg-[#1E4431] text-[#FAF7F2]'
                    : 'border border-[#E2DBD0] bg-white text-[#55645A] hover:text-[#1A2820]'
                }`}
              >
                {dayLabel}
              </button>
            ))}
          </div>

          {filteredEvents.length === 0 && <p className="rounded-2xl border border-[#E2DBD0] bg-white p-6 text-sm">No meals match this search and day. <button className="underline" onClick={() => {setMealSearch(''); setSelectedDay('all');}}>Clear filters</button></p>}
          {/* Meal Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredEvents.map((ev) => {
              const recipe = recipesMap.get(ev.recipeId);
              if (!recipe) return null;
              const estUsd = computeIllustrativeRecipeUsd(recipe, ev.plannedServings);
              const isCooked = ev.status === 'cooked';

              return (
                <article
                  key={ev.id}
                  className="flex flex-col justify-between rounded-2xl border border-[#E2DBD0] bg-white p-5 space-y-4"
                >
                  <RecipeArtwork recipe={recipe} />
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#55645A]">
                      <span>
                        {ev.dayLabel} · {ev.mealSlot} · {recipe.customCuisineLabel ?? recipe.cuisine}{' '}
                        ·{' '}
                        <span className="inline-flex items-center gap-1">
                          <Clock className="inline h-3 w-3" />
                          {recipe.prepMinutes} min
                        </span>
                      </span>
                      <div className="flex items-center gap-2 shrink-0">

                        {isCooked ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#1E4431] whitespace-nowrap">
                            <Check className="h-3.5 w-3.5" />
                            Cooked
                          </span>
                        ) : (
                          <span className="text-[#55645A] whitespace-nowrap">Planned</span>
                        )}
                      </div>
                    </div>

                    <h3 className="font-display text-lg font-semibold text-[#1A2820] leading-snug">
                      {recipe.title}
                    </h3>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-[#55645A]">
                      <div className="flex items-center gap-2">
                        <span>Servings:</span>
                        <div className="inline-flex items-center rounded-lg border border-[#E2DBD0] bg-[#FAF7F2]">
                          <button
                            type="button"
                            disabled={isCooked || ev.plannedServings <= 1}
                            onClick={() =>
                              onAdjustServings(ev.id, Math.max(1, ev.plannedServings - 1))
                            }
                            aria-label="Decrease servings"
                            className="p-1.5 text-[#1A2820] hover:bg-[#E7DFD1] disabled:opacity-40 rounded-l-lg"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="px-2.5 font-mono tabular-nums text-xs font-medium text-[#1A2820]">
                            {ev.plannedServings}
                          </span>
                          <button
                            type="button"
                            disabled={isCooked}
                            onClick={() => onAdjustServings(ev.id, ev.plannedServings + 1)}
                            aria-label="Increase servings"
                            className="p-1.5 text-[#1A2820] hover:bg-[#E7DFD1] disabled:opacity-40 rounded-r-lg"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      <span className="tabular-nums">
                        {estUsd !== null
                          ? `Sample portion value: ${formatIllustrativeMoney(
                              estUsd,
                              state.preferences.currency,
                            )}`
                          : 'Store price: Unavailable'}
                      </span>
                    </div>

                    <RecipeNutrition recipe={recipe} compact />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F3EDE2] pt-3.5">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setInspectEventId(ev.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2] whitespace-nowrap shrink-0"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        View recipe
                      </button>
                      {!isCooked && onReplaceSingleMeal && (
                        <button
                          type="button"
                          disabled={isReplacingMealId === ev.id}
                          onClick={() => onReplaceSingleMeal(ev)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E2DBD0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#55645A] hover:text-[#1A2820] hover:bg-[#FAF7F2] disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          <RefreshCw className="h-3 w-3" />
                          {isReplacingMealId === ev.id ? 'Replacing...' : 'Replace'}
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!isCooked ? (
                        <button
                          type="button"
                          onClick={() => setCookModalEvent(ev)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E4431] px-3.5 py-1.5 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022] transition-colors whitespace-nowrap shrink-0"
                        >
                          <ChefHat className="h-3.5 w-3.5" />
                          Cooked it
                        </button>
                      ) : (
                        <>
                          {ev.undoAvailable && (
                            <button
                              type="button"
                              onClick={() => onUndoCook(ev.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#C86432]/50 bg-[#F9EDE6] px-3 py-1.5 text-xs font-medium text-[#7D3512] hover:bg-[#F2DFD3] whitespace-nowrap shrink-0"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Undo cooking
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onCreateNewBatch(ev.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2] whitespace-nowrap shrink-0"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Cook new batch
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* Collapsible Presentation Evidence ("How this was made") & Live Prompt Comparison */}
      <section className="rounded-2xl border border-[#E2DBD0] bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => setEvidenceOpen((v) => !v)}
          aria-expanded={evidenceOpen}
          className="w-full flex items-center justify-between gap-3 px-5 py-4 text-left hover:bg-[#FAF7F2] transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <FlaskConical className="h-4 w-4 text-[#1E4431] shrink-0" />
            <div>
              <h3 className="font-display text-sm font-semibold text-[#1A2820]">
                How this was made (AI, Vector RAG &amp; Prompt Comparison Evidence)
              </h3>
              <p className="text-xs text-[#55645A]">
                Inspect Gemini models, retrieved RAG sources with cosine scores, validation checks,
                and live prompt evolution results.
              </p>
            </div>
          </div>
          {evidenceOpen ? (
            <ChevronUp className="h-4 w-4 text-[#55645A] shrink-0" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#55645A] shrink-0" />
          )}
        </button>

        {evidenceOpen && (
          <div className="border-t border-[#E2DBD0] p-5 sm:p-6 space-y-6 bg-[#FAF7F2]/50">
            {/* Last AI Plan Evidence */}
            <div className="space-y-3">
              <h4 className="font-display text-sm font-semibold text-[#1A2820]">
                Latest AI Plan Generation Trace
              </h4>
              {!state.lastPlanEvidence ? (
                <p className="rounded-xl border border-[#E2DBD0] bg-white px-4 py-3 text-xs text-[#55645A]">
                  No AI weekly plan has been generated yet. Click &ldquo;Generate AI Plan&rdquo;
                  above to record live model, embedding, validation, and token telemetry.
                </p>
              ) : (
                <div className="rounded-xl border border-[#E2DBD0] bg-white p-4 space-y-4 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <span className="text-[#55645A] block">Generation Model</span>
                      <span className="font-mono font-semibold text-[#1A2820]">
                        {state.lastPlanEvidence.model}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#55645A] block">Embedding Model</span>
                      <span className="font-mono font-semibold text-[#1A2820]">
                        {state.lastPlanEvidence.embeddingModel}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#55645A] block">Validation Outcome</span>
                      <span className="font-semibold text-[#1E4431]">
                        {state.lastPlanEvidence.validationOutcome} (repair:{' '}
                        {state.lastPlanEvidence.repairAttempted ? '1' : '0'})
                      </span>
                    </div>
                    <div>
                      <span className="text-[#55645A] block">Tokens / Cache</span>
                      <span className="font-mono tabular-nums text-[#1A2820]">
                        {state.lastPlanEvidence.usageMetadata?.totalTokenCount ?? '—'} total ·{' '}
                        {state.lastPlanEvidence.cachedHit ? 'Cached hit' : 'Live call'}
                      </span>
                    </div>
                  </div>

                  <div>
                    <span className="text-[#55645A]">
                      Vector RAG Used: <strong>{state.lastPlanEvidence.usedRetrievedContext ? 'Yes' : 'No'}</strong> · Query:{' '}
                      <span className="italic">{state.lastPlanEvidence.retrievalQuery}</span>
                    </span>
                  </div>

                  {state.lastPlanEvidence.retrievedDocs.length > 0 && (
                    <div className="overflow-x-auto rounded-lg border border-[#E2DBD0]">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-[#F3EDE2]/60 text-[#55645A] border-b border-[#E2DBD0]">
                          <tr>
                            <th className="px-3 py-2 font-medium">Doc ID</th>
                            <th className="px-3 py-2 font-medium">Category</th>
                            <th className="px-3 py-2 font-medium">Source</th>
                            <th className="px-3 py-2 font-medium text-right">Cosine Score</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F3EDE2]">
                          {state.lastPlanEvidence.retrievedDocs.map((d) => (
                            <tr key={d.docId}>
                              <td className="px-3 py-2 font-mono text-[#1A2820]">{d.docId}</td>
                              <td className="px-3 py-2 text-[#55645A]">{d.categoryLabel}</td>
                              <td className="px-3 py-2">
                                <a
                                  href={d.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[#1E4431] hover:underline inline-flex items-center gap-1 font-medium"
                                >
                                  <span>{d.title}</span>
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                                <span className="block text-[10px] text-[#55645A]">
                                  {d.publisher} · Accessed {d.accessedAt}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">
                                {d.similarityScore.toFixed(4)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Live Prompt Evolution Comparison */}
            <div className="space-y-3 border-t border-[#E2DBD0] pt-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="font-display text-sm font-semibold text-[#1A2820]">
                    Prompt Evolution Comparison (Initial vs Refined vs Final)
                  </h4>
                  <p className="text-xs text-[#55645A]">
                    Compare saved prompt revisions, or test zero-shot versus few-shot. Live runs use your API quota.
                  </p>
                </div>
                {onRunPromptComparison && (
                  <div className="flex gap-2 flex-wrap"><button type="button" disabled={isRunningPromptComparison} onClick={() => onRunPromptComparison('shots')} className="rounded-xl border border-[#1E4431] px-4 py-2 text-xs font-semibold text-[#1E4431] disabled:opacity-50">Run zero-shot / few-shot comparison</button>
                  <button
                    type="button"
                    disabled={isRunningPromptComparison}
                    onClick={() => onRunPromptComparison('evolution')}
                    className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-xl bg-[#1E4431] px-4 py-2 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022] disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <FlaskConical className="h-3.5 w-3.5" />
                    {isRunningPromptComparison
                      ? 'Running Live Comparison...'
                      : 'Run revision comparison'}
                  </button>
                </div>)}
              </div>
              <details className="text-xs"><summary className="cursor-pointer font-semibold">Zero-shot and few-shot examples</summary><p className="mt-2">Zero-shot uses instructions with no worked examples. Few-shot adds these 3 synthetic input/output demonstrations to the same request. Examples illustrate formatting; they are not measured AI results.</p>{FEW_SHOT_EXAMPLES.map((e,i)=><details key={i} className="mt-2"><summary>Example {i+1}: {e.input}</summary><pre className="whitespace-pre-wrap overflow-auto max-h-64 text-[10px]">{JSON.stringify(e.output,null,2)}</pre></details>)}</details>

              {promptComparisonError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#C86432]/40 bg-[#F9EDE6] px-4 py-3 text-xs text-[#7D3512]"
                >
                  {promptComparisonError}
                </div>
              )}

              {state.lastPromptComparison && (
                <div className="rounded-xl border border-[#E2DBD0] bg-white p-4 space-y-3 text-xs">
                  <p className="text-[#55645A]">
                    <strong>Benchmark scenario:</strong> {state.lastPromptComparison.scenarioSummary}
                  </p>
                  <p>{state.lastPromptComparison.repairPolicy}</p>
                  <div className="overflow-x-auto rounded-lg border border-[#E2DBD0]">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-[#F3EDE2]/60 text-[#55645A] border-b border-[#E2DBD0]">
                        <tr>
                          <th className="px-3 py-2 font-medium">Prompt Version</th>
                          <th className="px-3 py-2 font-medium">Validation</th>
                          <th className="px-3 py-2 font-medium">Exclusions</th>
                          <th className="px-3 py-2 font-medium">Variety</th>
                          <th className="px-3 py-2 font-medium">Origins (S / A / G)</th>
                          <th className="px-3 py-2 font-medium text-right">Tokens / Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F3EDE2]">
                        {state.lastPromptComparison.versions.map((v) => (
                          <tr key={v.version} className="align-top">
                            <td className="px-3 py-2.5">
                              <span className="font-semibold text-[#1A2820] block">{v.label}</span>
                              <span className="text-[10px] text-[#55645A] block mt-0.5">
                                {v.promptSummary}
                              </span>
                            </td>
                            <td className="px-3 py-2.5">
                              <span
                                className={`inline-block rounded px-1.5 py-0.5 font-semibold ${
                                  v.valid
                                    ? 'bg-[#EAF2EC] text-[#143022]'
                                    : 'bg-[#F9EDE6] text-[#7D3512]'
                                }`}
                              >
                                {v.valid
                                  ? v.repairNeeded
                                    ? 'Passed (1 repair)'
                                    : 'Passed'
                                  : `Failed (${v.validationErrors.length})`}
                              </span>
                              {v.validationErrors.length > 0 && (
                                <span className="block text-[10px] text-[#7D3512] mt-1">
                                  {v.validationErrors[0]}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 font-mono tabular-nums">
                              {v.exclusionViolations.length === 0 ? (
                                <span className="text-[#1E4431]">0 violations</span>
                              ) : (
                                <span className="text-[#7D3512]">
                                  {v.exclusionViolations.length} violation(s)
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 tabular-nums">
                              {v.uniqueMealCount} / {v.totalMeals} unique
                            </td>
                            <td className="px-3 py-2.5 font-mono tabular-nums">
                              {v.originBreakdown.source_based} / {v.originBreakdown.ai_adapted} /{' '}
                              {v.originBreakdown.ai_generated}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                              {v.usageMetadata?.totalTokenCount ?? '—'} tok · {v.latencyMs}ms
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <details><summary className="cursor-pointer font-semibold">Exact prompts, outputs and validation evidence</summary>
                    <p className="mt-2">Run: {state.lastPromptComparison.ranAt} · Model: {state.lastPromptComparison.model}. A single comparison is illustrative; it does not prove general superiority.</p>
                    {state.lastPromptComparison.versions.map(v=><details key={v.version} className="mt-2"><summary>{v.label}</summary><pre className="max-h-80 overflow-auto whitespace-pre-wrap text-[10px]">{JSON.stringify({prompt:v.promptText,outputs:v.rawOutputs,validationErrors:v.validationErrors,repairUsed:v.repairNeeded},null,2)}</pre></details>)}
                  </details>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Recipe Detail Modal */}
      {inspectEvent && inspectRecipe && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#143022]/45 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="recipe-detail-title"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E2DBD0] bg-white shadow-xl">
            <div className="sticky top-0 flex items-start justify-between gap-4 border-b border-[#E2DBD0] bg-white px-6 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#55645A]">
                  <span>
                    {inspectEvent.dayLabel} · {inspectEvent.mealSlot} ·{' '}
                    {inspectRecipe.customCuisineLabel ?? inspectRecipe.cuisine} ·{' '}
                    {inspectRecipe.prepMinutes} min · Spice: {inspectRecipe.spiceLevel}
                  </span>

                </div>
                <h3
                  id="recipe-detail-title"
                  className="font-display text-xl font-semibold text-[#1A2820] mt-0.5"
                >
                  {inspectRecipe.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectEventId(null)}
                aria-label="Close recipe"
                className="rounded-lg p-2 text-[#55645A] hover:bg-[#F3EDE2]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <RecipeArtwork recipe={inspectRecipe} />
            <div className="p-6 space-y-6">
              <RecipeNutrition recipe={inspectRecipe} customIngredients={state.customIngredients} />
              <details className="rounded-xl bg-[#FAF7F2] border border-[#E2DBD0] px-4 py-3 text-xs text-[#55645A] space-y-1.5">
                <summary className="cursor-pointer font-medium">About this recipe</summary>
                <p className="mt-3">Origin: {ORIGIN_BADGE[inspectRecipe.originType ?? 'sample'].label}.</p>
                <p>{inspectRecipe.originNote || inspectRecipe.sampleNote}</p>
              </details>

              {inspectRecipe.supportingSources && inspectRecipe.supportingSources.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-[#1A2820]">
                    Supporting Reference Sources
                  </h4>
                  <ul className="space-y-1.5">
                    {inspectRecipe.supportingSources.map((src) => (
                      <li
                        key={src.docId}
                        className="rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-xs"
                      >
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[#1E4431] hover:underline inline-flex items-center gap-1"
                        >
                          <span>{src.title}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        <span className="block text-[11px] text-[#55645A]">
                          {src.publisher} · Accessed {src.accessedAt}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <h4 className="text-sm font-semibold text-[#1A2820] mb-2.5">
                  Ingredients (for {inspectEvent.plannedServings} servings)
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
                        className="flex items-center justify-between px-4 py-2.5 text-sm"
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
                <h4 className="text-sm font-semibold text-[#1A2820] mb-2.5">Preparation Steps</h4>
                <ol className="cooking-steps space-y-3 text-sm text-[#1A2820]">
                  {inspectRecipe.steps.map((step, i) => (
                    <li key={i} className="leading-relaxed flex gap-3 rounded-xl bg-[#FAF7F2] p-4">
                      <span className="step-number">{i + 1}</span><span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>

              {replaceMealError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#C86432]/40 bg-[#F9EDE6] px-4 py-2.5 text-xs text-[#7D3512]"
                >
                  {replaceMealError}
                </div>
              )}

              <div className="rounded-xl border border-[#E2DBD0] bg-[#FAF7F2] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  {inspectEvent.status === 'planned' && onReplaceSingleMeal ? (
                    <button
                      type="button"
                      disabled={isReplacingMealId === inspectEvent.id}
                      onClick={() => onReplaceSingleMeal(inspectEvent)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E4431] px-3.5 py-2 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022] disabled:opacity-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      {isReplacingMealId === inspectEvent.id
                        ? 'Replacing this meal...'
                        : 'Replace this meal'}
                    </button>
                  ) : (
                    <span className="text-[#55645A]">
                      {inspectEvent.status === 'cooked'
                        ? 'Already cooked — undo cooking before replacing.'
                        : 'Single-meal replacement ready'}
                    </span>
                  )}
                </div>

                {onAskAboutRecipe && (
                  <button
                    type="button"
                    onClick={() => onAskAboutRecipe(inspectRecipe)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E4431]/30 bg-white px-3 py-2 text-xs font-medium text-[#1E4431] hover:bg-[#EAF2EC]"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Ask Haul-E about this recipe
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pre-Cook Confirmation Modal */}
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
          onGoToKitchen={() => {
            setCookModalEvent(null);
            onGoToKitchen();
          }}
        />
      )}
    </div>
  );
};
