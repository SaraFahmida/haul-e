import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildIngredientLookup,
  buildRecipeLookup,
  createSampleWeekPlan,
} from '../src/domain/catalogue';
import {
  confirmCookingEvent,
  createNewBatchEvent,
  eatLeftoverPortion,
  undoCookingEvent,
} from '../src/domain/cooking';
import {
  aggregateWeeklyIngredients,
  assessGroceryCompletion,
  confirmGroceryPurchase,
} from '../src/domain/grocery';
import {
  correctIngredientStock,
  getIngredientStockSummary,
  quickAddInventoryLot,
  recordUsedElsewhere,
  undoManualInventoryTransaction,
} from '../src/domain/inventory';
import {
  createDefaultPreferences,
  createInitialState,
  exportStateToJson,
  importStateFromJson,
} from '../src/domain/storage';
import { convertToCanonical } from '../src/domain/units';
import type { HaulEState } from '../src/domain/types';

const REF_DATE = '2026-12-04';

test('1. 2 x 500 g package purchase adds exactly 1000 g to inventory', () => {
  const initial = createInitialState();
  const res = confirmGroceryPurchase(
    initial,
    {
      purchaseConfirmationId: 'buy_1',
      items: [
        {
          ingredientId: 'chicken_breast',
          quantity: 1000,
          unit: 'g',
          packCount: 2,
          packSize: 500,
          totalPrice: 9,
          purchaseDate: REF_DATE,
          expiryDate: '2026-12-08',
        },
      ],
    },
    REF_DATE,
  );

  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.duplicate, false);
  const stock = getIngredientStockSummary(res.state.lots, 'chicken_breast', REF_DATE);
  assert.equal(stock.availableQty, 1000);
  assert.equal(res.receipt?.items[0].addedQty, 1000);
  assert.equal(res.receipt?.items[0].balanceAfter, 1000);
});

test('2. 1000 g minus 300 g leaves exactly 700 g', () => {
  let state = createInitialState();
  const addRes = quickAddInventoryLot(
    state,
    {
      ingredientId: 'red_lentils',
      quantity: 1000,
      unit: 'g',
      purchaseDate: REF_DATE,
    },
    REF_DATE,
  );
  assert.equal(addRes.ok, true);
  if (!addRes.ok) return;
  state = addRes.state;

  // Add a planned event for bd_masoor_dal_rice (uses 300 g red_lentils for 4 servings)
  // and cook using only red_lentils override or stock all needed items
  const stockAll = confirmGroceryPurchase(
    state,
    {
      purchaseConfirmationId: 'buy_rest',
      items: [
        { ingredientId: 'basmati_rice', quantity: 400, unit: 'g', purchaseDate: REF_DATE },
        { ingredientId: 'onion', quantity: 150, unit: 'g', purchaseDate: REF_DATE },
        { ingredientId: 'tomato', quantity: 150, unit: 'g', purchaseDate: REF_DATE },
        { ingredientId: 'garlic_bulb', quantity: 1, unit: 'count', purchaseDate: REF_DATE },
        { ingredientId: 'mustard_oil', quantity: 30, unit: 'ml', purchaseDate: REF_DATE },
      ],
    },
    REF_DATE,
  );
  assert.equal(stockAll.ok, true);
  if (!stockAll.ok) return;
  state = {
    ...stockAll.state,
    plannedEvents: [
      {
        id: 'ev_dal_1',
        dayIndex: 1,
        dayLabel: 'Mon',
        mealSlot: 'Lunch',
        recipeId: 'bd_masoor_dal_rice',
        plannedServings: 4,
        status: 'planned',
      },
    ],
  };

  const cookRes = confirmCookingEvent(
    state,
    {
      cookingEventId: 'ev_dal_1',
      actualServingsProduced: 4,
      servingsEatenAtCook: 4,
      ingredients: [
        { ingredientId: 'red_lentils', quantity: 300, unit: 'g' },
        { ingredientId: 'basmati_rice', quantity: 400, unit: 'g' },
        { ingredientId: 'onion', quantity: 150, unit: 'g' },
        { ingredientId: 'tomato', quantity: 150, unit: 'g' },
        { ingredientId: 'garlic_bulb', quantity: 1, unit: 'count' },
        { ingredientId: 'mustard_oil', quantity: 30, unit: 'ml' },
      ],
    },
    REF_DATE,
  );
  assert.equal(cookRes.ok, true);
  if (!cookRes.ok) return;

  const lentils = getIngredientStockSummary(cookRes.state.lots, 'red_lentils', REF_DATE);
  assert.equal(lentils.availableQty, 700);
});

test('3. Duplicate purchase confirmation ID does not add the same batch twice', () => {
  const initial = createInitialState();
  const first = confirmGroceryPurchase(
    initial,
    {
      purchaseConfirmationId: 'idem_buy_99',
      items: [
        {
          ingredientId: 'chicken_breast',
          quantity: 500,
          unit: 'g',
          packCount: 2,
          packSize: 500,
          purchaseDate: REF_DATE,
        },
      ],
    },
    REF_DATE,
  );
  assert.equal(first.ok, true);
  if (!first.ok) return;

  const second = confirmGroceryPurchase(
    first.state,
    {
      purchaseConfirmationId: 'idem_buy_99',
      items: [
        {
          ingredientId: 'chicken_breast',
          quantity: 500,
          unit: 'g',
          packCount: 2,
          packSize: 500,
          purchaseDate: REF_DATE,
        },
      ],
    },
    REF_DATE,
  );
  assert.equal(second.ok, true);
  if (!second.ok) return;
  assert.equal(second.duplicate, true);
  const stock = getIngredientStockSummary(second.state.lots, 'chicken_breast', REF_DATE);
  assert.equal(stock.availableQty, 1000);
  assert.equal(second.state.lots.length, 1);
});

test('4. Duplicate cooking confirmation ID does not deduct twice', () => {
  let state = createInitialState();
  const addRes = quickAddInventoryLot(
    state,
    { ingredientId: 'rolled_oats', quantity: 500, unit: 'g', purchaseDate: REF_DATE },
    REF_DATE,
  );
  assert.equal(addRes.ok, true);
  if (!addRes.ok) return;
  const addMilk = quickAddInventoryLot(
    addRes.state,
    { ingredientId: 'milk', quantity: 1000, unit: 'ml', purchaseDate: REF_DATE },
    REF_DATE,
  );
  assert.equal(addMilk.ok, true);
  if (!addMilk.ok) return;
  const addBanana = quickAddInventoryLot(
    addMilk.state,
    { ingredientId: 'banana', quantity: 6, unit: 'count', purchaseDate: REF_DATE },
    REF_DATE,
  );
  assert.equal(addBanana.ok, true);
  if (!addBanana.ok) return;

  state = {
    ...addBanana.state,
    plannedEvents: [
      {
        id: 'cook_oats_1',
        dayIndex: 1,
        dayLabel: 'Mon',
        mealSlot: 'Breakfast',
        recipeId: 'mix_banana_oats_breakfast',
        plannedServings: 2,
        status: 'planned',
      },
    ],
  };

  const payload = {
    cookingEventId: 'cook_oats_1',
    actualServingsProduced: 2,
    servingsEatenAtCook: 2,
    ingredients: [
      { ingredientId: 'rolled_oats', quantity: 120, unit: 'g' as const },
      { ingredientId: 'milk', quantity: 400, unit: 'ml' as const },
      { ingredientId: 'banana', quantity: 2, unit: 'count' as const },
    ],
  };

  const firstCook = confirmCookingEvent(state, payload, REF_DATE);
  assert.equal(firstCook.ok, true);
  if (!firstCook.ok) return;
  assert.equal(firstCook.duplicate, false);

  const retryCook = confirmCookingEvent(firstCook.state, payload, REF_DATE);
  assert.equal(retryCook.ok, true);
  if (!retryCook.ok) return;
  assert.equal(retryCook.duplicate, true);

  assert.equal(getIngredientStockSummary(retryCook.state.lots, 'rolled_oats', REF_DATE).availableQty, 380);
  assert.equal(getIngredientStockSummary(retryCook.state.lots, 'milk', REF_DATE).availableQty, 600);
  assert.equal(getIngredientStockSummary(retryCook.state.lots, 'banana', REF_DATE).availableQty, 4);
});

test('5. Insufficient stock produces zero partial deductions (atomic rollback)', () => {
  let state = createInitialState();
  // Add enough oats and milk, but ZERO bananas
  const addOats = quickAddInventoryLot(
    state,
    { ingredientId: 'rolled_oats', quantity: 500, unit: 'g', purchaseDate: REF_DATE },
    REF_DATE,
  );
  assert.equal(addOats.ok, true);
  if (!addOats.ok) return;
  const addMilk = quickAddInventoryLot(
    addOats.state,
    { ingredientId: 'milk', quantity: 1000, unit: 'ml', purchaseDate: REF_DATE },
    REF_DATE,
  );
  assert.equal(addMilk.ok, true);
  if (!addMilk.ok) return;

  state = {
    ...addMilk.state,
    plannedEvents: [
      {
        id: 'cook_oats_fail',
        dayIndex: 1,
        dayLabel: 'Mon',
        mealSlot: 'Breakfast',
        recipeId: 'mix_banana_oats_breakfast',
        plannedServings: 2,
        status: 'planned',
      },
    ],
  };

  const failCook = confirmCookingEvent(
    state,
    {
      cookingEventId: 'cook_oats_fail',
      actualServingsProduced: 2,
      servingsEatenAtCook: 2,
      ingredients: [
        { ingredientId: 'rolled_oats', quantity: 120, unit: 'g' },
        { ingredientId: 'milk', quantity: 400, unit: 'ml' },
        { ingredientId: 'banana', quantity: 2, unit: 'count' },
      ],
    },
    REF_DATE,
  );

  assert.equal(failCook.ok, false);
  // Ensure oats and milk remain completely untouched
  assert.equal(getIngredientStockSummary(state.lots, 'rolled_oats', REF_DATE).availableQty, 500);
  assert.equal(getIngredientStockSummary(state.lots, 'milk', REF_DATE).availableQty, 1000);
});

test('6. Undo cooking restores stock once and never twice', () => {
  let state = createInitialState();
  const s1 = quickAddInventoryLot(state, { ingredientId: 'rolled_oats', quantity: 500, unit: 'g', purchaseDate: REF_DATE }, REF_DATE);
  assert.equal(s1.ok, true);
  if (!s1.ok) return;
  const s2 = quickAddInventoryLot(s1.state, { ingredientId: 'milk', quantity: 1000, unit: 'ml', purchaseDate: REF_DATE }, REF_DATE);
  assert.equal(s2.ok, true);
  if (!s2.ok) return;
  const s3 = quickAddInventoryLot(s2.state, { ingredientId: 'banana', quantity: 6, unit: 'count', purchaseDate: REF_DATE }, REF_DATE);
  assert.equal(s3.ok, true);
  if (!s3.ok) return;

  state = {
    ...s3.state,
    plannedEvents: [
      {
        id: 'cook_undo_1',
        dayIndex: 1,
        dayLabel: 'Mon',
        mealSlot: 'Breakfast',
        recipeId: 'mix_banana_oats_breakfast',
        plannedServings: 2,
        status: 'planned',
      },
    ],
  };

  const cooked = confirmCookingEvent(
    state,
    {
      cookingEventId: 'cook_undo_1',
      actualServingsProduced: 2,
      servingsEatenAtCook: 1,
      ingredients: [
        { ingredientId: 'rolled_oats', quantity: 120, unit: 'g' },
        { ingredientId: 'milk', quantity: 400, unit: 'ml' },
        { ingredientId: 'banana', quantity: 2, unit: 'count' },
      ],
    },
    REF_DATE,
  );
  assert.equal(cooked.ok, true);
  if (!cooked.ok) return;
  assert.equal(getIngredientStockSummary(cooked.state.lots, 'rolled_oats', REF_DATE).availableQty, 380);
  assert.equal(cooked.state.leftovers.length, 1);

  const undone1 = undoCookingEvent(cooked.state, 'cook_undo_1', REF_DATE);
  assert.equal(undone1.ok, true);
  if (!undone1.ok) return;
  assert.equal(undone1.duplicate, false);
  assert.equal(getIngredientStockSummary(undone1.state.lots, 'rolled_oats', REF_DATE).availableQty, 500);
  assert.equal(getIngredientStockSummary(undone1.state.lots, 'milk', REF_DATE).availableQty, 1000);
  assert.equal(getIngredientStockSummary(undone1.state.lots, 'banana', REF_DATE).availableQty, 6);
  assert.equal(undone1.state.leftovers.length, 0);

  // Second undo must be a no-op and never double-restore
  const undone2 = undoCookingEvent(undone1.state, 'cook_undo_1', REF_DATE);
  assert.equal(undone2.ok, true);
  if (!undone2.ok) return;
  assert.equal(undone2.duplicate, true);
  assert.equal(getIngredientStockSummary(undone2.state.lots, 'rolled_oats', REF_DATE).availableQty, 500);

  // Deliberate new batch gets a new event ID
  const newBatch = createNewBatchEvent(undone2.state, 'cook_undo_1');
  assert.equal(newBatch.ok, true);
  if (!newBatch.ok) return;
  assert.notEqual(newBatch.newEvent.id, 'cook_undo_1');
});

test('7. Unit compatibility: kg->g and l->ml succeed; g->ml, cups->g, count->g reject', () => {
  const kgToG = convertToCanonical(1.5, 'kg', 'g');
  assert.equal(kgToG.ok, true);
  if (kgToG.ok) assert.equal(kgToG.canonicalQty, 1500);

  const lToMl = convertToCanonical(2, 'l', 'ml');
  assert.equal(lToMl.ok, true);
  if (lToMl.ok) assert.equal(lToMl.canonicalQty, 2000);

  const gToMl = convertToCanonical(200, 'g', 'ml');
  assert.equal(gToMl.ok, false);

  const cupsToG = convertToCanonical(2, 'cups', 'g');
  assert.equal(cupsToG.ok, false);

  const countToG = convertToCanonical(3, 'count', 'g');
  assert.equal(countToG.ok, false);
});

test('8. Weekly ingredient aggregation sums across events and scaled servings and keeps owned items visible', () => {
  let state = createInitialState();
  // Pre-stock 500 g rolled oats (more than enough for 1x 2 servings, or partially enough for 4 servings)
  const addOats = quickAddInventoryLot(
    state,
    { ingredientId: 'rolled_oats', quantity: 500, unit: 'g', purchaseDate: REF_DATE },
    REF_DATE,
  );
  assert.equal(addOats.ok, true);
  if (!addOats.ok) return;
  state = addOats.state;

  const events = [
    {
      id: 'ev1',
      dayIndex: 1,
      dayLabel: 'Mon',
      mealSlot: 'Breakfast' as const,
      recipeId: 'mix_banana_oats_breakfast', // base 2 servings: 120g oats, 400ml milk, 2 bananas
      plannedServings: 4, // scaled 2x -> 240g oats, 800ml milk, 4 bananas
      status: 'planned' as const,
    },
    {
      id: 'ev2',
      dayIndex: 2,
      dayLabel: 'Tue',
      mealSlot: 'Breakfast' as const,
      recipeId: 'mix_banana_oats_breakfast', // 2 servings -> 120g oats, 400ml milk, 2 bananas
      plannedServings: 2,
      status: 'planned' as const,
    },
  ];

  const agg = aggregateWeeklyIngredients(
    events,
    buildRecipeLookup(),
    buildIngredientLookup(),
    state.lots,
    REF_DATE,
  );

  const oatsRow = agg.items.find((i) => i.ingredientId === 'rolled_oats');
  const milkRow = agg.items.find((i) => i.ingredientId === 'milk');
  const bananaRow = agg.items.find((i) => i.ingredientId === 'banana');

  assert.ok(oatsRow, 'Already-owned rolled oats must still appear in weekly ingredient list');
  assert.equal(oatsRow.totalRequired, 360);
  assert.equal(oatsRow.recordedStock, 500);
  assert.equal(oatsRow.additionalRequired, 0);

  assert.equal(milkRow?.totalRequired, 1200);
  assert.equal(milkRow?.additionalRequired, 1200);

  assert.equal(bananaRow?.totalRequired, 6);
  assert.equal(bananaRow?.additionalRequired, 6);
});

test('9. Leftovers decrement prepared portions only and never deduct raw ingredients again', () => {
  let state = createInitialState();
  const s1 = quickAddInventoryLot(state, { ingredientId: 'rolled_oats', quantity: 500, unit: 'g', purchaseDate: REF_DATE }, REF_DATE);
  assert.equal(s1.ok, true);
  if (!s1.ok) return;
  const s2 = quickAddInventoryLot(s1.state, { ingredientId: 'milk', quantity: 1000, unit: 'ml', purchaseDate: REF_DATE }, REF_DATE);
  assert.equal(s2.ok, true);
  if (!s2.ok) return;
  const s3 = quickAddInventoryLot(s2.state, { ingredientId: 'banana', quantity: 6, unit: 'count', purchaseDate: REF_DATE }, REF_DATE);
  assert.equal(s3.ok, true);
  if (!s3.ok) return;

  state = {
    ...s3.state,
    plannedEvents: [
      {
        id: 'cook_batch_1',
        dayIndex: 1,
        dayLabel: 'Mon',
        mealSlot: 'Breakfast',
        recipeId: 'mix_banana_oats_breakfast',
        plannedServings: 4,
        status: 'planned',
      },
    ],
  };

  const cooked = confirmCookingEvent(
    state,
    {
      cookingEventId: 'cook_batch_1',
      actualServingsProduced: 4,
      servingsEatenAtCook: 1,
      ingredients: [
        { ingredientId: 'rolled_oats', quantity: 240, unit: 'g' },
        { ingredientId: 'milk', quantity: 800, unit: 'ml' },
        { ingredientId: 'banana', quantity: 4, unit: 'count' },
      ],
    },
    REF_DATE,
  );
  assert.equal(cooked.ok, true);
  if (!cooked.ok) return;

  const oatsBeforeLeftover = getIngredientStockSummary(cooked.state.lots, 'rolled_oats', REF_DATE).availableQty;
  const txCountBeforeLeftover = cooked.state.transactions.length;
  assert.equal(cooked.state.leftovers.length, 1);
  assert.equal(cooked.state.leftovers[0].portionsRemaining, 3);

  const afterEat = eatLeftoverPortion(cooked.state, cooked.state.leftovers[0].batchId, 1);
  assert.equal(afterEat.ok, true);
  if (!afterEat.ok) return;

  assert.equal(afterEat.state.leftovers[0].portionsRemaining, 2);
  assert.equal(
    getIngredientStockSummary(afterEat.state.lots, 'rolled_oats', REF_DATE).availableQty,
    oatsBeforeLeftover,
  );
  assert.equal(afterEat.state.transactions.length, txCountBeforeLeftover);
});

test('10. Export / import round trip preserves state and rejects invalid schemas', () => {
  let state = createInitialState();
  const s1 = quickAddInventoryLot(
    state,
    { ingredientId: 'chicken_breast', quantity: 1, unit: 'kg', purchaseDate: REF_DATE },
    REF_DATE,
  );
  assert.equal(s1.ok, true);
  if (!s1.ok) return;
  const corr = correctIngredientStock(
    s1.state,
    { ingredientId: 'chicken_breast', newQuantity: 750, unit: 'g', note: 'Trimmed weight' },
    REF_DATE,
  );
  assert.equal(corr.ok, true);
  if (!corr.ok) return;
  state = corr.state;

  const json = exportStateToJson(state);
  const imported = importStateFromJson(json, REF_DATE);
  assert.equal(imported.ok, true);
  if (!imported.ok) return;

  assert.equal(
    getIngredientStockSummary(imported.state.lots, 'chicken_breast', REF_DATE).availableQty,
    750,
  );
  assert.equal(imported.state.transactions.length, state.transactions.length);

  // Invalid JSON / schema rejection
  const badJson = importStateFromJson('{bad json');
  assert.equal(badJson.ok, false);

  const negativeLot = importStateFromJson(
    JSON.stringify({
      ...state,
      lots: [{ ...state.lots[0], remainingQty: -50 }],
    }),
  );
  assert.equal(negativeLot.ok, false);
});

test('Extra: Expired lots are never silently selected for cooking deduction and manual correction undo works once', () => {
  let state = createInitialState();
  // Expired lot (expiry yesterday)
  const expLot = quickAddInventoryLot(
    state,
    {
      ingredientId: 'plain_yogurt',
      quantity: 500,
      unit: 'g',
      purchaseDate: '2026-11-28',
      expiryDate: '2026-12-03',
    },
    REF_DATE,
  );
  assert.equal(expLot.ok, true);
  if (!expLot.ok) return;

  const stock = getIngredientStockSummary(expLot.state.lots, 'plain_yogurt', REF_DATE);
  assert.equal(stock.availableQty, 0);
  assert.equal(stock.expiredQty, 500);

  // Manual adjustment undo restores once
  const freshLot = quickAddInventoryLot(
    expLot.state,
    { ingredientId: 'basmati_rice', quantity: 1000, unit: 'g', purchaseDate: REF_DATE },
    REF_DATE,
  );
  assert.equal(freshLot.ok, true);
  if (!freshLot.ok) return;

  const corr = correctIngredientStock(
    freshLot.state,
    { ingredientId: 'basmati_rice', newQuantity: 800, unit: 'g', note: 'Spilled 200g' },
    REF_DATE,
  );
  assert.equal(corr.ok, true);
  if (!corr.ok) return;
  assert.equal(getIngredientStockSummary(corr.state.lots, 'basmati_rice', REF_DATE).availableQty, 800);

  const undo1 = undoManualInventoryTransaction(corr.state, corr.transaction.transactionId, REF_DATE);
  assert.equal(undo1.ok, true);
  if (!undo1.ok) return;
  assert.equal(getIngredientStockSummary(undo1.state.lots, 'basmati_rice', REF_DATE).availableQty, 1000);

  const undo2 = undoManualInventoryTransaction(undo1.state, corr.transaction.transactionId, REF_DATE);
  assert.equal(undo2.ok, false);
});

test('Sample week 7-day plan selects 14 varied non-repeating recipes respecting saved preferences and recalculates groceries', () => {
  const prefs = {
    ...createDefaultPreferences(),
    saved: true,
    cuisines: ['Bangladeshi' as const, 'Japanese' as const],
    plannedDays: 7,
    peopleCount: 3,
    mealCoverage: ['Lunch' as const, 'Dinner' as const],
    spiceLevel: 'Medium' as const,
    maxCookingMinutes: 45,
  };

  let seq = 0;
  const { events, notices } = createSampleWeekPlan(prefs, () => `ev_7d_${++seq}`);

  assert.equal(events.length, 14);
  assert.equal(notices.length, 0);

  const uniqueIds = new Set(events.map((e) => e.recipeId));
  assert.equal(uniqueIds.size, 14, 'All 14 recipes across the 7-day plan should be unique');

  const recipesMap = buildRecipeLookup();
  const allowedCuisines: string[] = prefs.cuisines;
  for (const ev of events) {
    assert.equal(ev.plannedServings, 3);
    const recipe = recipesMap.get(ev.recipeId)!;
    assert.ok(allowedCuisines.includes(recipe.cuisine));
    assert.ok(recipe.prepMinutes <= prefs.maxCookingMinutes);
  }

  // Recalculate grocery list from the selected 7-day plan
  const agg = aggregateWeeklyIngredients(
    events,
    recipesMap,
    buildIngredientLookup(),
    [],
    REF_DATE,
  );
  assert.ok(agg.items.length > 0);
  assert.ok(agg.weeklyPortionValue.totalUsd > 0);
});

test('Sample week strictly enforces exclusions/restrictions and explains catalogue limitations instead of silently ignoring them', () => {
  const strictPrefs = {
    ...createDefaultPreferences(),
    saved: true,
    cuisines: ['Bangladeshi' as const],
    plannedDays: 7,
    peopleCount: 2,
    mealCoverage: ['Lunch' as const, 'Dinner' as const],
    dietaryRestrictions: ['Vegetarian'],
    allergiesExcluded: ['potato'],
    maxCookingMinutes: 35,
  };

  let seq = 0;
  const { events, notices } = createSampleWeekPlan(strictPrefs, () => `ev_strict_${++seq}`);
  const recipesMap = buildRecipeLookup();

  // Every selected event must strictly honor Bangladeshi + Vegetarian + no potato + <= 35 min
  for (const ev of events) {
    const r = recipesMap.get(ev.recipeId)!;
    assert.equal(r.cuisine, 'Bangladeshi');
    assert.ok(r.dietaryTags.includes('Vegetarian'));
    assert.ok(r.prepMinutes <= 35);
    assert.equal(r.ingredients.some((i) => i.ingredientId === 'potato'), false);
  }

  // Because Bangladeshi has fewer than 7 Vegetarian no-potato matches per slot, explicit notices must explain the limitation
  assert.ok(notices.length > 0);
});

test('14. Remaining grocery requirements after cooking, undo cooking, and genuine uncooked shortages', () => {
  const recipesMap = buildRecipeLookup();
  const ingLookup = buildIngredientLookup();

  // Plan 2 meals that share onion and mustard_oil plus each has distinct ingredients:
  // - ev_1 (bd_dim_bhuna_roti, 2 servings): eggs 4, whole_wheat_atta 180g, onion 100g, tomato 120g, mustard_oil 20ml
  // - ev_2 (bd_aloo_bhorta_dal, 2 servings): potato 350g, red_lentils 140g, basmati_rice 180g, onion 80g, mustard_oil 20ml
  let state: HaulEState = {
    ...createInitialState(),
    preferences: { ...createDefaultPreferences(), saved: true },
    plannedEvents: [
      {
        id: 'ev_bhuna_1',
        dayIndex: 1,
        dayLabel: 'Mon',
        mealSlot: 'Breakfast' as const,
        recipeId: 'bd_dim_bhuna_roti',
        plannedServings: 2,
        status: 'planned' as const,
      },
      {
        id: 'ev_dal_2',
        dayIndex: 1,
        dayLabel: 'Mon',
        mealSlot: 'Lunch' as const,
        recipeId: 'bd_aloo_bhorta_dal',
        plannedServings: 2,
        status: 'planned' as const,
      },
    ],
  };

  // Scenario 1: Fully stocked week -> 0 additional purchases needed
  const buyFullWeek = confirmGroceryPurchase(
    state,
    {
      purchaseConfirmationId: 'buy_full_week_reg',
      items: [
        { ingredientId: 'eggs', quantity: 4, unit: 'count', purchaseDate: REF_DATE },
        { ingredientId: 'whole_wheat_atta', quantity: 180, unit: 'g', purchaseDate: REF_DATE },
        { ingredientId: 'tomato', quantity: 120, unit: 'g', purchaseDate: REF_DATE },
        { ingredientId: 'onion', quantity: 180, unit: 'g', purchaseDate: REF_DATE },
        { ingredientId: 'mustard_oil', quantity: 40, unit: 'ml', purchaseDate: REF_DATE },
        { ingredientId: 'potato', quantity: 350, unit: 'g', purchaseDate: REF_DATE },
        { ingredientId: 'red_lentils', quantity: 140, unit: 'g', purchaseDate: REF_DATE },
        { ingredientId: 'basmati_rice', quantity: 180, unit: 'g', purchaseDate: REF_DATE },
      ],
    },
    REF_DATE,
  );
  assert.equal(buyFullWeek.ok, true);
  if (!buyFullWeek.ok) return;
  state = buyFullWeek.state;

  const statusBeforeCook = assessGroceryCompletion(state, REF_DATE);
  assert.equal(statusBeforeCook.hasPlannedWeek, true);
  assert.equal(statusBeforeCook.allCovered, true);
  assert.equal(statusBeforeCook.partial, false);
  assert.equal(statusBeforeCook.remainingShortageCount, 0);
  assert.equal(statusBeforeCook.aggregation.weeklyCheckoutEstimate.totalUsd, 0);
  assert.equal(statusBeforeCook.aggregation.weeklyCheckoutEstimate.complete, true);

  const onionBeforeCook = statusBeforeCook.aggregation.items.find((i) => i.ingredientId === 'onion')!;
  assert.equal(onionBeforeCook.totalRequired, 180);
  assert.equal(onionBeforeCook.remainingRequired, 180);
  assert.equal(onionBeforeCook.recordedStock, 180);
  assert.equal(onionBeforeCook.additionalRequired, 0);

  // Scenario 2: Cook ev_bhuna_1 -> stock is deducted, no false shopping shortage is created
  const cookRes = confirmCookingEvent(
    state,
    {
      cookingEventId: 'ev_bhuna_1',
      actualServingsProduced: 2,
      servingsEatenAtCook: 2,
      ingredients: [
        { ingredientId: 'eggs', quantity: 4, unit: 'count' },
        { ingredientId: 'whole_wheat_atta', quantity: 180, unit: 'g' },
        { ingredientId: 'onion', quantity: 100, unit: 'g' },
        { ingredientId: 'tomato', quantity: 120, unit: 'g' },
        { ingredientId: 'mustard_oil', quantity: 20, unit: 'ml' },
      ],
    },
    REF_DATE,
  );
  assert.equal(cookRes.ok, true);
  if (!cookRes.ok) return;
  state = cookRes.state;

  const statusAfterCook = assessGroceryCompletion(state, REF_DATE);
  assert.equal(statusAfterCook.allCovered, true, 'Cooking a stocked meal must NOT create a shortage');
  assert.equal(statusAfterCook.partial, false);
  assert.equal(statusAfterCook.remainingShortageCount, 0);
  assert.equal(statusAfterCook.aggregation.weeklyCheckoutEstimate.totalUsd, 0);

  const eggsAfterCook = statusAfterCook.aggregation.items.find((i) => i.ingredientId === 'eggs')!;
  assert.equal(eggsAfterCook.totalRequired, 4, 'Full-week requirement stays visible');
  assert.equal(eggsAfterCook.remainingRequired, 0, 'Cooked meal removed from remaining needs');
  assert.equal(eggsAfterCook.recordedStock, 0);
  assert.equal(eggsAfterCook.additionalRequired, 0);

  const onionAfterCook = statusAfterCook.aggregation.items.find((i) => i.ingredientId === 'onion')!;
  assert.equal(onionAfterCook.totalRequired, 180);
  assert.equal(onionAfterCook.remainingRequired, 80);
  assert.equal(onionAfterCook.recordedStock, 80);
  assert.equal(onionAfterCook.additionalRequired, 0);

  // Scenario 3: Undo cooking -> restores stock AND returns ev_bhuna_1 to remaining requirements
  const undoRes = undoCookingEvent(state, 'ev_bhuna_1', REF_DATE);
  assert.equal(undoRes.ok, true);
  if (!undoRes.ok) return;
  assert.equal(undoRes.duplicate, false);
  state = undoRes.state;

  const undoneEv = state.plannedEvents.find((e) => e.id === 'ev_bhuna_1')!;
  assert.equal(undoneEv.status, 'planned');
  assert.equal(getIngredientStockSummary(state.lots, 'eggs', REF_DATE).availableQty, 4);
  assert.equal(getIngredientStockSummary(state.lots, 'onion', REF_DATE).availableQty, 180);

  const statusAfterUndo = assessGroceryCompletion(state, REF_DATE);
  assert.equal(statusAfterUndo.allCovered, true);
  assert.equal(statusAfterUndo.remainingShortageCount, 0);
  const eggsAfterUndo = statusAfterUndo.aggregation.items.find((i) => i.ingredientId === 'eggs')!;
  assert.equal(eggsAfterUndo.totalRequired, 4);
  assert.equal(eggsAfterUndo.remainingRequired, 4);
  assert.equal(eggsAfterUndo.recordedStock, 4);
  assert.equal(eggsAfterUndo.additionalRequired, 0);

  const onionAfterUndo = statusAfterUndo.aggregation.items.find((i) => i.ingredientId === 'onion')!;
  assert.equal(onionAfterUndo.totalRequired, 180);
  assert.equal(onionAfterUndo.remainingRequired, 180);
  assert.equal(onionAfterUndo.recordedStock, 180);
  assert.equal(onionAfterUndo.additionalRequired, 0);

  // Re-cooking the undone event works cleanly
  const recookRes = confirmCookingEvent(
    state,
    {
      cookingEventId: 'ev_bhuna_1',
      actualServingsProduced: 2,
      servingsEatenAtCook: 2,
      ingredients: [
        { ingredientId: 'eggs', quantity: 4, unit: 'count' },
        { ingredientId: 'whole_wheat_atta', quantity: 180, unit: 'g' },
        { ingredientId: 'onion', quantity: 100, unit: 'g' },
        { ingredientId: 'tomato', quantity: 120, unit: 'g' },
        { ingredientId: 'mustard_oil', quantity: 20, unit: 'ml' },
      ],
    },
    REF_DATE,
  );
  assert.equal(recookRes.ok, true);
  if (!recookRes.ok) return;
  state = recookRes.state;

  // Scenario 4: Genuine shortage for an uncooked meal appears accurately without re-counting the cooked meal
  // Consume 250g potato and 50g onion outside the plan so ev_dal_2 is genuinely short by 250g potato and 50g onion
  const usePotato = recordUsedElsewhere(
    state,
    { ingredientId: 'potato', quantity: 250, unit: 'g', note: 'Snack snack prep' },
    REF_DATE,
  );
  assert.equal(usePotato.ok, true);
  if (!usePotato.ok) return;
  const useOnion = recordUsedElsewhere(
    usePotato.state,
    { ingredientId: 'onion', quantity: 50, unit: 'g', note: 'Salad topping' },
    REF_DATE,
  );
  assert.equal(useOnion.ok, true);
  if (!useOnion.ok) return;
  state = useOnion.state;

  const aggShort = aggregateWeeklyIngredients(
    state.plannedEvents,
    recipesMap,
    ingLookup,
    state.lots,
    REF_DATE,
  );
  const statusShort = assessGroceryCompletion(state, REF_DATE);

  assert.equal(statusShort.hasPlannedWeek, true);
  assert.equal(statusShort.allCovered, false);
  assert.equal(statusShort.partial, true);
  assert.equal(statusShort.remainingShortageCount, 2);

  const shortEggs = aggShort.items.find((i) => i.ingredientId === 'eggs')!;
  assert.equal(shortEggs.totalRequired, 4);
  assert.equal(shortEggs.remainingRequired, 0);
  assert.equal(shortEggs.recordedStock, 0);
  assert.equal(shortEggs.additionalRequired, 0, 'Already-cooked eggs must NOT reappear as needed');

  const shortOnion = aggShort.items.find((i) => i.ingredientId === 'onion')!;
  assert.equal(shortOnion.totalRequired, 180);
  assert.equal(shortOnion.remainingRequired, 80);
  assert.equal(shortOnion.recordedStock, 30);
  assert.equal(shortOnion.additionalRequired, 50, 'Shortage is only for remaining uncooked meal');

  const shortPotato = aggShort.items.find((i) => i.ingredientId === 'potato')!;
  assert.equal(shortPotato.totalRequired, 350);
  assert.equal(shortPotato.remainingRequired, 350);
  assert.equal(shortPotato.recordedStock, 100);
  assert.equal(shortPotato.additionalRequired, 250);

  // Checkout estimate: 1 pack potato ($1.90) + 1 pack onion ($1.80) = $3.70
  assert.equal(aggShort.weeklyCheckoutEstimate.complete, true);
  assert.equal(aggShort.weeklyCheckoutEstimate.totalUsd, 3.7);
});


