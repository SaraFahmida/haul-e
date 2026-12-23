import { buildIngredientLookup } from './catalogue.ts';
import type { AppNotification, HaulEState, InventoryLot } from './types.ts';
import { formatQuantity, roundQuantity } from './units.ts';

function parseIsoDateUtcMs(dateStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function diffDays(fromDate: string, toDate: string): number | null {
  const fromMs = parseIsoDateUtcMs(fromDate);
  const toMs = parseIsoDateUtcMs(toDate);
  if (fromMs === null || toMs === null) return null;
  return Math.round((toMs - fromMs) / (1000 * 60 * 60 * 24));
}

function getTodayFallback(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function recomputeNotifications(
  state: HaulEState,
  referenceDate: string = getTodayFallback(),
): HaulEState {
  const ingLookup = buildIngredientLookup(state.customIngredients);
  const thresholds = state.preferences.lowStockThresholds;
  const warningDays = Math.max(0, state.preferences.expiryWarningDays ?? 3);

  const trackedIngredientIds = new Set<string>();
  const nonExpiredBalanceByIng = new Map<string, number>();

  for (const lot of state.lots) {
    trackedIngredientIds.add(lot.ingredientId);
    const expired = lot.expiryDate !== null && lot.expiryDate !== '' && lot.expiryDate < referenceDate;
    if (!expired && lot.remainingQty > 0) {
      nonExpiredBalanceByIng.set(
        lot.ingredientId,
        roundQuantity((nonExpiredBalanceByIng.get(lot.ingredientId) ?? 0) + lot.remainingQty),
      );
    }
  }

  const desiredIssues = new Map<
    string,
    {
      kind: AppNotification['kind'];
      ingredientId: string;
      lotId?: string;
      title: string;
      message: string;
    }
  >();

  // Low-stock alerts for tracked kitchen ingredients
  for (const ingredientId of trackedIngredientIds) {
    const ing = ingLookup.get(ingredientId);
    if (!ing) continue;
    const balance = nonExpiredBalanceByIng.get(ingredientId) ?? 0;
    const threshold = thresholds[ing.canonicalUnit];

    if (balance <= threshold) {
      const issueKey = `low_stock:${ingredientId}`;
      desiredIssues.set(issueKey, {
        kind: 'low_stock',
        ingredientId,
        title: balance === 0 ? `Out of stock: ${ing.name}` : `Low stock: ${ing.name}`,
        message: `${formatQuantity(balance, ing.canonicalUnit)} remaining (threshold: ${formatQuantity(threshold, ing.canonicalUnit)}).`,
      });
    }
  }

  // Expiry alerts per lot with remaining qty > 0
  for (const lot of state.lots as InventoryLot[]) {
    if (lot.remainingQty <= 0 || !lot.expiryDate || lot.expiryDate === '') continue;
    const ing = ingLookup.get(lot.ingredientId);
    const ingName = ing?.name ?? lot.ingredientId;
    const deltaDays = diffDays(referenceDate, lot.expiryDate);
    if (deltaDays === null) continue;

    if (deltaDays < 0) {
      const issueKey = `expired:${lot.lotId}`;
      desiredIssues.set(issueKey, {
        kind: 'expired',
        ingredientId: lot.ingredientId,
        lotId: lot.lotId,
        title: `Past entered label expiry: ${ingName}`,
        message: `${formatQuantity(lot.remainingQty, lot.canonicalUnit)} from lot dated ${lot.purchaseDate} passed entered expiry (${lot.expiryDate}). Excluded from automatic cooking deduction.`,
      });
    } else if (deltaDays <= warningDays) {
      const issueKey = `expiring:${lot.lotId}`;
      desiredIssues.set(issueKey, {
        kind: 'expiring_soon',
        ingredientId: lot.ingredientId,
        lotId: lot.lotId,
        title:
          deltaDays === 0
            ? `Expires today (label): ${ingName}`
            : `Approaching entered expiry: ${ingName}`,
        message: `${formatQuantity(lot.remainingQty, lot.canonicalUnit)} expires on ${lot.expiryDate} (${deltaDays === 0 ? 'today' : `in ${deltaDays} day${deltaDays === 1 ? '' : 's'}`}).`,
      });
    }
  }

  const existingByKey = new Map<string, AppNotification>();
  for (const n of state.notifications) {
    if (!existingByKey.has(n.issueKey)) {
      existingByKey.set(n.issueKey, n);
    }
  }

  const now = new Date().toISOString();
  const nextNotifications: AppNotification[] = [];

  for (const [issueKey, spec] of desiredIssues.entries()) {
    const existing = existingByKey.get(issueKey);
    if (existing) {
      nextNotifications.push({
        ...existing,
        title: spec.title,
        message: spec.message,
        active: true,
        updatedAt: existing.message === spec.message && existing.title === spec.title ? existing.updatedAt : now,
      });
    } else {
      nextNotifications.push({
        id: `notif_${issueKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
        issueKey,
        kind: spec.kind,
        ingredientId: spec.ingredientId,
        lotId: spec.lotId,
        title: spec.title,
        message: spec.message,
        read: false,
        active: true,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  nextNotifications.sort((a, b) => {
    const severityOrder = { expired: 0, expiring_soon: 1, low_stock: 2 };
    if (severityOrder[a.kind] !== severityOrder[b.kind]) {
      return severityOrder[a.kind] - severityOrder[b.kind];
    }
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  return {
    ...state,
    notifications: nextNotifications,
  };
}

export function markNotificationRead(state: HaulEState, notificationId: string): HaulEState {
  return {
    ...state,
    notifications: state.notifications.map((n) =>
      n.id === notificationId ? { ...n, read: true } : n,
    ),
  };
}

export function markAllNotificationsRead(state: HaulEState): HaulEState {
  return {
    ...state,
    notifications: state.notifications.map((n) => ({ ...n, read: true })),
  };
}
