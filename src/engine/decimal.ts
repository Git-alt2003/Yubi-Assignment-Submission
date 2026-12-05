import DecimalBase from 'decimal.js';

/**
 * Isolated 50-digit Decimal arithmetic context using Banker's Rounding (ROUND_HALF_EVEN)
 * to eliminate IEEE-754 binary floating-point drift across fractional exponentials,
 * day-count fractions, and yield-recovery iterations.
 */
export const Dec = DecimalBase.clone({
  precision: 50,
  rounding: DecimalBase.ROUND_HALF_EVEN,
  toExpNeg: -30,
  toExpPos: 30,
});

export type DecValue = InstanceType<typeof Dec>;

export const ZERO = new Dec(0);
export const ONE = new Dec(1);
export const TWO = new Dec(2);
export const HUNDRED = new Dec(100);
export const TEN_THOUSAND = new Dec(10000);

export function d(val: DecimalBase.Value): DecValue {
  return new Dec(val);
}

export function toFixedNumber(val: DecValue, decimals = 6): number {
  return Number(val.toDecimalPlaces(decimals, Dec.ROUND_HALF_EVEN).toString());
}

export function formatDec(val: DecValue, decimals = 4): string {
  return val.toDecimalPlaces(decimals, Dec.ROUND_HALF_EVEN).toFixed(decimals);
}
