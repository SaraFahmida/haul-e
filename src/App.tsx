/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  CalendarDays,
  Leaf,
  Check,
  ChefHat,
  Home,
  Menu,
  MessageSquare,
  Shield,
  ShoppingBasket,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { AskHaulEPanel, type SelectedRecipeContext } from './components/AskHaulEPanel';
import { NutritionView } from './components/NutritionView';
import { CookView } from './components/CookView';
import { GroceriesView } from './components/GroceriesView';
import { HomeView, type AppSection } from './components/HomeView';
import { MyKitchenView } from './components/MyKitchenView';
import { NotificationsView } from './components/NotificationsView';
import { PreferencesView } from './components/PreferencesView';
import { planSourceRecipe } from './domain/sourcePlanning';
import { PrivacySettingsView } from './components/PrivacySettingsView';
import { WeeklyPlanView } from './components/WeeklyPlanView';
import type {
  AiChatRequest,
  AiPlanGenerateRequest,
  AiPlanReplaceMealRequest,
  ChatMessageTurn,
  ChatProposalCard,
  CompactInventoryItem,
  PlanGenerationEvidence,
  PromptComparisonRun,
  ProposedWeeklyPlan,
} from './domain/aiTypes';
import { validateProposalFreshness } from './domain/aiStateFingerprint';
import { ApiClientError, fetchJsonApi } from './domain/apiClient';
import {
  buildIngredientLookup,
  buildRecipeLookup,
  createSampleWeekPlan,
} from './domain/catalogue';
import {
  assessPlannedMealsReadiness,
  confirmCookingEvent,
  createNewBatchEvent,
  eatLeftoverPortion,
  undoCookingEvent,
} from './domain/cooking';
import {
  assessGroceryCompletion,
  confirmGroceryPurchase,
  type ConfirmGroceryPurchaseInput,
} from './domain/grocery';
import {
  correctIngredientStock,
  discardFromLot,
  generateId,
  getIngredientStockSummary,
  getTodayDateString,
  quickAddInventoryLot,
  recordUsedElsewhere,
  undoManualInventoryTransaction,
} from './domain/inventory';
import {
  markAllNotificationsRead,
  markNotificationRead,
  recomputeNotifications,
} from './domain/notifications';
import {
  createInitialState,
  importStateFromJson,
  LocalStorageAdapter,
} from './domain/storage';
import type {
  CanonicalIngredient,
  DemoRecipe,
  HaulEState,
  LowStockThresholds,
  PlannedCookingEvent,
  RecipeIngredient,
  SupportedInputUnit,
  UserPreferences,
} from './domain/types';

type NavSection = AppSection;

const PROGRESS_STEPS: Array<{
  id: Extract<NavSection, 'preferences' | 'plan' | 'groceries' | 'cook'>;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'preferences', label: 'Preferences', icon: SlidersHorizontal },
  { id: 'plan', label: 'Weekly Plan', icon: CalendarDays },
  { id: 'groceries', label: 'Groceries', icon: ShoppingBasket },
  { id: 'cook', label: 'Cook', icon: ChefHat },
];

const SECONDARY_NAV_ITEMS: Array<{
  id: Extract<NavSection, 'kitchen' | 'nutrition' | 'notifications' | 'privacy'>;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'nutrition', label: 'Nutrition', icon: Leaf },
  { id: 'kitchen', label: 'My Kitchen', icon: ChefHat },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'privacy', label: 'Privacy & Settings', icon: Shield },
];

const SECTION_LABELS: Record<NavSection, string> = {
  home: 'Home',
  nutrition: 'Nutrition',
  preferences: 'My Preferences',
  plan: 'Weekly Plan',
  groceries: 'Groceries',
  cook: 'Cook',
  kitchen: 'My Kitchen',
  notifications: 'Notifications',
  privacy: 'Privacy & Settings',
};

function buildCompactStockSummary(state: HaulEState): CompactInventoryItem[] {
  const ingLookup = buildIngredientLookup(state.customIngredients);
  const todayDate = new Date();
  const today = getTodayDateString(todayDate);
  const cutoffDate = new Date(todayDate);
  cutoffDate.setDate(cutoffDate.getDate() + (state.preferences.expiryWarningDays || 3));
  const cutoff = getTodayDateString(cutoffDate);
  const result: CompactInventoryItem[] = [];

  for (const ing of ingLookup.values()) {
    const summary = getIngredientStockSummary(state.lots, ing.id, today);
    if (summary.availableQty <= 0) continue;
    const earliest =
      summary.activeLots.find((l) => l.expiryDate && l.expiryDate !== '')?.expiryDate ?? null;
    result.push({
      ingredientId: ing.id,
      name: ing.name,
      availableQty: summary.availableQty,
      canonicalUnit: ing.canonicalUnit,
      earliestExpiryDate: earliest,
      expiringSoon: Boolean(earliest && earliest <= cutoff),
    });
  }
  return result;
}

function mergeCustomIngredientsList(
  existing: CanonicalIngredient[],
  toAdd: CanonicalIngredient[],
): CanonicalIngredient[] {
  if (toAdd.length === 0) return existing;
  const map = new Map(existing.map((i) => [i.id, i]));
  for (const item of toAdd) {
    if (!map.has(item.id)) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

function mergeGeneratedRecipesList(
  existing: DemoRecipe[] | undefined,
  toAdd: DemoRecipe[],
): DemoRecipe[] {
  const map = new Map((existing ?? []).map((r) => [r.id, r]));
  for (const r of toAdd) {
    map.set(r.id, r);
  }
  return Array.from(map.values());
}

export default function App() {
  const storageAdapter = useMemo(() => new LocalStorageAdapter(), []);

  const [state, setState] = useState<HaulEState>(() => {
    const loaded = storageAdapter.load();
    return loaded ?? createInitialState();
  });

  const [activeNav, setActiveNav] = useState<NavSection>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [preferencesSavedNotice, setPreferencesSavedNotice] = useState<string | null>(null);

  // AI Planner state
  const [isGeneratingAiPlan, setIsGeneratingAiPlan] = useState(false);
  const [aiPlanError, setAiPlanError] = useState<string | null>(null);
  const [isReplacingMealId, setIsReplacingMealId] = useState<string | null>(null);
  const [replaceMealError, setReplaceMealError] = useState<string | null>(null);
  const [isRunningPromptComparison, setIsRunningPromptComparison] = useState(false);
  const [promptComparisonError, setPromptComparisonError] = useState<string | null>(null);

  // Ask Haul-E drawer state
  const [chatOpen, setChatOpen] = useState(false);
  const [selectedRecipeContext, setSelectedRecipeContext] = useState<SelectedRecipeContext | null>(
    null,
  );
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatFailedStep, setChatFailedStep] = useState<string | null>(null);

  const scrollToTop = useCallback(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      try {
        window.scrollTo({ top: 0, behavior: 'auto' });
      } catch {
        // ignore unsupported scrollTo environments
      }
    }
  }, []);

  // Persist every deterministic state update to StorageAdapter
  useEffect(() => {
    storageAdapter.save(state);
  }, [state, storageAdapter]);

  const unreadCount = useMemo(
    () => state.notifications.filter((n) => !n.read).length,
    [state.notifications],
  );

  const preferencesChangedSincePlan = Boolean(
    state.planLoadedAt &&
      state.preferences.updatedAt &&
      state.planPreferencesSnapshotUpdatedAt &&
      state.preferences.updatedAt > state.planPreferencesSnapshotUpdatedAt,
  );

  const groceryStatus = useMemo(() => assessGroceryCompletion(state), [state]);

  const groceriesPartial = groceryStatus.partial;

  const stepCompleted = useMemo(
    () => ({
      preferences: state.preferences.saved,
      plan: state.plannedEvents.length > 0,
      groceries: groceryStatus.allCovered,
      cook: state.plannedEvents.some((e) => e.status === 'cooked'),
    }),
    [state.preferences.saved, state.plannedEvents, groceryStatus.allCovered],
  );

  const navigate = useCallback(
    (section: NavSection) => {
      setActiveNav(section);
      setMobileMenuOpen(false);
      if (section !== 'plan') {
        setPreferencesSavedNotice(null);
      }
      scrollToTop();
    },
    [scrollToTop],
  );

  // Preferences
  const handleSavePreferences = useCallback(
    (nextPrefs: UserPreferences) => {
      setState((prev) => ({
        ...prev,
        preferences: nextPrefs,
      }));
      setPreferencesSavedNotice(
        state.plannedEvents.length > 0
          ? 'Preferences saved — your existing Weekly Plan was kept unchanged.'
          : 'Preferences saved.',
      );
      navigate('plan');
    },
    [state.plannedEvents.length, navigate],
  );

  // Weekly Plan (Sample Week)
  const handleLoadSampleWeek = useCallback(() => {
    setAiPlanError(null);
    setState((prev) => {
      const now = new Date().toISOString();
      const cookedEvents = prev.plannedEvents.filter((ev) => ev.status === 'cooked');
      const { events, notices } = createSampleWeekPlan(
        prev.preferences,
        () => generateId('cook'),
        cookedEvents,
      );
      return {
        ...prev,
        plannedEvents: events,
        planNotices: notices,
        planLoadedAt: now,
        planPreferencesSnapshotUpdatedAt: prev.preferences.updatedAt ?? now,
      };
    });
  }, []);

  // AI Weekly Plan Proposal
  const handleGenerateAiPlan = useCallback(
    async (options?: { forceFresh?: boolean }) => {
      if (isGeneratingAiPlan) return;
      setIsGeneratingAiPlan(true);
      setAiPlanError(null);

      try {
        const recipesMap = buildRecipeLookup(state.generatedRecipes ?? []);
        const reservedCookedSlots = state.plannedEvents
          .filter((ev) => ev.status === 'cooked')
          .map((ev) => ({
            dayIndex: ev.dayIndex,
            mealSlot: ev.mealSlot,
            recipeId: ev.recipeId,
            recipeTitle: recipesMap.get(ev.recipeId)?.title ?? ev.recipeId,
          }));

        const payload: AiPlanGenerateRequest = {
          preferences: state.preferences,
          customIngredients: state.customIngredients,
          availableStock: buildCompactStockSummary(state),
          reservedCookedSlots,
          forceFresh: Boolean(options?.forceFresh),
        };

        const body = await fetchJsonApi<{ proposal?: ProposedWeeklyPlan; error?: string }>(
          '/api/ai/plan/generate',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          },
        );
        if (!body.proposal) {
          throw new Error(body.error ?? 'AI planner returned no proposal.');
        }

        setState((prev) => ({
          ...prev,
          proposedPlan: body.proposal!,
          lastPlanEvidence: body.proposal!.evidence,
        }));
      } catch (err) {
        setAiPlanError(err instanceof Error ? err.message : 'Failed to generate AI weekly plan.');
      } finally {
        setIsGeneratingAiPlan(false);
      }
    },
    [isGeneratingAiPlan, state],
  );

  const handleAcceptProposedPlan = useCallback(() => {
    setState((prev) => {
      const proposal = prev.proposedPlan;
      if (!proposal) return prev;
      const now = new Date().toISOString();
      const cookedEvents = prev.plannedEvents.filter((ev) => ev.status === 'cooked');
      const cookedKeys = new Set(cookedEvents.map((ev) => `${ev.dayIndex}:${ev.mealSlot}`));
      const acceptedUncooked = proposal.events.filter(
        (ev) => !cookedKeys.has(`${ev.dayIndex}:${ev.mealSlot}`),
      );
      const mergedEvents = [...cookedEvents, ...acceptedUncooked].sort(
        (a, b) => a.dayIndex - b.dayIndex,
      );

      return {
        ...prev,
        customIngredients: mergeCustomIngredientsList(
          prev.customIngredients,
          proposal.newCustomIngredients,
        ),
        generatedRecipes: mergeGeneratedRecipesList(prev.generatedRecipes, proposal.recipes),
        plannedEvents: mergedEvents,
        planNotices: proposal.notices,
        planLoadedAt: now,
        planPreferencesSnapshotUpdatedAt:
          proposal.preferencesSnapshotUpdatedAt ?? prev.preferences.updatedAt ?? now,
        lastPlanEvidence: proposal.evidence,
        proposedPlan: null,
      };
    });
  }, []);

  const handleDiscardProposedPlan = useCallback(() => {
    setState((prev) => ({
      ...prev,
      proposedPlan: null,
    }));
  }, []);

  const handleReplaceSingleMeal = useCallback(
    async (targetEvent: PlannedCookingEvent): Promise<{ ok: boolean; error?: string }> => {
      if (isReplacingMealId) return { ok: false, error: 'Replacement already in progress.' };
      if (targetEvent.status !== 'planned') {
        return { ok: false, error: 'Only uncooked meals can be replaced.' };
      }

      setIsReplacingMealId(targetEvent.id);
      setReplaceMealError(null);

      try {
        const recipesMap = buildRecipeLookup(state.generatedRecipes ?? []);
        const currentTitle = recipesMap.get(targetEvent.recipeId)?.title ?? targetEvent.recipeId;
        const existingTitles = Array.from(
          new Set(
            state.plannedEvents
              .map((e) => recipesMap.get(e.recipeId)?.title)
              .filter((t): t is string => Boolean(t)),
          ),
        );

        const payload: AiPlanReplaceMealRequest = {
          preferences: state.preferences,
          customIngredients: state.customIngredients,
          availableStock: buildCompactStockSummary(state),
          targetEvent: {
            eventId: targetEvent.id,
            dayIndex: targetEvent.dayIndex,
            dayLabel: targetEvent.dayLabel,
            mealSlot: targetEvent.mealSlot,
            plannedServings: targetEvent.plannedServings,
            currentRecipeId: targetEvent.recipeId,
            currentRecipeTitle: currentTitle,
          },
          existingPlanRecipeTitles: existingTitles,
        };

        const body = await fetchJsonApi<{
          recipe?: DemoRecipe;
          newCustomIngredients?: CanonicalIngredient[];
          evidence?: PlanGenerationEvidence;
          error?: string;
        }>('/api/ai/plan/replace-meal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        if (!body.recipe) {
          throw new Error(body.error ?? 'Replacement returned no recipe.');
        }

        const newRecipe = body.recipe;
        setState((prev) => ({
          ...prev,
          customIngredients: mergeCustomIngredientsList(
            prev.customIngredients,
            body.newCustomIngredients ?? [],
          ),
          generatedRecipes: mergeGeneratedRecipesList(prev.generatedRecipes, [newRecipe]),
          plannedEvents: prev.plannedEvents.map((ev) =>
            ev.id === targetEvent.id && ev.status === 'planned'
              ? { ...ev, recipeId: newRecipe.id }
              : ev,
          ),
          lastPlanEvidence: body.evidence ?? prev.lastPlanEvidence,
        }));

        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to replace meal.';
        setReplaceMealError(msg);
        return { ok: false, error: msg };
      } finally {
        setIsReplacingMealId(null);
      }
    },
    [isReplacingMealId, state],
  );

  const handleRunPromptComparison = useCallback(async (mode: 'evolution' | 'shots' = 'evolution') => {
    if (isRunningPromptComparison) return;
    setIsRunningPromptComparison(true);
    setPromptComparisonError(null);
    try {
      const body = await fetchJsonApi<{
        comparison?: PromptComparisonRun;
        error?: string;
      }>('/api/ai/prompt-comparison', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode }) });
      if (!body.comparison) {
        throw new Error(body.error ?? 'Prompt comparison returned no result.');
      }
      setState((prev) => ({
        ...prev,
        lastPromptComparison: body.comparison!,
      }));
    } catch (err) {
      setPromptComparisonError(
        err instanceof Error ? err.message : 'Could not run prompt comparison.',
      );
    } finally {
      setIsRunningPromptComparison(false);
    }
  }, [isRunningPromptComparison]);

  // Ask Haul-E Chat
  const handleAskAboutRecipe = useCallback(
    (recipe: DemoRecipe) => {
      const ingLookup = buildIngredientLookup(state.customIngredients);
      const summary = recipe.ingredients.map((item) => {
        const name = ingLookup.get(item.ingredientId)?.name ?? item.ingredientId;
        return `${name} (${item.quantity} ${item.unit})`;
      });
      setSelectedRecipeContext({
        id: recipe.id,
        title: recipe.title,
        cuisine: recipe.customCuisineLabel ?? recipe.cuisine,
        mealSlot: recipe.mealSlot,
        baseServings: recipe.baseServings,
        prepMinutes: recipe.prepMinutes,
        originType: recipe.originType ?? 'sample',
        ingredientsSummary: summary,
        steps: recipe.steps,
      });
      setChatOpen(true);
    },
    [state.customIngredients],
  );

  const handleSendChatQuestion = useCallback(
    async (question: string) => {
      const trimmed = question.trim();
      if (!trimmed || isSendingChat) return;

      const nowDate = new Date();
      const currentLocalDate = getTodayDateString(nowDate);
      const currentLocalTime = nowDate.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      let timeZone = 'UTC';
      try {
        timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      } catch {
        timeZone = 'UTC';
      }

      // Send prior turns only (never include the current userTurn twice in history)
      const priorHistory = (state.chatHistory ?? [])
        .filter((t) => !t.error && t.content.trim().length > 0)
        .slice(-10)
        .map((t) => ({
          role: t.role,
          content: t.content,
        }));

      const userTurn: ChatMessageTurn = {
        id: generateId('chat_u'),
        role: 'user',
        content: trimmed,
        createdAt: nowDate.toISOString(),
      };

      setChatError(null);
      setChatFailedStep(null);
      setIsSendingChat(true);
      setState((prev) => ({
        ...prev,
        chatHistory: [...(prev.chatHistory ?? []), userTurn],
      }));

      try {
        // Keep payload lean: strip previous chat history & large telemetry blobs already sent separately
        const compactStateSnapshot = {
          ...state,
          chatHistory: undefined,
          lastPlanEvidence: undefined,
          lastPromptComparison: undefined,
          proposedPlan: undefined,
        };

        const payload: AiChatRequest = {
          question: trimmed,
          history: priorHistory,
          preferences: state.preferences,
          availableStock: buildCompactStockSummary(state),
          currentLocalDate,
          currentLocalTime,
          timeZone,
          stateSnapshot: compactStateSnapshot,
          selectedRecipe: selectedRecipeContext,
        };

        const body = await fetchJsonApi<{
          message?: ChatMessageTurn;
          error?: string;
          failedStep?: string;
          details?: { failedStep?: string };
        }>('/api/ai/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!body.message) {
          const step = body.failedStep ?? body.details?.failedStep ?? null;
          setChatFailedStep(step);
          throw new Error(body.error ?? 'Chat response omitted assistant message.');
        }

        setState((prev) => ({
          ...prev,
          chatHistory: [...(prev.chatHistory ?? []), body.message!],
        }));
      } catch (err) {
        if (err instanceof ApiClientError && err.failedStep) {
          setChatFailedStep(err.failedStep);
        }
        setChatError(err instanceof Error ? err.message : 'Could not reach Ask Haul-E.');
      } finally {
        setIsSendingChat(false);
      }
    },
    [isSendingChat, selectedRecipeContext, state],
  );

  const handleConfirmChatProposal = useCallback(
    (turnId: string, proposalId: string): void => {
      setState((prev) => {
        const history = prev.chatHistory ?? [];
        const turnIdx = history.findIndex((t) => t.id === turnId);
        if (turnIdx === -1) {

          return prev;
        }
        const turn = history[turnIdx];
        const card = turn.proposals?.find((p) => p.proposalId === proposalId);
        if (!card) {

          return prev;
        }

        const today = getTodayDateString();
        const freshness = validateProposalFreshness(prev, card, today);
        const updateCardInHistory = (
          baseState: HaulEState,
          patch: Partial<ChatProposalCard>,
        ): HaulEState => ({
          ...baseState,
          chatHistory: (baseState.chatHistory ?? []).map((t) =>
            t.id !== turnId
              ? t
              : {
                  ...t,
                  proposals: (t.proposals ?? []).map((p) =>
                    p.proposalId === proposalId ? ({ ...p, ...patch } as ChatProposalCard) : p,
                  ),
                },
          ),
        });

        if (!freshness.ok) {

          return updateCardInHistory(prev, {
            status: 'stale',
            resolutionNote: freshness.staleReason,
          });
        }

        let nextDomainState: HaulEState | null = null;
        let resolutionNote = 'Confirmed and saved.';

        if (card.kind === 'purchase') {
          const res = confirmGroceryPurchase(prev, card.payload, today);
          if (!res.ok) {

            return updateCardInHistory(prev, { status: 'stale', resolutionNote: res.error });
          }
          nextDomainState = res.state;
          resolutionNote = `Recorded ${card.displayItems.length} purchased item(s) in My Kitchen.`;
        } else if (card.kind === 'stock_correction') {
          let res;
          if (card.actionType === 'quick_add') {
            res = quickAddInventoryLot(
              prev,
              {
                ingredientId: card.ingredientId,
                quantity: card.quantity ?? 0,
                unit: card.unit ?? 'g',
                purchaseDate: card.purchaseDate,
                expiryDate: card.expiryDate,
                note: card.note,
              },
              today,
            );
          } else if (card.actionType === 'correct_stock') {
            res = correctIngredientStock(
              prev,
              {
                ingredientId: card.ingredientId,
                newQuantity: card.newQuantity ?? 0,
                unit: card.unit ?? 'g',
                note: card.note,
              },
              today,
            );
          } else if (card.actionType === 'used_elsewhere') {
            res = recordUsedElsewhere(
              prev,
              {
                ingredientId: card.ingredientId,
                quantity: card.quantity ?? 0,
                unit: card.unit ?? 'g',
                note: card.note,
              },
              today,
            );
          } else {
            res = discardFromLot(
              prev,
              {
                lotId: card.lotId ?? '',
                quantity: card.quantity,
                note: card.note,
              },
              today,
            );
          }
          if (!res.ok) {

            return updateCardInHistory(prev, { status: 'stale', resolutionNote: res.error });
          }
          nextDomainState = res.state;
          resolutionNote = `Inventory updated for ${card.ingredientName}.`;
        } else if (card.kind === 'cook') {
          const res = confirmCookingEvent(prev, card.payload, today);
          if (!res.ok) {

            return updateCardInHistory(prev, { status: 'stale', resolutionNote: res.error });
          }
          nextDomainState = res.state;
          resolutionNote = `Cooked "${card.recipeTitle}" and deducted ingredients FIFO.`;
        } else if (card.kind === 'replace_meal') {
          nextDomainState = {
            ...prev,
            customIngredients: mergeCustomIngredientsList(
              prev.customIngredients,
              card.newCustomIngredients,
            ),
            generatedRecipes: mergeGeneratedRecipesList(prev.generatedRecipes, [card.newRecipe]),
            plannedEvents: prev.plannedEvents.map((ev) =>
              ev.id === card.targetEventId && ev.status === 'planned'
                ? { ...ev, recipeId: card.newRecipe.id }
                : ev,
            ),
            lastPlanEvidence: card.evidence ?? prev.lastPlanEvidence,
          };
          resolutionNote = `Replaced ${card.dayLabel} ${card.mealSlot} with "${card.newRecipe.title}".`;
        } else if (card.kind === 'weekly_plan') {
          const now = new Date().toISOString();
          const proposal = card.proposedPlan;
          const cookedEvents = prev.plannedEvents.filter((ev) => ev.status === 'cooked');
          const cookedKeys = new Set(cookedEvents.map((ev) => `${ev.dayIndex}:${ev.mealSlot}`));
          const acceptedUncooked = proposal.events.filter(
            (ev) => !cookedKeys.has(`${ev.dayIndex}:${ev.mealSlot}`),
          );
          const mergedEvents = [...cookedEvents, ...acceptedUncooked].sort(
            (a, b) => a.dayIndex - b.dayIndex,
          );
          nextDomainState = {
            ...prev,
            customIngredients: mergeCustomIngredientsList(
              prev.customIngredients,
              proposal.newCustomIngredients,
            ),
            generatedRecipes: mergeGeneratedRecipesList(prev.generatedRecipes, proposal.recipes),
            plannedEvents: mergedEvents,
            planNotices: proposal.notices,
            planLoadedAt: now,
            planPreferencesSnapshotUpdatedAt:
              proposal.preferencesSnapshotUpdatedAt ?? prev.preferences.updatedAt ?? now,
            lastPlanEvidence: proposal.evidence,
          };
          resolutionNote = `Saved new weekly plan (${acceptedUncooked.length} uncooked meal(s) updated).`;
        }

        if (!nextDomainState) {
          return prev;
        }

        const withAudit: HaulEState = {
          ...nextDomainState,
          processedAiProposalIds: [
            ...(nextDomainState.processedAiProposalIds ?? []),
            card.proposalId,
          ],
        };
        return updateCardInHistory(withAudit, {
          status: 'confirmed',
          resolutionNote,
        });
      });

    },
    [],
  );

  const handleCancelChatProposal = useCallback((turnId: string, proposalId: string) => {
    setState((prev) => ({
      ...prev,
      chatHistory: (prev.chatHistory ?? []).map((t) =>
        t.id !== turnId
          ? t
          : {
              ...t,
              proposals: (t.proposals ?? []).map((p) =>
                p.proposalId === proposalId && p.status === 'pending'
                  ? ({
                      ...p,
                      status: 'cancelled',
                      resolutionNote: 'Cancelled by user — no changes saved.',
                    } as ChatProposalCard)
                  : p,
              ),
            },
      ),
    }));
  }, []);

  const handleClearChatHistory = useCallback(() => {
    setChatError(null);
    setChatFailedStep(null);
    setState((prev) => ({
      ...prev,
      chatHistory: [],
    }));
  }, []);

  const handleAdjustServings = useCallback((eventId: string, newServings: number) => {
    setState((prev) => ({
      ...prev,
      plannedEvents: prev.plannedEvents.map((ev) =>
        ev.id === eventId && ev.status === 'planned'
          ? { ...ev, plannedServings: Math.max(1, newServings) }
          : ev,
      ),
    }));
  }, []);

  const handleConfirmCook = useCallback(
    (payload: {
      cookingEventId: string;
      actualServingsProduced: number;
      servingsEatenAtCook: number;
      ingredients: RecipeIngredient[];
    }) => {
      let result: { ok: boolean; error?: string } = { ok: false, error: 'Unknown error' };
      setState((prev) => {
        const res = confirmCookingEvent(prev, payload);
        if (!res.ok) {
          result = { ok: false, error: res.error };
          return prev;
        }
        result = { ok: true };
        return res.state;
      });
      return result;
    },
    [],
  );

  const handleUndoCook = useCallback((cookingEventId: string) => {
    setState((prev) => {
      const res = undoCookingEvent(prev, cookingEventId);
      return res.ok ? res.state : prev;
    });
  }, []);

  const handleCreateNewBatch = useCallback((sourceEventId: string) => {
    setState((prev) => {
      const res = createNewBatchEvent(prev, sourceEventId);
      return res.ok ? res.state : prev;
    });
  }, []);

  const handleEatLeftover = useCallback((batchId: string) => {
    setState((prev) => {
      const res = eatLeftoverPortion(prev, batchId, 1);
      return res.ok ? res.state : prev;
    });
  }, []);

  // Groceries
  const handleConfirmPurchase = useCallback((input: ConfirmGroceryPurchaseInput) => {
    let outcome: {
      ok: boolean;
      duplicate?: boolean;
      error?: string;
      receipt?: HaulEState['lastPurchaseReceipt'];
    } = { ok: false, error: 'Could not process purchase.' };

    setState((prev) => {
      const res = confirmGroceryPurchase(prev, input);
      if (!res.ok) {
        outcome = { ok: false, error: res.error };
        return prev;
      }
      outcome = { ok: true, duplicate: res.duplicate, receipt: res.receipt };
      return res.state;
    });

    return outcome;
  }, []);

  // My Kitchen
  const handleQuickAdd = useCallback(
    (input: {
      ingredientId: string;
      quantity: number;
      unit: SupportedInputUnit;
      purchaseDate?: string;
      expiryDate?: string | null;
      note?: string;
    }) => {
      let outcome: { ok: boolean; error?: string } = { ok: false };
      setState((prev) => {
        const res = quickAddInventoryLot(prev, input);
        if (!res.ok) {
          outcome = { ok: false, error: res.error };
          return prev;
        }
        outcome = { ok: true };
        return res.state;
      });
      return outcome;
    },
    [],
  );

  const handleCorrectStock = useCallback(
    (input: {
      ingredientId: string;
      newQuantity: number;
      unit: SupportedInputUnit;
      note?: string;
    }) => {
      let outcome: { ok: boolean; error?: string } = { ok: false };
      setState((prev) => {
        const res = correctIngredientStock(prev, input);
        if (!res.ok) {
          outcome = { ok: false, error: res.error };
          return prev;
        }
        outcome = { ok: true };
        return res.state;
      });
      return outcome;
    },
    [],
  );

  const handleUsedElsewhere = useCallback(
    (input: {
      ingredientId: string;
      quantity: number;
      unit: SupportedInputUnit;
      note?: string;
    }) => {
      let outcome: { ok: boolean; error?: string } = { ok: false };
      setState((prev) => {
        const res = recordUsedElsewhere(prev, input);
        if (!res.ok) {
          outcome = { ok: false, error: res.error };
          return prev;
        }
        outcome = { ok: true };
        return res.state;
      });
      return outcome;
    },
    [],
  );

  const handleDiscardLot = useCallback(
    (input: { lotId: string; quantity?: number; note?: string }) => {
      let outcome: { ok: boolean; error?: string } = { ok: false };
      setState((prev) => {
        const res = discardFromLot(prev, input);
        if (!res.ok) {
          outcome = { ok: false, error: res.error };
          return prev;
        }
        outcome = { ok: true };
        return res.state;
      });
      return outcome;
    },
    [],
  );

  const handleUndoManualTx = useCallback((transactionId: string) => {
    let outcome: { ok: boolean; error?: string } = { ok: false };
    setState((prev) => {
      const res = undoManualInventoryTransaction(prev, transactionId);
      if (!res.ok) {
        outcome = { ok: false, error: res.error };
        return prev;
      }
      outcome = { ok: true };
      return res.state;
    });
    return outcome;
  }, []);

  // Notifications
  const handleMarkRead = useCallback((notificationId: string) => {
    setState((prev) => markNotificationRead(prev, notificationId));
  }, []);

  const handleMarkAllRead = useCallback(() => {
    setState((prev) => markAllNotificationsRead(prev));
  }, []);

  const handleUpdateAlertSettings = useCallback(
    (thresholds: LowStockThresholds, expiryWarningDays: number) => {
      setState((prev) =>
        recomputeNotifications({
          ...prev,
          preferences: {
            ...prev.preferences,
            lowStockThresholds: thresholds,
            expiryWarningDays,
          },
        }),
      );
    },
    [],
  );

  // Privacy & Settings
  const handleImportJson = useCallback((jsonText: string) => {
    const parsed = importStateFromJson(jsonText);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error };
    }
    setState(parsed.state);
    return { ok: true };
  }, []);

  const handleDeleteAllLocalData = useCallback(() => {
    const cleared = storageAdapter.clear();
    if (!cleared.ok) {
      return { ok: false, error: cleared.error };
    }
    const fresh = createInitialState();
    setState(fresh);
    setActiveNav('home');
    return { ok: true };
  }, [storageAdapter]);

  const cuisineSummaryText = [...state.preferences.cuisines, ...(state.preferences.customCuisines ?? [])]
    .filter(Boolean)
    .join(', ');

  return (
    <div className="app-shell min-h-screen bg-[#FAF7F2] text-[#1A2820] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="desktop-sidebar hidden lg:flex lg:w-56 lg:shrink-0 lg:flex-col border-r border-[#E2DBD0] bg-white">
        <div className="flex items-center gap-2.5 border-b border-[#E2DBD0] px-6 py-5">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1E4431] text-[#FAF7F2]">
              <ShoppingBasket className="h-4 w-4" />
            </div>
            <span className="font-display text-xl font-bold tracking-tight text-[#1A2820] whitespace-nowrap">
              Haul-E
            </span>
          </button>
        </div>

        <nav className="flex-1 p-4 space-y-5" aria-label="Main navigation">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => navigate('home')}
              className={`w-full flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                activeNav === 'home'
                  ? 'bg-[#1E4431] text-[#FAF7F2]'
                  : 'text-[#55645A] hover:bg-[#F3EDE2] hover:text-[#1A2820]'
              }`}
            >
              <Home className="h-4 w-4 shrink-0" />
              <span>Home</span>
            </button>
          </div>

          <div className="space-y-1">
            <p className="px-3.5 pb-1 text-[11px] font-semibold text-[#55645A]">Plan & cook</p>
            {PROGRESS_STEPS.map((step, index) => {
              const Icon = step.icon;
              const active = activeNav === step.id;
              const done = stepCompleted[step.id];
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => navigate(step.id)}
                  className={`w-full flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#1E4431] text-[#FAF7F2]'
                      : 'text-[#55645A] hover:bg-[#F3EDE2] hover:text-[#1A2820]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">
                      {index + 1}. {step.label}
                    </span>
                  </span>
                  {done && !active && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-[#1E4431]" aria-label="Completed" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="space-y-1 border-t border-[#F3EDE2] pt-4">
            <p className="px-3.5 pb-1 text-[11px] font-semibold text-[#55645A]">
              Your kitchen
            </p>
            {SECONDARY_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`w-full flex items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#1E4431] text-[#FAF7F2]'
                      : 'text-[#55645A] hover:bg-[#F3EDE2] hover:text-[#1A2820]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'notifications' && unreadCount > 0 && (
                    <span
                      className={`font-mono tabular-nums text-xs font-semibold ${
                        active ? 'text-[#FAF7F2]' : 'text-[#C86432]'
                      }`}
                    >
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        <div className="border-t border-[#E2DBD0] px-6 py-4 text-xs text-[#55645A] space-y-1">
          <p className="font-medium text-[#1A2820]">
            {state.preferences.peopleCount}{' '}
            {state.preferences.peopleCount === 1 ? 'person' : 'people'} ·{' '}
            {state.preferences.plannedDays} days
          </p>
          <p className="truncate">
            {cuisineSummaryText} · {state.preferences.currency}
          </p>
        </div>
      </aside>

      {/* Mobile Header (compact, <15% viewport height) */}
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-3 border-b border-[#E2DBD0] bg-white px-4 lg:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="rounded-lg p-2 text-[#1A2820] hover:bg-[#F3EDE2]"
          >
            <Menu className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => navigate('home')}
            className="font-display text-lg font-bold text-[#1A2820] whitespace-nowrap"
          >
            Haul-E
          </button>
          <span className="text-xs text-[#55645A] truncate">· {SECTION_LABELS[activeNav]}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-[#1E4431]/30 bg-[#EAF2EC] px-2.5 py-1.5 text-xs font-semibold text-[#143022] whitespace-nowrap"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Ask Haul-E</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('notifications')}
            aria-label="Open notifications"
            className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2]"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="font-mono tabular-nums font-semibold text-[#C86432]">
                {unreadCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-[#143022]/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white border-r border-[#E2DBD0] shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2DBD0] px-5 py-4">
              <span className="font-display text-lg font-bold text-[#1A2820]">Haul-E</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-2 text-[#55645A] hover:bg-[#F3EDE2]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 p-4 space-y-4 overflow-y-auto">
              <button
                type="button"
                onClick={() => navigate('home')}
                className={`w-full flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  activeNav === 'home'
                    ? 'bg-[#1E4431] text-[#FAF7F2]'
                    : 'text-[#55645A] hover:bg-[#F3EDE2] hover:text-[#1A2820]'
                }`}
              >
                <Home className="h-4 w-4 shrink-0" />
                <span>Home</span>
              </button>

              <div className="space-y-1">
                <p className="px-3.5 pb-1 text-[11px] font-semibold text-[#55645A]">
                  Plan & cook
                </p>
                {PROGRESS_STEPS.map((step, index) => {
                  const Icon = step.icon;
                  const active = activeNav === step.id;
                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => navigate(step.id)}
                      className={`w-full flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-[#1E4431] text-[#FAF7F2]'
                          : 'text-[#55645A] hover:bg-[#F3EDE2] hover:text-[#1A2820]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>
                        {index + 1}. {step.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1 border-t border-[#F3EDE2] pt-3">
                <p className="px-3.5 pb-1 text-[11px] font-semibold text-[#55645A]">
                  Your kitchen
                </p>
                {SECONDARY_NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      className={`w-full flex items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-[#1E4431] text-[#FAF7F2]'
                          : 'text-[#55645A] hover:bg-[#F3EDE2] hover:text-[#1A2820]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      {item.id === 'notifications' && unreadCount > 0 && (
                        <span
                          className={`font-mono tabular-nums text-xs font-semibold ${
                            active ? 'text-[#FAF7F2]' : 'text-[#C86432]'
                          }`}
                        >
                          {unreadCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Desktop Top Bar with Compact Progress Navigation, Secondary Links & Ask Haul-E */}
        <header className="hidden lg:flex items-center justify-between gap-4 border-b border-[#E2DBD0] bg-white px-8 py-3.5">
          <nav
            aria-label="Progress navigation"
            className="flex items-center gap-1.5 overflow-x-auto"
          >
            {PROGRESS_STEPS.map((step, idx) => {
              const active = activeNav === step.id;
              const done = stepCompleted[step.id];
              const partial = step.id === 'groceries' && groceriesPartial;
              return (
                <React.Fragment key={step.id}>
                  <button
                    type="button"
                    onClick={() => navigate(step.id)}
                    aria-current={active ? 'step' : undefined}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#1E4431] text-[#FAF7F2]'
                        : done
                          ? 'bg-[#EAF2EC] text-[#143022] hover:bg-[#DCE9DF]'
                          : partial
                            ? 'bg-[#F9EDE6] text-[#7D3512] hover:bg-[#F3DFD2]'
                            : 'bg-[#FAF7F2] text-[#55645A] hover:bg-[#F3EDE2] hover:text-[#1A2820]'
                    }`}
                  >
                    {done && <Check className="h-3 w-3 shrink-0" />}
                    <span>{partial ? `${step.label} (partial)` : step.label}</span>
                  </button>
                  {idx < PROGRESS_STEPS.length - 1 && (
                    <ArrowRight
                      className="h-3.5 w-3.5 text-[#55645A]/60 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </React.Fragment>
              );
            })}
          </nav>

          <nav aria-label="Secondary navigation" className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => navigate('home')}
              className={`text-xs font-medium whitespace-nowrap transition-colors ${
                activeNav === 'home'
                  ? 'text-[#1E4431] underline underline-offset-4'
                  : 'text-[#55645A] hover:text-[#1A2820]'
              }`}
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => setChatOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E4431]/30 bg-[#EAF2EC] px-3 py-1.5 text-xs font-semibold text-[#143022] hover:bg-[#DCE9DF] whitespace-nowrap"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Ask Haul-E</span>
            </button>
          </nav>
        </header>

        {/* Compact Mobile Progress Bar */}
        <div className="border-b border-[#E2DBD0] bg-white/80 px-4 py-2.5 lg:hidden">
          <nav
            aria-label="Mobile progress navigation"
            className="flex items-center gap-1 overflow-x-auto"
          >
            {PROGRESS_STEPS.map((step, idx) => {
              const active = activeNav === step.id;
              const done = stepCompleted[step.id];
              const partial = step.id === 'groceries' && groceriesPartial;
              return (
                <React.Fragment key={step.id}>
                  <button
                    type="button"
                    onClick={() => navigate(step.id)}
                    aria-current={active ? 'step' : undefined}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#1E4431] text-[#FAF7F2]'
                        : done
                          ? 'bg-[#EAF2EC] text-[#143022]'
                          : partial
                            ? 'bg-[#F9EDE6] text-[#7D3512]'
                            : 'text-[#55645A] hover:bg-[#F3EDE2]'
                    }`}
                  >
                    {done && <Check className="h-3 w-3 shrink-0" />}
                    <span>{partial ? `${step.label} (partial)` : step.label}</span>
                  </button>
                  {idx < PROGRESS_STEPS.length - 1 && (
                    <ArrowRight
                      className="h-3 w-3 text-[#55645A]/60 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </React.Fragment>
              );
            })}
          </nav>
        </div>

        <main id="main-content" className="flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:py-8 max-w-6xl w-full mx-auto">
          {activeNav === 'nutrition' && <NutritionView state={state} onGoToPlan={() => navigate('plan')} />}
          {activeNav === 'home' && (
            <HomeView
              state={state}
              onNavigate={navigate}
              onConfirmCook={handleConfirmCook}
              onUndoCook={handleUndoCook}
              onEatLeftover={handleEatLeftover}
            />
          )}

          {activeNav === 'preferences' && (
            <PreferencesView
              preferences={state.preferences}
              onSavePreferences={handleSavePreferences}
              onBackToHome={() => navigate('home')}
            />
          )}

          {activeNav === 'plan' && (
            <WeeklyPlanView
              state={state}
              preferencesChangedSincePlan={preferencesChangedSincePlan}
              preferencesSavedMessage={preferencesSavedNotice}
              onDismissPreferencesSaved={() => setPreferencesSavedNotice(null)}
              onLoadSampleWeek={handleLoadSampleWeek}
              onAdjustServings={handleAdjustServings}
              onConfirmCook={handleConfirmCook}
              onUndoCook={handleUndoCook}
              onCreateNewBatch={handleCreateNewBatch}
              onEatLeftover={handleEatLeftover}
              onBackToPreferences={() => navigate('preferences')}
              onGoToKitchen={() => navigate('kitchen')}
              onGoToGroceries={() => navigate('groceries')}
              onGenerateAiPlan={handleGenerateAiPlan}
              isGeneratingAiPlan={isGeneratingAiPlan}
              aiPlanError={aiPlanError}
              onAcceptProposedPlan={handleAcceptProposedPlan}
              onDiscardProposedPlan={handleDiscardProposedPlan}
              onReplaceSingleMeal={handleReplaceSingleMeal}
              isReplacingMealId={isReplacingMealId}
              replaceMealError={replaceMealError}
              onPlanSourceRecipe={(recipeId) => {
                const result = planSourceRecipe(state, recipeId, `source_${Date.now()}_${Math.random().toString(36).slice(2)}`);
                if (!result.ok) return { ok: false, error: result.error };
                setState(result.state);
                return { ok: true };
              }}
              onRunPromptComparison={handleRunPromptComparison}
              isRunningPromptComparison={isRunningPromptComparison}
              promptComparisonError={promptComparisonError}
              onAskAboutRecipe={handleAskAboutRecipe}
            />
          )}

          {activeNav === 'groceries' && (
            <GroceriesView
              state={state}
              onConfirmPurchase={handleConfirmPurchase}
              onGoToPlan={() => navigate('plan')}
              onGoToCook={() => navigate('cook')}
              onGoToKitchen={() => navigate('kitchen')}
            />
          )}

          {activeNav === 'cook' && (
            <CookView
              state={state}
              onConfirmCook={handleConfirmCook}
              onUndoCook={handleUndoCook}
              onCreateNewBatch={handleCreateNewBatch}
              onEatLeftover={handleEatLeftover}
              onGoToPlan={() => navigate('plan')}
              onGoToGroceries={() => navigate('groceries')}
              onGoToKitchen={() => navigate('kitchen')}
            />
          )}

          {activeNav === 'kitchen' && (
            <MyKitchenView
              state={state}
              onQuickAdd={handleQuickAdd}
              onCorrectStock={handleCorrectStock}
              onUsedElsewhere={handleUsedElsewhere}
              onDiscardLot={handleDiscardLot}
              onUndoManualTx={handleUndoManualTx}
              onEatLeftover={handleEatLeftover}
            />
          )}

          {activeNav === 'notifications' && (
            <NotificationsView
              state={state}
              onMarkRead={handleMarkRead}
              onMarkAllRead={handleMarkAllRead}
              onUpdateAlertSettings={handleUpdateAlertSettings}
              onGoToKitchen={() => navigate('kitchen')}
            />
          )}

          {activeNav === 'privacy' && (
            <PrivacySettingsView
              state={state}
              onImportJson={handleImportJson}
              onDeleteAllLocalData={handleDeleteAllLocalData}
            />
          )}
        </main>
      </div>

      <nav aria-label="Quick navigation" className="mobile-bottom-nav lg:hidden">
        {([{id: 'home', label: 'Home', icon: Home}, {id: 'plan', label: 'Plan', icon: CalendarDays}, {id: 'groceries', label: 'Groceries', icon: ShoppingBasket}, {id: 'kitchen', label: 'Kitchen', icon: ChefHat}, {id: 'nutrition', label: 'Nutrition', icon: Leaf}] as const).map(item => <button key={item.id} onClick={() => navigate(item.id)} aria-current={activeNav === item.id ? 'page' : undefined}><item.icon size={20}/><span>{item.label}</span></button>)}
      </nav>
      <AskHaulEPanel
        open={chatOpen}
        messages={state.chatHistory ?? []}
        selectedRecipe={selectedRecipeContext}
        isSending={isSendingChat}
        errorMsg={chatError}
        failedStep={chatFailedStep}
        onClose={() => setChatOpen(false)}
        onClearSelectedRecipe={() => setSelectedRecipeContext(null)}
        onSendQuestion={handleSendChatQuestion}
        onClearHistory={handleClearChatHistory}
        onNavigateTarget={(target) => navigate(target)}
        onConfirmProposal={handleConfirmChatProposal}
        onCancelProposal={handleCancelChatProposal}
      />
    </div>
  );
}
