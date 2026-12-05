import { Dec, DecValue, HUNDRED, ONE, TEN_THOUSAND, ZERO, d, toFixedNumber } from './decimal';
import { actualDaysBetween, compareDates, dayCountFraction } from './dates';
import { discountFactorFromZeroCurve, prepareZeroCurve } from './curve';
import { PreparedPeriod, PreparedSchedule, prepareValuationSchedule } from './schedule';
import {
  BondTermSheet,
  CashFlowPeriod,
  ScenarioShockRow,
  ValuationResult,
  ZeroCurveNode,
} from './types';

interface ActiveFlowTime {
  period: PreparedPeriod;
  tYears: DecValue;
}

const DEFAULT_YTM_TOLERANCE = new Dec('1e-13');

function computeTimeGrid(
  bond: BondTermSheet,
  schedule: PreparedSchedule,
  useActual365ForCurve = false
): ActiveFlowTime[] {
  const settlement = bond.settlementDate;
  const result: ActiveFlowTime[] = [];

  if (useActual365ForCurve) {
    for (const p of schedule.activePeriods) {
      const days = actualDaysBetween(settlement, p.paymentDate);
      result.push({
        period: p,
        tYears: d(days).div(365),
      });
    }
    return result;
  }

  // Periodic accrual-fraction time grid starting from settlement
  let cumulativeYears = ZERO;
  for (let i = 0; i < schedule.activePeriods.length; i += 1) {
    const p = schedule.activePeriods[i];
    if (i === 0) {
      if (compareDates(settlement, p.accrualStart) <= 0) {
        cumulativeYears = p.accrualFraction;
      } else if (compareDates(settlement, p.accrualEnd) < 0) {
        const remFrac = dayCountFraction(
          settlement,
          p.accrualEnd,
          bond.dayCount,
          bond.frequency,
          p.refStart,
          p.refEnd
        );
        cumulativeYears = remFrac;
      } else {
        // Payment adjusted past accrualEnd while settlement >= accrualEnd
        const remDays = Math.max(1, actualDaysBetween(settlement, p.paymentDate));
        cumulativeYears = d(remDays).div(365);
      }
    } else {
      cumulativeYears = cumulativeYears.plus(p.accrualFraction);
    }
    result.push({ period: p, tYears: cumulativeYears });
  }

  return result;
}

function evaluateDirtyAndDerivatives(
  flows: ActiveFlowTime[],
  yieldAnnual: DecValue,
  frequency: number
): {
  dirty: DecValue;
  dDirtyDy: DecValue;
  d2DirtyDy2: DecValue;
  discountFactors: DecValue[];
  presentValues: DecValue[];
} {
  const m = d(frequency);
  const perPeriodBase = ONE.plus(yieldAnnual.div(m));
  if (perPeriodBase.lte(ZERO)) {
    throw new Error(`Yield ${yieldAnnual.toString()} makes (1 + y/m) <= 0.`);
  }

  const lnBase = Dec.ln(perPeriodBase);
  const invBase = ONE.div(perPeriodBase);
  const invBase2 = invBase.mul(invBase);

  let dirty = ZERO;
  let dDirtyDy = ZERO;
  let d2DirtyDy2 = ZERO;
  const discountFactors: DecValue[] = [];
  const presentValues: DecValue[] = [];

  for (const item of flows) {
    const t = item.tYears;
    const cf = item.period.totalCashFlow;
    // (1 + y/m)^(-m*t) = exp(-m * t * ln(1 + y/m))
    const df = Dec.exp(m.neg().mul(t).mul(lnBase));
    const pv = cf.mul(df);

    // d(DF)/dy = -t * DF * (1 + y/m)^(-1)
    const dDfDy = t.neg().mul(df).mul(invBase);
    // d²(DF)/dy² = t * (t + 1/m) * DF * (1 + y/m)^(-2)
    const d2DfDy2 = t.mul(t.plus(ONE.div(m))).mul(df).mul(invBase2);

    dirty = dirty.plus(pv);
    dDirtyDy = dDirtyDy.plus(cf.mul(dDfDy));
    d2DirtyDy2 = d2DirtyDy2.plus(cf.mul(d2DfDy2));

    discountFactors.push(df);
    presentValues.push(pv);
  }

  return { dirty, dDirtyDy, d2DirtyDy2, discountFactors, presentValues };
}

function buildCashFlowRows(
  schedule: PreparedSchedule,
  flows: ActiveFlowTime[],
  discountFactors: DecValue[],
  presentValues: DecValue[]
): CashFlowPeriod[] {
  const activeMap = new Map<
    number,
    { tYears: DecValue; df: DecValue; pv: DecValue }
  >();

  for (let i = 0; i < flows.length; i += 1) {
    activeMap.set(flows[i].period.periodIndex, {
      tYears: flows[i].tYears,
      df: discountFactors[i],
      pv: presentValues[i],
    });
  }

  return schedule.periods.map((p) => {
    const active = activeMap.get(p.periodIndex);
    const isSettled = !active;
    return {
      periodIndex: p.periodIndex,
      accrualStart: p.accrualStart,
      accrualEnd: p.accrualEnd,
      unadjustedPaymentDate: p.unadjustedPaymentDate,
      paymentDate: p.paymentDate,
      refStart: p.refStart,
      refEnd: p.refEnd,
      isStub: p.isStub,
      isSettled,
      openingPrincipal: toFixedNumber(p.openingPrincipal, 6),
      couponRate: toFixedNumber(p.couponRate, 8),
      accrualFraction: toFixedNumber(p.accrualFraction, 10),
      couponAmount: toFixedNumber(p.couponAmount, 6),
      principalRepayment: toFixedNumber(p.principalRepayment, 6),
      totalCashFlow: toFixedNumber(p.totalCashFlow, 6),
      timeFromSettlementYears: active ? toFixedNumber(active.tYears, 8) : 0,
      discountFactor: active ? toFixedNumber(active.df, 10) : 0,
      presentValue: active ? toFixedNumber(active.pv, 6) : 0,
    };
  });
}

/**
 * Deterministic bond pricing given an annualized YTM (decimal, e.g. 0.0725).
 */
export function priceBondFromYield(
  bond: BondTermSheet,
  yieldAnnual: number
): ValuationResult {
  if (!Number.isFinite(yieldAnnual)) {
    throw new Error(`Yield must be a finite number (got ${yieldAnnual}).`);
  }
  const minYield = -bond.frequency + 1e-6;
  if (yieldAnnual <= minYield) {
    throw new Error(`Yield (${yieldAnnual}) must exceed ${minYield} for frequency ${bond.frequency}.`);
  }

  const schedule = prepareValuationSchedule(bond);
  const flows = computeTimeGrid(bond, schedule, false);
  const yDec = d(yieldAnnual);

  const { dirty, dDirtyDy, d2DirtyDy2, discountFactors, presentValues } =
    evaluateDirtyAndDerivatives(flows, yDec, bond.frequency);

  const accrued = schedule.accruedInterest;
  const clean = dirty.minus(accrued);
  const parScale = HUNDRED.div(schedule.remainingPrincipal);

  // Analytical risk measures
  const modifiedDuration = dirty.isZero() ? ZERO : dDirtyDy.neg().div(dirty);
  const perPeriodFactor = ONE.plus(yDec.div(bond.frequency));
  const macaulayDuration = modifiedDuration.mul(perPeriodFactor);
  const convexity = dirty.isZero() ? ZERO : d2DirtyDy2.div(dirty);
  const dv01 = modifiedDuration.mul(dirty).div(TEN_THOUSAND);
  const yieldPriceElasticity = yDec.mul(modifiedDuration).neg();

  const currentPeriodCouponRate = schedule.activePeriods[0].couponRate;
  const currentYield = clean.gt(ZERO)
    ? schedule.remainingPrincipal.mul(currentPeriodCouponRate).div(clean)
    : ZERO;

  return {
    bondId: bond.id,
    bondName: bond.name,
    settlementDate: bond.settlementDate,
    pricingMode: 'YIELD',
    yieldAnnual: toFixedNumber(yDec, 8),
    cleanPrice: toFixedNumber(clean, 6),
    dirtyPrice: toFixedNumber(dirty, 6),
    accruedInterest: toFixedNumber(accrued, 6),
    cleanPricePctOfPar: toFixedNumber(clean.mul(parScale), 6),
    dirtyPricePctOfPar: toFixedNumber(dirty.mul(parScale), 6),
    accruedPctOfPar: toFixedNumber(accrued.mul(parScale), 6),
    remainingPrincipal: toFixedNumber(schedule.remainingPrincipal, 6),
    macaulayDuration: toFixedNumber(macaulayDuration, 6),
    modifiedDuration: toFixedNumber(modifiedDuration, 6),
    convexity: toFixedNumber(convexity, 6),
    dv01: toFixedNumber(dv01, 6),
    yieldPriceElasticity: toFixedNumber(yieldPriceElasticity, 6),
    currentYield: toFixedNumber(currentYield, 8),
    cashFlows: buildCashFlowRows(schedule, flows, discountFactors, presentValues),
    precisionDigits: 50,
  };
}

/**
 * Recovers annualized YTM from a target Clean or Dirty price using safeguarded
 * Newton-Raphson + bracketed monotone bisection in 50-digit Decimal arithmetic.
 */
export function solveYieldFromPrice(
  bond: BondTermSheet,
  targetPrice: number,
  priceType: 'CLEAN' | 'DIRTY' = 'CLEAN'
): ValuationResult {
  if (!Number.isFinite(targetPrice) || targetPrice <= 0) {
    throw new Error(`Target price must be strictly positive (got ${targetPrice}).`);
  }

  const schedule = prepareValuationSchedule(bond);
  const flows = computeTimeGrid(bond, schedule, false);
  const targetDirty =
    priceType === 'CLEAN'
      ? d(targetPrice).plus(schedule.accruedInterest)
      : d(targetPrice);

  if (targetDirty.lte(ZERO)) {
    throw new Error('Target dirty price must be strictly positive.');
  }

  // Establish strict monotone bracket [low, high] where P(low) > targetDirty > P(high)
  let low = d(-bond.frequency * 0.95);
  let high = d(0.25);

  let evalLow = evaluateDirtyAndDerivatives(flows, low, bond.frequency).dirty;
  let evalHigh = evaluateDirtyAndDerivatives(flows, high, bond.frequency).dirty;

  let expandSteps = 0;
  while (evalLow.lt(targetDirty) && expandSteps < 40) {
    low = low.plus(d(-bond.frequency)).div(2); // move closer to -frequency pole
    evalLow = evaluateDirtyAndDerivatives(flows, low, bond.frequency).dirty;
    expandSteps += 1;
  }

  expandSteps = 0;
  while (evalHigh.gt(targetDirty) && expandSteps < 60) {
    high = high.mul(2);
    evalHigh = evaluateDirtyAndDerivatives(flows, high, bond.frequency).dirty;
    expandSteps += 1;
  }

  if (evalLow.lt(targetDirty) || evalHigh.gt(targetDirty)) {
    throw new Error(
      `Unable to bracket yield for target dirty price ${toFixedNumber(targetDirty, 4)}.`
    );
  }

  let y = d(bond.couponRate > 0 ? bond.couponRate : 0.05);
  if (y.lte(low) || y.gte(high)) {
    y = low.plus(high).div(2);
  }

  const priceTol = DEFAULT_YTM_TOLERANCE.mul(targetDirty);
  let iterations = 0;
  let residual = ZERO;

  for (let iter = 1; iter <= 120; iter += 1) {
    iterations = iter;
    const { dirty, dDirtyDy } = evaluateDirtyAndDerivatives(flows, y, bond.frequency);
    const diff = dirty.minus(targetDirty);
    residual = diff.abs();

    if (residual.lte(priceTol)) {
      break;
    }

    if (diff.gt(ZERO)) {
      low = y;
    } else {
      high = y;
    }

    // Safeguarded Newton step inside [low, high], otherwise bisect
    let nextY = low.plus(high).div(2);
    if (!dDirtyDy.isZero()) {
      const newton = y.minus(diff.div(dDirtyDy));
      if (newton.gt(low) && newton.lt(high)) {
        nextY = newton;
      }
    }

    if (nextY.minus(y).abs().lte(new Dec('1e-18'))) {
      y = nextY;
      break;
    }
    y = nextY;
  }

  const valued = priceBondFromYield(bond, toFixedNumber(y, 12));
  return {
    ...valued,
    yieldAnnual: toFixedNumber(y, 10),
    solveIterations: iterations,
    priceResidual: toFixedNumber(residual, 14),
  };
}

/**
 * Values bond against a continuous Zero-Coupon Yield Curve using log-linear
 * discount factor interpolation, then solves for the equivalent flat YTM
 * for analytical duration/convexity reporting.
 */
export function priceBondFromZeroCurve(
  bond: BondTermSheet,
  curveNodes: ZeroCurveNode[]
): ValuationResult {
  const curve = prepareZeroCurve(curveNodes);
  const schedule = prepareValuationSchedule(bond);
  const flows = computeTimeGrid(bond, schedule, true);

  let dirty = ZERO;
  const discountFactors: DecValue[] = [];
  const presentValues: DecValue[] = [];

  for (const item of flows) {
    const df = discountFactorFromZeroCurve(curve, item.tYears);
    const pv = item.period.totalCashFlow.mul(df);
    dirty = dirty.plus(pv);
    discountFactors.push(df);
    presentValues.push(pv);
  }

  const accrued = schedule.accruedInterest;
  const clean = dirty.minus(accrued);
  const parScale = HUNDRED.div(schedule.remainingPrincipal);

  // Solve equivalent flat YTM on the periodic grid for risk summary
  const ytmSolved = solveYieldFromPrice(bond, toFixedNumber(dirty, 12), 'DIRTY');

  return {
    bondId: bond.id,
    bondName: bond.name,
    settlementDate: bond.settlementDate,
    pricingMode: 'ZERO_CURVE',
    yieldAnnual: ytmSolved.yieldAnnual,
    cleanPrice: toFixedNumber(clean, 6),
    dirtyPrice: toFixedNumber(dirty, 6),
    accruedInterest: toFixedNumber(accrued, 6),
    cleanPricePctOfPar: toFixedNumber(clean.mul(parScale), 6),
    dirtyPricePctOfPar: toFixedNumber(dirty.mul(parScale), 6),
    accruedPctOfPar: toFixedNumber(accrued.mul(parScale), 6),
    remainingPrincipal: toFixedNumber(schedule.remainingPrincipal, 6),
    macaulayDuration: ytmSolved.macaulayDuration,
    modifiedDuration: ytmSolved.modifiedDuration,
    convexity: ytmSolved.convexity,
    dv01: ytmSolved.dv01,
    yieldPriceElasticity: ytmSolved.yieldPriceElasticity,
    currentYield: clean.gt(ZERO)
      ? toFixedNumber(
          schedule.remainingPrincipal
            .mul(schedule.activePeriods[0].couponRate)
            .div(clean),
          8
        )
      : 0,
    cashFlows: buildCashFlowRows(schedule, flows, discountFactors, presentValues),
    precisionDigits: 50,
    solveIterations: ytmSolved.solveIterations,
    priceResidual: ytmSolved.priceResidual,
  };
}

/**
 * Generates parallel yield shock scenarios from -200 bps to +200 bps.
 */
export function runParallelYieldScenarios(
  bond: BondTermSheet,
  baseYieldAnnual: number,
  shocksBps: number[] = [-200, -150, -100, -50, 0, 50, 100, 150, 200]
): ScenarioShockRow[] {
  const baseVal = priceBondFromYield(bond, baseYieldAnnual);

  return shocksBps.map((bps) => {
    const dy = bps / 10000;
    const shockedYield = Math.max(-bond.frequency + 0.001, baseYieldAnnual + dy);
    const shockedVal = priceBondFromYield(bond, shockedYield);
    const priceChange = shockedVal.dirtyPrice - baseVal.dirtyPrice;
    const priceChangePct =
      baseVal.dirtyPrice !== 0 ? (priceChange / baseVal.dirtyPrice) * 100 : 0;

    const durApprox = -baseVal.modifiedDuration * dy * baseVal.dirtyPrice;
    const durConvApprox =
      durApprox + 0.5 * baseVal.convexity * dy * dy * baseVal.dirtyPrice;

    return {
      shockBps: bps,
      shockedYield,
      cleanPrice: shockedVal.cleanPrice,
      dirtyPrice: shockedVal.dirtyPrice,
      priceChange,
      priceChangePct,
      durationApproxChange: durApprox,
      durationConvexityApproxChange: durConvApprox,
    };
  });
}
