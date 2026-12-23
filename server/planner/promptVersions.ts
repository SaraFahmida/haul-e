import { formatFewShotExamples } from '../../src/knowledge-base/promptExamples.ts';
import type {
  CompactInventoryItem,
  RetrievedSourceChunk,
} from '../../src/domain/aiTypes.ts';
import type {
  CanonicalIngredient,
  MealSlot,
  UserPreferences,
} from '../../src/domain/types.ts';

export type PromptVersionId = 'initial' | 'refined' | 'final' | 'few_shot';

export interface PlannerPromptContext {
  preferences: UserPreferences;
  availableIngredients: CanonicalIngredient[];
  availableStock: CompactInventoryItem[];
  reservedCookedSlots: Array<{
    dayIndex: number;
    mealSlot: MealSlot;
    recipeTitle: string;
  }>;
  retrievedDocs: RetrievedSourceChunk[];
}

function formatCuisinesList(prefs: UserPreferences): string {
  const custom = (prefs.customCuisines ?? []).map((c) => c.trim()).filter(Boolean);
  return [...prefs.cuisines, ...custom].join(', ') || 'Mixed';
}

function formatIngredientsCatalog(ingredients: CanonicalIngredient[]): string {
  return ingredients
    .map((ing) => `${ing.id} (${ing.name}; canonicalUnit=${ing.canonicalUnit})`)
    .join('\n');
}

function formatRagContext(docs: RetrievedSourceChunk[]): string {
  if (docs.length === 0) return 'None retrieved.';
  return docs
    .map(
      (d) =>
        `[docId=${d.docId} | category=${d.category} | score=${d.similarityScore.toFixed(3)} | title=${d.title} | publisher=${d.publisher}]\n${d.content}`,
    )
    .join('\n\n');
}

export function buildPlannerPrompt(
  version: PromptVersionId,
  ctx: PlannerPromptContext,
): { systemInstruction: string; userPrompt: string; summary: string } {
  if (version === 'few_shot') {
    const baseline = buildPlannerPrompt('final', ctx);
    return { ...baseline,
      summary: 'Few-shot: the same final instructions and actual request, preceded by 3 synthetic worked examples.',
      userPrompt: formatFewShotExamples() + '\n\nACTUAL REQUEST:\n' + baseline.userPrompt,
    };
  }
  const prefs = ctx.preferences;
  const days = Math.max(1, Math.min(7, prefs.plannedDays || 5));
  const coverage = prefs.mealCoverage.length > 0 ? prefs.mealCoverage : ['Lunch', 'Dinner'];
  const cuisinesText = formatCuisinesList(prefs);

  const slotsNeeded: string[] = [];
  const reservedSet = new Set(ctx.reservedCookedSlots.map((r) => `${r.dayIndex}:${r.mealSlot}`));
  for (let d = 1; d <= days; d++) {
    for (const slot of coverage) {
      if (!reservedSet.has(`${d}:${slot}`)) {
        slotsNeeded.push(`Day ${d} ${slot}`);
      }
    }
  }

  if (version === 'initial') {
    return {
      summary:
        'Naive baseline prompt: minimal JSON request without canonical ingredient ID rules, explicit provenance distinction, or negative-constraint guards.',
      systemInstruction:
        'You are a meal planning assistant. Return valid JSON matching the requested schema.',
      userPrompt: [
        `Create a ${days}-day meal plan for ${prefs.peopleCount} people covering ${coverage.join(', ')}.`,
        `Cuisines: ${cuisinesText}. Dietary goal: ${prefs.dietaryGoal}.`,
        `Restrictions: ${prefs.dietaryRestrictions.join(', ') || 'None'}. Allergies/exclusions: ${prefs.allergiesExcluded.join(', ') || 'None'}. Dislikes: ${prefs.dislikes.join(', ') || 'None'}.`,
        `Max cooking minutes: ${prefs.maxCookingMinutes}. Spice level: ${prefs.spiceLevel}.`,
        `Slots to fill: ${slotsNeeded.join(', ')}.`,
      ].join('\n'),
    };
  }

  if (version === 'refined') {
    return {
      summary:
        'Refined prompt: introduces canonical ingredient IDs, compatible units, and retrieved RAG context, but lacks strict anti-repeat variety and strict provenance rules.',
      systemInstruction:
        'You are Haul-E meal planner. Use canonical ingredient IDs from the provided list whenever possible, respect dietary exclusions, and output valid JSON matching the schema.',
      userPrompt: [
        `HOUSEHOLD & CONSTRAINTS:`,
        `- Household: ${prefs.peopleCount} people, ${days} days, slots: ${slotsNeeded.join(', ')}`,
        `- Cuisines: ${cuisinesText}`,
        `- Dietary goal: ${prefs.dietaryGoal}, Max prepMinutes: ${prefs.maxCookingMinutes}, Max spiceLevel: ${prefs.spiceLevel}`,
        `- Dietary restrictions: ${prefs.dietaryRestrictions.join(', ') || 'None'}`,
        `- Allergies/excluded: ${prefs.allergiesExcluded.join(', ') || 'None'}`,
        `- Dislikes: ${prefs.dislikes.join(', ') || 'None'}`,
        ``,
        `RETRIEVED KNOWLEDGE BASE CONTEXT:`,
        formatRagContext(ctx.retrievedDocs),
        ``,
        `CANONICAL INGREDIENTS:`,
        formatIngredientsCatalog(ctx.availableIngredients),
      ].join('\n'),
    };
  }

  // 'final' production prompt
  const expiringItems = ctx.availableStock
    .filter((s) => s.expiringSoon && s.availableQty > 0)
    .map((s) => `${s.ingredientId} (${s.availableQty} ${s.canonicalUnit}, exp ${s.earliestExpiryDate})`);
  const inStockItems = ctx.availableStock
    .filter((s) => !s.expiringSoon && s.availableQty > 0)
    .map((s) => `${s.ingredientId} (${s.availableQty} ${s.canonicalUnit})`);

  const nutritionLine =
    prefs.nutritionTargets.caloriesPerDay !== null ||
    prefs.nutritionTargets.proteinGPerDay !== null ||
    prefs.nutritionTargets.carbsGPerDay !== null ||
    prefs.nutritionTargets.fatGPerDay !== null
      ? `Daily Nutrition Targets (reference only): calories=${prefs.nutritionTargets.caloriesPerDay ?? 'unset'}, proteinG=${prefs.nutritionTargets.proteinGPerDay ?? 'unset'}, carbsG=${prefs.nutritionTargets.carbsGPerDay ?? 'unset'}, fatG=${prefs.nutritionTargets.fatGPerDay ?? 'unset'}.`
      : 'Nutrition targets: None set by user.';

  return {
    summary:
      'Final grounded prompt: enforces canonical unit compatibility, strict allergen/dislike isolation, expiring-stock prioritization, unique meal variety, and honest source_based/ai_adapted/ai_generated provenance.',
    systemInstruction: [
      'You are the meal planner engine for Haul-E.',
      'Follow every constraint deterministically and output ONLY JSON conforming to the provided responseSchema:',
      '1. HARD SAFETY EXCLUSIONS: Never include any ingredient, garnish, broth, or recipe title/step mentioning items in allergiesExcluded, dislikes, or violating dietaryRestrictions.',
      '2. INGREDIENT SCHEMA & UNITS: Prefer existing canonical ingredient IDs from the provided list. Each recipe ingredient unit MUST be one of [g, kg, ml, l, count] AND compatible with the ingredient canonicalUnit (g<->kg, ml<->l, count<->count). Never use cups, tbsp, tsp, or oz. If a cuisine dish genuinely needs a pantry item missing from the list, add it in newCustomIngredients with a snake_case id, name, canonicalUnit (g|ml|count), and category (no prices).',
      '3. HONEST PROVENANCE (originType):',
      '   - "source_based": faithful implementation of a retrieved Category A recipe document; supportingSourceIds MUST include that Category A docId.',
      '   - "ai_adapted": adapted from a retrieved Category A recipe (e.g., scaling, safe substitution, omitting an allergen); supportingSourceIds MUST include that Category A docId.',
      '   - "ai_generated": original recipe created by Gemini when Category A recipes do not cover the cuisine or slot; supportingSourceIds may cite relevant Category D technique/flavor docs or be empty.',
      '   - NEVER invent docIds not listed in RETRIEVED SOURCES.',
      '4. VARIETY & CONSTRAINTS: Keep every meal unique across the plan unless impossible; prepMinutes <= maxCookingMinutes; spiceLevel <= user spice tolerance; honor cuisines (including custom cuisines).',
      '5. NUTRITION HONESTY: Provide per-serving macro estimates only as approximate ("estimated_ai") unless exact numbers appear in a cited Category A source.',
    ].join('\n'),
    userPrompt: [
      `USER PREFERENCES:`,
      `- Servings per meal: ${prefs.peopleCount} | Planned days: ${days} | Meal coverage: ${coverage.join(', ')}`,
      `- Required empty slots to fill in schedule: ${slotsNeeded.join(', ')}`,
      `- Cuisines (strictly match): ${cuisinesText}`,
      `- Dietary goal: ${prefs.dietaryGoal} | Weekly grocery budget reference: ${prefs.weeklyBudget !== null ? `${prefs.weeklyBudget} ${prefs.currency}` : 'Not set'}`,
      `- Max cooking minutes: ${prefs.maxCookingMinutes} | Max spiceLevel: ${prefs.spiceLevel}`,
      `- Dietary restrictions: ${prefs.dietaryRestrictions.join(', ') || 'None'}`,
      `- Allergies / excluded ingredients (ZERO TOLERANCE): ${prefs.allergiesExcluded.join(', ') || 'None'}`,
      `- Dislikes (ZERO TOLERANCE): ${prefs.dislikes.join(', ') || 'None'}`,
      `- ${nutritionLine}`,
      ``,
      `CURRENT KITCHEN STOCK (prioritize expiring items first to reduce food waste):`,
      `- Expiring soon: ${expiringItems.join(', ') || 'None'}`,
      `- Available stock: ${inStockItems.join(', ') || 'None'}`,
      `- Already cooked slots to keep untouched (do NOT schedule these): ${
        ctx.reservedCookedSlots.length > 0
          ? ctx.reservedCookedSlots.map((r) => `Day ${r.dayIndex} ${r.mealSlot} (${r.recipeTitle})`).join(', ')
          : 'None'
      }`,
      ``,
      `RETRIEVED VECTOR RAG SOURCES (only cite docIds from this list):`,
      formatRagContext(ctx.retrievedDocs),
      ``,
      `AVAILABLE CANONICAL INGREDIENTS:`,
      formatIngredientsCatalog(ctx.availableIngredients),
    ].join('\n'),
  };
}
