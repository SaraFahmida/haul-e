import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Plus, X } from 'lucide-react';
import { CURRENCY_META } from '../domain/catalogue';
import type {
  CurrencyCode,
  CuisineOption,
  DietaryGoal,
  MealSlot,
  SpiceLevel,
  UserPreferences,
} from '../domain/types';

interface PreferencesViewProps {
  preferences: UserPreferences;
  onSavePreferences: (next: UserPreferences) => void;
  onBackToHome: () => void;
}

const CUISINE_OPTIONS: CuisineOption[] = [
  'Bangladeshi',
  'Japanese',
  'Indian',
  'Mexican',
  'Italian',
  'Chinese',
  'Korean',
  'Mediterranean',
  'Other',
  'Mixed',
];
const MEAL_SLOTS: MealSlot[] = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];
const DIETARY_GOALS: DietaryGoal[] = [
  'Balanced eating',
  'High protein',
  'Lighter meals',
  'Budget-friendly',
  'Home-style comfort',
];
const COMMON_RESTRICTIONS = ['Halal', 'Vegetarian', 'Pescatarian', 'Dairy-free', 'Gluten-free'];
const SPICE_LEVELS: SpiceLevel[] = ['Mild', 'Medium', 'Hot', 'Extra Hot'];
const CURRENCIES: CurrencyCode[] = ['USD', 'BDT', 'GBP', 'EUR', 'JPY', 'INR'];

type ValidationField =
  | 'peopleCount'
  | 'plannedDays'
  | 'weeklyBudget'
  | 'mealCoverage'
  | 'cuisines'
  | 'maxCookingMinutes';

export const PreferencesView: React.FC<PreferencesViewProps> = ({
  preferences,
  onSavePreferences,
  onBackToHome,
}) => {
  const [draft, setDraft] = useState<UserPreferences>(preferences);
  const [peopleInput, setPeopleInput] = useState(String(preferences.peopleCount));
  const [daysInput, setDaysInput] = useState(String(preferences.plannedDays));
  const [budgetInput, setBudgetInput] = useState(
    preferences.weeklyBudget === null ? '' : String(preferences.weeklyBudget),
  );
  const [maxMinutesInput, setMaxMinutesInput] = useState(String(preferences.maxCookingMinutes));
  const [allergyInput, setAllergyInput] = useState('');
  const [dislikeInput, setDislikeInput] = useState('');
  const [customRestrictionInput, setCustomRestrictionInput] = useState('');
  const [customCuisineInput, setCustomCuisineInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ValidationField, string>>>({});

  useEffect(() => {
    setDraft(preferences);
    setPeopleInput(String(preferences.peopleCount));
    setDaysInput(String(preferences.plannedDays));
    setBudgetInput(preferences.weeklyBudget === null ? '' : String(preferences.weeklyBudget));
    setMaxMinutesInput(String(preferences.maxCookingMinutes));
  }, [preferences]);

  const clearFieldError = (field: ValidationField) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const toggleCuisine = (c: CuisineOption) => {
    clearFieldError('cuisines');
    setDraft((prev) => {
      const exists = prev.cuisines.includes(c);
      const next = exists ? prev.cuisines.filter((x) => x !== c) : [...prev.cuisines, c];
      return { ...prev, cuisines: next };
    });
  };

  const addCustomCuisine = (rawValue: string) => {
    const trimmed = rawValue.trim();
    if (!trimmed) return;
    clearFieldError('cuisines');
    setDraft((prev) => {
      const existing = prev.customCuisines ?? [];
      if (existing.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
        return prev;
      }
      return { ...prev, customCuisines: [...existing, trimmed] };
    });
    setCustomCuisineInput('');
  };

  const removeCustomCuisine = (item: string) => {
    setDraft((prev) => ({
      ...prev,
      customCuisines: (prev.customCuisines ?? []).filter((x) => x !== item),
    }));
  };

  const toggleMealSlot = (slot: MealSlot) => {
    clearFieldError('mealCoverage');
    setDraft((prev) => {
      const exists = prev.mealCoverage.includes(slot);
      const next = exists ? prev.mealCoverage.filter((x) => x !== slot) : [...prev.mealCoverage, slot];
      return { ...prev, mealCoverage: next };
    });
  };

  const toggleRestriction = (r: string) => {
    setDraft((prev) => {
      const exists = prev.dietaryRestrictions.includes(r);
      const next = exists
        ? prev.dietaryRestrictions.filter((x) => x !== r)
        : [...prev.dietaryRestrictions, r];
      return { ...prev, dietaryRestrictions: next };
    });
  };

  const addTag = (
    field: 'allergiesExcluded' | 'dislikes' | 'dietaryRestrictions',
    rawValue: string,
    clearInput: () => void,
  ) => {
    const trimmed = rawValue.trim();
    if (!trimmed) return;
    setDraft((prev) => {
      if (prev[field].some((x) => x.toLowerCase() === trimmed.toLowerCase())) {
        return prev;
      }
      return { ...prev, [field]: [...prev[field], trimmed] };
    });
    clearInput();
  };

  const removeTag = (
    field: 'allergiesExcluded' | 'dislikes' | 'dietaryRestrictions',
    item: string,
  ) => {
    setDraft((prev) => ({
      ...prev,
      [field]: prev[field].filter((x) => x !== item),
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const errors: Partial<Record<ValidationField, string>> = {};

    const parsedPeople = Number(peopleInput);
    if (peopleInput.trim() === '' || !Number.isFinite(parsedPeople) || parsedPeople < 1) {
      errors.peopleCount = 'Enter at least 1 person.';
    }

    const parsedDays = Number(daysInput);
    if (
      daysInput.trim() === '' ||
      !Number.isFinite(parsedDays) ||
      parsedDays < 1 ||
      parsedDays > 7
    ) {
      errors.plannedDays = 'Choose between 1 and 7 planned days.';
    }

    const parsedBudget = budgetInput.trim() === '' ? null : Number(budgetInput);
    if (parsedBudget !== null && (!Number.isFinite(parsedBudget) || parsedBudget < 0)) {
      errors.weeklyBudget = 'Weekly budget must be 0 or higher, or left blank.';
    }

    const parsedMaxMinutes = Number(maxMinutesInput);
    if (
      maxMinutesInput.trim() === '' ||
      !Number.isFinite(parsedMaxMinutes) ||
      parsedMaxMinutes < 10
    ) {
      errors.maxCookingMinutes = 'Max cooking time must be at least 10 minutes.';
    }

    if (draft.mealCoverage.length === 0) {
      errors.mealCoverage = 'Select at least one meal slot (e.g., Lunch or Dinner).';
    }

    if (draft.cuisines.length === 0 && (draft.customCuisines ?? []).length === 0) {
      errors.cuisines = 'Select or add at least one cuisine preference.';
    }

    const errorList = Object.values(errors).filter(Boolean);
    if (errorList.length > 0) {
      setFieldErrors(errors);
      setErrorMsg(errorList[0] ?? 'Please fix the highlighted preferences before continuing.');
      if (typeof document !== 'undefined') {
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
      }
      if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
        try {
          window.scrollTo({ top: 0, behavior: 'auto' });
        } catch {
          // ignore unsupported environments
        }
      }
      return;
    }

    setFieldErrors({});
    const savedPrefs: UserPreferences = {
      ...draft,
      peopleCount: Math.round(parsedPeople),
      plannedDays: Math.round(parsedDays),
      weeklyBudget: parsedBudget,
      maxCookingMinutes: Math.round(parsedMaxMinutes),
      saved: true,
      updatedAt: new Date().toISOString(),
    };

    onSavePreferences(savedPrefs);
  };

  const parseOptionalPositiveOrNull = (val: string): number | null => {
    if (val.trim() === '') return null;
    const num = Number(val);
    if (!Number.isFinite(num) || num < 0) return null;
    return num;
  };

  return (
    <div className="max-w-4xl space-y-6">
      {/* Step Header & Back Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E2DBD0] pb-5">
        <div>
          <p className="text-xs font-semibold text-[#C86432]">Step 1 of 4 · Preferences</p>
          <h2 className="font-display text-2xl font-semibold text-[#1A2820] mt-0.5">
            Household &amp; Meal Preferences
          </h2>
          <p className="mt-1 text-sm text-[#55645A] max-w-2xl">
            Set your household size, cuisines, budget, and food boundaries. No personal profile,
            date of birth, weight, address, or medical history is ever requested.
          </p>
        </div>
        <button
          type="button"
          onClick={onBackToHome}
          className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-xl border border-[#E2DBD0] bg-white px-3.5 py-2 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2] whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Home
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-[#C86432] bg-[#F9EDE6] px-4 py-3 text-sm font-medium text-[#7D3512]"
        >
          Please check the highlighted fields: {errorMsg}
        </div>
      )}

      <form noValidate onSubmit={handleSubmit} className="space-y-8">
        {/* Section 1: Household, Budget & Schedule */}
        <section className="rounded-2xl border border-[#E2DBD0] bg-white p-5 sm:p-6 space-y-5">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#1A2820]">
              Household, Budget &amp; Schedule
            </h3>
            <p className="text-xs text-[#55645A] mt-0.5">
              Used to scale sample servings and format illustrative grocery estimates.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <label className="block">
              <span className="block text-xs font-medium text-[#1A2820] mb-1.5">
                Number of people
              </span>
              <input
                type="number"
                min={1}
                max={12}
                value={peopleInput}
                aria-invalid={Boolean(fieldErrors.peopleCount)}
                onChange={(e) => {
                  setPeopleInput(e.target.value);
                  clearFieldError('peopleCount');
                }}
                className={`w-full rounded-lg border px-3 py-2 text-sm tabular-nums focus:outline-none ${
                  fieldErrors.peopleCount
                    ? 'border-[#C86432] bg-[#F9EDE6] ring-1 ring-[#C86432]/30'
                    : 'border-[#E2DBD0] bg-[#FAF7F2] focus:border-[#1E4431]'
                }`}
              />
              {fieldErrors.peopleCount && (
                <span className="mt-1 block text-[11px] font-medium text-[#7D3512]">
                  {fieldErrors.peopleCount}
                </span>
              )}
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-[#1A2820] mb-1.5">
                Planned days (1–7)
              </span>
              <input
                type="number"
                min={1}
                max={7}
                value={daysInput}
                aria-invalid={Boolean(fieldErrors.plannedDays)}
                onChange={(e) => {
                  setDaysInput(e.target.value);
                  clearFieldError('plannedDays');
                }}
                className={`w-full rounded-lg border px-3 py-2 text-sm tabular-nums focus:outline-none ${
                  fieldErrors.plannedDays
                    ? 'border-[#C86432] bg-[#F9EDE6] ring-1 ring-[#C86432]/30'
                    : 'border-[#E2DBD0] bg-[#FAF7F2] focus:border-[#1E4431]'
                }`}
              />
              {fieldErrors.plannedDays && (
                <span className="mt-1 block text-[11px] font-medium text-[#7D3512]">
                  {fieldErrors.plannedDays}
                </span>
              )}
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-[#1A2820] mb-1.5">Currency</span>
              <select
                value={draft.currency}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, currency: e.target.value as CurrencyCode }))
                }
                className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-sm focus:border-[#1E4431] focus:outline-none"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {CURRENCY_META[c].label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-[#1A2820] mb-1.5">
                Weekly grocery budget
              </span>
              <input
                type="number"
                min={0}
                step="any"
                placeholder="Optional"
                value={budgetInput}
                aria-invalid={Boolean(fieldErrors.weeklyBudget)}
                onChange={(e) => {
                  setBudgetInput(e.target.value);
                  clearFieldError('weeklyBudget');
                }}
                className={`w-full rounded-lg border px-3 py-2 text-sm tabular-nums focus:outline-none ${
                  fieldErrors.weeklyBudget
                    ? 'border-[#C86432] bg-[#F9EDE6] ring-1 ring-[#C86432]/30'
                    : 'border-[#E2DBD0] bg-[#FAF7F2] focus:border-[#1E4431]'
                }`}
              />
              {fieldErrors.weeklyBudget && (
                <span className="mt-1 block text-[11px] font-medium text-[#7D3512]">
                  {fieldErrors.weeklyBudget}
                </span>
              )}
            </label>
          </div>

          <div
            className={
              fieldErrors.mealCoverage
                ? 'rounded-xl border border-[#C86432] bg-[#F9EDE6]/50 p-3'
                : ''
            }
          >
            <span className="block text-xs font-medium text-[#1A2820] mb-2">Meal coverage</span>
            <div className="flex flex-wrap gap-2">
              {MEAL_SLOTS.map((slot) => {
                const active = draft.mealCoverage.includes(slot);
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => toggleMealSlot(slot)}
                    aria-pressed={active}
                    className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'border-[#1E4431] bg-[#1E4431] text-[#FAF7F2]'
                        : 'border-[#E2DBD0] bg-[#FAF7F2] text-[#1A2820] hover:border-[#1E4431]/50'
                    }`}
                  >
                    {slot}
                  </button>
                );
              })}
            </div>
            {fieldErrors.mealCoverage && (
              <p className="mt-2 text-[11px] font-medium text-[#7D3512]">
                {fieldErrors.mealCoverage}
              </p>
            )}
          </div>
        </section>

        {/* Section 2: Cuisines, Cooking Style & Spice */}
        <section className="rounded-2xl border border-[#E2DBD0] bg-white p-5 sm:p-6 space-y-5">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#1A2820]">
              Cuisines &amp; Cooking Style
            </h3>
            <p className="text-xs text-[#55645A] mt-0.5">
              Choose preferred food traditions, spice comfort, and weeknight prep limits.
            </p>
          </div>

          <div
            className={
              fieldErrors.cuisines ? 'rounded-xl border border-[#C86432] bg-[#F9EDE6]/50 p-3' : ''
            }
          >
            <span className="block text-xs font-medium text-[#1A2820] mb-2">
              Cuisine preferences
            </span>
            <div className="flex flex-wrap gap-2">
              {CUISINE_OPTIONS.map((c) => {
                const active = draft.cuisines.includes(c);
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => toggleCuisine(c)}
                    aria-pressed={active}
                    className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'border-[#1E4431] bg-[#1E4431] text-[#FAF7F2]'
                        : 'border-[#E2DBD0] bg-[#FAF7F2] text-[#1A2820] hover:border-[#1E4431]/50'
                    }`}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex gap-2 max-w-md">
              <input
                type="text"
                value={customCuisineInput}
                onChange={(e) => setCustomCuisineInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomCuisine(customCuisineInput);
                  }
                }}
                placeholder="Add custom cuisine (e.g., Thai, Ethiopian, Turkish)"
                aria-label="Custom cuisine input"
                className="flex-1 rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-sm focus:border-[#1E4431] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => addCustomCuisine(customCuisineInput)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E2DBD0] bg-[#F3EDE2] px-3 py-2 text-xs font-medium text-[#1A2820] hover:bg-[#E7DFD1] whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Add cuisine
              </button>
            </div>
            {(draft.customCuisines ?? []).length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {(draft.customCuisines ?? []).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => removeCustomCuisine(item)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E4431]/35 bg-[#EAF2EC] px-2.5 py-1 text-xs font-medium text-[#143022] hover:border-[#C86432]"
                  >
                    <span>{item}</span>
                    <X className="h-3 w-3" />
                  </button>
                ))}
              </div>
            )}
            {fieldErrors.cuisines && (
              <p className="mt-2 text-[11px] font-medium text-[#7D3512]">
                {fieldErrors.cuisines}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="block">
              <span className="block text-xs font-medium text-[#1A2820] mb-1.5">
                Dietary goal
              </span>
              <select
                value={draft.dietaryGoal}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, dietaryGoal: e.target.value as DietaryGoal }))
                }
                className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-sm focus:border-[#1E4431] focus:outline-none"
              >
                {DIETARY_GOALS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-[#1A2820] mb-1.5">
                Spice level
              </span>
              <select
                value={draft.spiceLevel}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, spiceLevel: e.target.value as SpiceLevel }))
                }
                className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-sm focus:border-[#1E4431] focus:outline-none"
              >
                {SPICE_LEVELS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-[#1A2820] mb-1.5">
                Max cooking time (minutes)
              </span>
              <input
                type="number"
                min={10}
                max={180}
                step={5}
                value={maxMinutesInput}
                aria-invalid={Boolean(fieldErrors.maxCookingMinutes)}
                onChange={(e) => {
                  setMaxMinutesInput(e.target.value);
                  clearFieldError('maxCookingMinutes');
                }}
                className={`w-full rounded-lg border px-3 py-2 text-sm tabular-nums focus:outline-none ${
                  fieldErrors.maxCookingMinutes
                    ? 'border-[#C86432] bg-[#F9EDE6] ring-1 ring-[#C86432]/30'
                    : 'border-[#E2DBD0] bg-[#FAF7F2] focus:border-[#1E4431]'
                }`}
              />
              {fieldErrors.maxCookingMinutes && (
                <span className="mt-1 block text-[11px] font-medium text-[#7D3512]">
                  {fieldErrors.maxCookingMinutes}
                </span>
              )}
            </label>
          </div>
        </section>

        {/* Section 3: Dietary Restrictions, Allergies & Dislikes */}
        <section className="rounded-2xl border border-[#E2DBD0] bg-white p-5 sm:p-6 space-y-5">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#1A2820]">
              Dietary Restrictions, Allergies &amp; Dislikes
            </h3>
            <p className="text-xs text-[#55645A] mt-0.5">
              Recipes matching allergies or excluded items are filtered out when loading a sample week.
            </p>
          </div>

          <div>
            <span className="block text-xs font-medium text-[#1A2820] mb-2">
              Dietary restrictions
            </span>
            <div className="flex flex-wrap gap-2 mb-3">
              {COMMON_RESTRICTIONS.map((r) => {
                const active = draft.dietaryRestrictions.includes(r);
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => toggleRestriction(r)}
                    aria-pressed={active}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'border-[#1E4431] bg-[#1E4431] text-[#FAF7F2]'
                        : 'border-[#E2DBD0] bg-[#FAF7F2] text-[#1A2820] hover:border-[#1E4431]/50'
                    }`}
                  >
                    {r}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2 max-w-md">
              <input
                type="text"
                value={customRestrictionInput}
                onChange={(e) => setCustomRestrictionInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addTag('dietaryRestrictions', customRestrictionInput, () =>
                      setCustomRestrictionInput(''),
                    );
                  }
                }}
                placeholder="Add custom restriction (e.g., No beef)"
                className="flex-1 rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-sm focus:border-[#1E4431] focus:outline-none"
              />
              <button
                type="button"
                onClick={() =>
                  addTag('dietaryRestrictions', customRestrictionInput, () =>
                    setCustomRestrictionInput(''),
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg border border-[#E2DBD0] bg-[#F3EDE2] px-3 py-2 text-xs font-medium text-[#1A2820] hover:bg-[#E7DFD1] whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
            {draft.dietaryRestrictions.filter((r) => !COMMON_RESTRICTIONS.includes(r)).length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {draft.dietaryRestrictions
                  .filter((r) => !COMMON_RESTRICTIONS.includes(r))
                  .map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => removeTag('dietaryRestrictions', r)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-2.5 py-1 text-xs text-[#1A2820] hover:border-[#C86432]"
                    >
                      <span>{r}</span>
                      <X className="h-3 w-3 text-[#55645A]" />
                    </button>
                  ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-[#E2DBD0]">
            <div>
              <span className="block text-xs font-medium text-[#1A2820] mb-1.5">
                Allergies / excluded ingredients
              </span>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={allergyInput}
                  onChange={(e) => setAllergyInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addTag('allergiesExcluded', allergyInput, () => setAllergyInput(''));
                    }
                  }}
                  placeholder="e.g., Peanuts, Shellfish"
                  className="flex-1 rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-sm focus:border-[#1E4431] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    addTag('allergiesExcluded', allergyInput, () => setAllergyInput(''))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2DBD0] bg-[#F3EDE2] px-3 py-2 text-xs font-medium text-[#1A2820] hover:bg-[#E7DFD1] whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>
              {draft.allergiesExcluded.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {draft.allergiesExcluded.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => removeTag('allergiesExcluded', item)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#C86432]/40 bg-[#F9EDE6] px-2.5 py-1 text-xs text-[#7D3512] hover:bg-[#F3DFD2]"
                    >
                      <span>{item}</span>
                      <X className="h-3 w-3" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <span className="block text-xs font-medium text-[#1A2820] mb-1.5">Dislikes</span>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={dislikeInput}
                  onChange={(e) => setDislikeInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addTag('dislikes', dislikeInput, () => setDislikeInput(''));
                    }
                  }}
                  placeholder="e.g., Broccoli, Mushrooms"
                  className="flex-1 rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-sm focus:border-[#1E4431] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => addTag('dislikes', dislikeInput, () => setDislikeInput(''))}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2DBD0] bg-[#F3EDE2] px-3 py-2 text-xs font-medium text-[#1A2820] hover:bg-[#E7DFD1] whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>
              {draft.dislikes.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {draft.dislikes.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => removeTag('dislikes', item)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-2.5 py-1 text-xs text-[#1A2820] hover:border-[#C86432]"
                    >
                      <span>{item}</span>
                      <X className="h-3 w-3 text-[#55645A]" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Section 4: Optional User-Entered Nutrition Targets */}
        <section className="rounded-2xl border border-[#E2DBD0] bg-white p-5 sm:p-6 space-y-4">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#1A2820]">
              Optional Daily Nutrition Targets
            </h3>
            <p className="text-xs text-[#55645A] mt-0.5">
              Leave blank unless you want to enter your own numbers. Haul-E does not infer calorie
              or macro targets from your dietary goal label.
            </p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <label className="block">
              <span className="block text-xs font-medium text-[#1A2820] mb-1.5">
                Calories / day (optional)
              </span>
              <input
                type="number"
                min={0}
                placeholder="Not set"
                value={draft.nutritionTargets.caloriesPerDay ?? ''}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    nutritionTargets: {
                      ...p.nutritionTargets,
                      caloriesPerDay: parseOptionalPositiveOrNull(e.target.value),
                    },
                  }))
                }
                className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-sm tabular-nums focus:border-[#1E4431] focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-[#1A2820] mb-1.5">
                Protein g / day (optional)
              </span>
              <input
                type="number"
                min={0}
                placeholder="Not set"
                value={draft.nutritionTargets.proteinGPerDay ?? ''}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    nutritionTargets: {
                      ...p.nutritionTargets,
                      proteinGPerDay: parseOptionalPositiveOrNull(e.target.value),
                    },
                  }))
                }
                className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-sm tabular-nums focus:border-[#1E4431] focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-[#1A2820] mb-1.5">
                Carbs g / day (optional)
              </span>
              <input
                type="number"
                min={0}
                placeholder="Not set"
                value={draft.nutritionTargets.carbsGPerDay ?? ''}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    nutritionTargets: {
                      ...p.nutritionTargets,
                      carbsGPerDay: parseOptionalPositiveOrNull(e.target.value),
                    },
                  }))
                }
                className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-sm tabular-nums focus:border-[#1E4431] focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-[#1A2820] mb-1.5">
                Fat g / day (optional)
              </span>
              <input
                type="number"
                min={0}
                placeholder="Not set"
                value={draft.nutritionTargets.fatGPerDay ?? ''}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    nutritionTargets: {
                      ...p.nutritionTargets,
                      fatGPerDay: parseOptionalPositiveOrNull(e.target.value),
                    },
                  }))
                }
                className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-sm tabular-nums focus:border-[#1E4431] focus:outline-none"
              />
            </label>
          </div>
        </section>

        {/* Save & Back Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E2DBD0] pt-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToHome}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2DBD0] bg-white px-4 py-2.5 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2] whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Home
            </button>
            <p className="text-xs text-[#55645A]">
              {preferences.saved && preferences.updatedAt
                ? `Last saved ${new Date(preferences.updatedAt).toLocaleString()}`
                : 'Preferences have not been saved yet.'}
            </p>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-[#1E4431] px-6 py-2.5 text-sm font-semibold text-[#FAF7F2] hover:bg-[#143022] transition-colors whitespace-nowrap shrink-0"
          >
            Save &amp; Continue
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </form>
    </div>
  );
};
