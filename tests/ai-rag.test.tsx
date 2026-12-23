import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { createHaulEServerApp } from '../server.ts';
import {
  __setAgentGenerateForTesting,
  classifyChatRoute,
  handleAskHaulEChat,
} from '../server/chat/chatService.ts';
import {
  __setGenerateJsonForTesting,
  generateWeeklyPlanProposal,
} from '../server/planner/plannerService.ts';
import {
  __setEmbedFnForTesting,
  ensureVectorIndexReady,
  getCorpusSummaryByCategory,
  isCategoryADocCompatibleWithCuisine,
  retrieveTopK,
} from '../server/rag/vectorStore.ts';
import { createDefaultPreferences, createInitialState, LOCAL_STORAGE_KEY } from '../src/domain/storage';
import type { HaulEState } from '../src/domain/types';

/**
 * Deterministic semantic vectorizer for offline unit tests:
 * encodes domain concepts cleanly so cosine similarity tests real vector math
 * without touching external network APIs.
 */
function deterministicTestEmbedder(texts: string[]): Promise<number[][]> {
  const concepts = [
    /\b(defrost|thaw|microwave|cold water|refrigerator|poultry|165|salmonella|food safety)\b/i,
    /\b(yogurt|substitut|sour cream|buttermilk|milk|baking|replace|swap)\b/i,
    /\b(taco|burrito|mexican|cilantro|lime|salsa|fish tacos|lentil)\b/i,
    /\b(bangladeshi|indian|turmeric|masoor|lentil|dal|chicken|bhuna|rice)\b/i,
    /\b(japanese|soy sauce|ginger|sesame|miso|tofu|teriyaki)\b/i,
    /\b(current ingredients|my kitchen|chicken breast|expiring|use up)\b/i,
    /\b(peruvian|aji|quinoa)\b/i,
  ];

  return Promise.resolve(
    texts.map((text) => {
      const vec = concepts.map((regex) => (regex.test(text) ? 1 : 0.05));
      if (/\b(rocket|quantum|crypto|mortgage)\b/i.test(text)) {
        return [0, 0, 0, 0, 0, 0, 0, 1];
      }
      return [...vec, 0];
    }),
  );
}

async function setupDom(initialState: HaulEState) {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost:3000/',
  });

  Object.defineProperty(globalThis, 'window', { value: dom.window, configurable: true });
  Object.defineProperty(globalThis, 'document', { value: dom.window.document, configurable: true });
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
  Object.defineProperty(globalThis, 'HTMLElement', { value: dom.window.HTMLElement, configurable: true });
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

  const React = (await import('react')).default;
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { default: App } = await import('../src/App');

  dom.window.scrollTo = (() => {}) as typeof dom.window.scrollTo;
  dom.window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(initialState));
  const container = dom.window.document.getElementById('root')!;
  const root = createRoot(container);

  const flushUi = async (ms = 40) => {
    await act(async () => {
      await new Promise((r) => setTimeout(r, ms));
    });
  };

  return {
    dom,
    container,
    root,
    React,
    act,
    App,
    flushUi,
    cleanup: () => {
      act(() => {
        root.unmount();
      });
      dom.window.close();
    },
  };
}

function findButtonByText(container: HTMLElement, text: string): HTMLButtonElement {
  const buttons = Array.from(container.querySelectorAll('button'));
  const match = buttons.find((b) => b.textContent?.trim() === text);
  assert.ok(match, `Expected button "${text}"`);
  return match;
}

test('Vector RAG returns full untruncated content, enforces cuisine filtering, and preserves partial disk indexing progress on failure', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'haule-emb-cache-'));
  const cachePath = path.join(tmpDir, 'embeddings-cache.json');

  try {
    // 1) Simulate failure after 4 documents indexed; verify partial progress saved incrementally
    let embedCalls = 0;
    __setEmbedFnForTesting(
      async (texts) => {
        embedCalls += 1;
        if (embedCalls === 5) {
          throw new Error('Simulated transient network drop on 5th embedding');
        }
        return deterministicTestEmbedder(texts);
      },
      { cachePath, useDiskCache: true },
    );

    await assert.rejects(() => ensureVectorIndexReady(), /Simulated transient network drop/);

    const partialRaw = JSON.parse(await fs.readFile(cachePath, 'utf8')) as {
      entries: Record<string, unknown>;
    };
    const partialCount = Object.keys(partialRaw.entries).length;
    assert.equal(partialCount, 4, 'First 4 completed embeddings must be flushed cleanly to disk cache');

    // 2) Resume with healthy embedder; cached 4 docs must be reused instead of re-embedded
    let resumedCalls = 0;
    __setEmbedFnForTesting(
      async (texts) => {
        resumedCalls += 1;
        return deterministicTestEmbedder(texts);
      },
      { cachePath, useDiskCache: true },
    );

    const summary = getCorpusSummaryByCategory();
    const indexResult = await ensureVectorIndexReady();
    assert.equal(indexResult.cachedHits, 4);
    assert.equal(indexResult.newlyIndexed, summary.totalDocuments - 4);
    assert.equal(resumedCalls, summary.totalDocuments - 4);

    // 3) Query caching & full untruncated content
    const safetyDocs = await retrieveTopK('How can I defrost chicken safely?', {
      topK: 3,
      categories: ['B_FOOD_SAFETY'],
      minSimilarity: 0.25,
    });
    assert.ok(safetyDocs.length > 0);
    assert.ok(safetyDocs[0].content.length > 360, 'Retrieved document content must not be truncated at 360 chars');
    assert.ok(!safetyDocs[0].content.endsWith('...'));

    // Same query uses session queryVectorCache (0 new embedding calls)
    const beforeCachedQuery = resumedCalls;
    await retrieveTopK('How can I defrost chicken safely?', {
      topK: 3,
      categories: ['B_FOOD_SAFETY'],
      minSimilarity: 0.25,
    });
    assert.equal(resumedCalls, beforeCachedQuery);

    // 4) Cuisine compatibility prevents Mexican tacos doc from matching Bangladeshi query
    const bdDocs = await retrieveTopK('Bangladeshi rice chicken recipe', {
      topK: 5,
      categories: ['A_RECIPE'],
      cuisineFilter: 'Bangladeshi',
    });
    assert.equal(
      bdDocs.some((d) => d.docId === 'kb_recipe_fish_tacos'),
      false,
      'Mexican Fish Tacos must not match Bangladeshi cuisineFilter',
    );
    assert.equal(
      isCategoryADocCompatibleWithCuisine(
        { category: 'A_RECIPE', cuisineTags: ['Mexican', 'Seafood'] },
        'Japanese',
      ),
      false,
    );

    // 5) Out-of-scope query below threshold returns zero docs
    const irrelevantDocs = await retrieveTopK('quantum mortgage rocket fuel', {
      topK: 3,
      categories: ['B_FOOD_SAFETY'],
      minSimilarity: 0.25,
    });
    assert.equal(irrelevantDocs.length, 0);
  } finally {
    __setEmbedFnForTesting(null);
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('AI planner validator rejects allergen, bad units, and cross-cuisine Category A citations, runs 1 repair retry, and returns 422 without fallback', async () => {
  __setEmbedFnForTesting(deterministicTestEmbedder);
  let callCount = 0;

  const prefs = {
    ...createDefaultPreferences(),
    saved: true,
    cuisines: ['Japanese' as const],
    plannedDays: 1,
    peopleCount: 2,
    mealCoverage: ['Dinner' as const],
    allergiesExcluded: ['Peanuts'],
    spiceLevel: 'Medium' as const,
    maxCookingMinutes: 35,
    updatedAt: '2026-12-06T08:00:00.000Z',
  };

  try {
    // First attempt: Japanese dish tries to falsely cite Mexican Fish Tacos as source_based + peanut allergy + bad unit
    callCount = 0;
    __setGenerateJsonForTesting(async () => {
      callCount += 1;
      if (callCount === 1) {
        return {
          usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 80, totalTokenCount: 180 },
          data: {
            recipes: [
              {
                id: 'bad_jp_1',
                title: 'Peanut Sesame Noodles',
                cuisine: 'Japanese',
                mealSlot: 'Dinner',
                baseServings: 2,
                prepMinutes: 25,
                spiceLevel: 'Medium',
                dietaryTags: [],
                originType: 'source_based',
                supportingSourceIds: ['kb_recipe_fish_tacos'],
                ingredients: [{ ingredientId: 'chicken_breast', quantity: 1, unit: 'cup' }],
                steps: ['Cook noodles with peanut sauce.'],
              },
            ],
            schedule: [{ dayIndex: 1, mealSlot: 'Dinner', recipeId: 'bad_jp_1' }],
          },
        };
      }
      return {
        usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 90, totalTokenCount: 210 },
        data: {
          recipes: [
            {
              id: 'good_jp_1',
              title: 'Ginger Soy Steamed Cod Bowl',
              cuisine: 'Japanese',
              mealSlot: 'Dinner',
              baseServings: 2,
              prepMinutes: 25,
              spiceLevel: 'Mild',
              dietaryTags: ['High protein'],
              originType: 'ai_generated',
              supportingSourceIds: [],
              ingredients: [
                { ingredientId: 'cod_fillet', quantity: 350, unit: 'g' },
                { ingredientId: 'basmati_rice', quantity: 200, unit: 'g' },
              ],
              steps: ['Steam cod with ginger until 145F and serve with steamed rice.'],
            },
          ],
          schedule: [{ dayIndex: 1, mealSlot: 'Dinner', recipeId: 'good_jp_1' }],
          notices: ['Replaced invalid cuisine citation and allergen.'],
        },
      };
    });

    const proposal = await generateWeeklyPlanProposal({
      preferences: prefs,
      customIngredients: [],
      availableStock: [],
      reservedCookedSlots: [],
      forceFresh: true,
    });

    assert.equal(callCount, 2);
    assert.equal(proposal.evidence.validationOutcome, 'passed_after_repair');
    assert.ok(
      proposal.evidence.validationIssuesFixed.some((err) =>
        err.includes('unrelated cuisine recipe'),
      ),
      'Cross-cuisine Category A citation error must be caught on first validation pass',
    );
    assert.equal(proposal.recipes[0].originType, 'ai_generated');

    // Persistent failure -> HTTP 422 without fallback
    callCount = 0;
    __setGenerateJsonForTesting(async () => {
      callCount += 1;
      return {
        usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 50, totalTokenCount: 100 },
        data: {
          recipes: [
            {
              id: 'still_bad',
              title: 'Peanut Rice',
              cuisine: 'Japanese',
              mealSlot: 'Dinner',
              baseServings: 2,
              prepMinutes: 25,
              spiceLevel: 'Medium',
              dietaryTags: [],
              originType: 'ai_generated',
              supportingSourceIds: [],
              ingredients: [{ ingredientId: 'basmati_rice', quantity: 200, unit: 'g' }],
              steps: ['Top with roasted peanuts.'],
            },
          ],
          schedule: [{ dayIndex: 1, mealSlot: 'Dinner', recipeId: 'still_bad' }],
        },
      };
    });

    await assert.rejects(
      () =>
        generateWeeklyPlanProposal({
          preferences: prefs,
          customIngredients: [],
          availableStock: [],
          reservedCookedSlots: [],
          forceFresh: true,
        }),
      (err: unknown) => {
        const e = err as { status?: number; code?: string };
        return e.status === 422 && e.code === 'AI_PLAN_VALIDATION_FAILED';
      },
    );
    assert.equal(callCount, 2);
  } finally {
    __setGenerateJsonForTesting(null);
    __setEmbedFnForTesting(null);
  }
});

test('Gemini agent loop executes real tools with timings, strips thoughts, avoids duplicate questions & extra model calls after validated proposal, resolves today, and reports failedStep', async () => {
  __setEmbedFnForTesting(deterministicTestEmbedder);
  const base = createInitialState();
  const stateSnapshot: HaulEState = {
    ...base,
    preferences: {
      ...createDefaultPreferences(),
      saved: true,
      cuisines: ['Mexican' as const],
      plannedDays: 1,
      peopleCount: 2,
      mealCoverage: ['Dinner' as const],
    },
    plannedEvents: [
      {
        id: 'ev_taco_1',
        dayIndex: 1,
        dayLabel: 'Day 1',
        mealSlot: 'Dinner',
        recipeId: 'mx_lime_chicken_tacos',
        plannedServings: 2,
        status: 'planned',
      },
    ],
  };

  try {
    assert.equal(classifyChatRoute('How can I defrost chicken quickly?').route, 'food_safety');

    // 1) Multi-step read tool + proposal tool: must NOT make a 3rd model call after validated proposal!
    let modelCalls = 0;
    let capturedSystemInstruction = '';
    let firstTurnContentsTexts: string[] = [];

    __setAgentGenerateForTesting(async ({ systemInstruction, contents }) => {
      modelCalls += 1;
      if (modelCalls === 1) {
        capturedSystemInstruction = systemInstruction;
        firstTurnContentsTexts = contents.map(
          (c) => (c.parts?.[0] as { text?: string } | undefined)?.text ?? '',
        );
        return {
          text: '',
          functionCalls: [
            { id: 'call_missing', name: 'calculate_missing_ingredients', args: { includeAlreadyStocked: false } },
          ],
          candidateContent: {
            role: 'model',
            parts: [{ functionCall: { id: 'call_missing', name: 'calculate_missing_ingredients', args: { includeAlreadyStocked: false } } }],
          },
          usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 25, totalTokenCount: 125 },
        };
      }
      if (modelCalls === 2) {
        return {
          text: 'Here is a purchase proposal to buy your missing chicken breast today.',
          functionCalls: [
            {
              id: 'call_buy',
              name: 'propose_purchase',
              args: {
                title: 'Buy missing groceries for Day 1',
                items: [{ ingredientId: 'chicken_breast', quantity: 500, unit: 'g' }],
              },
            },
          ],
          candidateContent: {
            role: 'model',
            parts: [
              { text: 'Secret internal reasoning', thought: true } as unknown as { text: string },
              {
                functionCall: {
                  id: 'call_buy',
                  name: 'propose_purchase',
                  args: {
                    title: 'Buy missing groceries for Day 1',
                    items: [{ ingredientId: 'chicken_breast', quantity: 500, unit: 'g' }],
                  },
                },
              },
            ],
          },
          usageMetadata: { promptTokenCount: 130, candidatesTokenCount: 40, totalTokenCount: 170 },
        };
      }
      throw new Error('Unexpected 3rd Gemini call after validated proposal!');
    });

    const proposalTurn = await handleAskHaulEChat({
      question: 'Add the missing chicken breast as bought today',
      preferences: stateSnapshot.preferences,
      availableStock: [],
      stateSnapshot,
      currentLocalDate: '2026-12-06',
      currentLocalTime: '08:15',
      timeZone: 'America/Los_Angeles',
      selectedRecipe: {
        id: 'mx_lime_chicken_tacos',
        title: 'Lime Chicken Tacos',
        cuisine: 'Mexican',
        mealSlot: 'Dinner',
        baseServings: 2,
        prepMinutes: 25,
        ingredientsSummary: ['Chicken Breast: 400 g'],
        steps: ['Sear chicken and serve warm.'],
      },
      history: [
        {
          role: 'user',
          content: 'Hi Haul-E',
        },
        {
          role: 'user',
          content: 'Add the missing chicken breast as bought today',
        },
      ],
    });

    assert.equal(modelCalls, 2, 'Loop must stop immediately after validated proposal without 3rd call');
    assert.ok(capturedSystemInstruction.includes('2026-12-06'));
    assert.ok(capturedSystemInstruction.includes('America/Los_Angeles'));
    assert.ok(capturedSystemInstruction.includes('Lime Chicken Tacos'));
    assert.deepEqual(
      firstTurnContentsTexts,
      ['Hi Haul-E', 'Add the missing chicken breast as bought today'],
      'Trailing duplicate question in history must be removed cleanly',
    );
    assert.equal(proposalTurn.agentActivity?.length, 2);
    assert.equal(proposalTurn.agentActivity?.[0].toolName, 'calculate_missing_ingredients');
    assert.equal(proposalTurn.agentActivity?.[1].toolName, 'propose_purchase');
    assert.ok((proposalTurn.agentActivity?.[0].durationMs ?? -1) >= 0);
    assert.equal(proposalTurn.proposals?.length, 1);
    assert.equal(proposalTurn.proposals?.[0].kind, 'purchase');
    if (proposalTurn.proposals?.[0].kind === 'purchase') {
      assert.equal(
        proposalTurn.proposals[0].payload.items[0].purchaseDate,
        '2026-12-06',
        '"today" must resolve automatically to currentLocalDate',
      );
    }
    assert.equal(proposalTurn.content.includes('Secret internal reasoning'), false);

    // 2) Food safety search via real search_knowledge_base tool -> returns full doc citations & Source-grounded
    let safetyCalls = 0;
    __setAgentGenerateForTesting(async () => {
      safetyCalls += 1;
      if (safetyCalls === 1) {
        return {
          text: '',
          functionCalls: [
            {
              id: 'kb_1',
              name: 'search_knowledge_base',
              args: { query: 'How to thaw frozen chicken safely cold water refrigerator', categories: ['B_FOOD_SAFETY'], topK: 3 },
            },
          ],
          candidateContent: {
            role: 'model',
            parts: [{ functionCall: { id: 'kb_1', name: 'search_knowledge_base', args: { query: 'How to thaw frozen chicken safely cold water refrigerator', categories: ['B_FOOD_SAFETY'], topK: 3 } } }],
          },
          usageMetadata: null,
        };
      }
      return {
        text: '### Safe Thawing Methods\n- **Refrigerator**: Thaw at 40F or below.\n- **Cold Water**: Submerge and change every 30 minutes.',
        functionCalls: [],
        usageMetadata: { promptTokenCount: 90, candidatesTokenCount: 50, totalTokenCount: 140 },
      };
    });

    const safetyTurn = await handleAskHaulEChat({
      question: 'How can I defrost chicken quickly?',
      preferences: stateSnapshot.preferences,
      availableStock: [],
      stateSnapshot,
      history: [],
    });
    assert.equal(safetyTurn.responseOrigin, 'source_grounded');
    assert.ok((safetyTurn.citations?.length ?? 0) >= 1);
    assert.ok(safetyTurn.citations![0].content.length > 360);

    // 3) Insufficient evidence when KB returns 0 matches for safety question
    let insuffCalls = 0;
    __setAgentGenerateForTesting(async () => {
      insuffCalls += 1;
      if (insuffCalls === 1) {
        return {
          text: '',
          functionCalls: [
            {
              id: 'kb_empty',
              name: 'search_knowledge_base',
              args: { query: 'rocket fuel quantum mortgage safe storage', categories: ['B_FOOD_SAFETY'], minSimilarity: 0.25 },
            },
          ],
          candidateContent: {
            role: 'model',
            parts: [{ functionCall: { id: 'kb_empty', name: 'search_knowledge_base', args: { query: 'rocket fuel quantum mortgage safe storage', categories: ['B_FOOD_SAFETY'] } } }],
          },
          usageMetadata: null,
        };
      }
      return {
        text: 'I could not find coverage in my food-safety corpus for that topic.',
        functionCalls: [],
        usageMetadata: null,
      };
    });

    const insuffTurn = await handleAskHaulEChat({
      question: 'Is rocket fuel quantum mortgage safe in the fridge?',
      preferences: stateSnapshot.preferences,
      availableStock: [],
      stateSnapshot,
      history: [],
    });
    assert.equal(insuffTurn.responseOrigin, 'insufficient_evidence');
    assert.equal(insuffTurn.citations?.length ?? 0, 0);

    // 4) Pipeline failure exposes clear failedStep
    __setAgentGenerateForTesting(async () => {
      throw new Error('Upstream Gemini model timeout');
    });
    await assert.rejects(
      () =>
        handleAskHaulEChat({
          question: 'What is in my kitchen?',
          preferences: stateSnapshot.preferences,
          availableStock: [],
          stateSnapshot,
          history: [],
        }),
      (err: unknown) => {
        const e = err as { details?: { failedStep?: string } };
        return e.details?.failedStep === 'gemini_tool_planning';
      },
    );
  } finally {
    __setAgentGenerateForTesting(null);
    __setEmbedFnForTesting(null);
  }
});

test('Full UI + Express E2E: Markdown rendering, Agent activity, Confirm/Cancel cards, stale rejection, and AI Plan acceptance', async () => {
  __setEmbedFnForTesting(deterministicTestEmbedder);

  __setGenerateJsonForTesting(async () => ({
    usageMetadata: { promptTokenCount: 140, candidatesTokenCount: 160, totalTokenCount: 300 },
    data: {
      newCustomIngredients: [
        { id: 'corn_masa', name: 'Corn Tortillas', canonicalUnit: 'count', category: 'Grains & Pantry' },
      ],
      recipes: [
        {
          id: 'ai_taco_dinner',
          title: 'Source-Guided Lime Fish Tacos',
          cuisine: 'Mexican',
          mealSlot: 'Dinner',
          baseServings: 2,
          prepMinutes: 25,
          spiceLevel: 'Medium',
          dietaryTags: ['High protein'],
          originType: 'source_based',
          supportingSourceIds: ['kb_recipe_fish_tacos'],
          ingredients: [
            { ingredientId: 'cod_fillet', quantity: 300, unit: 'g' },
            { ingredientId: 'corn_masa', quantity: 4, unit: 'count' },
          ],
          steps: ['Season cod with lime and cumin.', 'Cook to 145F and serve in tortillas.'],
        },
      ],
      schedule: [{ dayIndex: 2, mealSlot: 'Dinner', recipeId: 'ai_taco_dinner' }],
    },
  }));

  let chatTurnScenario: 'safety' | 'purchase' = 'safety';
  let safetyStep = 0;
  __setAgentGenerateForTesting(async () => {
    if (chatTurnScenario === 'safety') {
      safetyStep += 1;
      if (safetyStep === 1) {
        return {
          text: '',
          functionCalls: [
            {
              id: 'fc_safe',
              name: 'search_knowledge_base',
              args: { query: 'defrost chicken cold water refrigerator', categories: ['B_FOOD_SAFETY'], topK: 2 },
            },
          ],
          candidateContent: {
            role: 'model',
            parts: [{ functionCall: { id: 'fc_safe', name: 'search_knowledge_base', args: { query: 'defrost chicken cold water refrigerator', categories: ['B_FOOD_SAFETY'], topK: 2 } } }],
          },
          usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 20, totalTokenCount: 70 },
        };
      }
      return {
        text: '### Safe Chicken Thawing\n- **Cold water**: Change every **30 minutes**.\n- Cook poultry to `165F`.',
        functionCalls: [],
        usageMetadata: { promptTokenCount: 80, candidatesTokenCount: 55, totalTokenCount: 135 },
      };
    }

    return {
      text: 'I prepared a **tomato** purchase proposal for you.',
      functionCalls: [
        {
          id: 'fc_buy',
          name: 'propose_purchase',
          args: {
            title: 'Record bought tomatoes',
            items: [{ ingredientId: 'tomato', quantity: 250, unit: 'g' }],
          },
        },
      ],
      candidateContent: {
        role: 'model',
        parts: [{ functionCall: { id: 'fc_buy', name: 'propose_purchase', args: { title: 'Record bought tomatoes', items: [{ ingredientId: 'tomato', quantity: 250, unit: 'g' }] } } }],
      },
      usageMetadata: { promptTokenCount: 95, candidatesTokenCount: 45, totalTokenCount: 140 },
    };
  });

  const app = createHaulEServerApp();
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const resolved = rawUrl.startsWith('/') ? `${baseUrl}${rawUrl}` : rawUrl;
    return originalFetch(resolved, init);
  }) as typeof fetch;

  const base = createInitialState();
  const prefs = {
    ...createDefaultPreferences(),
    saved: true,
    cuisines: ['Mexican' as const],
    plannedDays: 2,
    peopleCount: 2,
    mealCoverage: ['Dinner' as const],
    spiceLevel: 'Medium' as const,
    maxCookingMinutes: 35,
    updatedAt: '2026-12-06T08:10:00.000Z',
  };

  const persistedState: HaulEState = {
    ...base,
    preferences: prefs,
    plannedEvents: [
      {
        id: 'cooked_day1_dinner',
        dayIndex: 1,
        dayLabel: 'Day 1',
        mealSlot: 'Dinner',
        recipeId: 'bd_chickpea_spinach_curry',
        plannedServings: 2,
        status: 'cooked',
        cookedAt: '2026-12-06T07:00:00.000Z',
        undoAvailable: true,
      },
      {
        id: 'old_day2_dinner',
        dayIndex: 2,
        dayLabel: 'Day 2',
        mealSlot: 'Dinner',
        recipeId: 'bd_chicken_bhuna',
        plannedServings: 2,
        status: 'planned',
      },
    ],
    lots: [
      {
        lotId: 'lot_cod_1',
        ingredientId: 'cod_fillet',
        canonicalUnit: 'g',
        initialQty: 500,
        remainingQty: 500,
        purchaseDate: '2026-12-06',
        expiryDate: '2026-12-09',
        totalPrice: 6.0,
        currency: 'USD',
        source: 'purchase',
        purchaseConfirmationId: 'buy_cod_1',
        createdAt: '2026-12-06T06:00:00.000Z',
      },
    ],
    processedCookingIds: ['cooked_day1_dinner'],
    processedPurchaseIds: ['buy_cod_1'],
  };

  const { dom, container, root, React, act, App, flushUi, cleanup } = await setupDom(persistedState);

  try {
    act(() => {
      root.render(React.createElement(App));
    });

    // Weekly Plan -> Generate & Accept AI Plan preserving cooked meal
    act(() => {
      findButtonByText(container, 'Weekly Plan').click();
    });
    act(() => {
      findButtonByText(container, 'Generate AI Plan').click();
    });
    await flushUi(120);

    assert.ok(container.textContent?.includes('Proposed AI Weekly Plan Ready for Review'));
    assert.ok(container.textContent?.includes('Source-Guided Lime Fish Tacos'));

    act(() => {
      findButtonByText(container, 'Accept AI Plan').click();
    });
    await flushUi(40);

    const afterAcceptSaved = JSON.parse(dom.window.localStorage.getItem(LOCAL_STORAGE_KEY)!) as HaulEState;
    assert.ok(afterAcceptSaved.plannedEvents.some((e) => e.id === 'cooked_day1_dinner' && e.status === 'cooked'));
    assert.ok(afterAcceptSaved.plannedEvents.some((e) => e.recipeId.includes('ai_taco_dinner')));

    // Open Ask Haul-E drawer -> Test Markdown + Source-supported + Agent activity
    act(() => {
      findButtonByText(container, 'Ask Haul-E').click();
    });
    act(() => {
      findButtonByText(container, 'How can I defrost chicken quickly?').click();
    });
    await flushUi(140);

    assert.ok(container.textContent?.includes('Source-supported'));
    // Rendered Markdown must render semantic headings, strong, code, and list items with NO raw '###' or '**'
    const headings = Array.from(container.querySelectorAll('h3, h4')).map((h) => h.textContent);
    assert.ok(headings.includes('Safe Chicken Thawing'), 'Markdown ### heading should render as a heading element');
    assert.ok(
      Array.from(container.querySelectorAll('strong')).some((el) => el.textContent === 'Cold water'),
      'Markdown **bold** should render as <strong>',
    );
    assert.equal(container.textContent?.includes('### '), false, 'Raw ### Markdown syntax must not leak into UI');
    assert.equal(container.textContent?.includes('**Cold water**'), false, 'Raw ** bold syntax must not leak into UI');

    // Expand Agent activity accordion
    const activityToggle = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Agent activity (1 tool call)'),
    );
    assert.ok(activityToggle, 'Agent activity toggle should render');
    act(() => {
      activityToggle.click();
    });
    assert.ok(container.textContent?.includes('search_knowledge_base'));
    assert.ok(container.textContent?.includes(' ms'));

    // Helper to type into controlled Ask Haul-E input and submit in JSDOM
    const submitChatPrompt = async (promptText: string) => {
      const el = container.querySelector('input[aria-label="Ask Haul-E input"]') as HTMLInputElement;
      assert.ok(el, 'Expected Ask Haul-E input');
      act(() => {
        const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!;
        setter.call(el, promptText);
        el.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
        el.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
      });
      await flushUi(20);
      const askBtn = findButtonByText(container, 'Ask');
      assert.equal(askBtn.disabled, false, 'Ask button should become enabled after typing');
      const form = el.closest('form')!;
      act(() => {
        form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
      });
      await flushUi(140);
    };

    // Proposal Card 1: Cancel path does NOT mutate stock
    chatTurnScenario = 'purchase';
    await submitChatPrompt('Propose buying 250g tomato today');

    assert.ok(
      container.textContent?.includes('Record bought tomatoes'),
      `Expected proposal card in DOM, saw alert: ${container.querySelector('[role="alert"]')?.textContent ?? 'none'}`,
    );
    assert.equal(
      (JSON.parse(dom.window.localStorage.getItem(LOCAL_STORAGE_KEY)!) as HaulEState).lots.length,
      1,
      'Proposal card must NOT mutate lots before user confirms',
    );

    act(() => {
      findButtonByText(container, 'Cancel').click();
    });
    await flushUi(20);
    assert.ok(container.textContent?.includes('Cancelled'));
    assert.equal(
      (JSON.parse(dom.window.localStorage.getItem(LOCAL_STORAGE_KEY)!) as HaulEState).lots.length,
      1,
    );

    // Proposal Card 2 & 3: Confirm path mutates lots via domain logic & prevents stale/duplicate confirm
    await submitChatPrompt('Propose buying 250g tomato again');
    await submitChatPrompt('Another tomato proposal');

    // Now there are 2 pending purchase cards; confirming the first executes domain purchase,
    // making the second pending card STALE when clicked!
    const confirmButtonsBefore = Array.from(container.querySelectorAll('button')).filter(
      (b) => b.textContent?.trim() === 'Confirm',
    );
    assert.equal(confirmButtonsBefore.length, 2);

    act(() => {
      confirmButtonsBefore[0].click();
    });
    await flushUi(40);

    const afterConfirmState = JSON.parse(dom.window.localStorage.getItem(LOCAL_STORAGE_KEY)!) as HaulEState;
    assert.equal(afterConfirmState.lots.length, 2, 'Confirming proposal must add tomato lot to kitchen');
    assert.equal(container.textContent?.includes('Proposal not found.'), false, 'Successful confirmation must not show a scheduling-dependent failure');
    assert.equal(afterConfirmState.lots[1].ingredientId, 'tomato');
    assert.equal(afterConfirmState.lots[1].remainingQty, 250);
    assert.equal(afterConfirmState.processedAiProposalIds?.length, 1);

    // Clicking Confirm on the now-stale second card MUST reject without adding a 3rd lot
    const remainingConfirm = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Confirm',
    );
    assert.ok(remainingConfirm);
    act(() => {
      remainingConfirm.click();
    });
    await flushUi(40);

    const afterStaleAttempt = JSON.parse(dom.window.localStorage.getItem(LOCAL_STORAGE_KEY)!) as HaulEState;
    assert.equal(afterStaleAttempt.lots.length, 2, 'Stale proposal must be rejected without writing duplicate stock');
    assert.ok(container.textContent?.includes('Stale'));
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    __setGenerateJsonForTesting(null);
    __setAgentGenerateForTesting(null);
    __setEmbedFnForTesting(null);
  }
});

test('Express /api/* returns JSON on unknown routes, malformed JSON, and Gemini 503 errors, and fetchJsonApi distinguishes HTML fallback from 404 and Gemini 503', async () => {
  const { ApiClientError, fetchJsonApi } = await import('../src/domain/apiClient.ts');
  const app = createHaulEServerApp();
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Unknown /api/* route & wrong method on /api/ai/chat must return 404 JSON (never HTML)
    const unknownRes = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(unknownRes.status, 404);
    assert.ok(unknownRes.headers.get('content-type')?.includes('application/json'));
    const unknownBody = (await unknownRes.json()) as { code: string; error: string };
    assert.equal(unknownBody.code, 'API_ROUTE_NOT_FOUND');

    const getChatRes = await fetch(`${baseUrl}/api/ai/chat`);
    assert.equal(getChatRes.status, 404);
    assert.ok(getChatRes.headers.get('content-type')?.includes('application/json'));

    // 2. Malformed JSON request body returns 400 JSON (never HTML)
    const badJsonRes = await fetch(`${baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    assert.equal(badJsonRes.status, 400);
    assert.ok(badJsonRes.headers.get('content-type')?.includes('application/json'));
    const badJsonBody = (await badJsonRes.json()) as { code: string };
    assert.equal(badJsonBody.code, 'INVALID_JSON');

    // 3. Gemini 503 error returns JSON directly (503) and behind proxy headers (424 + upstreamStatus 503 so Nginx does not replace JSON with warmup.html)
    __setAgentGenerateForTesting(async () => {
      throw new Error('{"error":{"code":503,"message":"High demand","status":"UNAVAILABLE"}}');
    });

    const directErrRes = await fetch(`${baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Add tomato today' }),
    });
    assert.equal(directErrRes.status, 503);
    assert.ok(directErrRes.headers.get('content-type')?.includes('application/json'));
    const directErrJson = (await directErrRes.json()) as {
      code: string;
      upstreamStatus: number;
      failedStep: string;
    };
    assert.equal(directErrJson.code, 'GEMINI_UNAVAILABLE');
    assert.equal(directErrJson.upstreamStatus, 503);
    assert.equal(directErrJson.failedStep, 'gemini_tool_planning');

    const proxiedErrRes = await fetch(`${baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-Host': 'preview.example.run.app',
      },
      body: JSON.stringify({ question: 'Add tomato today' }),
    });
    assert.equal(proxiedErrRes.status, 424);
    assert.ok(proxiedErrRes.headers.get('content-type')?.includes('application/json'));
    const proxiedErrJson = (await proxiedErrRes.json()) as {
      code: string;
      upstreamStatus: number;
    };
    assert.equal(proxiedErrJson.code, 'GEMINI_UNAVAILABLE');
    assert.equal(proxiedErrJson.upstreamStatus, 503);

    // 4. Frontend fetchJsonApi checks Content-Type & status cleanly: distinguishes 404 route vs Gemini 503 vs HTML fallback
    await assert.rejects(
      () => fetchJsonApi(`${baseUrl}/api/missing-route`),
      (err: unknown) =>
        err instanceof ApiClientError &&
        err.status === 404 &&
        err.code === 'API_ROUTE_NOT_FOUND' &&
        err.message.includes('API route error (404)'),
    );

    await assert.rejects(
      () =>
        fetchJsonApi(`${baseUrl}/api/ai/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-Host': 'preview.example.run.app',
          },
          body: JSON.stringify({ question: 'Add tomato today' }),
        }),
      (err: unknown) =>
        err instanceof ApiClientError &&
        err.code === 'GEMINI_UNAVAILABLE' &&
        err.upstreamStatus === 503 &&
        err.failedStep === 'gemini_tool_planning' &&
        err.message.includes('Gemini AI service unavailable (503)'),
    );

    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response('<!doctype html><html><body>Warmup</body></html>', {
        status: 503,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })) as typeof fetch;
    try {
      await assert.rejects(
        () => fetchJsonApi('/api/ai/chat', { method: 'POST' }),
        (err: unknown) =>
          err instanceof ApiClientError &&
          err.code === 'NON_JSON_HTML_RESPONSE' &&
          err.message.includes('received HTML instead of JSON') &&
          !err.message.includes('Unexpected token'),
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  } finally {
    __setAgentGenerateForTesting(null);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
