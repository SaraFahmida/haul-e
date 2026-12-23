import {estimateRecipeNutrition, NUTRITION_SOURCE, getNutritionFoodSource} from '../../src/domain/nutrition.ts';
import { type FunctionDeclaration, Type } from '@google/genai';
import { computeProposalFingerprint } from '../../src/domain/aiStateFingerprint.ts';
import type {
  AgentActivityEntry,
  AiChatRequest,
  ChatProposalCard,
  CookProposalCard,
  PurchaseProposalCard,
  RagCategory,
  ReplaceMealProposalCard,
  RetrievedSourceChunk,
  StockCorrectionProposalCard,
  WeeklyPlanProposalCard,
} from '../../src/domain/aiTypes.ts';
import { buildIngredientLookup, buildRecipeLookup } from '../../src/domain/catalogue.ts';
import {
  assessPlannedMealsReadiness,
  buildScaledRecipeIngredients,
  previewCookingEvent,
} from '../../src/domain/cooking.ts';
import {
  assessGroceryCompletion,
  type ConfirmGroceryPurchaseInput,
  type GroceryPurchaseDraftItem,
} from '../../src/domain/grocery.ts';
import {
  correctIngredientStock,
  discardFromLot,
  generateId,
  getIngredientStockSummary,
  getTodayDateString,
  quickAddInventoryLot,
  recordUsedElsewhere,
} from '../../src/domain/inventory.ts';
import { createDefaultPreferences, createInitialState } from '../../src/domain/storage.ts';
import type {
  HaulEState,
  SupportedInputUnit,
} from '../../src/domain/types.ts';
import { convertToCanonical, roundQuantity } from '../../src/domain/units.ts';
import {
  generateWeeklyPlanProposal,
  replaceSingleMeal,
} from '../planner/plannerService.ts';
import {
  isCategoryADocCompatibleWithCuisine,
  retrieveTopK,
} from '../rag/vectorStore.ts';

export interface ChatToolContext {
  stateSnapshot: HaulEState;
  currentLocalDate: string;
  currentLocalTime?: string;
  timeZone: string;
  selectedRecipe?: AiChatRequest['selectedRecipe'];
  citedDocsMap: Map<string, RetrievedSourceChunk>;
  collectedProposals: ChatProposalCard[];
  usedInventoryTool: boolean;
  usedKbTool: boolean;
}

export const PROPOSAL_TOOL_NAMES = new Set<string>([
  'propose_purchase',
  'propose_stock_correction',
  'propose_cook_meal',
  'propose_replace_meal',
  'propose_weekly_plan',
]);

export function buildStateSnapshotFromRequest(req: AiChatRequest): HaulEState {
  if (req.stateSnapshot && typeof req.stateSnapshot === 'object') {
    return {
      ...req.stateSnapshot,
      preferences: req.stateSnapshot.preferences ?? req.preferences ?? createDefaultPreferences(),
      customIngredients: req.stateSnapshot.customIngredients ?? [],
      generatedRecipes: req.stateSnapshot.generatedRecipes ?? [],
      plannedEvents: req.stateSnapshot.plannedEvents ?? [],
      lots: req.stateSnapshot.lots ?? [],
      transactions: req.stateSnapshot.transactions ?? [],
      processedPurchaseIds: req.stateSnapshot.processedPurchaseIds ?? [],
      processedCookingIds: req.stateSnapshot.processedCookingIds ?? [],
      undoneCookingIds: req.stateSnapshot.undoneCookingIds ?? [],
      processedAiProposalIds: req.stateSnapshot.processedAiProposalIds ?? [],
      leftovers: req.stateSnapshot.leftovers ?? [],
      notifications: req.stateSnapshot.notifications ?? [],
    };
  }

  const base = createInitialState();
  const refDate = req.currentLocalDate || getTodayDateString();
  return {
    ...base,
    preferences: req.preferences ?? base.preferences,
    lots: (req.availableStock ?? [])
      .filter((s) => s.availableQty > 0)
      .map((s, idx) => ({
        lotId: `snapshot_lot_${idx + 1}_${s.ingredientId}`,
        ingredientId: s.ingredientId,
        canonicalUnit: s.canonicalUnit,
        initialQty: s.availableQty,
        remainingQty: s.availableQty,
        purchaseDate: refDate,
        expiryDate: s.earliestExpiryDate ?? null,
        totalPrice: null,
        currency: req.preferences?.currency ?? 'USD',
        source: 'quick_add' as const,
        createdAt: `${refDate}T00:00:00.000Z`,
      })),
  };
}

export const CHAT_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'get_user_preferences',
    description:
      'Read the user saved meal preferences: cuisines, custom cuisines, household size, planned days, meal coverage, dietary goal, restrictions, allergies/excluded ingredients, dislikes, spice tolerance, max cooking minutes, budget, and expiry warning days.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        includeNutritionTargets: {
          type: Type.BOOLEAN,
          description: 'Include optional daily calorie and macro targets if set.',
        },
      },
    },
  },
  {
    name: 'get_current_inventory',
    description:
      'Read current non-expired inventory lots in My Kitchen, expiring-soon items relative to the user local date ("today"), expired lots, and prepared leftover portions.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        filterIngredient: {
          type: Type.STRING,
          description: 'Optional substring to filter by ingredient name or id.',
        },
        expiringOnly: {
          type: Type.BOOLEAN,
          description: 'When true, return only active items expiring within expiryWarningDays.',
        },
      },
    },
  },
  {
    name: 'get_weekly_plan',
    description:
      'Read the user current Weekly Plan (planned and cooked meals, day/slot labels, servings, recipe titles, provenance, readiness) and any currently selected recipe.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        includeSteps: {
          type: Type.BOOLEAN,
          description: 'Whether to include recipe preparation steps.',
        },
      },
    },
  },
  {
    name: 'calculate_missing_ingredients',
    description:
      'Deterministically calculate full-week vs remaining-uncooked ingredient requirements minus non-expired kitchen stock, plus meal readiness (ready to cook vs missing ingredients).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        includeAlreadyStocked: {
          type: Type.BOOLEAN,
          description: 'Include ingredients that already have sufficient stock in the output.',
        },
      },
    },
  },
  {
    name: 'search_knowledge_base',
    description:
      'Search Haul-E verified Vector RAG corpus across 4 categories: A_RECIPE (sourced recipes), B_FOOD_SAFETY (thawing, fridge/freezer storage, safe temps, leftovers), C_SUBSTITUTION (dairy/yogurt/egg/thickener swaps), and D_CUISINE_TECHNIQUE (herbs, aromatics, Asian & Latin methods).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Natural language search query for semantic cosine retrieval.',
        },
        categories: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description:
            'Optional category filter: A_RECIPE, B_FOOD_SAFETY, C_SUBSTITUTION, D_CUISINE_TECHNIQUE.',
        },
        cuisine: {
          type: Type.STRING,
          description:
            'Optional cuisine filter (e.g., Mexican, Bangladeshi, Japanese, Italian). Prevents unrelated cuisine recipes from appearing as evidence.',
        },
        topK: {
          type: Type.NUMBER,
          description: 'Maximum number of relevant documents to retrieve (1-6, default 4).',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'propose_purchase',
    description:
      'Create a Confirm/Cancel grocery purchase card to record bought items into My Kitchen. Never mutates state directly; waits for user confirmation. Automatically resolves "today" to the user local date.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: 'Short clear title for the purchase confirmation card.',
        },
        items: {
          type: Type.ARRAY,
          description: 'List of canonical ingredient purchases to propose.',
          items: {
            type: Type.OBJECT,
            properties: {
              ingredientId: {
                type: Type.STRING,
                description: 'Canonical ingredient ID (e.g., chicken_breast, plain_yogurt).',
              },
              quantity: { type: Type.NUMBER, description: 'Numeric quantity purchased.' },
              unit: {
                type: Type.STRING,
                description: 'Compatible unit: g, kg, ml, l, or count.',
              },
              purchaseDate: {
                type: Type.STRING,
                description: 'YYYY-MM-DD date; defaults to user current local date ("today").',
              },
              expiryDate: {
                type: Type.STRING,
                description: 'Optional YYYY-MM-DD expiry date.',
              },
              totalPrice: {
                type: Type.NUMBER,
                description: 'Optional total price paid.',
              },
            },
            required: ['ingredientId', 'quantity', 'unit'],
          },
        },
      },
      required: ['items'],
    },
  },
  {
    name: 'propose_stock_correction',
    description:
      'Create a Confirm/Cancel inventory adjustment card (quick_add, correct_stock, used_elsewhere, or discard_lot). Never mutates state directly; waits for user confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        actionType: {
          type: Type.STRING,
          description: 'One of: quick_add, correct_stock, used_elsewhere, discard_lot.',
        },
        ingredientId: {
          type: Type.STRING,
          description: 'Canonical ingredient ID.',
        },
        lotId: {
          type: Type.STRING,
          description: 'Required when actionType is discard_lot unless targeting earliest active/expired lot.',
        },
        quantity: {
          type: Type.NUMBER,
          description: 'Positive amount for quick_add, used_elsewhere, or partial discard_lot.',
        },
        newQuantity: {
          type: Type.NUMBER,
          description: 'Target total non-expired stock quantity when actionType is correct_stock.',
        },
        unit: {
          type: Type.STRING,
          description: 'Compatible unit: g, kg, ml, l, or count.',
        },
        expiryDate: {
          type: Type.STRING,
          description: 'Optional YYYY-MM-DD expiry date for quick_add.',
        },
        note: {
          type: Type.STRING,
          description: 'Short explanation of the adjustment.',
        },
      },
      required: ['actionType', 'ingredientId'],
    },
  },
  {
    name: 'propose_cook_meal',
    description:
      'Validate stock via previewCookingEvent and create a Confirm/Cancel card to record cooking a planned meal and deduct ingredients FIFO. Rejects automatically if stock is short.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        cookingEventId: {
          type: Type.STRING,
          description: 'Exact planned cooking event ID from get_weekly_plan.',
        },
        actualServingsProduced: {
          type: Type.NUMBER,
          description: 'Servings actually cooked (defaults to plannedServings).',
        },
        servingsEatenAtCook: {
          type: Type.NUMBER,
          description: 'Servings eaten right away; remainder becomes leftovers.',
        },
      },
      required: ['cookingEventId'],
    },
  },
  {
    name: 'propose_replace_meal',
    description:
      'Generate and validate an alternative recipe for ONE uncooked planned meal slot and show a Confirm/Cancel replacement card. Preserves cooked meals.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetEventId: {
          type: Type.STRING,
          description: 'ID of an uncooked (status === "planned") meal event.',
        },
        preferenceHint: {
          type: Type.STRING,
          description: 'Optional guidance such as cuisine or dietary focus.',
        },
      },
      required: ['targetEventId'],
    },
  },
  {
    name: 'propose_weekly_plan',
    description:
      'Generate a complete validated AI weekly plan proposal honoring saved preferences, dietary boundaries, and expiring stock, presented as a Confirm/Cancel card (replaces only uncooked slots when confirmed).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        forceFresh: {
          type: Type.BOOLEAN,
          description: 'Generate a fresh proposal bypassing short-lived plan cache.',
        },
      },
    },
  },
];

function resolveDateString(raw: unknown, fallbackLocalDate: string): string {
  if (typeof raw !== 'string') return fallbackLocalDate;
  const trimmed = raw.trim();
  if (!trimmed || /^today$/i.test(trimmed)) return fallbackLocalDate;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  return fallbackLocalDate;
}

function parseLocalDateMs(ymd: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function isExpiringSoonDate(expiryDate: string | null, refDate: string, warningDays: number): boolean {
  if (!expiryDate) return false;
  const expMs = parseLocalDateMs(expiryDate);
  const refMs = parseLocalDateMs(refDate);
  if (expMs === null || refMs === null) return false;
  const diffDays = Math.round((expMs - refMs) / (1000 * 60 * 60 * 24));
  return diffDays >= 0 && diffDays <= warningDays;
}

function buildCompactStockList(state: HaulEState, refDate: string) {
  const ingLookup = buildIngredientLookup(state.customIngredients);
  const warningDays = state.preferences.expiryWarningDays ?? 3;
  const seen = new Set<string>();
  const items: Array<{
    ingredientId: string;
    name: string;
    availableQty: number;
    canonicalUnit: 'g' | 'ml' | 'count';
    earliestExpiryDate: string | null;
    expiringSoon: boolean;
  }> = [];

  for (const lot of state.lots) {
    if (seen.has(lot.ingredientId)) continue;
    seen.add(lot.ingredientId);
    const ing = ingLookup.get(lot.ingredientId);
    if (!ing) continue;
    const summary = getIngredientStockSummary(state.lots, ing.id, refDate);
    if (summary.availableQty <= 0) continue;
    const earliest = summary.activeLots.find((l) => l.expiryDate)?.expiryDate ?? null;
    items.push({
      ingredientId: ing.id,
      name: ing.name,
      availableQty: summary.availableQty,
      canonicalUnit: ing.canonicalUnit,
      earliestExpiryDate: earliest,
      expiringSoon: isExpiringSoonDate(earliest, refDate, warningDays),
    });
  }
  return items;
}

export async function executeChatTool(
  toolName: string,
  rawArgs: Record<string, unknown>,
  callId: string | undefined,
  ctx: ChatToolContext,
): Promise<{
  ok: boolean;
  response: Record<string, unknown>;
  activity: AgentActivityEntry;
  producedValidatedProposal: boolean;
}> {
  const startedAt = Date.now();
  const state = ctx.stateSnapshot;
  const refDate = ctx.currentLocalDate;
  const ingLookup = buildIngredientLookup(state.customIngredients);
  const recipesMap = buildRecipeLookup(state.generatedRecipes ?? []);

  const finish = (
    ok: boolean,
    response: Record<string, unknown>,
    resultSummary: string,
    producedValidatedProposal = false,
  ) => ({
    ok,
    response,
    producedValidatedProposal,
    activity: {
      callId,
      toolName,
      args: rawArgs,
      resultSummary,
      resultData: response,
      ok,
      durationMs: Math.max(1, Date.now() - startedAt),
    } satisfies AgentActivityEntry,
  });

  try {
    switch (toolName) {
      case 'get_user_preferences': {
        const p = state.preferences;
        const includeNutrition = rawArgs.includeNutritionTargets !== false;
        const result: Record<string, unknown> = {
          saved: p.saved,
          cuisines: p.cuisines,
          customCuisines: p.customCuisines ?? [],
          peopleCount: p.peopleCount,
          plannedDays: p.plannedDays,
          mealCoverage: p.mealCoverage,
          dietaryGoal: p.dietaryGoal,
          dietaryRestrictions: p.dietaryRestrictions,
          allergiesExcluded: p.allergiesExcluded,
          dislikes: p.dislikes,
          spiceLevel: p.spiceLevel,
          maxCookingMinutes: p.maxCookingMinutes,
          weeklyBudget: p.weeklyBudget,
          currency: p.currency,
          expiryWarningDays: p.expiryWarningDays,
          updatedAt: p.updatedAt,
        };
        if (includeNutrition) {
          result.nutritionTargets = p.nutritionTargets;
        }
        return finish(
          true,
          result,
          `Read preferences (${[...p.cuisines, ...(p.customCuisines ?? [])].join(', ') || 'Mixed'}, ${p.peopleCount} people, ${p.plannedDays}d)`,
        );
      }

      case 'get_current_inventory': {
        ctx.usedInventoryTool = true;
        const filterStr =
          typeof rawArgs.filterIngredient === 'string'
            ? rawArgs.filterIngredient.trim().toLowerCase()
            : '';
        const expiringOnly = rawArgs.expiringOnly === true;
        const warningDays = state.preferences.expiryWarningDays ?? 3;

        const trackedIds = new Set(state.lots.map((l) => l.ingredientId));
        const inStockItems: Array<{
          ingredientId: string;
          name: string;
          availableQty: number;
          canonicalUnit: string;
          earliestExpiryDate: string | null;
          expiringSoon: boolean;
          activeLotIds: string[];
        }> = [];
        const expiredItems: Array<{
          ingredientId: string;
          name: string;
          expiredQty: number;
          canonicalUnit: string;
        }> = [];

        for (const id of trackedIds) {
          const ing = ingLookup.get(id);
          const name = ing?.name ?? id;
          if (filterStr && !name.toLowerCase().includes(filterStr) && !id.toLowerCase().includes(filterStr)) {
            continue;
          }
          const summary = getIngredientStockSummary(state.lots, id, refDate);
          if (summary.availableQty > 0) {
            const earliest = summary.activeLots.find((l) => l.expiryDate)?.expiryDate ?? null;
            const expSoon = isExpiringSoonDate(earliest, refDate, warningDays);
            if (!expiringOnly || expSoon) {
              inStockItems.push({
                ingredientId: id,
                name,
                availableQty: summary.availableQty,
                canonicalUnit: ing?.canonicalUnit ?? 'g',
                earliestExpiryDate: earliest,
                expiringSoon: expSoon,
                activeLotIds: summary.activeLots.map((l) => l.lotId),
              });
            }
          }
          if (summary.expiredQty > 0 && !expiringOnly) {
            expiredItems.push({
              ingredientId: id,
              name,
              expiredQty: summary.expiredQty,
              canonicalUnit: ing?.canonicalUnit ?? 'g',
            });
          }
        }

        const activeLeftovers = state.leftovers
          .filter((b) => b.portionsRemaining > 0)
          .map((b) => ({
            batchId: b.batchId,
            recipeTitle: b.recipeTitle,
            portionsRemaining: b.portionsRemaining,
            cookedDate: b.cookedDate,
          }));

        return finish(
          true,
          {
            currentLocalDate: refDate,
            timeZone: ctx.timeZone,
            inStockItems,
            expiredItems,
            activeLeftovers,
            catalogHintCount: ingLookup.size,
          },
          `Found ${inStockItems.length} in-stock item(s), ${expiredItems.length} expired item(s), ${activeLeftovers.length} leftover batch(es)`,
        );
      }

      case 'get_weekly_plan': {
        ctx.usedInventoryTool = true;
        const includeSteps = rawArgs.includeSteps === true;
        const readiness = assessPlannedMealsReadiness(state, refDate);
        const readyIds = new Set(readiness.readyMeals.map((m) => m.event.id));
        const missingByEvent = new Map(readiness.missingMeals.map((m) => [m.event.id, m.shortages]));

        const events = state.plannedEvents.map((ev) => {
          const rec = recipesMap.get(ev.recipeId);
          return {
            eventId: ev.id,
            dayIndex: ev.dayIndex,
            dayLabel: ev.dayLabel,
            mealSlot: ev.mealSlot,
            status: ev.status,
            plannedServings: ev.plannedServings,
            recipeId: ev.recipeId,
            recipeTitle: rec?.title ?? ev.recipeId,
            cuisine: rec?.customCuisineLabel ?? rec?.cuisine ?? 'Unknown',
            prepMinutes: rec?.prepMinutes ?? null,
            nutritionEstimate: rec ? (() => {
              const nutrition = estimateRecipeNutrition(rec);
              return {status: nutrition.status, perServing: nutrition.perServing,
                matchedIngredientCount: nutrition.matchedCount, totalIngredientCount: nutrition.totalCount,
                missingIngredientIds: nutrition.ingredients.filter(i => i.issue).map(i => i.ingredientId),
                assumptions: nutrition.ingredients.filter(i => i.food?.assumptionNote).map(i => ({ingredientId: i.ingredientId, note: i.food!.assumptionNote})),
                sources: [...new Map(nutrition.ingredients.filter(i => i.food && !i.issue).map(i => {const source = getNutritionFoodSource(i.food!);return [source.url, {title: source.title, url: source.url}];})).values()],
                basis: 'Listed recipe quantities divided by base servings; estimates, not measured intake. Brands, varieties, cooking and unlisted ingredients vary.'};
            })() : null,
            originType: rec?.originType ?? 'sample',
            readyToCook: ev.status === 'planned' ? readyIds.has(ev.id) : null,
            shortages: missingByEvent.get(ev.id) ?? [],
            steps: includeSteps ? rec?.steps ?? [] : undefined,
          };
        });

        return finish(
          true,
          {
            currentLocalDate: refDate,
            totalEvents: events.length,
            plannedCount: events.filter((e) => e.status === 'planned').length,
            cookedCount: events.filter((e) => e.status === 'cooked').length,
            hasPendingProposedPlan: Boolean(state.proposedPlan),
            selectedRecipe: ctx.selectedRecipe ?? null,
            events,
          },
          `Read weekly plan (${events.length} slot(s); ${readiness.readyMeals.length} ready to cook, ${readiness.missingMeals.length} missing ingredients)`,
        );
      }

      case 'calculate_missing_ingredients': {
        ctx.usedInventoryTool = true;
        const includeAlreadyStocked = rawArgs.includeAlreadyStocked === true;
        const groceryStatus = assessGroceryCompletion(state, refDate);
        const readiness = assessPlannedMealsReadiness(state, refDate);

        const itemsToBuy = groceryStatus.aggregation.items
          .filter((i) => i.additionalRequired > 0)
          .map((i) => ({
            ingredientId: i.ingredientId,
            name: i.name,
            canonicalUnit: i.canonicalUnit,
            fullWeekRequired: i.totalRequired,
            remainingUncookedRequired: i.remainingRequired,
            availableStock: i.recordedStock,
            expiredStock: i.expiredStock,
            additionalRequired: i.additionalRequired,
            estimatedPacksNeeded: i.estimatedPacksNeeded,
          }));

        const stockedItems = includeAlreadyStocked
          ? groceryStatus.aggregation.items
              .filter((i) => i.additionalRequired === 0)
              .map((i) => ({
                ingredientId: i.ingredientId,
                name: i.name,
                canonicalUnit: i.canonicalUnit,
                remainingUncookedRequired: i.remainingRequired,
                availableStock: i.recordedStock,
              }))
          : undefined;

        return finish(
          true,
          {
            currentLocalDate: refDate,
            hasPlannedWeek: groceryStatus.hasPlannedWeek,
            allCovered: groceryStatus.allCovered,
            remainingShortageCount: groceryStatus.remainingShortageCount,
            itemsToBuy,
            stockedItems,
            readyToCookMeals: readiness.readyMeals.map((m) => ({
              eventId: m.event.id,
              dayLabel: m.event.dayLabel,
              mealSlot: m.event.mealSlot,
              recipeTitle: m.recipeTitle,
            })),
            mealsMissingIngredients: readiness.missingMeals.map((m) => ({
              eventId: m.event.id,
              dayLabel: m.event.dayLabel,
              mealSlot: m.event.mealSlot,
              recipeTitle: m.recipeTitle,
              shortages: m.shortages,
            })),
          },
          `Calculated missing ingredients: ${itemsToBuy.length} item(s) to buy across ${readiness.missingMeals.length} meal(s) missing stock`,
        );
      }

      case 'search_knowledge_base': {
        ctx.usedKbTool = true;
        const query = typeof rawArgs.query === 'string' ? rawArgs.query.trim() : '';
        if (!query) {
          return finish(false, { error: 'query must be a non-empty string.' }, 'Empty KB search query');
        }
        const rawCats = Array.isArray(rawArgs.categories)
          ? rawArgs.categories.map((c) => String(c).trim()).filter(Boolean)
          : undefined;
        const validCategories: RagCategory[] | undefined = rawCats?.length
          ? (rawCats.filter((c) =>
              ['A_RECIPE', 'B_FOOD_SAFETY', 'C_SUBSTITUTION', 'D_CUISINE_TECHNIQUE'].includes(c),
            ) as RagCategory[])
          : undefined;
        const cuisine = typeof rawArgs.cuisine === 'string' ? rawArgs.cuisine.trim() : undefined;
        const topK =
          typeof rawArgs.topK === 'number' && Number.isFinite(rawArgs.topK)
            ? Math.max(1, Math.min(6, Math.round(rawArgs.topK)))
            : 4;

        const chunks = await retrieveTopK(query, {
          topK,
          categories: validCategories && validCategories.length > 0 ? validCategories : undefined,
          minSimilarity: 0.22,
          cuisineFilter: cuisine,
        });

        // Double check cuisine relevance when cuisine filter provided
        const relevantChunks = cuisine
          ? chunks.filter((c) => isCategoryADocCompatibleWithCuisine(c, cuisine))
          : chunks;

        for (const chunk of relevantChunks) {
          ctx.citedDocsMap.set(chunk.docId, chunk);
        }

        return finish(
          true,
          {
            query,
            cuisineFilter: cuisine ?? null,
            matchCount: relevantChunks.length,
            matches: relevantChunks.map((d) => ({
              docId: d.docId,
              category: d.category,
              categoryLabel: d.categoryLabel,
              title: d.title,
              publisher: d.publisher,
              url: d.url,
              accessedAt: d.accessedAt,
              cuisineTags: d.cuisineTags ?? [],
              statusNote: d.statusNote,
              similarityScore: d.similarityScore,
              fullContent: d.content,
            })),
          },
          `Retrieved ${relevantChunks.length} relevant source(s) for "${query.slice(0, 48)}"`,
        );
      }

      case 'propose_purchase': {
        const rawItems = Array.isArray(rawArgs.items) ? rawArgs.items : [];
        if (rawItems.length === 0) {
          return finish(false, { error: 'At least one item is required for propose_purchase.' }, 'Empty purchase items');
        }

        const purchaseItems: GroceryPurchaseDraftItem[] = [];
        const displayItems: PurchaseProposalCard['displayItems'] = [];

        for (const entry of rawItems) {
          if (!entry || typeof entry !== 'object') continue;
          const row = entry as Record<string, unknown>;
          const ingredientId = typeof row.ingredientId === 'string' ? row.ingredientId.trim() : '';
          const ing = ingLookup.get(ingredientId);
          if (!ing) {
            return finish(
              false,
              {
                error: `Unknown ingredientId "${ingredientId}". Inspect inventory or missing ingredients first to get valid canonical ingredient IDs.`,
              },
              `Invalid ingredientId "${ingredientId}"`,
            );
          }

          const quantity = Number(row.quantity);
          if (!Number.isFinite(quantity) || quantity <= 0) {
            return finish(
              false,
              { error: `Invalid quantity for "${ing.name}". Must be > 0.` },
              `Invalid quantity for ${ing.name}`,
            );
          }

          const unit = (typeof row.unit === 'string' ? row.unit.trim() : ing.canonicalUnit) as SupportedInputUnit;
          const conv = convertToCanonical(quantity, unit, ing.canonicalUnit);
          if (!conv.ok) {
            return finish(
              false,
              { error: `${ing.name}: ${conv.error}` },
              `Incompatible unit ${unit} for ${ing.name}`,
            );
          }

          const purchaseDate = resolveDateString(row.purchaseDate, refDate);
          const expiryDate =
            typeof row.expiryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.expiryDate.trim())
              ? row.expiryDate.trim()
              : null;
          const totalPrice =
            typeof row.totalPrice === 'number' && Number.isFinite(row.totalPrice) && row.totalPrice >= 0
              ? roundQuantity(row.totalPrice)
              : null;

          purchaseItems.push({
            ingredientId: ing.id,
            quantity,
            unit,
            purchaseDate,
            expiryDate,
            totalPrice,
          });
          displayItems.push({
            ingredientId: ing.id,
            ingredientName: ing.name,
            quantity,
            unit,
            purchaseDate,
            expiryDate,
            totalPrice,
          });
        }

        const purchaseConfirmationId = generateId('ai_buy');
        const proposalId = generateId('prop_buy');
        const payload: ConfirmGroceryPurchaseInput = {
          purchaseConfirmationId,
          items: purchaseItems,
        };
        const stateSnapshotVersion = computeProposalFingerprint(
          state,
          {
            kind: 'purchase',
            ingredientIds: purchaseItems.map((i) => i.ingredientId),
            purchaseConfirmationId,
          },
          refDate,
        );

        const card: PurchaseProposalCard = {
          kind: 'purchase',
          proposalId,
          status: 'pending',
          title:
            typeof rawArgs.title === 'string' && rawArgs.title.trim()
              ? rawArgs.title.trim()
              : `Confirm purchase of ${displayItems.length} item(s)`,
          summary: displayItems
            .map((d) => `${d.ingredientName}: ${d.quantity} ${d.unit} (${d.purchaseDate})`)
            .join('; '),
          createdAt: new Date().toISOString(),
          stateSnapshotVersion,
          payload,
          displayItems,
        };

        ctx.collectedProposals.push(card);
        return finish(
          true,
          {
            ok: true,
            proposalId,
            kind: 'purchase',
            status: 'pending_confirmation',
            purchaseDateResolved: refDate,
            displayItems,
          },
          `Prepared Confirm/Cancel purchase card for ${displayItems.length} item(s)`,
          true,
        );
      }

      case 'propose_stock_correction': {
        const actionType = String(rawArgs.actionType ?? '').trim() as StockCorrectionProposalCard['actionType'];
        if (!['quick_add', 'correct_stock', 'used_elsewhere', 'discard_lot'].includes(actionType)) {
          return finish(
            false,
            { error: `Invalid actionType "${actionType}".` },
            `Invalid stock actionType`,
          );
        }
        const ingredientId = typeof rawArgs.ingredientId === 'string' ? rawArgs.ingredientId.trim() : '';
        const ing = ingLookup.get(ingredientId);
        if (!ing) {
          return finish(
            false,
            { error: `Unknown ingredientId "${ingredientId}".` },
            `Unknown ingredient ${ingredientId}`,
          );
        }

        const unit = (typeof rawArgs.unit === 'string' ? rawArgs.unit.trim() : ing.canonicalUnit) as SupportedInputUnit;
        const note = typeof rawArgs.note === 'string' ? rawArgs.note.trim() : undefined;
        let lotId = typeof rawArgs.lotId === 'string' ? rawArgs.lotId.trim() : undefined;
        const purchaseDate = refDate;
        const expiryDate =
          typeof rawArgs.expiryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawArgs.expiryDate.trim())
            ? rawArgs.expiryDate.trim()
            : null;

        let dryRunOk = false;
        let dryRunError = 'Invalid stock adjustment.';
        let quantity: number | undefined;
        let newQuantity: number | undefined;

        if (actionType === 'quick_add') {
          quantity = Number(rawArgs.quantity);
          const res = quickAddInventoryLot(
            state,
            { ingredientId, quantity, unit, purchaseDate, expiryDate, note },
            refDate,
          );
          dryRunOk = res.ok;
          if (!res.ok) dryRunError = res.error;
        } else if (actionType === 'correct_stock') {
          newQuantity = Number(rawArgs.newQuantity ?? rawArgs.quantity);
          const res = correctIngredientStock(
            state,
            { ingredientId, newQuantity, unit, note },
            refDate,
          );
          dryRunOk = res.ok;
          if (!res.ok) dryRunError = res.error;
        } else if (actionType === 'used_elsewhere') {
          quantity = Number(rawArgs.quantity);
          const res = recordUsedElsewhere(
            state,
            { ingredientId, quantity, unit, note },
            refDate,
          );
          dryRunOk = res.ok;
          if (!res.ok) dryRunError = res.error;
        } else {
          // discard_lot
          if (!lotId) {
            const candidateLot = state.lots.find(
              (l) => l.ingredientId === ingredientId && l.remainingQty > 0,
            );
            lotId = candidateLot?.lotId;
          }
          if (!lotId) {
            return finish(
              false,
              { error: `No remaining lot found for "${ing.name}" to discard.` },
              `No lot to discard for ${ing.name}`,
            );
          }
          quantity =
            typeof rawArgs.quantity === 'number' && Number.isFinite(rawArgs.quantity)
              ? rawArgs.quantity
              : undefined;
          const res = discardFromLot(state, { lotId, quantity, note }, refDate);
          dryRunOk = res.ok;
          if (!res.ok) dryRunError = res.error;
        }

        if (!dryRunOk) {
          return finish(false, { error: dryRunError }, `Stock proposal validation failed: ${dryRunError}`);
        }

        const proposalId = generateId('prop_stock');
        const stateSnapshotVersion = computeProposalFingerprint(
          state,
          { kind: 'stock_correction', ingredientId, lotId },
          refDate,
        );

        const summaryText =
          actionType === 'correct_stock'
            ? `Set non-expired ${ing.name} stock to ${newQuantity} ${unit}`
            : actionType === 'quick_add'
              ? `Quick add ${quantity} ${unit} of ${ing.name} (${purchaseDate})`
              : actionType === 'used_elsewhere'
                ? `Deduct ${quantity} ${unit} of ${ing.name} used elsewhere`
                : `Discard ${quantity ?? 'remaining'} ${ing.canonicalUnit} from ${ing.name} lot`;

        const card: StockCorrectionProposalCard = {
          kind: 'stock_correction',
          proposalId,
          status: 'pending',
          title: `Confirm stock update: ${ing.name}`,
          summary: note ? `${summaryText} — ${note}` : summaryText,
          createdAt: new Date().toISOString(),
          stateSnapshotVersion,
          actionType,
          ingredientId,
          ingredientName: ing.name,
          lotId,
          quantity,
          newQuantity,
          unit,
          purchaseDate,
          expiryDate,
          note,
        };

        ctx.collectedProposals.push(card);
        return finish(
          true,
          { ok: true, proposalId, kind: 'stock_correction', status: 'pending_confirmation', summary: card.summary },
          `Prepared Confirm/Cancel stock card (${actionType} for ${ing.name})`,
          true,
        );
      }

      case 'propose_cook_meal': {
        const cookingEventId =
          typeof rawArgs.cookingEventId === 'string' ? rawArgs.cookingEventId.trim() : '';
        const targetEv = state.plannedEvents.find((e) => e.id === cookingEventId);
        if (!targetEv) {
          return finish(
            false,
            { error: `Cooking event "${cookingEventId}" not found in Weekly Plan.` },
            `Event ${cookingEventId} not found`,
          );
        }
        if (targetEv.status === 'cooked') {
          return finish(
            false,
            { error: `Event "${cookingEventId}" has already been cooked.` },
            `Event already cooked`,
          );
        }

        const actualServingsProduced =
          typeof rawArgs.actualServingsProduced === 'number' &&
          Number.isFinite(rawArgs.actualServingsProduced) &&
          rawArgs.actualServingsProduced > 0
            ? rawArgs.actualServingsProduced
            : targetEv.plannedServings;
        const servingsEatenAtCook =
          typeof rawArgs.servingsEatenAtCook === 'number' &&
          Number.isFinite(rawArgs.servingsEatenAtCook) &&
          rawArgs.servingsEatenAtCook >= 0
            ? Math.min(actualServingsProduced, rawArgs.servingsEatenAtCook)
            : actualServingsProduced;

        const ingredients = buildScaledRecipeIngredients(
          targetEv.recipeId,
          actualServingsProduced,
          state.generatedRecipes ?? [],
        );
        const preview = previewCookingEvent(
          state,
          { actualServingsProduced, servingsEatenAtCook, ingredients },
          refDate,
        );

        if (preview.validationError || !preview.canConfirm) {
          return finish(
            false,
            {
              error: preview.validationError ?? 'Insufficient stock to cook this meal right now.',
              shortages: preview.shortages,
            },
            `Cannot cook yet (${preview.shortages.length} shortage(s))`,
          );
        }

        const recipe = recipesMap.get(targetEv.recipeId);
        const recipeTitle = recipe?.title ?? targetEv.recipeId;
        const proposalId = generateId('prop_cook');
        const stateSnapshotVersion = computeProposalFingerprint(
          state,
          {
            kind: 'cook',
            cookingEventId: targetEv.id,
            ingredientIds: ingredients.map((i) => i.ingredientId),
          },
          refDate,
        );

        const card: CookProposalCard = {
          kind: 'cook',
          proposalId,
          status: 'pending',
          title: `Confirm cooking: ${recipeTitle}`,
          summary: `${targetEv.dayLabel} ${targetEv.mealSlot} · ${actualServingsProduced} serving(s) produced, ${servingsEatenAtCook} eaten now (${preview.leftoverPortionsToCreate} leftover portion(s)).`,
          createdAt: new Date().toISOString(),
          stateSnapshotVersion,
          recipeTitle,
          dayLabel: targetEv.dayLabel,
          mealSlot: targetEv.mealSlot,
          payload: {
            cookingEventId: targetEv.id,
            actualServingsProduced,
            servingsEatenAtCook,
            ingredients,
          },
        };

        ctx.collectedProposals.push(card);
        return finish(
          true,
          {
            ok: true,
            proposalId,
            kind: 'cook',
            status: 'pending_confirmation',
            recipeTitle,
            leftoverPortionsToCreate: preview.leftoverPortionsToCreate,
          },
          `Prepared Confirm/Cancel cooking card for ${recipeTitle}`,
          true,
        );
      }

      case 'propose_replace_meal': {
        const targetEventId =
          typeof rawArgs.targetEventId === 'string' ? rawArgs.targetEventId.trim() : '';
        const targetEv = state.plannedEvents.find((e) => e.id === targetEventId);
        if (!targetEv) {
          return finish(
            false,
            { error: `Meal event "${targetEventId}" was not found.` },
            `Meal event not found`,
          );
        }
        if (targetEv.status !== 'planned') {
          return finish(
            false,
            { error: `Meal "${targetEventId}" is already cooked and cannot be replaced.` },
            `Cannot replace cooked meal`,
          );
        }

        const currentTitle = recipesMap.get(targetEv.recipeId)?.title ?? targetEv.recipeId;
        const existingTitles = Array.from(
          new Set(
            state.plannedEvents
              .map((e) => recipesMap.get(e.recipeId)?.title)
              .filter((t): t is string => Boolean(t)),
          ),
        );

        const result = await replaceSingleMeal({
          preferences: state.preferences,
          customIngredients: state.customIngredients,
          availableStock: buildCompactStockList(state, refDate),
          targetEvent: {
            eventId: targetEv.id,
            dayIndex: targetEv.dayIndex,
            dayLabel: targetEv.dayLabel,
            mealSlot: targetEv.mealSlot,
            plannedServings: targetEv.plannedServings,
            currentRecipeId: targetEv.recipeId,
            currentRecipeTitle: currentTitle,
          },
          existingPlanRecipeTitles: existingTitles,
        });

        for (const doc of result.evidence.retrievedDocs) {
          ctx.citedDocsMap.set(doc.docId, doc);
        }

        const proposalId = generateId('prop_rep');
        const stateSnapshotVersion = computeProposalFingerprint(
          state,
          { kind: 'replace_meal', targetEventId: targetEv.id },
          refDate,
        );

        const card: ReplaceMealProposalCard = {
          kind: 'replace_meal',
          proposalId,
          status: 'pending',
          title: `Replace ${targetEv.dayLabel} ${targetEv.mealSlot}`,
          summary: `Replace "${currentTitle}" with "${result.recipe.title}" (${result.recipe.customCuisineLabel ?? result.recipe.cuisine}, ${result.recipe.prepMinutes} min).`,
          createdAt: new Date().toISOString(),
          stateSnapshotVersion,
          targetEventId: targetEv.id,
          dayIndex: targetEv.dayIndex,
          dayLabel: targetEv.dayLabel,
          mealSlot: targetEv.mealSlot,
          previousRecipeTitle: currentTitle,
          newRecipe: result.recipe,
          newCustomIngredients: result.newCustomIngredients,
          evidence: result.evidence,
        };

        ctx.collectedProposals.push(card);
        return finish(
          true,
          {
            ok: true,
            proposalId,
            kind: 'replace_meal',
            status: 'pending_confirmation',
            previousRecipeTitle: currentTitle,
            newRecipeTitle: result.recipe.title,
            originType: result.recipe.originType ?? 'ai_generated',
          },
          `Prepared Confirm/Cancel meal replacement: ${result.recipe.title}`,
          true,
        );
      }

      case 'propose_weekly_plan': {
        const forceFresh = rawArgs.forceFresh === true;
        const reservedCookedSlots = state.plannedEvents
          .filter((ev) => ev.status === 'cooked')
          .map((ev) => ({
            dayIndex: ev.dayIndex,
            mealSlot: ev.mealSlot,
            recipeId: ev.recipeId,
            recipeTitle: recipesMap.get(ev.recipeId)?.title ?? ev.recipeId,
          }));

        const proposal = await generateWeeklyPlanProposal({
          preferences: state.preferences,
          customIngredients: state.customIngredients,
          availableStock: buildCompactStockList(state, refDate),
          reservedCookedSlots,
          forceFresh,
        });

        for (const doc of proposal.evidence.retrievedDocs) {
          ctx.citedDocsMap.set(doc.docId, doc);
        }

        const proposalId = proposal.proposalId || generateId('prop_plan');
        const stateSnapshotVersion = computeProposalFingerprint(
          state,
          { kind: 'weekly_plan' },
          refDate,
        );

        const card: WeeklyPlanProposalCard = {
          kind: 'weekly_plan',
          proposalId,
          status: 'pending',
          title: `Confirm new ${state.preferences.plannedDays}-day AI Weekly Plan`,
          summary: `Proposes ${proposal.events.length} uncooked meal(s) across ${proposal.recipes.length} recipe(s). Preserves ${reservedCookedSlots.length} already-cooked record(s).`,
          createdAt: proposal.createdAt,
          stateSnapshotVersion,
          proposedPlan: proposal,
        };

        ctx.collectedProposals.push(card);
        return finish(
          true,
          {
            ok: true,
            proposalId,
            kind: 'weekly_plan',
            status: 'pending_confirmation',
            plannedCount: proposal.events.length,
            recipeTitles: proposal.recipes.map((r) => r.title),
          },
          `Prepared Confirm/Cancel weekly plan card (${proposal.events.length} meals)`,
          true,
        );
      }

      default:
        return finish(false, { error: `Unknown tool "${toolName}".` }, `Unknown tool "${toolName}"`);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return finish(false, { error: message }, `Failed (${message})`);
  }
}
