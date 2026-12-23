import crypto from 'node:crypto';
import { Type } from '@google/genai';
import { buildIngredientLookup, SAMPLE_INGREDIENTS } from '../../src/domain/catalogue.ts';
import type {
  AiPlanGenerateRequest,
  AiPlanReplaceMealRequest,
  PlanGenerationEvidence,
  PromptComparisonRun,
  PromptVersionRunResult,
  ProposedWeeklyPlan,
  RetrievedSourceChunk,
  TokenUsageMetadata,
} from '../../src/domain/aiTypes.ts';
import type { CanonicalIngredient, DemoRecipe, UserPreferences } from '../../src/domain/types.ts';
import {
  createHttpError,
  EMBEDDING_MODEL,
  extractTokenUsage,
  GENERATION_MODEL,
  getGeminiClient,
  normalizeGeminiError,
  withGeminiTransientRetry,
} from '../geminiClient.ts';
import { retrieveTopK } from '../rag/vectorStore.ts';
import { buildPlannerPrompt, type PromptVersionId } from './promptVersions.ts';
import {
  type RawAiPlanResponse,
  type RawAiReplaceMealResponse,
  validateAiWeeklyPlanResponse,
  validateSingleReplacementResponse,
} from './plannerValidator.ts';

type JsonGeneratorFn = (args: {
  systemInstruction: string;
  userPrompt: string;
  responseSchema: unknown;
}) => Promise<{ data: unknown; usageMetadata: TokenUsageMetadata | null }>;

let customGenerateJsonForTesting: JsonGeneratorFn | null = null;

export function __setGenerateJsonForTesting(fn: JsonGeneratorFn | null): void {
  customGenerateJsonForTesting = fn;
  planCache.clear();
}

const RECIPE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.STRING },
    title: { type: Type.STRING },
    cuisine: { type: Type.STRING },
    customCuisineLabel: { type: Type.STRING, nullable: true },
    mealSlot: { type: Type.STRING },
    baseServings: { type: Type.NUMBER },
    prepMinutes: { type: Type.NUMBER },
    spiceLevel: { type: Type.STRING },
    dietaryTags: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    originType: { type: Type.STRING },
    supportingSourceIds: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    originNote: { type: Type.STRING, nullable: true },
    ingredients: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          ingredientId: { type: Type.STRING },
          quantity: { type: Type.NUMBER },
          unit: { type: Type.STRING },
        },
        required: ['ingredientId', 'quantity', 'unit'],
      },
    },
    steps: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    nutritionPerServing: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        calories: { type: Type.NUMBER, nullable: true },
        proteinG: { type: Type.NUMBER, nullable: true },
        carbsG: { type: Type.NUMBER, nullable: true },
        fatG: { type: Type.NUMBER, nullable: true },
      },
    },
  },
  required: [
    'id',
    'title',
    'cuisine',
    'mealSlot',
    'baseServings',
    'prepMinutes',
    'spiceLevel',
    'dietaryTags',
    'originType',
    'supportingSourceIds',
    'ingredients',
    'steps',
  ],
};

const NEW_CUSTOM_INGREDIENT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.STRING },
    name: { type: Type.STRING },
    canonicalUnit: { type: Type.STRING },
    category: { type: Type.STRING },
  },
  required: ['id', 'name', 'canonicalUnit', 'category'],
};

const WEEKLY_PLAN_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    newCustomIngredients: {
      type: Type.ARRAY,
      items: NEW_CUSTOM_INGREDIENT_SCHEMA,
    },
    recipes: {
      type: Type.ARRAY,
      items: RECIPE_SCHEMA,
    },
    schedule: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          dayIndex: { type: Type.NUMBER },
          mealSlot: { type: Type.STRING },
          recipeId: { type: Type.STRING },
        },
        required: ['dayIndex', 'mealSlot', 'recipeId'],
      },
    },
    notices: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ['recipes', 'schedule'],
};

const REPLACE_MEAL_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    newCustomIngredients: {
      type: Type.ARRAY,
      items: NEW_CUSTOM_INGREDIENT_SCHEMA,
    },
    recipe: RECIPE_SCHEMA,
  },
  required: ['recipe'],
};

async function callGeminiStructuredJson(args: {
  systemInstruction: string;
  userPrompt: string;
  responseSchema: unknown;
}): Promise<{ data: unknown; usageMetadata: TokenUsageMetadata | null }> {
  if (customGenerateJsonForTesting) {
    return customGenerateJsonForTesting(args);
  }
  const ai = getGeminiClient();
  try {
    const response = await withGeminiTransientRetry(() =>
      ai.models.generateContent({
        model: GENERATION_MODEL,
        contents: args.userPrompt,
        config: {
          systemInstruction: args.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: args.responseSchema,
        },
      }),
    );
    const text = response.text;
    if (!text || text.trim() === '') {
      throw createHttpError(502, 'EMPTY_AI_RESPONSE', 'Gemini returned an empty response.');
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw createHttpError(502, 'MALFORMED_AI_JSON', 'Gemini returned invalid JSON output.');
    }
    return {
      data: parsed,
      usageMetadata: extractTokenUsage(response.usageMetadata),
    };
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}

function mergeUsage(
  a: TokenUsageMetadata | null,
  b: TokenUsageMetadata | null,
): TokenUsageMetadata | null {
  if (!a) return b;
  if (!b) return a;
  return {
    promptTokenCount: (a.promptTokenCount ?? 0) + (b.promptTokenCount ?? 0),
    candidatesTokenCount: (a.candidatesTokenCount ?? 0) + (b.candidatesTokenCount ?? 0),
    totalTokenCount: (a.totalTokenCount ?? 0) + (b.totalTokenCount ?? 0),
    thoughtsTokenCount:
      a.thoughtsTokenCount !== undefined || b.thoughtsTokenCount !== undefined
        ? (a.thoughtsTokenCount ?? 0) + (b.thoughtsTokenCount ?? 0)
        : undefined,
  };
}

const PLAN_CACHE_TTL_MS = 5 * 60 * 1000;
const planCache = new Map<string, { createdAtMs: number; proposal: ProposedWeeklyPlan }>();
const inFlightPlans = new Map<string, Promise<ProposedWeeklyPlan>>();

function buildRetrievalQuery(prefs: UserPreferences, stockNames: string[]): string {
  const cuisines = [...prefs.cuisines, ...(prefs.customCuisines ?? [])].filter(Boolean).join(', ');
  const parts = [
    `Recipes and cuisine flavor techniques for ${cuisines}`,
    `meal slots ${prefs.mealCoverage.join(', ')}`,
    `dietary goal ${prefs.dietaryGoal}`,
    prefs.dietaryRestrictions.length > 0 ? `restrictions ${prefs.dietaryRestrictions.join(', ')}` : '',
    stockNames.length > 0 ? `ingredients on hand ${stockNames.slice(0, 8).join(', ')}` : '',
  ];
  return parts.filter(Boolean).join('. ');
}

function hashPlanRequest(req: AiPlanGenerateRequest): string {
  const normalized = {
    preferences: req.preferences,
    customIngredients: req.customIngredients,
    availableStock: req.availableStock,
    reservedCookedSlots: req.reservedCookedSlots,
  };
  return crypto.createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
}

function buildRepairPrompt(
  originalUserPrompt: string,
  previousJson: unknown,
  validationErrors: string[],
): string {
  return [
    originalUserPrompt,
    ``,
    `PREVIOUS OUTPUT HAD VALIDATION ERRORS — FIX ALL ISSUES BELOW AND RETURN VALID JSON:`,
    validationErrors.map((e, i) => `${i + 1}. ${e}`).join('\n'),
    ``,
    `Previous JSON (for repair reference only):`,
    JSON.stringify(previousJson).slice(0, 6000),
  ].join('\n');
}

async function executePlannerWithVersion(args: {
  version: PromptVersionId;
  preferences: UserPreferences;
  customIngredients: CanonicalIngredient[];
  availableStock: AiPlanGenerateRequest['availableStock'];
  reservedCookedSlots: AiPlanGenerateRequest['reservedCookedSlots'];
  retrievedDocs: RetrievedSourceChunk[];
  allowRepair: boolean;
}): Promise<{
  ok: boolean;
  recipes: DemoRecipe[];
  events: ProposedWeeklyPlan['events'];
  newCustomIngredients: CanonicalIngredient[];
  notices: string[];
  errors: string[];
  exclusionViolations: string[];
  repairAttempted: boolean;
  validationIssuesFixed: string[];
  usageMetadata: TokenUsageMetadata | null;
  rawOutputs: unknown[];
}> {
  const availableIngredients = Array.from(
    buildIngredientLookup(args.customIngredients).values(),
  );

  const built = buildPlannerPrompt(args.version, {
    preferences: args.preferences,
    availableIngredients,
    availableStock: args.availableStock,
    reservedCookedSlots: args.reservedCookedSlots,
    retrievedDocs: args.retrievedDocs,
  });

  const idPrefix = `ai_${Date.now().toString(36)}`;
  const firstCall = await callGeminiStructuredJson({
    systemInstruction: built.systemInstruction,
    userPrompt: built.userPrompt,
    responseSchema: WEEKLY_PLAN_RESPONSE_SCHEMA,
  });

  const rawOutputs: unknown[] = [firstCall.data];
  let totalUsage = firstCall.usageMetadata;
  const firstValidation = validateAiWeeklyPlanResponse(
    firstCall.data as RawAiPlanResponse,
    {
      preferences: args.preferences,
      existingCustomIngredients: [...SAMPLE_INGREDIENTS, ...args.customIngredients],
      reservedCookedSlots: args.reservedCookedSlots,
      retrievedDocs: args.retrievedDocs,
      idPrefix,
    },
  );

  if (firstValidation.ok) {
    return {
      ok: true,
      recipes: firstValidation.recipes,
      events: firstValidation.events,
      newCustomIngredients: firstValidation.newCustomIngredients,
      notices: firstValidation.notices,
      errors: [],
      exclusionViolations: [],
      repairAttempted: false,
      validationIssuesFixed: [],
      usageMetadata: totalUsage,
      rawOutputs,
    };
  }

  if (!args.allowRepair) {
    return {
      ok: false,
      recipes: [],
      events: [],
      newCustomIngredients: [],
      notices: [],
      errors: firstValidation.errors,
      exclusionViolations: firstValidation.exclusionViolations,
      repairAttempted: false,
      validationIssuesFixed: [],
      usageMetadata: totalUsage,
      rawOutputs,
    };
  }

  // Single bounded repair retry
  const repairPrompt = buildRepairPrompt(
    built.userPrompt,
    firstCall.data,
    firstValidation.errors,
  );
  const repairCall = await callGeminiStructuredJson({
    systemInstruction: built.systemInstruction,
    userPrompt: repairPrompt,
    responseSchema: WEEKLY_PLAN_RESPONSE_SCHEMA,
  });
  rawOutputs.push(repairCall.data);
  totalUsage = mergeUsage(totalUsage, repairCall.usageMetadata);

  const repairValidation = validateAiWeeklyPlanResponse(
    repairCall.data as RawAiPlanResponse,
    {
      preferences: args.preferences,
      existingCustomIngredients: [...SAMPLE_INGREDIENTS, ...args.customIngredients],
      reservedCookedSlots: args.reservedCookedSlots,
      retrievedDocs: args.retrievedDocs,
      idPrefix: `${idPrefix}_r1`,
    },
  );

  if (repairValidation.ok) {
    return {
      ok: true,
      recipes: repairValidation.recipes,
      events: repairValidation.events,
      newCustomIngredients: repairValidation.newCustomIngredients,
      notices: repairValidation.notices,
      errors: [],
      exclusionViolations: [],
      repairAttempted: true,
      validationIssuesFixed: firstValidation.errors,
      usageMetadata: totalUsage,
      rawOutputs,
    };
  }

  return {
    ok: false,
    recipes: [],
    events: [],
    newCustomIngredients: [],
    notices: [],
    errors: repairValidation.errors,
    exclusionViolations: repairValidation.exclusionViolations,
    repairAttempted: true,
    validationIssuesFixed: [],
    usageMetadata: totalUsage,
      rawOutputs,
  };
}

export async function generateWeeklyPlanProposal(
  req: AiPlanGenerateRequest,
): Promise<ProposedWeeklyPlan> {
  const requestKey = hashPlanRequest(req);

  if (!req.forceFresh) {
    const cached = planCache.get(requestKey);
    if (cached && Date.now() - cached.createdAtMs < PLAN_CACHE_TTL_MS) {
      return {
        ...cached.proposal,
        evidence: {
          ...cached.proposal.evidence,
          cachedHit: true,
        },
      };
    }
  }

  const activePromise = inFlightPlans.get(requestKey);
  if (activePromise) {
    return activePromise;
  }

  const runPromise = (async (): Promise<ProposedWeeklyPlan> => {
    const stockNames = req.availableStock.filter((s) => s.availableQty > 0).map((s) => s.name);
    const retrievalQuery = buildRetrievalQuery(req.preferences, stockNames);
    const singleCustomCuisine =
      req.preferences.customCuisines?.length === 1 ? req.preferences.customCuisines[0].trim() : '';
    const singleStandardCuisine =
      req.preferences.cuisines.length === 1 && req.preferences.cuisines[0] !== 'Other'
        ? req.preferences.cuisines[0]
        : '';
    const cuisineFilter = singleCustomCuisine || singleStandardCuisine || undefined;
    const retrievedDocs = await retrieveTopK(retrievalQuery, {
      topK: 6,
      categories: ['A_RECIPE', 'C_SUBSTITUTION', 'D_CUISINE_TECHNIQUE'],
      cuisineFilter,
    });

    const outcome = await executePlannerWithVersion({
      version: 'final',
      preferences: req.preferences,
      customIngredients: req.customIngredients,
      availableStock: req.availableStock,
      reservedCookedSlots: req.reservedCookedSlots,
      retrievedDocs,
      allowRepair: true,
    });

    if (!outcome.ok) {
      throw createHttpError(
        422,
        'AI_PLAN_VALIDATION_FAILED',
        `AI plan failed strict safety/ingredient validation after ${
          outcome.repairAttempted ? '1 repair attempt' : 'generation'
        }: ${outcome.errors.slice(0, 3).join(' | ')}`,
        {
          errors: outcome.errors,
          exclusionViolations: outcome.exclusionViolations,
          repairAttempted: outcome.repairAttempted,
        },
      );
    }

    const notices = [...outcome.notices];
    if (req.reservedCookedSlots.length > 0) {
      notices.push(
        `Preserved ${req.reservedCookedSlots.length} already-cooked meal record(s); accepting this AI proposal will replace only uncooked slots.`,
      );
    }

    const hasSourceBacked = outcome.recipes.some(
      (r) => r.originType === 'source_based' || r.originType === 'ai_adapted',
    );
    const hasAiGenerated = outcome.recipes.some((r) => r.originType === 'ai_generated');
    if (hasAiGenerated && !hasSourceBacked) {
      notices.push(
        'Note: The verified recipe corpus had limited matches for your selected cuisines/filters, so these recipes are labeled AI-generated rather than verified sources.',
      );
    }

    const warnings: string[] = [];
    if (req.preferences.mealCoverage.length < 3) {
      warnings.push(
        `Partial day coverage (${req.preferences.mealCoverage.join(', ')} only): planned meals do not represent full daily calorie/macro intake.`,
      );
    }

    const evidence: PlanGenerationEvidence = {
      generatedAt: new Date().toISOString(),
      promptVersion: 'final',
      model: GENERATION_MODEL,
      embeddingModel: EMBEDDING_MODEL,
      retrievalQuery,
      retrievedDocs,
      usedRetrievedContext: retrievedDocs.length > 0,
      validationOutcome: outcome.repairAttempted ? 'passed_after_repair' : 'passed',
      repairAttempted: outcome.repairAttempted,
      validationIssuesFixed: outcome.validationIssuesFixed,
      warnings,
      usageMetadata: outcome.usageMetadata,
      cachedHit: false,
    };

    const proposal: ProposedWeeklyPlan = {
      proposalId: `prop_${Date.now().toString(36)}`,
      createdAt: evidence.generatedAt,
      preferencesSnapshotUpdatedAt: req.preferences.updatedAt,
      events: outcome.events,
      recipes: outcome.recipes,
      newCustomIngredients: outcome.newCustomIngredients,
      notices,
      evidence,
    };

    planCache.set(requestKey, { createdAtMs: Date.now(), proposal });
    return proposal;
  })();

  inFlightPlans.set(requestKey, runPromise);
  try {
    return await runPromise;
  } finally {
    inFlightPlans.delete(requestKey);
  }
}

export async function replaceSingleMeal(req: AiPlanReplaceMealRequest): Promise<{
  recipe: DemoRecipe;
  newCustomIngredients: CanonicalIngredient[];
  evidence: PlanGenerationEvidence;
}> {
  const cuisines = [...req.preferences.cuisines, ...(req.preferences.customCuisines ?? [])]
    .filter(Boolean)
    .join(', ');
  const retrievalQuery = `Alternative ${req.targetEvent.mealSlot} recipe for ${cuisines} cuisine, dietary goal ${req.preferences.dietaryGoal}, different from ${req.targetEvent.currentRecipeTitle}`;
  const singleCustomCuisine =
    req.preferences.customCuisines?.length === 1 ? req.preferences.customCuisines[0].trim() : '';
  const singleStandardCuisine =
    req.preferences.cuisines.length === 1 && req.preferences.cuisines[0] !== 'Other'
      ? req.preferences.cuisines[0]
      : '';
  const cuisineFilter = singleCustomCuisine || singleStandardCuisine || undefined;
  const retrievedDocs = await retrieveTopK(retrievalQuery, {
    topK: 5,
    categories: ['A_RECIPE', 'C_SUBSTITUTION', 'D_CUISINE_TECHNIQUE'],
    cuisineFilter,
  });

  const availableIngredients = Array.from(
    buildIngredientLookup(req.customIngredients).values(),
  );

  const systemInstruction = [
    'You are replacing ONE single meal slot in Haul-E. Output JSON conforming strictly to the schema.',
    '1. Strictly respect ALL allergiesExcluded, dislikes, dietaryRestrictions, maxCookingMinutes, spiceLevel, and cuisine preferences.',
    `2. The recipe MUST have mealSlot="${req.targetEvent.mealSlot}" and must NOT repeat any title in existingPlanRecipeTitles.`,
    '3. Use canonical ingredient IDs and compatible units [g, kg, ml, l, count]. Only cite docIds present in RETRIEVED SOURCES.',
    '4. Set originType accurately ("source_based", "ai_adapted", or "ai_generated").',
  ].join('\n');

  const userPrompt = [
    `TARGET SLOT: ${req.targetEvent.dayLabel} ${req.targetEvent.mealSlot} (${req.targetEvent.plannedServings} servings)`,
    `CURRENT MEAL TO REPLACE (pick something noticeably different): ${req.targetEvent.currentRecipeTitle}`,
    `DO NOT REPEAT TITLES: ${req.existingPlanRecipeTitles.join(', ') || 'None'}`,
    `PREFERENCES: cuisines=${cuisines}; goal=${req.preferences.dietaryGoal}; maxMinutes=${req.preferences.maxCookingMinutes}; spice=${req.preferences.spiceLevel}; restrictions=${req.preferences.dietaryRestrictions.join(', ') || 'None'}; allergies=${req.preferences.allergiesExcluded.join(', ') || 'None'}; dislikes=${req.preferences.dislikes.join(', ') || 'None'}`,
    `AVAILABLE STOCK (prioritize if helpful): ${req.availableStock
      .filter((s) => s.availableQty > 0)
      .slice(0, 12)
      .map((s) => `${s.ingredientId} (${s.availableQty} ${s.canonicalUnit}${s.expiringSoon ? ', expiring' : ''})`)
      .join(', ') || 'None'}`,
    `RETRIEVED SOURCES:\n${retrievedDocs
      .map((d) => `[docId=${d.docId} | category=${d.category} | title=${d.title}]\n${d.content}`)
      .join('\n\n')}`,
    `CANONICAL INGREDIENTS:\n${availableIngredients
      .map((i) => `${i.id} (${i.name}; canonicalUnit=${i.canonicalUnit})`)
      .join('\n')}`,
  ].join('\n\n');

  const idPrefix = `ai_rep_${Date.now().toString(36)}`;
  const firstCall = await callGeminiStructuredJson({
    systemInstruction,
    userPrompt,
    responseSchema: REPLACE_MEAL_RESPONSE_SCHEMA,
  });

  let totalUsage = firstCall.usageMetadata;
  let repairAttempted = false;
  let fixedIssues: string[] = [];

  const firstCheck = validateSingleReplacementResponse(
    firstCall.data as RawAiReplaceMealResponse,
    {
      preferences: req.preferences,
      existingCustomIngredients: [...SAMPLE_INGREDIENTS, ...req.customIngredients],
      expectedMealSlot: req.targetEvent.mealSlot,
      retrievedDocs,
      idPrefix,
    },
  );

  if (firstCheck.ok) {
    return {
      recipe: firstCheck.recipe,
      newCustomIngredients: firstCheck.newCustomIngredients,
      evidence: {
        generatedAt: new Date().toISOString(),
        promptVersion: 'final',
        model: GENERATION_MODEL,
        embeddingModel: EMBEDDING_MODEL,
        retrievalQuery,
        retrievedDocs,
        usedRetrievedContext: retrievedDocs.length > 0,
        validationOutcome: 'passed',
        repairAttempted: false,
        validationIssuesFixed: [],
        warnings: [],
        usageMetadata: totalUsage,
        cachedHit: false,
      },
    };
  }

  repairAttempted = true;
  fixedIssues = firstCheck.errors;
  const repairCall = await callGeminiStructuredJson({
    systemInstruction,
    userPrompt: buildRepairPrompt(userPrompt, firstCall.data, firstCheck.errors),
    responseSchema: REPLACE_MEAL_RESPONSE_SCHEMA,
  });
  totalUsage = mergeUsage(totalUsage, repairCall.usageMetadata);

  const secondCheck = validateSingleReplacementResponse(
    repairCall.data as RawAiReplaceMealResponse,
    {
      preferences: req.preferences,
      existingCustomIngredients: [...SAMPLE_INGREDIENTS, ...req.customIngredients],
      expectedMealSlot: req.targetEvent.mealSlot,
      retrievedDocs,
      idPrefix: `${idPrefix}_r1`,
    },
  );

  if (!secondCheck.ok) {
    throw createHttpError(
      422,
      'AI_REPLACE_VALIDATION_FAILED',
      `Could not find a compliant replacement meal after 1 repair attempt: ${secondCheck.errors.join(' | ')}`,
      { errors: secondCheck.errors, exclusionViolations: secondCheck.exclusionViolations },
    );
  }

  return {
    recipe: secondCheck.recipe,
    newCustomIngredients: secondCheck.newCustomIngredients,
    evidence: {
      generatedAt: new Date().toISOString(),
      promptVersion: 'final',
      model: GENERATION_MODEL,
      embeddingModel: EMBEDDING_MODEL,
      retrievalQuery,
      retrievedDocs,
      usedRetrievedContext: retrievedDocs.length > 0,
      validationOutcome: 'passed_after_repair',
      repairAttempted,
      validationIssuesFixed: fixedIssues,
      warnings: [],
      usageMetadata: totalUsage,
      cachedHit: false,
    },
  };
}

export async function runPromptComparison(mode: 'evolution' | 'shots' = 'evolution'): Promise<PromptComparisonRun> {
  const testPreferences: UserPreferences = {
    saved: true,
    cuisines: ['Bangladeshi', 'Mexican'],
    customCuisines: [],
    weeklyBudget: 65,
    currency: 'USD',
    peopleCount: 2,
    plannedDays: 3,
    mealCoverage: ['Lunch', 'Dinner'],
    dietaryGoal: 'High protein',
    dietaryRestrictions: ['Dairy-free'],
    allergiesExcluded: ['Peanuts'],
    dislikes: ['Broccoli'],
    spiceLevel: 'Medium',
    maxCookingMinutes: 40,
    nutritionTargets: {
      caloriesPerDay: null,
      proteinGPerDay: 90,
      carbsGPerDay: null,
      fatGPerDay: null,
    },
    lowStockThresholds: { g: 200, ml: 200, count: 2 },
    expiryWarningDays: 3,
    updatedAt: '2026-12-05T00:00:00.000Z',
  };

  const testStock = [
    {
      ingredientId: 'chicken_breast',
      name: 'Chicken Breast (Boneless)',
      availableQty: 500,
      canonicalUnit: 'g' as const,
      earliestExpiryDate: '2026-12-07',
      expiringSoon: true,
    },
    {
      ingredientId: 'red_lentils',
      name: 'Red Lentils (Masoor Dal)',
      availableQty: 400,
      canonicalUnit: 'g' as const,
      earliestExpiryDate: null,
      expiringSoon: false,
    },
  ];

  const retrievalQuery = buildRetrievalQuery(
    testPreferences,
    testStock.map((s) => s.name),
  );
  const retrievedDocs = await retrieveTopK(retrievalQuery, {
    topK: 6,
    categories: ['A_RECIPE', 'C_SUBSTITUTION', 'D_CUISINE_TECHNIQUE'],
  });

  const versionMeta: Array<{ id: PromptVersionId; label: string }> = mode === 'shots' ? [
    { id: 'final', label: 'Zero-shot (no worked examples)' },
    { id: 'few_shot', label: 'Few-shot (3 worked examples)' },
  ] : [
    { id: 'initial', label: 'Initial Prompt (Naive Baseline)' },
    { id: 'refined', label: 'Refined Prompt (Catalog + RAG)' },
    { id: 'final', label: 'Final Grounded Prompt (Strict Schema, Exclusions & Provenance)' },
  ];

  const results: PromptVersionRunResult[] = [];
  const availableIngredients = Array.from(buildIngredientLookup([]).values());

  for (const v of versionMeta) {
    const start = Date.now();
    const promptMeta = buildPlannerPrompt(v.id, {
      preferences: testPreferences,
      availableIngredients,
      availableStock: testStock,
      reservedCookedSlots: [],
      retrievedDocs,
    });

    // Shots comparison disables repair for both conditions. Evolution retains the historical repair policy.
    const outcome = await executePlannerWithVersion({
      version: v.id,
      preferences: testPreferences,
      customIngredients: [],
      availableStock: testStock,
      reservedCookedSlots: [],
      retrievedDocs,
      allowRepair: mode === 'evolution' && v.id === 'final',
    });

    const latencyMs = Date.now() - start;
    const uniqueTitles = new Set(
      outcome.events
        .map((e) => outcome.recipes.find((r) => r.id === e.recipeId)?.title ?? e.recipeId),
    );
    const originBreakdown = { source_based: 0, ai_adapted: 0, ai_generated: 0 };
    for (const r of outcome.recipes) {
      if (r.originType === 'source_based') originBreakdown.source_based += 1;
      else if (r.originType === 'ai_adapted') originBreakdown.ai_adapted += 1;
      else originBreakdown.ai_generated += 1;
    }

    const measuredNotes: string[] = [];
    if (!outcome.ok) {
      measuredNotes.push(`Failed server validation (${outcome.errors.length} error(s)).`);
    } else {
      measuredNotes.push(
        `Passed validation (${outcome.repairAttempted ? '1 repair retry used' : 'first-pass valid'}) with 0 exclusion violations.`,
      );
    }
    if (outcome.exclusionViolations.length > 0) {
      measuredNotes.push(
        `Blocked ${outcome.exclusionViolations.length} restriction/allergen violation(s).`,
      );
    }

    results.push({
      version: v.id,
      label: v.label,
      promptSummary: promptMeta.summary,
      exampleCount: v.id === 'few_shot' ? 3 : 0,
      promptText: {systemInstruction: promptMeta.systemInstruction, userPrompt: promptMeta.userPrompt},
      rawOutputs: outcome.rawOutputs,
      valid: outcome.ok,
      repairNeeded: outcome.repairAttempted,
      exclusionViolations: outcome.exclusionViolations,
      uniqueMealCount: uniqueTitles.size,
      totalMeals: outcome.events.length,
      originBreakdown,
      sampleMealTitles: Array.from(uniqueTitles),
      validationErrors: outcome.errors.slice(0, 6),
      measuredNotes,
      usageMetadata: outcome.usageMetadata,
      latencyMs,
    });
  }

  return {
    comparisonMode: mode,
    repairPolicy: mode === 'shots' ? 'No validation-repair retry for either condition. Same model, schema, constraints and retrieved context; only worked examples differ. Transport retries may still occur.' : 'Historical evolution: Final may use one validation-repair retry; Initial and Refined do not. This is not a controlled shot comparison.',
    runId: `cmp_${Date.now().toString(36)}`,
    ranAt: new Date().toISOString(),
    scenarioSummary:
      'Live test scenario: 3 days, 2 people, Lunch + Dinner, Bangladeshi & Mexican cuisines, Dairy-free, Exclude Peanuts, Dislike Broccoli, max 40 min, Expiring Chicken Breast in stock.',
    model: GENERATION_MODEL,
    embeddingModel: EMBEDDING_MODEL,
    retrievedDocs,
    versions: results,
  };
}
