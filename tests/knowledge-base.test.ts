import assert from 'node:assert/strict';
import test from 'node:test';
import { createSampleWeekPlan, SAMPLE_RECIPES } from '../src/domain/catalogue';
import { createDefaultPreferences, createInitialState, importStateFromJson, exportStateToJson } from '../src/domain/storage';
import {
  buildVerifiedRecipeLookup,
  createUnknownNutrition,
  formatVerifiedNutritionValue,
  getRecipeKnowledgeBaseStatus,
  summarizeVerifiedNutrition,
  VERIFIED_RECIPE_KNOWLEDGE_BASE,
  validateVerifiedKnowledgeBase,
  validateVerifiedRecipe,
  type VerifiedRecipe,
} from '../src/knowledge-base';

function makeValidTestFixture(overrides: Partial<VerifiedRecipe> = {}): VerifiedRecipe {
  return {
    id: 'test_fixture_lentil_soup',
    knowledgeBaseType: 'verified_source_grounded',
    title: 'Test Fixture Lentil & Tomato Soup',
    cuisine: 'Other',
    mealCategory: 'Lunch',
    servings: 2,
    cookingTimeMinutes: 30,
    spiceLevel: 'Unknown',
    ingredients: [
      {
        ingredientId: 'red_lentils',
        quantity: 200,
        unit: 'g',
        sourceOriginalText: '200 g dry red lentils',
      },
      {
        ingredientId: 'tomato',
        quantity: 250,
        unit: 'g',
        sourceOriginalText: '250 g ripe tomatoes',
      },
    ],
    steps: [
      'Rinse red lentils and simmer with chopped tomatoes for 20 minutes.',
    ],
    dietaryAndAllergens: {
      dietaryStatus: 'unknown',
      confirmedDietaryTags: [],
      allergenStatus: 'unknown',
      containsAllergens: [],
      notes: 'Dietary and allergen suitability marked unknown for synthetic test fixture.',
    },
    nutrition: createUnknownNutrition('No verified nutrition data included in test fixture.'),
    source: {
      title: 'Test Fixture Entry',
      publisher: 'Unit Test Suite',
      url: 'https://example.org/test-fixture-recipe',
      accessedAt: '2026-12-05',
      reuseLicenseNotes: 'Synthetic test-only fixture; not a real curated recipe.',
    },
    provenance: {
      sourcedFacts: ['200 g red lentils and 250 g tomatoes simmered 20 minutes.'],
      adaptationStatus: 'adapted_for_haul_e',
      projectAdaptations: ['Mapped ingredients to canonical ingredient IDs in grams.'],
      verifiedAt: '2026-12-05',
      verifiedBy: 'test-runner',
    },
    ...overrides,
  };
}

test('Source-checked recipe library is populated, keeps samples intact, and preserves saved user data', () => {
  assert.equal(VERIFIED_RECIPE_KNOWLEDGE_BASE.length, 3);
  assert.ok(SAMPLE_RECIPES.length >= 28);

  const status = getRecipeKnowledgeBaseStatus();
  assert.equal(status.sampleCatalogueCount, SAMPLE_RECIPES.length);
  assert.equal(status.verifiedKnowledgeBaseCount, 3);
  assert.equal(status.validation.valid, true);
  assert.equal(status.validation.issues.length, 0);

  const { lookup, validation } = buildVerifiedRecipeLookup();
  assert.equal(lookup.size, 3);
  assert.equal(validation.valid, true);

  // Sample planner and user state export/import remain completely functional
  const prefs = {
    ...createDefaultPreferences(),
    saved: true,
    plannedDays: 3,
    mealCoverage: ['Lunch' as const, 'Dinner' as const],
  };
  let seq = 0;
  const samplePlan = createSampleWeekPlan(prefs, () => `ev_${++seq}`);
  assert.equal(samplePlan.events.length, 6);

  const state = {
    ...createInitialState(),
    preferences: prefs,
    plannedEvents: samplePlan.events,
  };
  const roundTrip = importStateFromJson(exportStateToJson(state), '2026-12-05');
  assert.equal(roundTrip.ok, true);
  if (roundTrip.ok) {
    assert.equal(roundTrip.state.plannedEvents.length, 6);
  }
});

test('Valid verified recipe passes validation with unknown dietary/allergen and unknown nutrition preserved as null', () => {
  const fixture = makeValidTestFixture();
  const result = validateVerifiedKnowledgeBase([fixture]);
  assert.equal(result.valid, true);
  assert.equal(result.issues.length, 0);

  assert.equal(fixture.nutrition?.calories, null);
  assert.equal(formatVerifiedNutritionValue(fixture.nutrition?.calories, 'kcal'), 'Unknown');

  const summary = summarizeVerifiedNutrition([fixture]);
  assert.equal(summary.status, 'unknown');
  assert.equal(summary.calories, null);
  assert.equal(summary.proteinG, null);
  assert.equal(summary.unknownRecipeCount, 1);
});

test('Validator rejects duplicate verified IDs and collisions with sample recipe IDs', () => {
  const first = makeValidTestFixture({ id: 'verified_unique_1' });
  const duplicate = makeValidTestFixture({ id: 'verified_unique_1', title: 'Duplicate Entry' });
  const sampleCollision = makeValidTestFixture({ id: SAMPLE_RECIPES[0].id });

  const res = validateVerifiedKnowledgeBase([first, duplicate, sampleCollision]);
  assert.equal(res.valid, false);
  const codes = res.issues.map((i) => i.code);
  assert.ok(codes.includes('DUPLICATE_RECIPE_ID'));
  assert.ok(codes.includes('SAMPLE_CATALOGUE_ID_COLLISION'));

  const { lookup } = buildVerifiedRecipeLookup([first, duplicate, sampleCollision]);
  assert.equal(lookup.size, 1);
  assert.equal(lookup.has(SAMPLE_RECIPES[0].id), false);
});

test('Validator rejects invalid ingredient quantities, incompatible units, and missing canonical references', () => {
  const badRecipe = makeValidTestFixture({
    id: 'bad_ingredients_fixture',
    ingredients: [
      { ingredientId: 'nonexistent_spice', quantity: 10, unit: 'g' },
      { ingredientId: 'basmati_rice', quantity: 0, unit: 'g' },
      { ingredientId: 'red_lentils', quantity: -50, unit: 'g' },
      { ingredientId: 'potato', quantity: 200, unit: 'ml' },
      { ingredientId: 'chicken_breast', quantity: Number.NaN, unit: 'g' },
    ],
  });

  const issues = validateVerifiedRecipe(badRecipe);
  const codes = new Set(issues.map((i) => i.code));
  assert.ok(codes.has('MISSING_INGREDIENT_REFERENCE'));
  assert.ok(codes.has('INVALID_INGREDIENT_QUANTITY'));
  assert.ok(codes.has('INVALID_INGREDIENT_UNIT'));

  // Custom ingredient passes when supplied in options
  const customRecipe = makeValidTestFixture({
    id: 'custom_ing_fixture',
    ingredients: [{ ingredientId: 'custom_spice_mix', quantity: 0.05, unit: 'kg' }],
  });
  const customRes = validateVerifiedKnowledgeBase([customRecipe], {
    customIngredients: [
      {
        id: 'custom_spice_mix',
        name: 'Custom Spice Mix',
        canonicalUnit: 'g',
        category: 'Spices & Aromatics',
      },
    ],
  });
  assert.equal(customRes.valid, true);
});

test('Validator enforces source attribution fields, valid HTTP(S) URL, calendar date, and license notes', () => {
  const missingSource = makeValidTestFixture({
    id: 'missing_source_fixture',
    source: {
      title: '   ',
      publisher: '',
      url: 'ftp://invalid-scheme.example.org/recipe',
      accessedAt: '2026-02-30',
      reuseLicenseNotes: '',
    },
  });

  const issues = validateVerifiedRecipe(missingSource);
  const codes = new Set(issues.map((i) => i.code));
  assert.ok(codes.has('MISSING_SOURCE_TITLE'));
  assert.ok(codes.has('MISSING_SOURCE_PUBLISHER'));
  assert.ok(codes.has('INVALID_SOURCE_URL'));
  assert.ok(codes.has('INVALID_ACCESS_DATE'));
  assert.ok(codes.has('MISSING_REUSE_LICENSE_NOTES'));
});

test('Validator enforces unknown nutrition must remain null (never zero) and requires basis + source when present', () => {
  const zeroUnknown = makeValidTestFixture({
    id: 'zero_unknown_nutrition',
    nutrition: {
      status: 'unknown',
      servingBasis: null,
      sourceAttribution: null,
      calories: 0,
      proteinG: null,
      carbsG: null,
      fatG: null,
    },
  });
  assert.ok(
    validateVerifiedRecipe(zeroUnknown).some(
      (i) => i.code === 'UNKNOWN_NUTRITION_MUST_NOT_CONTAIN_NUMBERS',
    ),
  );

  const allZeroKnown = makeValidTestFixture({
    id: 'all_zero_known_nutrition',
    nutrition: {
      status: 'known',
      servingBasis: 'per 1 serving',
      sourceAttribution: 'Unit Test Panel',
      calories: 0,
      proteinG: 0,
      carbsG: 0,
      fatG: 0,
    },
  });
  assert.ok(
    validateVerifiedRecipe(allZeroKnown).some(
      (i) => i.code === 'SUSPICIOUS_ALL_ZERO_NUTRITION',
    ),
  );

  const missingBasis = makeValidTestFixture({
    id: 'missing_basis_partial_nutrition',
    nutrition: {
      status: 'partial',
      servingBasis: null,
      sourceAttribution: '',
      calories: 320,
      proteinG: null,
      carbsG: null,
      fatG: null,
    },
  });
  const basisCodes = new Set(validateVerifiedRecipe(missingBasis).map((i) => i.code));
  assert.ok(basisCodes.has('MISSING_NUTRITION_SERVING_BASIS'));
  assert.ok(basisCodes.has('MISSING_NUTRITION_SOURCE'));

  // Mixing 1 known recipe + 1 unknown recipe in summary keeps total unknown (null), never coercing unknown to 0
  const knownRecipe = makeValidTestFixture({
    id: 'known_nutrition_fixture',
    nutrition: {
      status: 'known',
      servingBasis: 'per 1 serving',
      sourceAttribution: 'Test source table',
      calories: 350,
      proteinG: 18,
      carbsG: 50,
      fatG: 8,
    },
  });
  assert.equal(validateVerifiedKnowledgeBase([knownRecipe]).valid, true);

  const mixedSummary = summarizeVerifiedNutrition([knownRecipe, makeValidTestFixture()]);
  assert.equal(mixedSummary.status, 'partial');
  assert.equal(mixedSummary.calories, null);
  assert.equal(mixedSummary.knownRecipeCount, 1);
  assert.equal(mixedSummary.unknownRecipeCount, 1);
});

test('Validator enforces dietary/allergen unknown consistency and sourced facts vs project adaptations', () => {
  const contradictoryDietary = makeValidTestFixture({
    id: 'contradictory_metadata',
    dietaryAndAllergens: {
      dietaryStatus: 'unknown',
      confirmedDietaryTags: ['Vegetarian'],
      allergenStatus: 'unknown',
      containsAllergens: ['egg'],
    },
    provenance: {
      sourcedFacts: [],
      adaptationStatus: 'adapted_for_haul_e',
      projectAdaptations: [],
      verifiedAt: '2026-12-05',
    },
  });

  const codes = new Set(validateVerifiedRecipe(contradictoryDietary).map((i) => i.code));
  assert.ok(codes.has('CONTRADICTORY_DIETARY_METADATA'));
  assert.ok(codes.has('CONTRADICTORY_ALLERGEN_METADATA'));
  assert.ok(codes.has('MISSING_SOURCED_FACTS'));
  assert.ok(codes.has('MISSING_PROJECT_ADAPTATIONS'));
});
