import type { CanonicalUnit, SupportedInputUnit } from './types.ts';

export interface UnitConversionResult {
  ok: true;
  canonicalQty: number;
  canonicalUnit: CanonicalUnit;
}

export interface UnitConversionError {
  ok: false;
  error: string;
}

const SUPPORTED_MASS_UNITS = new Set(['g', 'kg']);
const SUPPORTED_VOLUME_UNITS = new Set(['ml', 'l']);
const SUPPORTED_COUNT_UNITS = new Set(['count']);

export function roundQuantity(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function isValidNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function isValidPositiveNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export function getCompatibleUnits(canonicalUnit: CanonicalUnit): SupportedInputUnit[] {
  switch (canonicalUnit) {
    case 'g':
      return ['g', 'kg'];
    case 'ml':
      return ['ml', 'l'];
    case 'count':
      return ['count'];
  }
}

export function isUnitCompatible(fromUnit: string, canonicalUnit: CanonicalUnit): boolean {
  const normalized = fromUnit.trim().toLowerCase();
  if (canonicalUnit === 'g') {
    return SUPPORTED_MASS_UNITS.has(normalized);
  }
  if (canonicalUnit === 'ml') {
    return SUPPORTED_VOLUME_UNITS.has(normalized);
  }
  if (canonicalUnit === 'count') {
    return SUPPORTED_COUNT_UNITS.has(normalized);
  }
  return false;
}

export function convertToCanonical(
  quantity: number,
  fromUnit: string,
  canonicalUnit: CanonicalUnit,
): UnitConversionResult | UnitConversionError {
  if (!isValidNonNegativeNumber(quantity)) {
    return {
      ok: false,
      error: 'Quantity must be a finite non-negative number.',
    };
  }

  const normalized = fromUnit.trim().toLowerCase();
  const allowed = getCompatibleUnits(canonicalUnit).join(', ');

  if (!isUnitCompatible(normalized, canonicalUnit)) {
    return {
      ok: false,
      error: `Unit "${fromUnit}" cannot be converted to "${canonicalUnit}" without an ingredient-specific conversion. Please enter a quantity in a supported unit (${allowed}).`,
    };
  }

  let canonicalQty = quantity;
  if (normalized === 'kg' && canonicalUnit === 'g') {
    canonicalQty = quantity * 1000;
  } else if (normalized === 'l' && canonicalUnit === 'ml') {
    canonicalQty = quantity * 1000;
  }

  return {
    ok: true,
    canonicalQty: roundQuantity(canonicalQty),
    canonicalUnit,
  };
}

export function formatQuantity(qty: number, unit: CanonicalUnit | SupportedInputUnit): string {
  const rounded = roundQuantity(qty);
  const formatted = Number.isInteger(rounded)
    ? rounded.toLocaleString('en-US')
    : rounded.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return `${formatted} ${unit}`;
}
