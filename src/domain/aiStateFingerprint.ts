import type { ChatProposalCard } from './aiTypes.ts';
import { getIngredientStockSummary, getTodayDateString } from './inventory.ts';
import type { HaulEState } from './types.ts';

function fnv1aHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function computeProposalFingerprint(
  state: HaulEState,
  descriptor:
    | { kind: 'purchase'; ingredientIds: string[]; purchaseConfirmationId: string }
    | { kind: 'stock_correction'; ingredientId: string; lotId?: string }
    | { kind: 'cook'; cookingEventId: string; ingredientIds: string[] }
    | { kind: 'replace_meal'; targetEventId: string }
    | { kind: 'weekly_plan' },
  referenceDate: string = getTodayDateString(),
): string {
  switch (descriptor.kind) {
    case 'purchase': {
      const stockMap = descriptor.ingredientIds
        .slice()
        .sort()
        .map((id) => `${id}:${getIngredientStockSummary(state.lots, id, referenceDate).availableQty}`);
      return fnv1aHash(
        JSON.stringify({
          kind: 'purchase',
          confirmationId: descriptor.purchaseConfirmationId,
          processedCount: state.processedPurchaseIds.length,
          stockMap,
        }),
      );
    }
    case 'stock_correction': {
      const summary = getIngredientStockSummary(
        state.lots,
        descriptor.ingredientId,
        referenceDate,
      );
      const lotQty = descriptor.lotId
        ? state.lots.find((l) => l.lotId === descriptor.lotId)?.remainingQty ?? null
        : null;
      return fnv1aHash(
        JSON.stringify({
          kind: 'stock_correction',
          ingredientId: descriptor.ingredientId,
          availableQty: summary.availableQty,
          expiredQty: summary.expiredQty,
          lotId: descriptor.lotId ?? null,
          lotQty,
        }),
      );
    }
    case 'cook': {
      const ev = state.plannedEvents.find((e) => e.id === descriptor.cookingEventId);
      const ingQtys = descriptor.ingredientIds
        .slice()
        .sort()
        .map((id) => `${id}:${getIngredientStockSummary(state.lots, id, referenceDate).availableQty}`);
      return fnv1aHash(
        JSON.stringify({
          kind: 'cook',
          eventId: descriptor.cookingEventId,
          status: ev?.status ?? 'missing',
          recipeId: ev?.recipeId ?? null,
          servings: ev?.plannedServings ?? null,
          ingQtys,
        }),
      );
    }
    case 'replace_meal': {
      const ev = state.plannedEvents.find((e) => e.id === descriptor.targetEventId);
      return fnv1aHash(
        JSON.stringify({
          kind: 'replace_meal',
          eventId: descriptor.targetEventId,
          status: ev?.status ?? 'missing',
          recipeId: ev?.recipeId ?? null,
          prefsUpdatedAt: state.preferences.updatedAt ?? null,
        }),
      );
    }
    case 'weekly_plan': {
      const cookedSlots = state.plannedEvents
        .filter((e) => e.status === 'cooked')
        .map((e) => `${e.dayIndex}:${e.mealSlot}:${e.recipeId}`)
        .sort();
      return fnv1aHash(
        JSON.stringify({
          kind: 'weekly_plan',
          prefsUpdatedAt: state.preferences.updatedAt ?? null,
          cookedSlots,
        }),
      );
    }
  }
}

export function validateProposalFreshness(
  state: HaulEState,
  card: ChatProposalCard,
  referenceDate: string = getTodayDateString(),
): { ok: true } | { ok: false; staleReason: string; alreadyProcessed?: boolean } {
  if (card.status !== 'pending') {
    return {
      ok: false,
      staleReason: `This proposal is already marked "${card.status}".`,
      alreadyProcessed: card.status === 'confirmed',
    };
  }
  if ((state.processedAiProposalIds ?? []).includes(card.proposalId)) {
    return {
      ok: false,
      staleReason: 'This proposal has already been applied to your saved state.',
      alreadyProcessed: true,
    };
  }

  let currentFingerprint = '';
  switch (card.kind) {
    case 'purchase':
      if (state.processedPurchaseIds.includes(card.payload.purchaseConfirmationId)) {
        return {
          ok: false,
          staleReason: 'This purchase confirmation ID was already recorded.',
          alreadyProcessed: true,
        };
      }
      currentFingerprint = computeProposalFingerprint(
        state,
        {
          kind: 'purchase',
          ingredientIds: card.payload.items.map((i) => i.ingredientId),
          purchaseConfirmationId: card.payload.purchaseConfirmationId,
        },
        referenceDate,
      );
      if (currentFingerprint !== card.stateSnapshotVersion) {
        return {
          ok: false,
          staleReason:
            'Your kitchen inventory or purchase records changed after this purchase card was created. Ask Haul-E again for an updated purchase proposal.',
        };
      }
      return { ok: true };

    case 'stock_correction':
      currentFingerprint = computeProposalFingerprint(
        state,
        {
          kind: 'stock_correction',
          ingredientId: card.ingredientId,
          lotId: card.lotId,
        },
        referenceDate,
      );
      if (currentFingerprint !== card.stateSnapshotVersion) {
        return {
          ok: false,
          staleReason:
            'Stock for this ingredient changed after the proposal was created. Ask Haul-E again to inspect current stock first.',
        };
      }
      return { ok: true };

    case 'cook': {
      const targetEv = state.plannedEvents.find((e) => e.id === card.payload.cookingEventId);
      if (!targetEv) {
        return { ok: false, staleReason: 'This planned meal is no longer in your Weekly Plan.' };
      }
      if (targetEv.status === 'cooked' || state.processedCookingIds.includes(targetEv.id)) {
        return {
          ok: false,
          staleReason: 'This meal was already cooked.',
          alreadyProcessed: true,
        };
      }
      currentFingerprint = computeProposalFingerprint(
        state,
        {
          kind: 'cook',
          cookingEventId: card.payload.cookingEventId,
          ingredientIds: card.payload.ingredients.map((i) => i.ingredientId),
        },
        referenceDate,
      );
      if (currentFingerprint !== card.stateSnapshotVersion) {
        return {
          ok: false,
          staleReason:
            'The planned meal or kitchen ingredient stock changed after this cooking proposal was generated.',
        };
      }
      return { ok: true };
    }

    case 'replace_meal': {
      const targetEv = state.plannedEvents.find((e) => e.id === card.targetEventId);
      if (!targetEv) {
        return { ok: false, staleReason: 'That meal slot no longer exists in your Weekly Plan.' };
      }
      if (targetEv.status !== 'planned') {
        return {
          ok: false,
          staleReason: 'That meal has already been cooked and cannot be replaced.',
        };
      }
      currentFingerprint = computeProposalFingerprint(
        state,
        { kind: 'replace_meal', targetEventId: card.targetEventId },
        referenceDate,
      );
      if (currentFingerprint !== card.stateSnapshotVersion) {
        return {
          ok: false,
          staleReason:
            'Your preferences or that meal slot changed after this replacement was proposed.',
        };
      }
      return { ok: true };
    }

    case 'weekly_plan':
      currentFingerprint = computeProposalFingerprint(
        state,
        { kind: 'weekly_plan' },
        referenceDate,
      );
      if (currentFingerprint !== card.stateSnapshotVersion) {
        return {
          ok: false,
          staleReason:
            'Your saved preferences or cooked meal history changed after this weekly plan proposal was created. Ask Haul-E to generate an updated plan.',
        };
      }
      return { ok: true };
  }
}
