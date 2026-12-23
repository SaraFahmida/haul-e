import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../src/App';
import { createDefaultPreferences, createInitialState, LOCAL_STORAGE_KEY } from '../src/domain/storage';
import type { HaulEState } from '../src/domain/types';

function setupDom(initialState: HaulEState) {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost:3000/',
  });

  Object.defineProperty(globalThis, 'window', { value: dom.window, configurable: true });
  Object.defineProperty(globalThis, 'document', { value: dom.window.document, configurable: true });
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
  Object.defineProperty(globalThis, 'HTMLElement', { value: dom.window.HTMLElement, configurable: true });
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

  dom.window.scrollTo = (() => {}) as typeof dom.window.scrollTo;
  dom.window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(initialState));
  const container = dom.window.document.getElementById('root')!;
  const root = createRoot(container);

  return {
    dom,
    container,
    root,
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
  assert.ok(match, `Expected to find button with text "${text}"`);
  return match;
}

test('UI Load sample week explains changes before replacing stale 7-day plan and preserves inventory, purchases, and cooking history', () => {
  const base = createInitialState();
  const prefs = {
    ...createDefaultPreferences(),
    saved: true,
    cuisines: ['Bangladeshi' as const, 'Japanese' as const],
    plannedDays: 7,
    peopleCount: 2,
    mealCoverage: ['Lunch' as const, 'Dinner' as const],
    spiceLevel: 'Hot' as const,
    maxCookingMinutes: 45,
    updatedAt: '2026-12-04T10:00:00.000Z',
  };

  const dayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const staleEvents = dayLabels.map((dayLabel, i) => ({
    id: `stale_cook_${i + 1}`,
    dayIndex: i + 1,
    dayLabel,
    mealSlot: 'Dinner' as const,
    recipeId: 'bd_chicken_bhuna',
    plannedServings: 2,
    status: 'planned' as const,
  }));

  const persistedState: HaulEState = {
    ...base,
    preferences: prefs,
    planLoadedAt: '2026-12-04T10:05:00.000Z',
    planPreferencesSnapshotUpdatedAt: '2026-12-04T10:00:00.000Z',
    plannedEvents: staleEvents,
    lots: [
      {
        lotId: 'lot_persisted_1',
        ingredientId: 'basmati_rice',
        canonicalUnit: 'g',
        initialQty: 1000,
        remainingQty: 1000,
        purchaseDate: '2026-12-04',
        expiryDate: '2027-06-01',
        totalPrice: 3.4,
        currency: 'USD',
        source: 'purchase',
        purchaseConfirmationId: 'buy_persisted_1',
        createdAt: '2026-12-04T10:01:00.000Z',
      },
    ],
    transactions: [
      {
        transactionId: 'tx_persisted_1',
        type: 'PURCHASE',
        timestamp: '2026-12-04T10:01:00.000Z',
        ingredientId: 'basmati_rice',
        canonicalUnit: 'g',
        deltaQty: 1000,
        balanceBefore: 0,
        balanceAfter: 1000,
        lotId: 'lot_persisted_1',
        referenceId: 'buy_persisted_1',
        note: 'Purchased 1000 g Basmati Rice',
      },
    ],
    processedPurchaseIds: ['buy_persisted_1'],
    processedCookingIds: ['historic_cook_99'],
    undoneCookingIds: [],
  };

  const { dom, container, root, cleanup } = setupDom(persistedState);
  try {
    act(() => {
      root.render(React.createElement(App));
    });

    // Navigate from Home to Weekly Plan via compact progress bar
    const planBtn = findButtonByText(container, 'Weekly Plan');
    act(() => {
      planBtn.click();
    });

    assert.ok(container.textContent?.includes('Step 2 of 4 · Weekly Plan'));
    // Confirm initial persisted state indeed renders "1 unique of 7 planned meals"
    assert.ok(container.textContent?.includes('1 unique of 7 planned meals'));
    const initialCards = Array.from(container.querySelectorAll('article h3')).map((el) =>
      el.textContent?.trim(),
    );
    assert.equal(initialCards.length, 7);
    assert.ok(initialCards.every((t) => t === 'Home-Style Chicken Bhuna with Potatoes'));

    // Click Load sample week -> must explain what will change and preserve history before replacing
    const loadBtn = findButtonByText(container, 'Load sample week');
    act(() => {
      loadBtn.click();
    });

    assert.ok(container.textContent?.includes('Replace your current sample week?'));
    assert.ok(container.textContent?.includes('7 planned, uncooked meal(s)'));
    assert.ok(container.textContent?.includes('kitchen stock, and shopping history will be preserved'));

    const confirmReplaceBtn = findButtonByText(container, 'Replace planned meals');
    act(() => {
      confirmReplaceBtn.click();
    });

    // Verify rendered UI replaced the stale plan with 14 unique meals across 7 days
    assert.ok(
      container.textContent?.includes('14 unique of 14 planned meals'),
      `Expected "14 unique of 14 planned meals" in UI, got: ${container.textContent?.slice(0, 400)}`,
    );

    const updatedCards = Array.from(container.querySelectorAll('article h3')).map((el) =>
      el.textContent?.trim(),
    );
    assert.equal(updatedCards.length, 14);
    assert.equal(new Set(updatedCards).size, 14);

    // Verify localStorage persisted the new 14-meal plan AND preserved inventory, purchase records, and cooking history
    const rawSaved = dom.window.localStorage.getItem(LOCAL_STORAGE_KEY);
    assert.ok(rawSaved);
    const saved = JSON.parse(rawSaved) as HaulEState;
    assert.equal(saved.plannedEvents.length, 14);
    assert.equal(saved.lots.length, 1);
    assert.equal(saved.lots[0].remainingQty, 1000);
    assert.deepEqual(saved.processedPurchaseIds, ['buy_persisted_1']);
    assert.deepEqual(saved.processedCookingIds, ['historic_cook_99']);
    assert.equal(saved.preferences.peopleCount, 2);

    // Navigate to Groceries via primary "Continue to Groceries" button
    const continueGroceriesBtn = findButtonByText(container, 'Continue to Groceries');
    act(() => {
      continueGroceriesBtn.click();
    });
    assert.ok(container.textContent?.includes('Step 3 of 4 · Groceries'));
    assert.ok(container.textContent?.includes('Complete Weekly Ingredient List'));
    assert.ok(container.textContent?.includes('1,000 g'));
  } finally {
    cleanup();
  }
});

test('UI Load sample week preserves cooked meals in the week and shows limitation notice when catalogue matches are scarce', () => {
  const base = createInitialState();
  const prefs = {
    ...createDefaultPreferences(),
    saved: true,
    cuisines: ['Bangladeshi' as const],
    plannedDays: 7,
    peopleCount: 2,
    mealCoverage: ['Dinner' as const],
    dietaryRestrictions: ['Vegetarian'],
    allergiesExcluded: ['potato'],
    spiceLevel: 'Medium' as const,
    maxCookingMinutes: 35,
    updatedAt: '2026-12-04T10:00:00.000Z',
  };

  const persistedState: HaulEState = {
    ...base,
    preferences: prefs,
    plannedEvents: [
      {
        id: 'cooked_mon_1',
        dayIndex: 1,
        dayLabel: 'Mon',
        mealSlot: 'Dinner',
        recipeId: 'bd_chickpea_spinach_curry',
        plannedServings: 2,
        status: 'cooked',
        cookedAt: '2026-12-04T12:00:00.000Z',
        undoAvailable: true,
      },
      {
        id: 'stale_tue_1',
        dayIndex: 2,
        dayLabel: 'Tue',
        mealSlot: 'Dinner',
        recipeId: 'bd_chicken_bhuna',
        plannedServings: 2,
        status: 'planned',
      },
    ],
    processedCookingIds: ['cooked_mon_1'],
  };

  const { dom, container, root, cleanup } = setupDom(persistedState);
  try {
    act(() => {
      root.render(React.createElement(App));
    });

    act(() => {
      findButtonByText(container, 'Weekly Plan').click();
    });

    act(() => {
      findButtonByText(container, 'Load sample week').click();
    });
    assert.ok(container.textContent?.includes('your 1 already-cooked meal record(s)'));
    act(() => {
      findButtonByText(container, 'Replace planned meals').click();
    });

    // Coverage notes stay accessible in collapsed plan details; cooked meals remain intact.
    assert.ok(container.textContent?.includes('About this plan'));
    const planDetails = Array.from(container.querySelectorAll('details')).find(el => el.querySelector('summary')?.textContent === 'About this plan');
    assert.ok(planDetails);
    assert.equal(planDetails.open, false);
    assert.ok(planDetails.textContent?.includes('Sample catalogue limitation'));
    assert.ok(container.textContent?.includes('Preserved 1 already-cooked meal record(s)'));
    assert.ok(container.textContent?.includes('Undo cooking'));

    const saved = JSON.parse(dom.window.localStorage.getItem(LOCAL_STORAGE_KEY)!) as HaulEState;
    assert.ok(saved.plannedEvents.some((e) => e.id === 'cooked_mon_1' && e.status === 'cooked'));
    const nonCooked = saved.plannedEvents.filter((e) => e.status === 'planned');
    assert.ok(nonCooked.every((e) => e.recipeId === 'bd_chickpea_spinach_curry'));
  } finally {
    cleanup();
  }
});
