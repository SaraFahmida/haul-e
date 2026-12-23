import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Plus,
  ShoppingBasket,
  Trash2,
  X,
} from 'lucide-react';
import { buildIngredientLookup, buildRecipeLookup } from '../domain/catalogue';
import {
  buildScaledRecipeIngredients,
  previewCookingEvent,
} from '../domain/cooking';
import type {
  HaulEState,
  PlannedCookingEvent,
  RecipeIngredient,
  SupportedInputUnit,
} from '../domain/types';
import { formatQuantity, getCompatibleUnits, roundQuantity } from '../domain/units';

interface CookConfirmModalProps {
  state: HaulEState;
  event: PlannedCookingEvent;
  onClose: () => void;
  onConfirmCook: (payload: {
    cookingEventId: string;
    actualServingsProduced: number;
    servingsEatenAtCook: number;
    ingredients: RecipeIngredient[];
  }) => { ok: boolean; error?: string };
  onGoToGroceries: () => void;
  onGoToKitchen?: () => void;
}

export const CookConfirmModal: React.FC<CookConfirmModalProps> = ({
  state,
  event,
  onClose,
  onConfirmCook,
  onGoToGroceries,
}) => {
  const recipe = buildRecipeLookup(state.generatedRecipes ?? []).get(event.recipeId);
  const ingLookup = useMemo(
    () => buildIngredientLookup(state.customIngredients),
    [state.customIngredients],
  );
  const allIngredients = useMemo(
    () => Array.from(ingLookup.values()).sort((a, b) => a.name.localeCompare(b.name)),
    [ingLookup],
  );

  const [actualServingsProduced, setActualServingsProduced] = useState<number>(
    event.plannedServings,
  );
  const [servingsEatenAtCook, setServingsEatenAtCook] = useState<number>(event.plannedServings);
  const [ingredients, setIngredients] = useState<RecipeIngredient[]>(() =>
    buildScaledRecipeIngredients(
      event.recipeId,
      event.plannedServings,
      state.generatedRecipes ?? [],
    ),
  );
  const [madeChangesOpen, setMadeChangesOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleScaleServings = (newProduced: number) => {
    const safeProduced = Math.max(1, newProduced);
    const ratio = safeProduced / Math.max(1, actualServingsProduced);
    setActualServingsProduced(safeProduced);
    setServingsEatenAtCook((prev) => Math.min(safeProduced, Math.max(0, prev)));
    setIngredients((prev) =>
      prev.map((row) => ({
        ...row,
        quantity: Math.round(row.quantity * ratio * 100) / 100,
      })),
    );
  };

  const preview = useMemo(
    () =>
      previewCookingEvent(state, {
        actualServingsProduced,
        servingsEatenAtCook,
        ingredients,
      }),
    [state, actualServingsProduced, servingsEatenAtCook, ingredients],
  );

  const missingDetails = useMemo(
    () =>
      preview.items
        .filter((item) => !item.sufficient)
        .map((item) => {
          const needed = item.amountUsedCanonical ?? 0;
          const missing = roundQuantity(Math.max(0, needed - item.stockBefore));
          return {
            name: item.ingredientName,
            neededText:
              item.amountUsedCanonical !== null
                ? formatQuantity(needed, item.canonicalUnit)
                : `${item.inputQty} ${item.inputUnit}`,
            haveText: formatQuantity(item.stockBefore, item.canonicalUnit),
            missingText: formatQuantity(missing, item.canonicalUnit),
            expiredStock: item.expiredStock,
            unit: item.canonicalUnit,
            compatible: item.compatible,
            error: item.error,
          };
        }),
    [preview.items],
  );

  const handleAddRow = () => {
    const first = allIngredients[0];
    if (!first) return;
    setIngredients((prev) => [
      ...prev,
      { ingredientId: first.id, quantity: 100, unit: first.canonicalUnit },
    ]);
  };

  const handleConfirm = () => {
    if (isSubmitting || !preview.canConfirm) return;
    setIsSubmitting(true);
    setSubmitError(null);
    const res = onConfirmCook({
      cookingEventId: event.id,
      actualServingsProduced,
      servingsEatenAtCook,
      ingredients,
    });
    setIsSubmitting(false);
    if (!res.ok) {
      setSubmitError(res.error ?? 'Could not confirm cooking.');
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#143022]/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cook-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#E2DBD0] bg-[#FAF7F2] shadow-xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E2DBD0] bg-white px-5 py-4">
          <div>
            <h3 id="cook-modal-title" className="font-display text-lg font-semibold text-[#1A2820]">
              {recipe?.title ?? event.recipeId}
            </h3>
            <p className="text-xs text-[#55645A]">
              {event.dayLabel} · {event.mealSlot}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cooking review"
            className="rounded-lg p-2 text-[#55645A] hover:bg-[#F3EDE2] hover:text-[#1A2820]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-5 sm:p-6">
          {/* Default compact "Cooked as planned" summary */}
          <div className="rounded-xl border border-[#E2DBD0] bg-white p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#1A2820]">Cooked as planned</p>
                <p className="text-xs text-[#55645A] tabular-nums mt-0.5">
                  Planned servings: <strong className="text-[#1A2820]">{actualServingsProduced}</strong>
                  {preview.leftoverPortionsToCreate > 0
                    ? ` · ${servingsEatenAtCook} eaten now, ${preview.leftoverPortionsToCreate} saved as leftovers`
                    : ' · All servings eaten now'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMadeChangesOpen((v) => !v)}
                aria-expanded={madeChangesOpen}
                className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2] whitespace-nowrap shrink-0"
              >
                {madeChangesOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                Made changes?
              </button>
            </div>

            {/* Servings, leftovers, and ingredient editor hidden behind "Made changes?" */}
            {madeChangesOpen && (
              <div className="border-t border-[#F3EDE2] pt-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block">
                    <span className="block text-xs font-medium text-[#1A2820] mb-1">
                      Actual servings produced
                    </span>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={actualServingsProduced}
                      onChange={(e) => handleScaleServings(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-sm tabular-nums focus:border-[#1E4431] focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="block text-xs font-medium text-[#1A2820] mb-1">
                      Portions eaten right away
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={actualServingsProduced}
                      step={1}
                      value={servingsEatenAtCook}
                      onChange={(e) =>
                        setServingsEatenAtCook(
                          Math.min(
                            actualServingsProduced,
                            Math.max(0, Number(e.target.value) || 0),
                          ),
                        )
                      }
                      className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-sm tabular-nums focus:border-[#1E4431] focus:outline-none"
                    />
                  </label>
                </div>

                <div className="space-y-2.5 border-t border-[#F3EDE2] pt-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-[#1A2820]">
                      Edit or swap ingredients used
                    </h4>
                    <button
                      type="button"
                      onClick={handleAddRow}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-2.5 py-1 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2] whitespace-nowrap shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add ingredient
                    </button>
                  </div>

                  <div className="space-y-2">
                    {ingredients.map((row, idx) => {
                      const ing = ingLookup.get(row.ingredientId);
                      const compatibleUnits = ing
                        ? getCompatibleUnits(ing.canonicalUnit)
                        : (['g', 'kg', 'ml', 'l', 'count'] as SupportedInputUnit[]);

                      return (
                        <div
                          key={`${row.ingredientId}-${idx}`}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center border-b border-[#F3EDE2] pb-2 last:border-none last:pb-0"
                        >
                          <div className="sm:col-span-6">
                            <select
                              value={row.ingredientId}
                              onChange={(e) => {
                                const nextIng = ingLookup.get(e.target.value);
                                setIngredients((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          ingredientId: e.target.value,
                                          unit: nextIng ? nextIng.canonicalUnit : item.unit,
                                        }
                                      : item,
                                  ),
                                );
                              }}
                              className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-2.5 py-1.5 text-xs focus:border-[#1E4431] focus:outline-none"
                            >
                              {allIngredients.map((option) => (
                                <option key={option.id} value={option.id}>
                                  {option.name} ({option.canonicalUnit})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="sm:col-span-3">
                            <input
                              type="number"
                              min={0.01}
                              step="any"
                              value={row.quantity}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                setIngredients((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, quantity: Number.isFinite(val) ? val : 0 }
                                      : item,
                                  ),
                                );
                              }}
                              className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-2.5 py-1.5 text-xs tabular-nums focus:border-[#1E4431] focus:outline-none"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <select
                              value={row.unit}
                              onChange={(e) =>
                                setIngredients((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, unit: e.target.value as SupportedInputUnit }
                                      : item,
                                  ),
                                )
                              }
                              className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-2.5 py-1.5 text-xs focus:border-[#1E4431] focus:outline-none"
                            >
                              {compatibleUnits.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="sm:col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                setIngredients((prev) => prev.filter((_, i) => i !== idx))
                              }
                              aria-label="Remove ingredient"
                              className="rounded-lg p-1.5 text-[#55645A] hover:bg-[#F9EDE6] hover:text-[#7D3512]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Shortage explanation in plain language if missing ingredients */}
          {!preview.canConfirm && (
            <div
              role="alert"
              className="rounded-xl border border-[#C86432]/40 bg-[#F9EDE6] p-4 space-y-3 text-xs text-[#7D3512]"
            >
              <div className="space-y-1">
                <p className="text-sm font-semibold">
                  You don&apos;t have enough ingredients in My Kitchen to cook this meal yet.
                </p>
                <p>Nothing was deducted from your stock.</p>
              </div>

              {preview.validationError ? (
                <p>{preview.validationError}</p>
              ) : (
                <ul className="space-y-1 list-disc pl-5">
                  {missingDetails.map((d, idx) => (
                    <li key={idx}>
                      <strong>{d.name}:</strong>{' '}
                      {!d.compatible
                        ? d.error
                        : `need ${d.neededText}, have ${d.haveText} (missing ${d.missingText})${
                            d.expiredStock > 0
                              ? ` — ${formatQuantity(d.expiredStock, d.unit)} expired excluded`
                              : ''
                          }`}
                    </li>
                  ))}
                </ul>
              )}

              <div>
                <button
                  type="button"
                  onClick={onGoToGroceries}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#C86432] px-4 py-2 text-xs font-semibold text-white hover:bg-[#AD5124] whitespace-nowrap"
                >
                  <ShoppingBasket className="h-3.5 w-3.5" />
                  Record missing groceries
                </button>
              </div>
            </div>
          )}

          {/* Stock after cooking table */}
          <div className="rounded-xl border border-[#E2DBD0] bg-white overflow-hidden">
            <div className="border-b border-[#E2DBD0] bg-[#F3EDE2]/60 px-4 py-3">
              <h4 className="text-sm font-semibold text-[#1A2820]">Stock after cooking</h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E2DBD0] text-[#55645A]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Ingredient</th>
                    <th className="px-4 py-2.5 font-medium text-right">In Kitchen</th>
                    <th className="px-4 py-2.5 font-medium text-right">Amount used</th>
                    <th className="px-4 py-2.5 font-medium text-right">Stock after cooking</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3EDE2]">
                  {preview.items.map((item, idx) => (
                    <tr key={`${item.ingredientId}-${idx}`} className="hover:bg-[#FAF7F2]">
                      <td className="px-4 py-2.5 font-medium text-[#1A2820]">
                        {item.ingredientName}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#1A2820]">
                        {formatQuantity(item.stockBefore, item.canonicalUnit)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#1A2820]">
                        {item.amountUsedCanonical !== null
                          ? formatQuantity(item.amountUsedCanonical, item.canonicalUnit)
                          : `${item.inputQty} ${item.inputUnit}`}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#1A2820]">
                        {item.stockAfter !== null
                          ? formatQuantity(item.stockAfter, item.canonicalUnit)
                          : '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        {item.sufficient ? (
                          <span className="inline-flex items-center gap-1 text-[#1E4431] font-medium">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            Ready
                          </span>
                        ) : (
                          <span className="inline-flex items-start gap-1 text-[#9A3D12] font-medium">
                            <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                            <span>Missing</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {submitError && (
            <div className="rounded-xl border border-[#C86432]/40 bg-[#F9EDE6] px-4 py-3 text-xs text-[#7D3512]">
              {submitError}
            </div>
          )}
        </div>

        <div className="sticky bottom-0 flex items-center justify-end gap-3 border-t border-[#E2DBD0] bg-white px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-4 py-2 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2] whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!preview.canConfirm || isSubmitting}
            onClick={handleConfirm}
            className="rounded-lg bg-[#1E4431] px-5 py-2 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            Confirm cooking
          </button>
        </div>
      </div>
    </div>
  );
};
