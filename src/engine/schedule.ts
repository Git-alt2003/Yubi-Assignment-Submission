import { DecValue, ONE, ZERO, d, toFixedNumber } from './decimal';
import {
  actualDaysBetween,
  addMonths,
  adjustBusinessDay,
  compareDates,
  dayCountFraction,
  parseISODate,
} from './dates';
import { BondTermSheet } from './types';

export interface PreparedPeriod {
  periodIndex: number;
  accrualStart: string;
  accrualEnd: string;
  unadjustedPaymentDate: string;
  paymentDate: string;
  refStart: string;
  refEnd: string;
  isStub: boolean;
  openingPrincipal: DecValue;
  couponRate: DecValue;
  accrualFraction: DecValue;
  couponAmount: DecValue;
  principalRepayment: DecValue;
  totalCashFlow: DecValue;
}

export interface PreparedSchedule {
  periods: PreparedPeriod[];
  settledCount: number;
  activePeriods: PreparedPeriod[];
  currentPeriod: PreparedPeriod | null;
  accruedFraction: DecValue;
  accruedInterest: DecValue;
  remainingPrincipal: DecValue;
}

const MAX_CACHE_ENTRIES = 512;
const scheduleCache = new Map<string, PreparedPeriod[]>();

export function clearScheduleCache(): void {
  scheduleCache.clear();
}

export function validateTermSheet(bond: BondTermSheet): void {
  if (!bond.id || !bond.name) {
    throw new Error('Bond id and name are required.');
  }
  if (!Number.isFinite(bond.faceValue) || bond.faceValue <= 0) {
    throw new Error(`Face value must be positive (got ${bond.faceValue}).`);
  }
  if (!Number.isFinite(bond.couponRate) || bond.couponRate < 0 || bond.couponRate > 1) {
    throw new Error(`Coupon rate must be in [0, 1] decimal format (got ${bond.couponRate}).`);
  }
  if (![1, 2, 4, 12].includes(bond.frequency)) {
    throw new Error(`Unsupported frequency ${bond.frequency}. Must be 1, 2, 4, or 12.`);
  }

  parseISODate(bond.issueDate);
  if (bond.datedDate) parseISODate(bond.datedDate);
  if (bond.firstCouponDate) parseISODate(bond.firstCouponDate);
  parseISODate(bond.maturityDate);
  parseISODate(bond.settlementDate);

  const dated = bond.datedDate ?? bond.issueDate;
  if (compareDates(bond.maturityDate, dated) <= 0) {
    throw new Error(`Maturity date (${bond.maturityDate}) must be after dated/issue date (${dated}).`);
  }
  if (compareDates(bond.settlementDate, dated) < 0) {
    throw new Error(`Settlement date (${bond.settlementDate}) cannot precede dated date (${dated}).`);
  }
  if (compareDates(bond.settlementDate, bond.maturityDate) >= 0) {
    throw new Error(
      `Settlement date (${bond.settlementDate}) must precede maturity date (${bond.maturityDate}).`
    );
  }
  if (bond.firstCouponDate) {
    if (
      compareDates(bond.firstCouponDate, dated) <= 0 ||
      compareDates(bond.firstCouponDate, bond.maturityDate) > 0
    ) {
      throw new Error(
        `First coupon date (${bond.firstCouponDate}) must lie in (${dated}, ${bond.maturityDate}].`
      );
    }
  }
  if (bond.redemptionValue !== undefined && (!Number.isFinite(bond.redemptionValue) || bond.redemptionValue < 0)) {
    throw new Error(`Redemption value cannot be negative.`);
  }
}

function getEffectiveCouponRate(baseRate: number, periodStart: string, bond: BondTermSheet): DecValue {
  let active = baseRate;
  if (bond.stepCoupons && bond.stepCoupons.length > 0) {
    const sorted = [...bond.stepCoupons].sort((a, b) => compareDates(a.effectiveDate, b.effectiveDate));
    for (const step of sorted) {
      parseISODate(step.effectiveDate);
      if (compareDates(step.effectiveDate, periodStart) <= 0) {
        active = step.annualRate;
      }
    }
  }
  return d(active);
}

function getCanonicalScheduleKey(bond: BondTermSheet): string {
  return JSON.stringify({
    faceValue: bond.faceValue,
    couponRate: bond.couponRate,
    frequency: bond.frequency,
    dayCount: bond.dayCount,
    businessDayConvention: bond.businessDayConvention,
    issueDate: bond.issueDate,
    datedDate: bond.datedDate ?? bond.issueDate,
    firstCouponDate: bond.firstCouponDate ?? null,
    maturityDate: bond.maturityDate,
    eomRule: bond.eomRule,
    holidays: [...bond.holidays].sort(),
    stepCoupons: bond.stepCoupons ?? [],
    amortizationSchedule: bond.amortizationSchedule ?? [],
    redemptionValue: bond.redemptionValue ?? null,
  });
}

export function buildRawSchedule(bond: BondTermSheet): PreparedPeriod[] {
  validateTermSheet(bond);

  const cacheKey = getCanonicalScheduleKey(bond);
  const cached = scheduleCache.get(cacheKey);
  if (cached) {
    // Refresh LRU order
    scheduleCache.delete(cacheKey);
    scheduleCache.set(cacheKey, cached);
    return cached;
  }

  const datedDate = bond.datedDate ?? bond.issueDate;
  const monthsPerPeriod = 12 / bond.frequency;
  const holidaySet = new Set(bond.holidays);

  interface RawSlot {
    start: string;
    end: string;
    refStart: string;
    refEnd: string;
    isStub: boolean;
  }

  const slots: RawSlot[] = [];
  const anchorEnd = bond.maturityDate;
  const stopBoundary = bond.firstCouponDate ?? datedDate;

  let cursorEnd = anchorEnd;
  let safetyCounter = 0;

  while (compareDates(cursorEnd, stopBoundary) > 0) {
    safetyCounter += 1;
    if (safetyCounter > 2400) {
      throw new Error('Schedule exceeded 2400 periods; check dates and frequency.');
    }
    const candidateStart = addMonths(cursorEnd, -monthsPerPeriod, bond.eomRule);

    if (bond.firstCouponDate) {
      if (compareDates(candidateStart, bond.firstCouponDate) < 0) {
        slots.push({
          start: bond.firstCouponDate,
          end: cursorEnd,
          refStart: candidateStart,
          refEnd: cursorEnd,
          isStub: true,
        });
        break;
      }
      slots.push({
        start: candidateStart,
        end: cursorEnd,
        refStart: candidateStart,
        refEnd: cursorEnd,
        isStub: false,
      });
      cursorEnd = candidateStart;
    } else {
      if (compareDates(candidateStart, datedDate) < 0) {
        slots.push({
          start: datedDate,
          end: cursorEnd,
          refStart: candidateStart,
          refEnd: cursorEnd,
          isStub: true,
        });
        break;
      }
      slots.push({
        start: candidateStart,
        end: cursorEnd,
        refStart: candidateStart,
        refEnd: cursorEnd,
        isStub: false,
      });
      cursorEnd = candidateStart;
    }
  }

  if (bond.firstCouponDate && compareDates(bond.firstCouponDate, datedDate) > 0) {
    const refStart = addMonths(bond.firstCouponDate, -monthsPerPeriod, bond.eomRule);
    const isExactRegular = refStart === datedDate;
    slots.push({
      start: datedDate,
      end: bond.firstCouponDate,
      refStart,
      refEnd: bond.firstCouponDate,
      isStub: !isExactRegular,
    });
  }

  slots.reverse();

  const amortMap = new Map<string, DecValue>();
  if (bond.amortizationSchedule) {
    for (const step of bond.amortizationSchedule) {
      parseISODate(step.paymentDate);
      if (step.principalRepaid < 0) {
        throw new Error(`Amortization step on ${step.paymentDate} cannot be negative.`);
      }
      const prev = amortMap.get(step.paymentDate) ?? ZERO;
      amortMap.set(step.paymentDate, prev.plus(d(step.principalRepaid)));
    }
  }

  const periods: PreparedPeriod[] = [];
  let runningPrincipal = d(bond.faceValue);

  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    const isLast = i === slots.length - 1;
    const adjustedPayDate = adjustBusinessDay(slot.end, bond.businessDayConvention, holidaySet);
    const rate = getEffectiveCouponRate(bond.couponRate, slot.start, bond);
    const frac = dayCountFraction(
      slot.start,
      slot.end,
      bond.dayCount,
      bond.frequency,
      slot.refStart,
      slot.refEnd
    );
    const couponAmount = runningPrincipal.mul(rate).mul(frac);

    let principalRepayment = ZERO;
    if (isLast) {
      principalRepayment =
        bond.redemptionValue !== undefined ? d(bond.redemptionValue) : runningPrincipal;
    } else {
      const scheduledAmort =
        amortMap.get(adjustedPayDate) ?? amortMap.get(slot.end) ?? ZERO;
      if (scheduledAmort.gt(runningPrincipal)) {
        throw new Error(
          `Amortization repayment (${toFixedNumber(scheduledAmort, 2)}) on ${adjustedPayDate} exceeds remaining principal (${toFixedNumber(runningPrincipal, 2)}).`
        );
      }
      principalRepayment = scheduledAmort;
    }

    const totalCashFlow = couponAmount.plus(principalRepayment);

    periods.push({
      periodIndex: i + 1,
      accrualStart: slot.start,
      accrualEnd: slot.end,
      unadjustedPaymentDate: slot.end,
      paymentDate: adjustedPayDate,
      refStart: slot.refStart,
      refEnd: slot.refEnd,
      isStub: slot.isStub,
      openingPrincipal: runningPrincipal,
      couponRate: rate,
      accrualFraction: frac,
      couponAmount,
      principalRepayment,
      totalCashFlow,
    });

    runningPrincipal = runningPrincipal.minus(principalRepayment);
  }

  if (scheduleCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = scheduleCache.keys().next().value;
    if (oldestKey !== undefined) scheduleCache.delete(oldestKey);
  }
  scheduleCache.set(cacheKey, periods);

  return periods;
}

export function prepareValuationSchedule(bond: BondTermSheet): PreparedSchedule {
  const periods = buildRawSchedule(bond);
  const settlement = bond.settlementDate;

  // Settlement-day payments are excluded (treated as settled to seller).
  const activePeriods: PreparedPeriod[] = [];
  let settledCount = 0;

  for (const p of periods) {
    if (compareDates(p.paymentDate, settlement) <= 0) {
      settledCount += 1;
    } else {
      activePeriods.push(p);
    }
  }

  if (activePeriods.length === 0) {
    throw new Error(`No remaining future cash flows after settlement date ${settlement}.`);
  }

  // Current accrual period is the first period whose accrualEnd > settlement (or first active period)
  let currentPeriod: PreparedPeriod | null = null;
  for (const p of activePeriods) {
    if (compareDates(p.accrualStart, settlement) <= 0 && compareDates(settlement, p.accrualEnd) < 0) {
      currentPeriod = p;
      break;
    }
  }

  // Edge case: adjusted payment date pushed past settlement while accrualEnd <= settlement
  if (!currentPeriod) {
    currentPeriod = activePeriods[0];
  }

  let accruedFraction = ZERO;
  let accruedInterest = ZERO;

  if (currentPeriod && compareDates(currentPeriod.accrualStart, settlement) < 0) {
    const effectiveEnd =
      compareDates(settlement, currentPeriod.accrualEnd) < 0
        ? settlement
        : currentPeriod.accrualEnd;

    accruedFraction = dayCountFraction(
      currentPeriod.accrualStart,
      effectiveEnd,
      bond.dayCount,
      bond.frequency,
      currentPeriod.refStart,
      currentPeriod.refEnd
    );
    accruedInterest = currentPeriod.openingPrincipal
      .mul(currentPeriod.couponRate)
      .mul(accruedFraction);
  }

  const remainingPrincipal = activePeriods[0].openingPrincipal;

  // Guard against degenerate zero-day active period
  for (const p of activePeriods) {
    if (actualDaysBetween(bond.settlementDate, p.paymentDate) <= 0) {
      throw new Error(`Invalid active period payment date ${p.paymentDate} <= settlement ${settlement}.`);
    }
  }

  return {
    periods,
    settledCount,
    activePeriods,
    currentPeriod,
    accruedFraction,
    accruedInterest,
    remainingPrincipal,
  };
}
