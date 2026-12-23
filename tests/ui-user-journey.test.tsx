import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { buildIngredientLookup, buildRecipeLookup } from '../src/domain/catalogue';
import {
  createDefaultPreferences,
  createInitialState,
  LOCAL_STORAGE_KEY,
} from '../src/domain/storage';
import type { HaulEState } from '../src/domain/types';

async function setupDom(initialState: HaulEState) {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost:3000/',
  });

  const scrollCalls: Array<unknown> = [];
  dom.window.scrollTo = ((...args: unknown[]) => {
    scrollCalls.push(args);
  }) as typeof dom.window.scrollTo;

  Object.defineProperty(globalThis, 'window', { value: dom.window, configurable: true });
  Object.defineProperty(globalThis, 'document', { value: dom.window.document, configurable: true });
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
  Object.defineProperty(globalThis, 'HTMLElement', { value: dom.window.HTMLElement, configurable: true });
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

  const React = (await import('react')).default;
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { default: App } = await import('../src/App');

  dom.window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(initialState));
  const container = dom.window.document.getElementById('root')!;
  const root = createRoot(container);

  return {
    dom,
    container,
    root,
    scrollCalls,
    React,
    act,
    App,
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

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  )?.set;
  setter?.call(input, value);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
}

function setCheckbox(checkbox: HTMLInputElement, checked: boolean) {
  if (checkbox.checked !== checked) {
    checkbox.click();
  }
}

test('Guided 4-step journey: Validation guard -> Save & Continue auto-advance + scroll -> Review Weekly Plan -> Partial Groceries -> Cook & Undo -> Back nav', async () => {
  const fresh = createInitialState();
  const { dom, container, root, scrollCalls, React, act, App, cleanup } = await setupDom(fresh);

  try {
    act(() => {
      root.render(React.createElement(App));
    });

    // 1. Fresh start: Home dashboard shows "Your next step" -> "Set my preferences"
    assert.ok(container.textContent?.includes('Your next step'));
    assert.ok(container.textContent?.includes('Set my preferences'));
    assert.ok(container.querySelector('nav[aria-label="Progress navigation"]'));

    act(() => {
      findButtonByText(container, 'Set my preferences').click();
    });
    assert.ok(container.textContent?.includes('Step 1 of 4 · Preferences'));
    assert.ok(findButtonByText(container, 'Back to Home'));

    // 2a. Preferences validation failure stays on Preferences and highlights the failing field
    const peopleInput = Array.from(container.querySelectorAll('input[type="number"]')).find(
      (el) => el.closest('label')?.textContent?.includes('Number of people'),
    ) as HTMLInputElement;
    assert.ok(peopleInput, 'Expected Number of people input');
    act(() => {
      setInputValue(peopleInput, '0');
    });
    act(() => {
      findButtonByText(container, 'Save & Continue').click();
    });

    assert.ok(container.textContent?.includes('Step 1 of 4 · Preferences'));
    assert.equal(peopleInput.getAttribute('aria-invalid'), 'true');
    assert.ok(container.textContent?.includes('Enter at least 1 person.'));

    // 2b. Fix input and click "Save & Continue" -> auto-opens Weekly Plan at top with "Preferences saved"
    act(() => {
      setInputValue(peopleInput, '2');
    });
    const scrollBeforeSave = scrollCalls.length;
    act(() => {
      findButtonByText(container, 'Save & Continue').click();
    });

    assert.ok(scrollCalls.length > scrollBeforeSave, 'Expected scroll-to-top on Save & Continue');
    assert.ok(container.textContent?.includes('Step 2 of 4 · Weekly Plan'));
    assert.ok(container.textContent?.includes('Preferences saved'));
    assert.ok(findButtonByText(container, 'Back to Preferences'));

    // 3. Weekly Plan: load sample week -> renders meal cards and stays on Weekly Plan for review
    act(() => {
      findButtonByText(container, 'Load sample week').click();
    });

    assert.ok(container.textContent?.includes('Step 2 of 4 · Weekly Plan'));
    assert.ok(findButtonByText(container, 'Continue to Groceries'));

    const savedAfterPlan = JSON.parse(
      dom.window.localStorage.getItem(LOCAL_STORAGE_KEY)!,
    ) as HaulEState;
    assert.ok(savedAfterPlan.plannedEvents.length > 1);
    const firstEvent = savedAfterPlan.plannedEvents[0];
    const secondEvent = savedAfterPlan.plannedEvents.find(
      (e) => e.recipeId !== firstEvent.recipeId,
    )!;
    assert.ok(secondEvent, 'Expected at least 2 distinct recipes in sample plan');

    const recipesMap = buildRecipeLookup();
    const ingMap = buildIngredientLookup();
    const firstRecipe = recipesMap.get(firstEvent.recipeId)!;

    // Editing preferences with an existing plan returns to Weekly Plan without replacing the plan
    act(() => {
      findButtonByText(container, 'Back to Preferences').click();
    });
    assert.ok(container.textContent?.includes('Step 1 of 4 · Preferences'));
    act(() => {
      findButtonByText(container, 'Save & Continue').click();
    });
    assert.ok(
      container.textContent?.includes(
        'Preferences saved — your existing Weekly Plan was kept unchanged.',
      ),
    );

    // Click primary "Continue to Groceries"
    const scrollBeforeGroceries = scrollCalls.length;
    act(() => {
      findButtonByText(container, 'Continue to Groceries').click();
    });
    assert.ok(scrollCalls.length > scrollBeforeGroceries);
    assert.ok(container.textContent?.includes('Step 3 of 4 · Groceries'));
    assert.ok(findButtonByText(container, 'Back to Weekly Plan'));

    // 4. Simplified Groceries: optional fields hidden under "More details" by default
    assert.equal(container.querySelector('input[aria-label$="price"]'), null);
    assert.equal(container.querySelector('input[aria-label$="expiry date"]'), null);

    // Perform a PARTIAL purchase: select ONLY the ingredients needed for `firstEvent`
    const scale = firstEvent.plannedServings / Math.max(1, firstRecipe.baseServings);
    for (const item of firstRecipe.ingredients) {
      const ing = ingMap.get(item.ingredientId)!;
      const checkbox = container.querySelector(
        `input[type="checkbox"][aria-label="Select ${ing.name}"]`,
      ) as HTMLInputElement | null;
      assert.ok(checkbox, `Expected checkbox for ${ing.name}`);
      act(() => {
        setCheckbox(checkbox, true);
      });
      if (item === firstRecipe.ingredients[0]) {
        const qtyInput = container.querySelector(
          `input[aria-label="${ing.name} actual quantity purchased"]`,
        ) as HTMLInputElement;
        act(() => {
          setInputValue(qtyInput, String(Math.ceil(item.quantity * scale)));
        });
      }
    }

    // Confirming purchase adds items and keeps partial Groceries step incomplete!
    act(() => {
      findButtonByText(container, 'Review & Confirm Purchase').click();
    });
    assert.ok(container.textContent?.includes('Amount added'));
    assert.equal(container.textContent?.includes('Canonical Addition'), false);

    act(() => {
      findButtonByText(container, 'Confirm & Add to Inventory').click();
    });

    assert.ok(container.textContent?.includes('Partial trip recorded'));
    assert.ok(findButtonByText(container, 'Continue to Cook'));
    const recordRemainingBtn = findButtonByText(container, 'Record remaining groceries');

    // Progress navigation must show Groceries (partial) and NOT mark Groceries complete with a checkmark
    const progressNav = container.querySelector('nav[aria-label="Progress navigation"]')!;
    const partialProgressBtn = Array.from(progressNav.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Groceries (partial)'),
    );
    assert.ok(partialProgressBtn, 'Expected Groceries (partial) in progress bar');
    assert.equal(partialProgressBtn.querySelector('svg'), null);

    // Clicking "Record remaining groceries" pre-selects all remaining needed items
    act(() => {
      recordRemainingBtn.click();
    });
    const checkedBoxesAfterSelect = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
    ).filter((c) => c.checked);
    assert.ok(checkedBoxesAfterSelect.length > 0);

    // 5. Continue to Cook (Step 4 of 4)
    act(() => {
      findButtonByText(container, 'Continue to Cook').click();
    });
    assert.ok(container.textContent?.includes('Step 4 of 4 · Cook'));
    assert.ok(findButtonByText(container, 'Back to Groceries'));
    assert.ok(findButtonByText(container, 'View My Kitchen'));

    // Cook the ready meal -> modal closes, brief success message + Undo cooking stay visible on Cook
    const readyCookButtons = Array.from(container.querySelectorAll('button')).filter(
      (b) => b.textContent?.trim() === 'Cooked it',
    );
    assert.ok(readyCookButtons.length >= 1);
    act(() => {
      readyCookButtons[0].click();
    });

    assert.ok(container.textContent?.includes('Cooked as planned'));
    assert.ok(container.textContent?.includes('Stock after cooking'));
    act(() => {
      findButtonByText(container, 'Confirm cooking').click();
    });

    // Modal closed, remained on Cook, success message + Undo cooking visible
    assert.equal(container.querySelector('#cook-modal-title'), null);
    assert.ok(container.textContent?.includes('Step 4 of 4 · Cook'));
    assert.ok(container.textContent?.includes('Stock in My Kitchen was updated.'));
    assert.ok(container.textContent?.includes('Undo cooking'));

    const stateAfterCook = JSON.parse(
      dom.window.localStorage.getItem(LOCAL_STORAGE_KEY)!,
    ) as HaulEState;
    assert.equal(
      stateAfterCook.plannedEvents.filter((e) => e.status === 'cooked').length,
      1,
    );

    // Clicking "Back to Groceries" preserves cooked history and returns to Groceries
    act(() => {
      findButtonByText(container, 'Back to Groceries').click();
    });
    assert.ok(container.textContent?.includes('Step 3 of 4 · Groceries'));

    // Complete remaining groceries -> Groceries step IS now marked complete with Check icon
    act(() => {
      findButtonByText(container, 'Select needed items').click();
    });
    act(() => {
      findButtonByText(container, 'Review & Confirm Purchase').click();
    });
    act(() => {
      findButtonByText(container, 'Confirm & Add to Inventory').click();
    });

    const completedGroceriesBtn = Array.from(progressNav.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Groceries',
    );
    assert.ok(completedGroceriesBtn, 'Expected Groceries label without partial suffix');
    assert.ok(completedGroceriesBtn.querySelector('svg'), 'Expected checkmark when groceries covered');

    // Visit My Kitchen -> check Shopping history preserved
    act(() => {
      findButtonByText(container, 'View My Kitchen').click();
    });
    assert.ok(container.textContent?.includes('Shopping history'));
    assert.equal(container.textContent?.includes('Transaction Ledger'), false);
  } finally {
    cleanup();
  }
});

test('UI regression: full-week stocked -> cooking keeps Groceries complete -> Undo restores Still to Cook -> genuine uncooked shortage displays accurately', async () => {
  const initialState: HaulEState = {
    ...createInitialState(),
    preferences: {
      ...createDefaultPreferences(),
      saved: true,
      cuisines: ['Bangladeshi'],
      peopleCount: 2,
      plannedDays: 1,
      mealCoverage: ['Breakfast', 'Lunch'],
    },
    plannedEvents: [
      {
        id: 'ui_ev_bhuna',
        dayIndex: 1,
        dayLabel: 'Mon',
        mealSlot: 'Breakfast',
        recipeId: 'bd_dim_bhuna_roti',
        plannedServings: 2,
        status: 'planned',
      },
      {
        id: 'ui_ev_dal',
        dayIndex: 1,
        dayLabel: 'Mon',
        mealSlot: 'Lunch',
        recipeId: 'bd_aloo_bhorta_dal',
        plannedServings: 2,
        status: 'planned',
      },
    ],
  };

  const { container, root, React, act, App, cleanup } = await setupDom(initialState);

  try {
    act(() => {
      root.render(React.createElement(App));
    });

    // Navigate to Groceries
    act(() => {
      findButtonByText(container, 'Review groceries').click();
    });
    assert.ok(container.textContent?.includes('Full Week Required'));
    assert.ok(container.textContent?.includes('Still to Cook'));
    assert.ok(container.textContent?.includes('Available Stock'));
    assert.ok(container.textContent?.includes('Additional to Buy'));

    // Select all needed items and confirm full-week purchase
    act(() => {
      findButtonByText(container, 'Select needed items').click();
    });
    act(() => {
      findButtonByText(container, 'Review & Confirm Purchase').click();
    });
    act(() => {
      findButtonByText(container, 'Confirm & Add to Inventory').click();
    });

    const progressNav = container.querySelector('nav[aria-label="Progress navigation"]')!;
    const completedBeforeCook = Array.from(progressNav.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Groceries',
    );
    assert.ok(completedBeforeCook?.querySelector('svg'), 'Expected Groceries complete before cooking');
    assert.ok(
      container.textContent?.includes(
        'No additional purchases needed — current available stock covers all remaining uncooked meals.',
      ),
    );
    assert.equal(findButtonByText(container, 'Select needed items').disabled, true);

    // Continue to Cook and cook the first meal (Bangladeshi Dim Bhuna & Whole Wheat Roti)
    act(() => {
      findButtonByText(container, 'Continue to Cook').click();
    });
    const cookButtons = Array.from(container.querySelectorAll('button')).filter(
      (b) => b.textContent?.trim() === 'Cooked it',
    );
    assert.equal(cookButtons.length, 2);
    act(() => {
      cookButtons[0].click();
    });
    act(() => {
      findButtonByText(container, 'Confirm cooking').click();
    });

    // Return to Groceries -> cooking must NOT create a new shopping shortage
    act(() => {
      findButtonByText(container, 'Back to Groceries').click();
    });
    const completedAfterCook = Array.from(progressNav.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Groceries',
    );
    assert.ok(
      completedAfterCook?.querySelector('svg'),
      'Groceries step must remain complete after cooking a stocked meal',
    );
    assert.equal(
      Array.from(progressNav.querySelectorAll('button')).some((b) =>
        b.textContent?.includes('Groceries (partial)'),
      ),
      false,
    );
    assert.ok(
      container.textContent?.includes(
        'No additional purchases needed — current available stock covers all remaining uncooked meals.',
      ),
    );

    // Check Eggs row keeps Full Week Required (4 count) while Still to Cook / Stock / Additional are 0 count
    const breakdownTable = Array.from(container.querySelectorAll('table')).find((t) =>
      t.textContent?.includes('Full Week Required'),
    )!;
    assert.ok(breakdownTable, 'Expected ingredient breakdown table');
    const eggsRow = Array.from(breakdownTable.querySelectorAll('tbody tr')).find((tr) =>
      tr.textContent?.includes('Eggs'),
    );
    assert.ok(eggsRow, 'Expected Eggs row in ingredient table');
    const eggsCells = Array.from(eggsRow.querySelectorAll('td')).map((td) =>
      td.textContent?.trim(),
    );
    assert.equal(eggsCells[1], '4 count');
    assert.equal(eggsCells[2], '0 count');
    assert.equal(eggsCells[3], '0 count');
    assert.ok(eggsCells[4]?.includes('0 count'));

    // Go back to Cook and Undo cooking -> restores stock AND returns Eggs to Still to Cook
    act(() => {
      findButtonByText(container, 'Continue to Cook').click();
    });
    act(() => {
      findButtonByText(container, 'Undo cooking').click();
    });
    assert.ok(container.textContent?.includes('Ready to cook (2)'));

    act(() => {
      findButtonByText(container, 'Back to Groceries').click();
    });
    const breakdownAfterUndo = Array.from(container.querySelectorAll('table')).find((t) =>
      t.textContent?.includes('Full Week Required'),
    )!;
    const eggsRowAfterUndo = Array.from(breakdownAfterUndo.querySelectorAll('tbody tr')).find(
      (tr) => tr.textContent?.includes('Eggs'),
    )!;
    const eggsCellsAfterUndo = Array.from(eggsRowAfterUndo.querySelectorAll('td')).map((td) =>
      td.textContent?.trim(),
    );
    assert.equal(eggsCellsAfterUndo[1], '4 count');
    assert.equal(eggsCellsAfterUndo[2], '4 count');
    assert.equal(eggsCellsAfterUndo[3], '4 count');
    assert.ok(eggsCellsAfterUndo[4]?.includes('0 count'));
  } finally {
    cleanup();
  }
});

test('UI regression: genuine shortage on an uncooked meal displays without re-counting already-cooked meals', async () => {
  const initialState: HaulEState = {
    ...createInitialState(),
    preferences: {
      ...createDefaultPreferences(),
      saved: true,
      cuisines: ['Bangladeshi'],
      peopleCount: 2,
      plannedDays: 1,
      mealCoverage: ['Breakfast', 'Lunch'],
    },
    plannedEvents: [
      {
        id: 'ui_short_ev_bhuna',
        dayIndex: 1,
        dayLabel: 'Mon',
        mealSlot: 'Breakfast',
        recipeId: 'bd_dim_bhuna_roti',
        plannedServings: 2,
        status: 'planned',
      },
      {
        id: 'ui_short_ev_dal',
        dayIndex: 1,
        dayLabel: 'Mon',
        mealSlot: 'Lunch',
        recipeId: 'bd_aloo_bhorta_dal',
        plannedServings: 2,
        status: 'planned',
      },
    ],
    lots: [
      // Enough for Breakfast (bd_dim_bhuna_roti) + partial Lunch (100g of 350g potato; rest missing)
      {
        lotId: 'lot_eggs',
        ingredientId: 'eggs',
        canonicalUnit: 'count',
        initialQty: 4,
        remainingQty: 4,
        purchaseDate: '2026-12-04',
        expiryDate: null,
        totalPrice: null,
        currency: 'USD',
        source: 'quick_add',
        createdAt: '2026-12-04T00:00:00.000Z',
      },
      {
        lotId: 'lot_atta',
        ingredientId: 'whole_wheat_atta',
        canonicalUnit: 'g',
        initialQty: 180,
        remainingQty: 180,
        purchaseDate: '2026-12-04',
        expiryDate: null,
        totalPrice: null,
        currency: 'USD',
        source: 'quick_add',
        createdAt: '2026-12-04T00:00:00.000Z',
      },
      {
        lotId: 'lot_tomato',
        ingredientId: 'tomato',
        canonicalUnit: 'g',
        initialQty: 120,
        remainingQty: 120,
        purchaseDate: '2026-12-04',
        expiryDate: null,
        totalPrice: null,
        currency: 'USD',
        source: 'quick_add',
        createdAt: '2026-12-04T00:00:00.000Z',
      },
      {
        lotId: 'lot_onion',
        ingredientId: 'onion',
        canonicalUnit: 'g',
        initialQty: 180,
        remainingQty: 180,
        purchaseDate: '2026-12-04',
        expiryDate: null,
        totalPrice: null,
        currency: 'USD',
        source: 'quick_add',
        createdAt: '2026-12-04T00:00:00.000Z',
      },
      {
        lotId: 'lot_oil',
        ingredientId: 'mustard_oil',
        canonicalUnit: 'ml',
        initialQty: 40,
        remainingQty: 40,
        purchaseDate: '2026-12-04',
        expiryDate: null,
        totalPrice: null,
        currency: 'USD',
        source: 'quick_add',
        createdAt: '2026-12-04T00:00:00.000Z',
      },
      {
        lotId: 'lot_potato',
        ingredientId: 'potato',
        canonicalUnit: 'g',
        initialQty: 100,
        remainingQty: 100,
        purchaseDate: '2026-12-04',
        expiryDate: null,
        totalPrice: null,
        currency: 'USD',
        source: 'quick_add',
        createdAt: '2026-12-04T00:00:00.000Z',
      },
      {
        lotId: 'lot_lentils',
        ingredientId: 'red_lentils',
        canonicalUnit: 'g',
        initialQty: 140,
        remainingQty: 140,
        purchaseDate: '2026-12-04',
        expiryDate: null,
        totalPrice: null,
        currency: 'USD',
        source: 'quick_add',
        createdAt: '2026-12-04T00:00:00.000Z',
      },
      {
        lotId: 'lot_rice',
        ingredientId: 'basmati_rice',
        canonicalUnit: 'g',
        initialQty: 180,
        remainingQty: 180,
        purchaseDate: '2026-12-04',
        expiryDate: null,
        totalPrice: null,
        currency: 'USD',
        source: 'quick_add',
        createdAt: '2026-12-04T00:00:00.000Z',
      },
    ],
  };

  const { container, root, React, act, App, cleanup } = await setupDom(initialState);

  try {
    act(() => {
      root.render(React.createElement(App));
    });

    // Cook the ready meal (Breakfast)
    const progressNav = container.querySelector('nav[aria-label="Progress navigation"]')!;
    act(() => {
      const cookNavBtn = Array.from(progressNav.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Cook'),
      )!;
      cookNavBtn.click();
    });
    act(() => {
      findButtonByText(container, 'Cooked it').click();
    });
    act(() => {
      findButtonByText(container, 'Confirm cooking').click();
    });

    // Go to Groceries: Eggs (cooked meal only) shows 0 Additional to Buy, while Potatoes (uncooked meal) shows 250 g
    act(() => {
      findButtonByText(container, 'Back to Groceries').click();
    });

    assert.ok(
      Array.from(progressNav.querySelectorAll('button')).some((b) =>
        b.textContent?.includes('Groceries (partial)'),
      ),
      'Expected Groceries (partial) while Potatoes is still short for uncooked Lunch',
    );

    const eggsRow = Array.from(container.querySelectorAll('tbody tr')).find((tr) =>
      tr.textContent?.includes('Eggs'),
    )!;
    const eggsCells = Array.from(eggsRow.querySelectorAll('td')).map((td) =>
      td.textContent?.trim(),
    );
    assert.equal(eggsCells[1], '4 count');
    assert.equal(eggsCells[2], '0 count');
    assert.equal(eggsCells[3], '0 count');
    assert.ok(eggsCells[4]?.includes('0 count'));

    const potatoRow = Array.from(container.querySelectorAll('tbody tr')).find((tr) =>
      tr.textContent?.includes('Potatoes'),
    )!;
    const potatoCells = Array.from(potatoRow.querySelectorAll('td')).map((td) =>
      td.textContent?.trim(),
    );
    assert.equal(potatoCells[1], '350 g');
    assert.equal(potatoCells[2], '350 g');
    assert.equal(potatoCells[3], '100 g');
    assert.ok(potatoCells[4]?.includes('250 g'));
  } finally {
    cleanup();
  }
});


