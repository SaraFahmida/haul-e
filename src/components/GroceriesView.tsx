import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Package,
  Plus,
  Receipt,
  ShoppingBasket,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import {
  buildIngredientLookup,
  buildRecipeLookup,
  formatDirectMoney,
  formatIllustrativeMoney,
} from '../domain/catalogue';
import {
  aggregateWeeklyIngredients,
  resolvePurchasedQuantity,
  type ConfirmGroceryPurchaseInput,
  type GroceryPurchaseDraftItem,
} from '../domain/grocery';
import { generateId, getTodayDateString } from '../domain/inventory';
import type {
  CanonicalIngredient,
  CanonicalUnit,
  HaulEState,
  PurchaseReceipt,
  SupportedInputUnit,
} from '../domain/types';
import {
  convertToCanonical,
  formatQuantity,
  getCompatibleUnits,
  roundQuantity,
} from '../domain/units';

interface GroceriesViewProps {
  state: HaulEState;
  onConfirmPurchase: (
    input: ConfirmGroceryPurchaseInput,
  ) => { ok: boolean; duplicate?: boolean; error?: string; receipt?: PurchaseReceipt | null };
  onGoToPlan: () => void;
  onGoToCook: () => void;
  onGoToKitchen: () => void;
}

interface DraftRowState {
  key: string;
  ingredientId: string;
  checked: boolean;
  showPackShortcut: boolean;
  showMoreDetails: boolean;
  packCount: string;
  packSize: string;
  quantity: string;
  unit: SupportedInputUnit;
  totalPrice: string;
  purchaseDate: string;
  expiryDate: string;
  isExtra: boolean;
}

export const GroceriesView: React.FC<GroceriesViewProps> = ({
  state,
  onConfirmPurchase,
  onGoToPlan,
  onGoToCook,
  onGoToKitchen,
}) => {
  const recipesMap = useMemo(
    () => buildRecipeLookup(state.generatedRecipes ?? []),
    [state.generatedRecipes],
  );
  const ingLookup = useMemo(
    () => buildIngredientLookup(state.customIngredients),
    [state.customIngredients],
  );
  const allCatalogueIngredients = useMemo(
    () => Array.from(ingLookup.values()).sort((a, b) => a.name.localeCompare(b.name)),
    [ingLookup],
  );

  const [tableFilter, setTableFilter] = useState<'all' | 'to_buy'>('all');
  const [purchaseConfirmationId, setPurchaseConfirmationId] = useState<string>(() =>
    generateId('buy'),
  );
  const [draftRows, setDraftRows] = useState<DraftRowState[]>([]);
  const [extraRows, setExtraRows] = useState<DraftRowState[]>([]);
  const [pendingCustomIngredients, setPendingCustomIngredients] = useState<CanonicalIngredient[]>(
    [],
  );

  // Add extra item controls
  const [extraOpen, setExtraOpen] = useState(false);
  const [extraMode, setExtraMode] = useState<'catalogue' | 'custom'>('catalogue');
  const [extraSelectedId, setExtraSelectedId] = useState<string>(
    allCatalogueIngredients[0]?.id ?? 'chicken_breast',
  );
  const [customName, setCustomName] = useState('');
  const [customUnit, setCustomUnit] = useState<CanonicalUnit>('g');
  const [customCategory, setCustomCategory] = useState('Pantry & Other');

  const [previewOpen, setPreviewOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receiptBanner, setReceiptBanner] = useState<PurchaseReceipt | null>(
    state.lastPurchaseReceipt,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const purchaseSectionRef = useRef<HTMLElement | null>(null);

  const aggregation = useMemo(
    () => aggregateWeeklyIngredients(state.plannedEvents, recipesMap, ingLookup, state.lots),
    [state.plannedEvents, recipesMap, ingLookup, state.lots],
  );

  const visibleTableItems = useMemo(() => {
    if (tableFilter === 'to_buy') {
      return aggregation.items.filter((i) => i.additionalRequired > 0);
    }
    return aggregation.items;
  }, [aggregation.items, tableFilter]);

  const remainingItemsCount = useMemo(
    () => aggregation.items.filter((i) => i.additionalRequired > 0).length,
    [aggregation.items],
  );

  // Keep draft rows synced with aggregated items while preserving user-edited fields and NEVER auto-checking
  useEffect(() => {
    const today = getTodayDateString();
    setDraftRows((prev) => {
      const prevMap = new Map(prev.map((r) => [r.ingredientId, r]));
      return aggregation.items.map((item) => {
        const existing = prevMap.get(item.ingredientId);
        const defaultQty =
          item.additionalRequired > 0
            ? String(item.additionalRequired)
            : String(
                item.samplePackageSize ??
                  (item.remainingRequired > 0 ? item.remainingRequired : item.totalRequired),
              );
        if (existing) {
          return existing.checked ? existing : { ...existing, quantity: defaultQty };
        }
        return {
          key: `plan_${item.ingredientId}`,
          ingredientId: item.ingredientId,
          checked: false,
          showPackShortcut: false,
          showMoreDetails: false,
          packCount: '',
          packSize: item.samplePackageSize ? String(item.samplePackageSize) : '',
          quantity: defaultQty,
          unit: item.canonicalUnit,
          totalPrice: '',
          purchaseDate: today,
          expiryDate: '',
          isExtra: false,
        };
      });
    });
  }, [aggregation.items]);

  const combinedRows = useMemo(() => [...draftRows, ...extraRows], [draftRows, extraRows]);

  const extendedIngLookup = useMemo(() => {
    const map = new Map(ingLookup);
    for (const c of pendingCustomIngredients) {
      map.set(c.id, c);
    }
    return map;
  }, [ingLookup, pendingCustomIngredients]);

  const updateRow = (key: string, patch: Partial<DraftRowState>) => {
    setDraftRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    setExtraRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const handlePackChange = (row: DraftRowState, nextPackCount: string, nextPackSize: string) => {
    const countNum = Number(nextPackCount);
    const sizeNum = Number(nextPackSize);
    let nextQuantity = row.quantity;
    if (
      nextPackCount.trim() !== '' &&
      nextPackSize.trim() !== '' &&
      Number.isFinite(countNum) &&
      countNum > 0 &&
      Number.isFinite(sizeNum) &&
      sizeNum > 0
    ) {
      nextQuantity = String(roundQuantity(countNum * sizeNum));
    }
    updateRow(row.key, {
      packCount: nextPackCount,
      packSize: nextPackSize,
      quantity: nextQuantity,
    });
  };

  const handleSelectNeeded = () => {
    const neededIds = new Set(
      aggregation.items.filter((i) => i.additionalRequired > 0).map((i) => i.ingredientId),
    );
    setDraftRows((prev) =>
      prev.map((r) => ({
        ...r,
        checked: neededIds.has(r.ingredientId),
      })),
    );
  };

  const handleClearSelection = () => {
    setDraftRows((prev) => prev.map((r) => ({ ...r, checked: false })));
    setExtraRows((prev) => prev.map((r) => ({ ...r, checked: false })));
  };

  const handleAddExtraItem = () => {
    setErrorMsg(null);
    const today = getTodayDateString();

    if (extraMode === 'catalogue') {
      const ing = extendedIngLookup.get(extraSelectedId);
      if (!ing) return;
      setExtraRows((prev) => [
        ...prev,
        {
          key: generateId('extra'),
          ingredientId: ing.id,
          checked: true,
          showPackShortcut: false,
          showMoreDetails: false,
          packCount: '',
          packSize: ing.samplePackageSize ? String(ing.samplePackageSize) : '',
          quantity: String(ing.samplePackageSize ?? 1),
          unit: ing.canonicalUnit,
          totalPrice: '',
          purchaseDate: today,
          expiryDate: '',
          isExtra: true,
        },
      ]);
    } else {
      const trimmed = customName.trim();
      if (!trimmed) {
        setErrorMsg('Please enter a name for the extra item.');
        return;
      }
      const slug = `custom_${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now().toString(36)}`;
      const newCustom: CanonicalIngredient = {
        id: slug,
        name: trimmed,
        canonicalUnit: customUnit,
        category: customCategory.trim() || 'Other',
      };
      setPendingCustomIngredients((prev) => [...prev, newCustom]);
      setExtraRows((prev) => [
        ...prev,
        {
          key: generateId('extra'),
          ingredientId: newCustom.id,
          checked: true,
          showPackShortcut: false,
          showMoreDetails: false,
          packCount: '',
          packSize: '',
          quantity: customUnit === 'count' ? '1' : '500',
          unit: customUnit,
          totalPrice: '',
          purchaseDate: today,
          expiryDate: '',
          isExtra: true,
        },
      ]);
      setCustomName('');
    }
  };

  const checkedRows = useMemo(() => combinedRows.filter((r) => r.checked), [combinedRows]);

  const previewValidation = useMemo(() => {
    const items: Array<{
      row: DraftRowState;
      ingredient: CanonicalIngredient;
      canonicalQty: number;
      price: number | null;
    }> = [];
    const errors: string[] = [];

    for (const row of checkedRows) {
      const ing = extendedIngLookup.get(row.ingredientId);
      if (!ing) {
        errors.push(`Unknown ingredient "${row.ingredientId}".`);
        continue;
      }

      const packCountNum = row.packCount.trim() !== '' ? Number(row.packCount) : null;
      const packSizeNum = row.packSize.trim() !== '' ? Number(row.packSize) : null;
      const qtyNum = Number(row.quantity);

      const draft: GroceryPurchaseDraftItem = {
        ingredientId: row.ingredientId,
        quantity: qtyNum,
        unit: row.unit,
        packCount: packCountNum !== null && packSizeNum !== null ? packCountNum : null,
        packSize: packCountNum !== null && packSizeNum !== null ? packSizeNum : null,
        totalPrice: row.totalPrice.trim() !== '' ? Number(row.totalPrice) : null,
        purchaseDate: row.purchaseDate,
        expiryDate: row.expiryDate.trim() !== '' ? row.expiryDate.trim() : null,
      };

      const resolved = resolvePurchasedQuantity(draft);
      if (!resolved.ok) {
        errors.push(`${ing.name}: ${resolved.error}`);
        continue;
      }

      const conv = convertToCanonical(resolved.inputQty, row.unit, ing.canonicalUnit);
      if (!conv.ok) {
        errors.push(`${ing.name}: ${conv.error}`);
        continue;
      }

      if (
        draft.totalPrice !== undefined &&
        draft.totalPrice !== null &&
        (!Number.isFinite(draft.totalPrice) || draft.totalPrice < 0)
      ) {
        errors.push(`${ing.name}: Price must be a finite non-negative number.`);
        continue;
      }

      items.push({
        row,
        ingredient: ing,
        canonicalQty: conv.canonicalQty,
        price: draft.totalPrice ?? null,
      });
    }

    return { items, errors, valid: checkedRows.length > 0 && errors.length === 0 };
  }, [checkedRows, extendedIngLookup]);

  const handleConfirmSubmit = () => {
    if (isSubmitting || !previewValidation.valid) return;
    setIsSubmitting(true);
    setErrorMsg(null);

    const payloadItems: GroceryPurchaseDraftItem[] = previewValidation.items.map(({ row }) => {
      const hasPacks = row.packCount.trim() !== '' && row.packSize.trim() !== '';
      return {
        ingredientId: row.ingredientId,
        quantity: Number(row.quantity),
        unit: row.unit,
        packCount: hasPacks ? Number(row.packCount) : null,
        packSize: hasPacks ? Number(row.packSize) : null,
        totalPrice: row.totalPrice.trim() !== '' ? Number(row.totalPrice) : null,
        purchaseDate: row.purchaseDate,
        expiryDate: row.expiryDate.trim() !== '' ? row.expiryDate.trim() : null,
      };
    });

    const res = onConfirmPurchase({
      purchaseConfirmationId,
      items: payloadItems,
      customIngredientsToAdd: pendingCustomIngredients.filter((c) =>
        payloadItems.some((p) => p.ingredientId === c.id),
      ),
    });

    setIsSubmitting(false);

    if (!res.ok) {
      setErrorMsg(res.error ?? 'Could not confirm purchase.');
      return;
    }

    setPreviewOpen(false);
    setReceiptBanner(res.receipt ?? null);
    const today = getTodayDateString();
    setDraftRows((prev) =>
      prev.map((r) => ({
        ...r,
        checked: false,
        showPackShortcut: false,
        showMoreDetails: false,
        packCount: '',
        totalPrice: '',
        purchaseDate: today,
        expiryDate: '',
      })),
    );
    setExtraRows([]);
    setPendingCustomIngredients([]);
    setPurchaseConfirmationId(generateId('buy'));
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2DBD0] pb-5">
        <div>
          <p className="text-xs font-semibold text-[#C86432]">Step 3 of 4 · Groceries</p>
          <h2 className="font-display text-2xl font-semibold text-[#1A2820] mt-0.5">Groceries</h2>
          <p className="mt-1 text-sm text-[#55645A]">
            See what your meal plan needs, select the items you bought, and confirm to update My
            Kitchen.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onGoToPlan}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2DBD0] bg-white px-3.5 py-2 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2] whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Weekly Plan
          </button>

          {!receiptBanner && (
            <button
              type="button"
              onClick={onGoToCook}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                checkedRows.length === 0
                  ? 'bg-[#1E4431] text-[#FAF7F2] hover:bg-[#143022]'
                  : 'border border-[#E2DBD0] bg-white text-[#1A2820] hover:bg-[#F3EDE2]'
              }`}
            >
              Continue to Cook
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Receipt Banner after confirmation */}
      {receiptBanner && (
        <section
          role="status"
          className="rounded-2xl border border-[#1E4431]/30 bg-[#EAF2EC] p-5 space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 text-[#143022]">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 shrink-0" />
                <h3 className="font-display text-base font-semibold">
                  Added {receiptBanner.items.length}{' '}
                  {receiptBanner.items.length === 1 ? 'item' : 'items'} to My Kitchen
                </h3>
              </div>
              <p className="text-xs text-[#143022]">
                {remainingItemsCount > 0
                  ? `Partial trip recorded — ${remainingItemsCount} ingredient(s) are still missing for the rest of your plan, so the Groceries step is still in progress.`
                  : 'All ingredients for your remaining planned meals are now covered in My Kitchen.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setReceiptBanner(null)}
              aria-label="Dismiss receipt"
              className="rounded-lg p-1 text-[#143022] hover:bg-[#D5E6D9]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#1E4431]/15 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E2DBD0] text-[#55645A]">
                <tr>
                  <th className="px-3.5 py-2 font-medium">Ingredient</th>
                  <th className="px-3.5 py-2 font-medium text-right">Amount added</th>
                  <th className="px-3.5 py-2 font-medium text-right">Before</th>
                  <th className="px-3.5 py-2 font-medium text-right">In Kitchen Now</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3EDE2]">
                {receiptBanner.items.map((item) => (
                  <tr key={item.lotId}>
                    <td className="px-3.5 py-2 font-medium text-[#1A2820]">
                      {item.ingredientName}
                    </td>
                    <td className="px-3.5 py-2 text-right font-mono tabular-nums text-[#1E4431] font-medium">
                      +{formatQuantity(item.addedQty, item.canonicalUnit)}
                    </td>
                    <td className="px-3.5 py-2 text-right font-mono tabular-nums text-[#55645A]">
                      {formatQuantity(item.balanceBefore, item.canonicalUnit)}
                    </td>
                    <td className="px-3.5 py-2 text-right font-mono tabular-nums text-[#1A2820] font-semibold">
                      {formatQuantity(item.balanceAfter, item.canonicalUnit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onGoToCook}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E4431] px-4 py-2 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022] transition-colors whitespace-nowrap shrink-0"
            >
              Continue to Cook
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            {remainingItemsCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  handleSelectNeeded();
                  try {
                    purchaseSectionRef.current?.scrollIntoView?.({ behavior: 'auto' });
                  } catch {
                    // ignore unsupported environments
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#C86432] bg-[#F9EDE6] px-4 py-2 text-xs font-semibold text-[#7D3512] hover:bg-[#F3DFD2] transition-colors whitespace-nowrap shrink-0"
              >
                <ShoppingBasket className="h-3.5 w-3.5" />
                Record remaining groceries
              </button>
            )}
            <button
              type="button"
              onClick={onGoToKitchen}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#1E4431]/30 bg-white px-4 py-2 text-xs font-medium text-[#143022] hover:bg-[#FAF7F2] transition-colors whitespace-nowrap shrink-0"
            >
              <Utensils className="h-3.5 w-3.5" />
              View My Kitchen
            </button>
          </div>
        </section>
      )}

      {/* A. Record Purchased Groceries (Streamlined Default View) */}
      <section
        ref={purchaseSectionRef}
        id="record-purchases-section"
        className="rounded-2xl border border-[#E2DBD0] bg-white p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#1A2820]">
              Record Purchased Groceries
            </h3>
            <p className="text-xs text-[#55645A]">
              Check the items you bought together and edit only quantities that differ. Selecting
              items does not update My Kitchen until you confirm.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {draftRows.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={remainingItemsCount === 0}
                  onClick={handleSelectNeeded}
                  className="rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  Select needed items
                </button>
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="rounded-lg border border-[#E2DBD0] bg-white px-3 py-1.5 text-xs font-medium text-[#55645A] hover:text-[#1A2820] whitespace-nowrap shrink-0"
                >
                  Clear selection
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setExtraOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2] whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Extra item
            </button>
          </div>
        </div>

        {aggregation.items.length > 0 && remainingItemsCount === 0 && (
          <div className="rounded-xl border border-[#1E4431]/20 bg-[#EAF2EC]/70 px-4 py-2.5 text-xs font-medium text-[#143022]">
            No additional purchases needed — current available stock covers all remaining uncooked
            meals.
          </div>
        )}

        {/* Collapsible Extra Item Panel */}
        {extraOpen && (
          <div className="rounded-xl border border-[#E2DBD0] bg-[#FAF7F2] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#1A2820]">
                Add Extra Item (Not in Weekly Plan)
              </span>
              <div className="flex items-center gap-1 rounded-lg border border-[#E2DBD0] bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setExtraMode('catalogue')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                    extraMode === 'catalogue'
                      ? 'bg-[#1E4431] text-[#FAF7F2]'
                      : 'text-[#55645A] hover:text-[#1A2820]'
                  }`}
                >
                  From catalogue
                </button>
                <button
                  type="button"
                  onClick={() => setExtraMode('custom')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                    extraMode === 'custom'
                      ? 'bg-[#1E4431] text-[#FAF7F2]'
                      : 'text-[#55645A] hover:text-[#1A2820]'
                  }`}
                >
                  New custom item
                </button>
              </div>
            </div>

            {extraMode === 'catalogue' ? (
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={extraSelectedId}
                  onChange={(e) => setExtraSelectedId(e.target.value)}
                  className="flex-1 rounded-lg border border-[#E2DBD0] bg-white px-3 py-2 text-xs focus:border-[#1E4431] focus:outline-none"
                >
                  {allCatalogueIngredients.map((ing) => (
                    <option key={ing.id} value={ing.id}>
                      {ing.name} ({ing.canonicalUnit})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddExtraItem}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#1E4431] bg-white px-4 py-2 text-xs font-medium text-[#1E4431] hover:bg-[#1E4431] hover:text-[#FAF7F2] transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add to list
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="Item name (e.g., Green Chillies)"
                  className="sm:col-span-5 rounded-lg border border-[#E2DBD0] bg-white px-3 py-2 text-xs focus:border-[#1E4431] focus:outline-none"
                />
                <select
                  value={customUnit}
                  onChange={(e) => setCustomUnit(e.target.value as CanonicalUnit)}
                  className="sm:col-span-2 rounded-lg border border-[#E2DBD0] bg-white px-3 py-2 text-xs focus:border-[#1E4431] focus:outline-none"
                >
                  <option value="g">g (mass)</option>
                  <option value="ml">ml (volume)</option>
                  <option value="count">count</option>
                </select>
                <input
                  type="text"
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  placeholder="Category"
                  className="sm:col-span-3 rounded-lg border border-[#E2DBD0] bg-white px-3 py-2 text-xs focus:border-[#1E4431] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddExtraItem}
                  className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-[#1E4431] px-3 py-2 text-xs font-medium text-[#FAF7F2] hover:bg-[#143022] whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>
            )}
          </div>
        )}

        {/* Simplified Default Purchase Rows */}
        {combinedRows.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#55645A] space-y-3">
            <ShoppingBasket className="mx-auto h-6 w-6 text-[#55645A]" />
            <p>Load a sample week in Weekly Plan or add an extra item above to record groceries.</p>
            <button
              type="button"
              onClick={onGoToPlan}
              className="rounded-lg bg-[#1E4431] px-4 py-2 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022]"
            >
              Open Weekly Plan
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#F3EDE2] rounded-xl border border-[#E2DBD0]">
            <div className="hidden sm:grid sm:grid-cols-12 gap-3 bg-[#F3EDE2]/60 px-4 py-2.5 text-xs font-medium text-[#55645A]">
              <div className="col-span-1">Buy</div>
              <div className="col-span-4">Ingredient &amp; Amount Needed</div>
              <div className="col-span-4">Actual Quantity Purchased</div>
              <div className="col-span-3 text-right">Options</div>
            </div>

            {combinedRows.map((row) => {
              const ing = extendedIngLookup.get(row.ingredientId);
              if (!ing) return null;
              const compatUnits = getCompatibleUnits(ing.canonicalUnit);
              const planItem = aggregation.items.find((i) => i.ingredientId === ing.id);

              return (
                <div
                  key={row.key}
                  className={`px-4 py-3 space-y-3 ${row.checked ? 'bg-[#EAF2EC]/35' : 'bg-white'}`}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                    {/* Checkbox */}
                    <div className="sm:col-span-1 flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={row.checked}
                        onChange={(e) => updateRow(row.key, { checked: e.target.checked })}
                        aria-label={`Select ${ing.name}`}
                        className="h-4 w-4 accent-[#1E4431] rounded"
                      />
                      <span className="sm:hidden text-xs font-medium text-[#1A2820]">
                        {ing.name}
                      </span>
                    </div>

                    {/* Ingredient & Amount Needed */}
                    <div className="sm:col-span-4">
                      <div className="hidden sm:block text-sm font-medium text-[#1A2820]">
                        {ing.name}
                      </div>
                      <div className="text-xs text-[#55645A]">
                        {row.isExtra ? (
                          <span className="inline-flex items-center gap-2">
                            Extra item
                            <button
                              type="button"
                              onClick={() =>
                                setExtraRows((prev) => prev.filter((x) => x.key !== row.key))
                              }
                              className="text-[#9A3D12] hover:underline inline-flex items-center gap-0.5"
                            >
                              <Trash2 className="h-3 w-3" />
                              Remove
                            </button>
                          </span>
                        ) : planItem ? (
                          planItem.additionalRequired > 0 ? (
                            <span className="font-medium text-[#9A3D12]">
                              Need {formatQuantity(planItem.additionalRequired, ing.canonicalUnit)}{' '}
                              <span className="font-normal text-[#55645A]">
                                ({formatQuantity(planItem.remainingRequired, ing.canonicalUnit)}{' '}
                                still to cook ·{' '}
                                {formatQuantity(planItem.recordedStock, ing.canonicalUnit)} in stock)
                              </span>
                            </span>
                          ) : planItem.remainingRequired === 0 ? (
                            <span className="text-[#1E4431]">
                              0 needed to cook ({formatQuantity(planItem.totalRequired, ing.canonicalUnit)}{' '}
                              full week · {formatQuantity(planItem.recordedStock, ing.canonicalUnit)}{' '}
                              in stock)
                            </span>
                          ) : (
                            <span className="text-[#1E4431]">
                              Covered ({formatQuantity(planItem.recordedStock, ing.canonicalUnit)}{' '}
                              in stock for {formatQuantity(planItem.remainingRequired, ing.canonicalUnit)}{' '}
                              still to cook)
                            </span>
                          )
                        ) : null}
                      </div>
                    </div>

                    {/* Actual Quantity Purchased */}
                    <div className="sm:col-span-4 flex items-center gap-2">
                      <input
                        type="number"
                        min={0.01}
                        step="any"
                        value={row.quantity}
                        onChange={(e) =>
                          updateRow(row.key, {
                            quantity: e.target.value,
                            packCount: '',
                          })
                        }
                        aria-label={`${ing.name} actual quantity purchased`}
                        className="w-28 rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-2.5 py-1.5 text-xs font-mono tabular-nums focus:border-[#1E4431] focus:outline-none"
                      />
                      <select
                        value={row.unit}
                        onChange={(e) =>
                          updateRow(row.key, { unit: e.target.value as SupportedInputUnit })
                        }
                        aria-label={`${ing.name} unit`}
                        className="rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-2 py-1.5 text-xs focus:border-[#1E4431] focus:outline-none"
                      >
                        {compatUnits.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Shortcut & More Details Toggles */}
                    <div className="sm:col-span-3 flex flex-wrap items-center sm:justify-end gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          updateRow(row.key, { showPackShortcut: !row.showPackShortcut })
                        }
                        aria-expanded={row.showPackShortcut}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-2.5 py-1 text-[11px] font-medium text-[#1A2820] hover:bg-[#F3EDE2] whitespace-nowrap"
                      >
                        <Package className="h-3 w-3" />
                        Pack size
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateRow(row.key, { showMoreDetails: !row.showMoreDetails })
                        }
                        aria-expanded={row.showMoreDetails}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E2DBD0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#55645A] hover:text-[#1A2820] whitespace-nowrap"
                      >
                        More details
                        {row.showMoreDetails ? (
                          <ChevronUp className="h-3 w-3" />
                        ) : (
                          <ChevronDown className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Optional Pack-Size Shortcut Drawer */}
                  {row.showPackShortcut && (
                    <div className="sm:ml-[8.333%] rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2.5 flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-medium text-[#1A2820]">Pack shortcut:</span>
                      <input
                        type="number"
                        min={1}
                        step="any"
                        placeholder="Packs"
                        value={row.packCount}
                        onChange={(e) => handlePackChange(row, e.target.value, row.packSize)}
                        aria-label={`${ing.name} pack count`}
                        className="w-20 rounded-lg border border-[#E2DBD0] bg-white px-2 py-1 text-xs tabular-nums focus:border-[#1E4431] focus:outline-none"
                      />
                      <span className="text-[#55645A]">×</span>
                      <input
                        type="number"
                        min={0.01}
                        step="any"
                        placeholder="Size"
                        value={row.packSize}
                        onChange={(e) => handlePackChange(row, row.packCount, e.target.value)}
                        aria-label={`${ing.name} pack size`}
                        className="w-20 rounded-lg border border-[#E2DBD0] bg-white px-2 py-1 text-xs tabular-nums focus:border-[#1E4431] focus:outline-none"
                      />
                      <span className="text-[#55645A]">{row.unit} per pack</span>
                    </div>
                  )}

                  {/* Hidden Optional Price & Date Fields under "More details" */}
                  {row.showMoreDetails && (
                    <div className="sm:ml-[8.333%] rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <label className="block">
                        <span className="block text-[11px] font-medium text-[#55645A] mb-1">
                          Price ({state.preferences.currency}, optional)
                        </span>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          placeholder="Optional"
                          value={row.totalPrice}
                          onChange={(e) => updateRow(row.key, { totalPrice: e.target.value })}
                          aria-label={`${ing.name} price`}
                          className="w-full rounded-lg border border-[#E2DBD0] bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums focus:border-[#1E4431] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[11px] font-medium text-[#55645A] mb-1">
                          Purchase Date
                        </span>
                        <input
                          type="date"
                          value={row.purchaseDate}
                          onChange={(e) => updateRow(row.key, { purchaseDate: e.target.value })}
                          aria-label={`${ing.name} purchase date`}
                          className="w-full rounded-lg border border-[#E2DBD0] bg-white px-2.5 py-1.5 text-xs focus:border-[#1E4431] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[11px] font-medium text-[#55645A] mb-1">
                          Expiry Date (optional)
                        </span>
                        <input
                          type="date"
                          value={row.expiryDate}
                          onChange={(e) => updateRow(row.key, { expiryDate: e.target.value })}
                          aria-label={`${ing.name} expiry date`}
                          className="w-full rounded-lg border border-[#E2DBD0] bg-white px-2.5 py-1.5 text-xs focus:border-[#1E4431] focus:outline-none"
                        />
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[#C86432]/40 bg-[#F9EDE6] px-4 py-3 text-xs text-[#7D3512]"
          >
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-[#F3EDE2] pt-4">
          <span className="text-xs text-[#55645A]">
            {checkedRows.length === 0
              ? 'No items selected yet. Select items above, then confirm when ready.'
              : `${checkedRows.length} item(s) selected — click confirm next to add them to My Kitchen.`}
          </span>
          <button
            type="button"
            disabled={checkedRows.length === 0}
            onClick={() => {
              setErrorMsg(null);
              setPreviewOpen(true);
            }}
            className="rounded-xl bg-[#1E4431] px-5 py-2.5 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            Review &amp; Confirm Purchase
          </button>
        </div>
      </section>

      {/* B. Complete Weekly Ingredient List & Sample Estimates */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#1A2820]">
              Complete Weekly Ingredient List
            </h3>
            <p className="text-xs text-[#55645A]">
              Compares full-week recipe totals, remaining uncooked meals, available stock, and
              additional amounts to buy. Already-cooked meals are never counted as missing again.
            </p>
          </div>
          {aggregation.items.length > 0 && (
            <div className="flex items-center gap-1 rounded-xl border border-[#E2DBD0] bg-white p-1 self-start">
              <button
                type="button"
                onClick={() => setTableFilter('all')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  tableFilter === 'all'
                    ? 'bg-[#1E4431] text-[#FAF7F2]'
                    : 'text-[#55645A] hover:text-[#1A2820]'
                }`}
              >
                All Weekly Items ({aggregation.items.length})
              </button>
              <button
                type="button"
                onClick={() => setTableFilter('to_buy')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  tableFilter === 'to_buy'
                    ? 'bg-[#1E4431] text-[#FAF7F2]'
                    : 'text-[#55645A] hover:text-[#1A2820]'
                }`}
              >
                Still to Buy ({remainingItemsCount})
              </button>
            </div>
          )}
        </div>

        {aggregation.items.length === 0 ? (
          <div className="rounded-2xl border border-[#E2DBD0] bg-white p-6 text-sm text-[#55645A]">
            No planned meals in Weekly Plan yet.
          </div>
        ) : visibleTableItems.length === 0 ? (
          <div className="rounded-2xl border border-[#1E4431]/25 bg-[#EAF2EC]/50 p-6 text-sm text-[#143022]">
            All ingredients for your remaining uncooked meals are already available in My Kitchen.
          </div>
        ) : (
          <>
            <div className="rounded-2xl border border-[#E2DBD0] bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E2DBD0] bg-[#F3EDE2]/60 text-[#55645A]">
                    <tr>
                      <th className="px-4 py-3 font-medium">Item</th>
                      <th className="px-4 py-3 font-medium text-right">Full Week Required</th>
                      <th className="px-4 py-3 font-medium text-right">Still to Cook</th>
                      <th className="px-4 py-3 font-medium text-right">Available Stock</th>
                      <th className="px-4 py-3 font-medium text-right">Additional to Buy</th>
                      <th className="px-4 py-3 font-medium text-right">
                        Illustrative Checkout Est.
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3EDE2]">
                    {visibleTableItems.map((item) => (
                      <tr key={item.ingredientId} className="hover:bg-[#FAF7F2]">
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#1A2820]">{item.name}</div>
                          <div className="text-[11px] text-[#55645A]">{item.category}</div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[#55645A]">
                          {formatQuantity(item.totalRequired, item.canonicalUnit)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[#1A2820] font-medium">
                          {formatQuantity(item.remainingRequired, item.canonicalUnit)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[#55645A]">
                          {formatQuantity(item.recordedStock, item.canonicalUnit)}
                          {item.expiredStock > 0 && (
                            <div className="text-[10px] text-[#9A3D12]">
                              ({formatQuantity(item.expiredStock, item.canonicalUnit)} expired excl.)
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {item.additionalRequired === 0 ? (
                            <span className="text-[#1E4431] font-medium">
                              0 {item.canonicalUnit} · Covered
                            </span>
                          ) : (
                            <span className="font-semibold text-[#9A3D12]">
                              {formatQuantity(item.additionalRequired, item.canonicalUnit)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[#55645A]">
                          {item.additionalRequired === 0 ? (
                            '—'
                          ) : item.estimatedCheckoutCostUsd !== null &&
                            item.samplePackageSize !== undefined ? (
                            <span>
                              {formatIllustrativeMoney(
                                item.estimatedCheckoutCostUsd,
                                state.preferences.currency,
                              )}{' '}
                              ({item.estimatedPacksNeeded} ×{' '}
                              {formatQuantity(item.samplePackageSize, item.canonicalUnit)})
                            </span>
                          ) : (
                            <span className="text-[#9A3D12]">Package price unavailable</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Distinct Checkout Estimate (Remaining Uncooked Needs) vs Recipe Portion Value */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[#E2DBD0] bg-white p-4 space-y-1">
                <p className="text-xs font-medium text-[#55645A]">
                  Remaining Checkout Estimate (Additional Packs Needed)
                </p>
                <p className="font-display text-xl font-semibold tabular-nums text-[#1A2820]">
                  {aggregation.weeklyCheckoutEstimate.complete
                    ? formatIllustrativeMoney(
                        aggregation.weeklyCheckoutEstimate.totalUsd,
                        state.preferences.currency,
                      )
                    : `Incomplete estimate (${formatIllustrativeMoney(
                        aggregation.weeklyCheckoutEstimate.totalUsd,
                        state.preferences.currency,
                      )} partial)`}
                </p>
                <p className="text-[11px] text-[#55645A]">
                  {remainingItemsCount === 0
                    ? 'No additional purchases needed — remaining uncooked meals are covered by available stock.'
                    : aggregation.weeklyCheckoutEstimate.complete
                      ? 'Calculated only from remaining uncooked meals minus available stock (illustrative sample prices).'
                      : `Missing package price/size for: ${aggregation.weeklyCheckoutEstimate.missingItemNames.join(', ')}.`}
                </p>
              </div>

              <div className="rounded-xl border border-[#E2DBD0] bg-white p-4 space-y-1">
                <p className="text-xs font-medium text-[#55645A]">
                  Value of Planned Recipe Portions (Full Week)
                </p>
                <p className="font-display text-xl font-semibold tabular-nums text-[#1A2820]">
                  {aggregation.weeklyPortionValue.complete
                    ? formatIllustrativeMoney(
                        aggregation.weeklyPortionValue.totalUsd,
                        state.preferences.currency,
                      )
                    : `Incomplete estimate (${formatIllustrativeMoney(
                        aggregation.weeklyPortionValue.totalUsd,
                        state.preferences.currency,
                      )} partial)`}
                </p>
                <p className="text-[11px] text-[#55645A]">
                  Still to cook:{' '}
                  {formatIllustrativeMoney(
                    aggregation.remainingPortionValue.totalUsd,
                    state.preferences.currency,
                  )}{' '}
                  {aggregation.remainingPortionValue.complete ? '' : '(partial) '}
                  (proportional recipe quantities only, distinct from checkout spend).
                </p>
              </div>
            </div>

            {(() => {
              const pricedLots = state.lots.filter(
                (l) => l.source === 'purchase' && typeof l.totalPrice === 'number',
              );
              if (pricedLots.length === 0) return null;
              const recordedSpend = roundQuantity(
                pricedLots.reduce((acc, l) => acc + (l.totalPrice ?? 0), 0),
              );
              return (
                <div className="rounded-xl border border-[#E2DBD0] bg-[#FAF7F2] px-4 py-3 text-xs text-[#1A2820] flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Actual recorded checkout spend ({pricedLots.length} priced lot
                    {pricedLots.length === 1 ? '' : 's'}):
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatDirectMoney(recordedSpend, state.preferences.currency)}
                  </span>
                </div>
              );
            })()}
          </>
        )}
      </section>

      {/* Confirmation Preview Modal */}
      {previewOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#143022]/45 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="purchase-preview-title"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E2DBD0] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2DBD0] px-5 py-4">
              <div>
                <h3
                  id="purchase-preview-title"
                  className="font-display text-lg font-semibold text-[#1A2820]"
                >
                  Confirm Purchase &amp; Add to Inventory
                </h3>
                <p className="text-xs text-[#55645A]">
                  Review the exact amounts that will be added to My Kitchen. Unchecked items remain
                  on your grocery list.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label="Close purchase preview"
                className="rounded-lg p-2 text-[#55645A] hover:bg-[#F3EDE2]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {previewValidation.errors.length > 0 && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#C86432]/40 bg-[#F9EDE6] p-3.5 text-xs text-[#7D3512] space-y-1"
                >
                  {previewValidation.errors.map((err, i) => (
                    <p key={i}>{err}</p>
                  ))}
                </div>
              )}

              {previewValidation.items.length > 0 && (
                <div className="rounded-xl border border-[#E2DBD0] overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E2DBD0] bg-[#FAF7F2] text-[#55645A]">
                      <tr>
                        <th className="px-3.5 py-2.5 font-medium">Ingredient</th>
                        <th className="px-3.5 py-2.5 font-medium text-right">Amount added</th>
                        <th className="px-3.5 py-2.5 font-medium text-right">Price</th>
                        <th className="px-3.5 py-2.5 font-medium">Dates</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F3EDE2]">
                      {previewValidation.items.map(({ row, ingredient, canonicalQty, price }) => (
                        <tr key={row.key}>
                          <td className="px-3.5 py-2.5 font-medium text-[#1A2820]">
                            {ingredient.name}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-semibold text-[#1E4431]">
                            +{formatQuantity(canonicalQty, ingredient.canonicalUnit)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-[#55645A]">
                            {price !== null
                              ? formatDirectMoney(price, state.preferences.currency)
                              : '—'}
                          </td>
                          <td className="px-3.5 py-2.5 text-[#55645A]">
                            Bought {row.purchaseDate}
                            {row.expiryDate ? ` · Exp ${row.expiryDate}` : ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-[#E2DBD0] px-5 py-3.5">
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-4 py-2 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2]"
              >
                Back to Edit
              </button>
              <button
                type="button"
                disabled={!previewValidation.valid || isSubmitting}
                onClick={handleConfirmSubmit}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E4431] px-5 py-2 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Confirm &amp; Add to Inventory
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
