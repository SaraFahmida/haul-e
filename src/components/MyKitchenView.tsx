import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  History,
  Package,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Utensils,
} from 'lucide-react';
import { buildIngredientLookup } from '../domain/catalogue';
import { getIngredientStockSummary, getTodayDateString } from '../domain/inventory';
import type { CanonicalUnit, HaulEState, SupportedInputUnit } from '../domain/types';
import { formatQuantity, getCompatibleUnits } from '../domain/units';

interface MyKitchenViewProps {
  state: HaulEState;
  onQuickAdd: (input: {
    ingredientId: string;
    quantity: number;
    unit: SupportedInputUnit;
    purchaseDate?: string;
    expiryDate?: string | null;
    note?: string;
  }) => { ok: boolean; error?: string };
  onCorrectStock: (input: {
    ingredientId: string;
    newQuantity: number;
    unit: SupportedInputUnit;
    note?: string;
  }) => { ok: boolean; error?: string };
  onUsedElsewhere: (input: {
    ingredientId: string;
    quantity: number;
    unit: SupportedInputUnit;
    note?: string;
  }) => { ok: boolean; error?: string };
  onDiscardLot: (input: {
    lotId: string;
    quantity?: number;
    note?: string;
  }) => { ok: boolean; error?: string };
  onUndoManualTx: (transactionId: string) => { ok: boolean; error?: string };
  onEatLeftover: (batchId: string) => void;
}

export const MyKitchenView: React.FC<MyKitchenViewProps> = ({
  state,
  onQuickAdd,
  onCorrectStock,
  onUsedElsewhere,
  onDiscardLot,
  onUndoManualTx,
  onEatLeftover,
}) => {
  const ingLookup = useMemo(
    () => buildIngredientLookup(state.customIngredients),
    [state.customIngredients],
  );
  const allIngredients = useMemo(
    () => Array.from(ingLookup.values()).sort((a, b) => a.name.localeCompare(b.name)),
    [ingLookup],
  );

  const [activeTab, setActiveTab] = useState<'stock' | 'leftovers' | 'ledger'>('stock');
  const [searchQuery, setSearchQuery] = useState('');
  const [showZeroBalances, setShowZeroBalances] = useState(false);

  // Quick Add drawer/panel
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [qaIngredientId, setQaIngredientId] = useState(allIngredients[0]?.id ?? 'chicken_breast');
  const [qaQty, setQaQty] = useState('500');
  const [qaUnit, setQaUnit] = useState<SupportedInputUnit>('g');
  const [qaPurchaseDate, setQaPurchaseDate] = useState(() => getTodayDateString());
  const [qaExpiryDate, setQaExpiryDate] = useState('');
  const [qaNote, setQaNote] = useState('');

  // Inline action modal (correct / used elsewhere)
  const [actionModal, setActionModal] = useState<{
    mode: 'correct' | 'used_elsewhere';
    ingredientId: string;
  } | null>(null);
  const [actionQty, setActionQty] = useState('');
  const [actionUnit, setActionUnit] = useState<SupportedInputUnit>('g');
  const [actionNote, setActionNote] = useState('');

  const [feedback, setFeedback] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);

  const today = getTodayDateString();

  // Ingredients that exist in lots or transactions
  const stockedSummaries = useMemo(() => {
    const trackedIds = new Set<string>();
    for (const lot of state.lots) trackedIds.add(lot.ingredientId);
    for (const tx of state.transactions) trackedIds.add(tx.ingredientId);

    const rows = Array.from(trackedIds)
      .map((id) => {
        const ing = ingLookup.get(id);
        if (!ing) return null;
        const summary = getIngredientStockSummary(state.lots, id, today);
        return { ing, summary };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)
      .filter(({ ing, summary }) => {
        if (!showZeroBalances && summary.totalQty === 0) return false;
        if (searchQuery.trim() !== '') {
          const q = searchQuery.trim().toLowerCase();
          return (
            ing.name.toLowerCase().includes(q) || ing.category.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => a.ing.name.localeCompare(b.ing.name));

    return rows;
  }, [state.lots, state.transactions, ingLookup, today, showZeroBalances, searchQuery]);

  const handleQuickAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = onQuickAdd({
      ingredientId: qaIngredientId,
      quantity: Number(qaQty),
      unit: qaUnit,
      purchaseDate: qaPurchaseDate,
      expiryDate: qaExpiryDate || null,
      note: qaNote,
    });
    if (!res.ok) {
      setFeedback({ kind: 'error', text: res.error ?? 'Could not add stock.' });
      return;
    }
    setFeedback({ kind: 'ok', text: 'Added to My Kitchen.' });
    setQaNote('');
    setQaExpiryDate('');
    setQuickAddOpen(false);
  };

  const openAction = (mode: 'correct' | 'used_elsewhere', ingredientId: string) => {
    const ing = ingLookup.get(ingredientId);
    const summary = getIngredientStockSummary(state.lots, ingredientId, today);
    setActionModal({ mode, ingredientId });
    setActionUnit(ing?.canonicalUnit ?? 'g');
    setActionQty(mode === 'correct' ? String(summary.availableQty) : '');
    setActionNote('');
    setFeedback(null);
  };

  const handleActionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal) return;
    setFeedback(null);

    const num = Number(actionQty);
    const res =
      actionModal.mode === 'correct'
        ? onCorrectStock({
            ingredientId: actionModal.ingredientId,
            newQuantity: num,
            unit: actionUnit,
            note: actionNote,
          })
        : onUsedElsewhere({
            ingredientId: actionModal.ingredientId,
            quantity: num,
            unit: actionUnit,
            note: actionNote,
          });

    if (!res.ok) {
      setFeedback({ kind: 'error', text: res.error ?? 'Action failed.' });
      return;
    }
    setFeedback({
      kind: 'ok',
      text:
        actionModal.mode === 'correct'
          ? 'Kitchen quantity updated.'
          : 'Usage recorded and stock updated.',
    });
    setActionModal(null);
  };

  const qaIng = ingLookup.get(qaIngredientId);
  const qaUnits: SupportedInputUnit[] = qaIng ? getCompatibleUnits(qaIng.canonicalUnit) : ['g', 'kg'];

  const activeLeftovers = state.leftovers.filter((b) => b.portionsRemaining > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2DBD0] pb-5">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#1A2820]">My Kitchen</h2>
          <p className="mt-1 text-sm text-[#55645A]">
            Keep track of ingredients on hand, prepared leftovers, and your recent activity. Expiry
            reminders use dates you enter and are not food safety guarantees.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setQuickAddOpen((v) => !v);
            setFeedback(null);
          }}
          className="inline-flex items-center gap-1.5 self-start lg:self-auto rounded-xl bg-[#1E4431] px-4 py-2 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          Quick Add Stock
        </button>
      </div>

      {feedback && (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 text-xs ${
            feedback.kind === 'error'
              ? 'border-[#C86432]/40 bg-[#F9EDE6] text-[#7D3512]'
              : 'border-[#1E4431]/30 bg-[#EAF2EC] text-[#143022]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Quick Add Panel */}
      {quickAddOpen && (
        <form
          onSubmit={handleQuickAddSubmit}
          className="rounded-2xl border border-[#E2DBD0] bg-white p-5 space-y-4"
        >
          <h3 className="font-display text-base font-semibold text-[#1A2820]">
            Quick Add Pantry Lot
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <label className="sm:col-span-2 block">
              <span className="block text-xs font-medium text-[#1A2820] mb-1">Ingredient</span>
              <select
                value={qaIngredientId}
                onChange={(e) => {
                  const next = ingLookup.get(e.target.value);
                  setQaIngredientId(e.target.value);
                  if (next) setQaUnit(next.canonicalUnit);
                }}
                className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-xs focus:border-[#1E4431] focus:outline-none"
              >
                {allIngredients.map((ing) => (
                  <option key={ing.id} value={ing.id}>
                    {ing.name} ({ing.canonicalUnit})
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-[#1A2820] mb-1">Quantity</span>
              <input
                type="number"
                min={0.01}
                step="any"
                value={qaQty}
                onChange={(e) => setQaQty(e.target.value)}
                className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-xs font-mono tabular-nums focus:border-[#1E4431] focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-[#1A2820] mb-1">Unit</span>
              <select
                value={qaUnit}
                onChange={(e) => setQaUnit(e.target.value as SupportedInputUnit)}
                className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-xs focus:border-[#1E4431] focus:outline-none"
              >
                {qaUnits.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-[#1A2820] mb-1">Purchase Date</span>
              <input
                type="date"
                value={qaPurchaseDate}
                onChange={(e) => setQaPurchaseDate(e.target.value)}
                className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-xs focus:border-[#1E4431] focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-[#1A2820] mb-1">
                Expiry Date (opt.)
              </span>
              <input
                type="date"
                value={qaExpiryDate}
                onChange={(e) => setQaExpiryDate(e.target.value)}
                className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-xs focus:border-[#1E4431] focus:outline-none"
              />
            </label>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <input
              type="text"
              value={qaNote}
              onChange={(e) => setQaNote(e.target.value)}
              placeholder="Optional note (e.g., Already on pantry shelf)"
              className="flex-1 rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-xs focus:border-[#1E4431] focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setQuickAddOpen(false)}
                className="rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3.5 py-2 text-xs font-medium text-[#1A2820]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#1E4431] px-4 py-2 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022]"
              >
                Add Lot
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('stock')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'stock'
              ? 'bg-[#1E4431] text-[#FAF7F2]'
              : 'border border-[#E2DBD0] bg-white text-[#55645A] hover:text-[#1A2820]'
          }`}
        >
          <Package className="h-3.5 w-3.5" />
          Stock &amp; Lots ({stockedSummaries.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('leftovers')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'leftovers'
              ? 'bg-[#1E4431] text-[#FAF7F2]'
              : 'border border-[#E2DBD0] bg-white text-[#55645A] hover:text-[#1A2820]'
          }`}
        >
          <Utensils className="h-3.5 w-3.5" />
          Prepared Leftovers ({activeLeftovers.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ledger')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'ledger'
              ? 'bg-[#1E4431] text-[#FAF7F2]'
              : 'border border-[#E2DBD0] bg-white text-[#55645A] hover:text-[#1A2820]'
          }`}
        >
          <History className="h-3.5 w-3.5" />
          Shopping history ({state.transactions.length})
        </button>
      </div>

      {/* Tab 1: Stock & Lots */}
      {activeTab === 'stock' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#55645A]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter kitchen ingredients..."
                className="w-full rounded-lg border border-[#E2DBD0] bg-white pl-9 pr-3 py-2 text-xs focus:border-[#1E4431] focus:outline-none"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-[#55645A] cursor-pointer">
              <input
                type="checkbox"
                checked={showZeroBalances}
                onChange={(e) => setShowZeroBalances(e.target.checked)}
                className="h-4 w-4 accent-[#1E4431] rounded"
              />
              Show zero-stock items
            </label>
          </div>

          {stockedSummaries.length === 0 ? (
            <div className="rounded-2xl border border-[#E2DBD0] bg-white p-8 text-center text-sm text-[#55645A]">
              No kitchen stock recorded yet. Confirm a grocery purchase or use Quick Add Stock.
            </div>
          ) : (
            <div className="space-y-3">
              {stockedSummaries.map(({ ing, summary }) => (
                <div
                  key={ing.id}
                  className="rounded-2xl border border-[#E2DBD0] bg-white p-4 sm:p-5 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base font-semibold text-[#1A2820]">
                          {ing.name}
                        </h3>
                        <span className="text-xs text-[#55645A]">· {ing.category}</span>
                      </div>
                      <p className="text-xs text-[#55645A] mt-0.5 tabular-nums">
                        Available (non-expired):{' '}
                        <strong className="font-mono text-[#1A2820]">
                          {formatQuantity(summary.availableQty, ing.canonicalUnit)}
                        </strong>
                        {summary.expiredQty > 0 && (
                          <span className="ml-2 text-[#9A3D12] font-medium">
                            · {formatQuantity(summary.expiredQty, ing.canonicalUnit)} past entered
                            expiry (excluded from cooking)
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openAction('correct', ing.id)}
                        className="rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2] whitespace-nowrap shrink-0"
                      >
                        Correct qty
                      </button>
                      <button
                        type="button"
                        disabled={summary.availableQty <= 0}
                        onClick={() => openAction('used_elsewhere', ing.id)}
                        className="rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2] disabled:opacity-40 whitespace-nowrap shrink-0"
                      >
                        Used elsewhere
                      </button>
                    </div>
                  </div>

                  {/* Lot Breakdown */}
                  {(summary.activeLots.length > 0 || summary.expiredLots.length > 0) && (
                    <div className="border-t border-[#F3EDE2] pt-3 space-y-1.5">
                      <p className="text-[11px] font-medium text-[#55645A]">
                        Batches on hand (used earliest expiry first):
                      </p>
                      <div className="divide-y divide-[#F3EDE2]">
                        {[...summary.expiredLots, ...summary.activeLots].map((lot) => {
                          const isExpired =
                            lot.expiryDate !== null &&
                            lot.expiryDate !== '' &&
                            lot.expiryDate < today;
                          return (
                            <div
                              key={lot.lotId}
                              className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs"
                            >
                              <div className="flex flex-wrap items-center gap-2 text-[#55645A]">
                                <span className="font-mono tabular-nums font-medium text-[#1A2820]">
                                  {formatQuantity(lot.remainingQty, lot.canonicalUnit)}
                                </span>
                                <span>· Bought {lot.purchaseDate}</span>
                                <span>
                                  · Expiry: {lot.expiryDate ? lot.expiryDate : 'Not entered'}
                                </span>
                                {isExpired && (
                                  <span className="inline-flex items-center gap-1 text-[#9A3D12] font-semibold">
                                    <AlertTriangle className="h-3.5 w-3.5" />
                                    Past entered expiry
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  const res = onDiscardLot({ lotId: lot.lotId });
                                  if (!res.ok) {
                                    setFeedback({
                                      kind: 'error',
                                      text: res.error ?? 'Could not discard lot.',
                                    });
                                  } else {
                                    setFeedback({
                                      kind: 'ok',
                                      text: `Discarded ${formatQuantity(
                                        lot.remainingQty,
                                        lot.canonicalUnit,
                                      )} from lot.`,
                                    });
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[#9A3D12] hover:bg-[#F9EDE6]"
                              >
                                <Trash2 className="h-3 w-3" />
                                Discard lot
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Prepared Leftovers */}
      {activeTab === 'leftovers' && (
        <div className="rounded-2xl border border-[#E2DBD0] bg-white p-5 space-y-4">
          <p className="text-xs text-[#55645A]">
            Prepared leftover portions are tracked independently from raw ingredients. Marking a
            portion eaten reduces only prepared portions.
          </p>
          {activeLeftovers.length === 0 ? (
            <p className="py-6 text-center text-sm text-[#55645A]">
              No active prepared leftovers. When you cook a batch and eat fewer servings than
              produced, the remaining portions appear here.
            </p>
          ) : (
            <div className="divide-y divide-[#F3EDE2]">
              {activeLeftovers.map((batch) => (
                <div
                  key={batch.batchId}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3"
                >
                  <div>
                    <p className="text-sm font-medium text-[#1A2820]">{batch.recipeTitle}</p>
                    <p className="text-xs text-[#55645A] tabular-nums">
                      Cooked {batch.cookedDate} · {batch.portionsRemaining} of{' '}
                      {batch.portionsProduced} portion(s) remaining
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onEatLeftover(batch.batchId)}
                    className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-lg border border-[#1E4431] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#1E4431] hover:bg-[#1E4431] hover:text-[#FAF7F2] transition-colors"
                  >
                    <Utensils className="h-3.5 w-3.5" />
                    Mark 1 portion eaten
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Shopping history */}
      {activeTab === 'ledger' && (
        <div className="rounded-2xl border border-[#E2DBD0] bg-white overflow-hidden">
          {state.transactions.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#55645A]">
              No shopping or kitchen activity recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E2DBD0] bg-[#F3EDE2]/60 text-[#55645A]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Time</th>
                    <th className="px-4 py-3 font-medium">Type</th>
                    <th className="px-4 py-3 font-medium">Ingredient</th>
                    <th className="px-4 py-3 font-medium text-right">Change</th>
                    <th className="px-4 py-3 font-medium text-right">Before → After</th>
                    <th className="px-4 py-3 font-medium">Note</th>
                    <th className="px-4 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3EDE2]">
                  {state.transactions.map((tx) => {
                    const ing = ingLookup.get(tx.ingredientId);
                    const canUndoManual =
                      !tx.undoneByTransactionId &&
                      ['QUICK_ADD', 'CORRECTION', 'USED_ELSEWHERE', 'DISCARD'].includes(tx.type);

                    return (
                      <tr key={tx.transactionId} className="hover:bg-[#FAF7F2]">
                        <td className="px-4 py-2.5 text-[#55645A] whitespace-nowrap">
                          {new Date(tx.timestamp).toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-[#1A2820] whitespace-nowrap">
                          {tx.type.replace(/_/g, ' ')}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-[#1A2820]">
                          {ing?.name ?? tx.ingredientId}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                            tx.deltaQty >= 0 ? 'text-[#1E4431]' : 'text-[#9A3D12]'
                          }`}
                        >
                          {tx.deltaQty >= 0 ? '+' : ''}
                          {formatQuantity(tx.deltaQty, tx.canonicalUnit)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#55645A] whitespace-nowrap">
                          {formatQuantity(tx.balanceBefore, tx.canonicalUnit)} →{' '}
                          {formatQuantity(tx.balanceAfter, tx.canonicalUnit)}
                        </td>
                        <td className="px-4 py-2.5 text-[#55645A] max-w-xs truncate">
                          {tx.note}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          {tx.undoneByTransactionId ? (
                            <span className="text-[11px] text-[#55645A]">Undone</span>
                          ) : canUndoManual ? (
                            <button
                              type="button"
                              onClick={() => {
                                const res = onUndoManualTx(tx.transactionId);
                                if (!res.ok) {
                                  setFeedback({
                                    kind: 'error',
                                    text: res.error ?? 'Could not undo transaction.',
                                  });
                                } else {
                                  setFeedback({
                                    kind: 'ok',
                                    text: 'Entry undone and stock balance restored.',
                                  });
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-[#E2DBD0] bg-[#FAF7F2] px-2.5 py-1 text-[11px] font-medium text-[#1A2820] hover:bg-[#F3EDE2]"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Undo
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Action Modal for Correct Qty / Used Elsewhere */}
      {actionModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#143022]/45 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleActionSubmit}
            className="w-full max-w-md rounded-2xl border border-[#E2DBD0] bg-white p-6 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-lg font-semibold text-[#1A2820]">
              {actionModal.mode === 'correct' ? 'Correct Stock Quantity' : 'Record Used Elsewhere'}
              :{' '}
              {ingLookup.get(actionModal.ingredientId)?.name ?? actionModal.ingredientId}
            </h3>
            <p className="text-xs text-[#55645A]">
              {actionModal.mode === 'correct'
                ? 'Enter the actual non-expired quantity on hand (0 is permitted; negatives are rejected).'
                : 'Enter the amount used outside planned meals (e.g., snack or spontaneous recipe).'}
            </p>

            <div className="grid grid-cols-3 gap-3">
              <label className="col-span-2 block">
                <span className="block text-xs font-medium text-[#1A2820] mb-1">
                  {actionModal.mode === 'correct' ? 'New total quantity' : 'Amount used'}
                </span>
                <input
                  type="number"
                  min={actionModal.mode === 'correct' ? 0 : 0.01}
                  step="any"
                  required
                  value={actionQty}
                  onChange={(e) => setActionQty(e.target.value)}
                  className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-xs font-mono tabular-nums focus:border-[#1E4431] focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="block text-xs font-medium text-[#1A2820] mb-1">Unit</span>
                <select
                  value={actionUnit}
                  onChange={(e) => setActionUnit(e.target.value as SupportedInputUnit)}
                  className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-xs focus:border-[#1E4431] focus:outline-none"
                >
                  {getCompatibleUnits(
                    (ingLookup.get(actionModal.ingredientId)?.canonicalUnit ?? 'g') as CanonicalUnit,
                  ).map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block">
              <span className="block text-xs font-medium text-[#1A2820] mb-1">Reason / note</span>
              <input
                type="text"
                value={actionNote}
                onChange={(e) => setActionNote(e.target.value)}
                placeholder="Optional note"
                className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-xs focus:border-[#1E4431] focus:outline-none"
              />
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-4 py-2 text-xs font-medium text-[#1A2820]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#1E4431] px-4 py-2 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022]"
              >
                Save change
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
