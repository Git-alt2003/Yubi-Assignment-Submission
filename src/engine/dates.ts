import { Dec, DecValue, ONE, ZERO, d } from './decimal';
import { BusinessDayConvention, DayCountConvention, Frequency } from './types';

const MS_PER_DAY = 86_400_000;

export interface YMD {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
}

/**
 * Parse strict YYYY-MM-DD date into UTC components without local timezone drift.
 */
export function parseISODate(iso: string): YMD {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) {
    throw new Error(`Invalid ISO date format "${iso}". Expected YYYY-MM-DD.`);
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const utc = Date.UTC(year, month - 1, day);
  const dt = new Date(utc);
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() + 1 !== month ||
    dt.getUTCDate() !== day
  ) {
    throw new Error(`Non-existent calendar date "${iso}".`);
  }
  return { year, month, day };
}

export function formatISODate(ymd: YMD): string {
  const y = String(ymd.year).padStart(4, '0');
  const m = String(ymd.month).padStart(2, '0');
  const day = String(ymd.day).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function toEpochDays(iso: string): number {
  const { year, month, day } = parseISODate(iso);
  return Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

export function fromEpochDays(epochDays: number): string {
  const dt = new Date(epochDays * MS_PER_DAY);
  return formatISODate({
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
    day: dt.getUTCDate(),
  });
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  if ([4, 6, 9, 11].includes(month)) return 30;
  return 31;
}

export function isEndOfMonth(iso: string): boolean {
  const { year, month, day } = parseISODate(iso);
  return day === daysInMonth(year, month);
}

export function addMonths(iso: string, monthsDelta: number, preserveEom = true): string {
  const { year, month, day } = parseISODate(iso);
  const wasEom = day === daysInMonth(year, month);

  const totalMonths = year * 12 + (month - 1) + monthsDelta;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12 + 1;
  const maxDay = daysInMonth(targetYear, targetMonth);

  const targetDay = preserveEom && wasEom ? maxDay : Math.min(day, maxDay);
  return formatISODate({ year: targetYear, month: targetMonth, day: targetDay });
}

export function addDays(iso: string, days: number): string {
  return fromEpochDays(toEpochDays(iso) + days);
}

export function actualDaysBetween(startIso: string, endIso: string): number {
  return toEpochDays(endIso) - toEpochDays(startIso);
}

export function compareDates(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function isWeekend(iso: string): boolean {
  const { year, month, day } = parseISODate(iso);
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return dow === 0 || dow === 6;
}

export function isBusinessDay(iso: string, holidaySet: ReadonlySet<string>): boolean {
  return !isWeekend(iso) && !holidaySet.has(iso);
}

export function adjustBusinessDay(
  iso: string,
  convention: BusinessDayConvention,
  holidays: readonly string[] | ReadonlySet<string>
): string {
  if (convention === 'UNADJUSTED') return iso;

  const holidaySet = holidays instanceof Set ? holidays : new Set(holidays);
  if (isBusinessDay(iso, holidaySet)) return iso;

  const original = parseISODate(iso);
  let cursor = iso;

  if (convention === 'FOLLOWING' || convention === 'MODIFIED_FOLLOWING') {
    while (!isBusinessDay(cursor, holidaySet)) {
      cursor = addDays(cursor, 1);
    }
    if (convention === 'MODIFIED_FOLLOWING') {
      const moved = parseISODate(cursor);
      if (moved.month !== original.month) {
        cursor = iso;
        while (!isBusinessDay(cursor, holidaySet)) {
          cursor = addDays(cursor, -1);
        }
      }
    }
    return cursor;
  }

  // PRECEDING
  while (!isBusinessDay(cursor, holidaySet)) {
    cursor = addDays(cursor, -1);
  }
  return cursor;
}

/**
 * Computes exact 50-digit Decimal year fraction between two ISO dates.
 */
export function dayCountFraction(
  startIso: string,
  endIso: string,
  convention: DayCountConvention,
  frequency: Frequency,
  refStartIso?: string,
  refEndIso?: string
): DecValue {
  if (startIso === endIso) return ZERO;
  if (compareDates(endIso, startIso) < 0) {
    throw new Error(`End date ${endIso} precedes start date ${startIso}.`);
  }

  const s = parseISODate(startIso);
  const e = parseISODate(endIso);
  const actDays = actualDaysBetween(startIso, endIso);

  switch (convention) {
    case 'ACT/365F': {
      return d(actDays).div(365);
    }
    case 'ACT/360': {
      return d(actDays).div(360);
    }
    case '30/360_US': {
      let d1 = s.day;
      let d2 = e.day;
      const isFebEndStart = s.month === 2 && s.day === daysInMonth(s.year, 2);
      const isFebEndEnd = e.month === 2 && e.day === daysInMonth(e.year, 2);

      if (isFebEndStart && isFebEndEnd) d2 = 30;
      if (isFebEndStart) d1 = 30;
      if (d2 === 31 && (d1 === 30 || d1 === 31)) d2 = 30;
      if (d1 === 31) d1 = 30;

      const numerator = 360 * (e.year - s.year) + 30 * (e.month - s.month) + (d2 - d1);
      return d(numerator).div(360);
    }
    case '30E/360': {
      const d1 = s.day === 31 ? 30 : s.day;
      const d2 = e.day === 31 ? 30 : e.day;
      const numerator = 360 * (e.year - s.year) + 30 * (e.month - s.month) + (d2 - d1);
      return d(numerator).div(360);
    }
    case 'ACT/ACT_ICMA': {
      const rStart = refStartIso ?? startIso;
      const rEnd = refEndIso ?? endIso;
      const refDays = actualDaysBetween(rStart, rEnd);
      if (refDays <= 0) {
        return d(actDays).div(365);
      }

      // If start..end fits inside a single reference period, exact ICMA formula:
      // actDays / (freq * refDays)
      if (
        compareDates(startIso, rStart) >= 0 &&
        compareDates(endIso, rEnd) <= 0
      ) {
        return d(actDays).div(d(frequency).mul(refDays));
      }

      // Long stub or multi-period span: step across notional ICMA reference periods
      const monthsPerPeriod = 12 / frequency;
      let total = ZERO;
      let cursor = rStart;
      // Walk backward if startIso < rStart
      while (compareDates(cursor, startIso) > 0) {
        const prev = addMonths(cursor, -monthsPerPeriod, true);
        const segStart = compareDates(startIso, prev) > 0 ? startIso : prev;
        const segEnd = compareDates(endIso, cursor) < 0 ? endIso : cursor;
        if (compareDates(segEnd, segStart) > 0) {
          const pDays = actualDaysBetween(prev, cursor);
          const sDays = actualDaysBetween(segStart, segEnd);
          total = total.plus(d(sDays).div(d(frequency).mul(pDays)));
        }
        cursor = prev;
      }
      // Walk forward from rStart to endIso
      cursor = rStart;
      while (compareDates(cursor, endIso) < 0) {
        const next = addMonths(cursor, monthsPerPeriod, true);
        const segStart = compareDates(startIso, cursor) > 0 ? startIso : cursor;
        const segEnd = compareDates(endIso, next) < 0 ? endIso : next;
        if (compareDates(segEnd, segStart) > 0) {
          const pDays = actualDaysBetween(cursor, next);
          const sDays = actualDaysBetween(segStart, segEnd);
          total = total.plus(d(sDays).div(d(frequency).mul(pDays)));
        }
        cursor = next;
      }
      return total.isZero() ? ONE.div(frequency) : total;
    }
  }
}
