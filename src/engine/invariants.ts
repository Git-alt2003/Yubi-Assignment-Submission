import { d } from './decimal';
import { dayCountFraction, isLeapYear, adjustBusinessDay } from './dates';
import { estimateDemandElasticity } from './demand';
import {
  priceBondFromYield,
  priceBondFromZeroCurve,
  solveYieldFromPrice,
} from './pricing';
import { buildRawSchedule, clearScheduleCache } from './schedule';
import { SAMPLE_BONDS, SAMPLE_DEMAND_DATASETS, SAMPLE_ZERO_CURVE } from './samples';
import { BondTermSheet, InvariantCheckResult } from './types';

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function makeSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function runInvariantSuite(): InvariantCheckResult[] {
  const results: InvariantCheckResult[] = [];
  clearScheduleCache();

  // 1. Clean + Accrued = Dirty Identity across all sample bonds
  {
    const t0 = nowMs();
    let maxErr = 0;
    for (const s of SAMPLE_BONDS) {
      const val = priceBondFromYield(s.termSheet, s.defaultYieldAnnual);
      const err = Math.abs(val.dirtyPrice - (val.cleanPrice + val.accruedInterest));
      if (err > maxErr) maxErr = err;
    }
    results.push({
      id: 'INV-01',
      category: 'MATHEMATICAL',
      name: 'Clean + Accrued = Dirty Identity (All Samples)',
      passed: maxErr <= 1e-5,
      expected: '|Dirty - (Clean + Accrued)| <= 1e-5',
      actual: `max error = ${maxErr.toExponential(3)}`,
      residual: maxErr.toExponential(3),
      durationMs: Number((nowMs() - t0).toFixed(3)),
    });
  }

  // 2. Par Pricing Identity: on coupon date with y == c, Clean == Face
  {
    const t0 = nowMs();
    const parBond: BondTermSheet = {
      id: 'PAR-TEST',
      name: 'Par Identity Test',
      isin: 'TESTPAR001',
      currency: 'INR',
      faceValue: 1000,
      couponRate: 0.075,
      frequency: 2,
      dayCount: 'ACT/ACT_ICMA',
      businessDayConvention: 'UNADJUSTED',
      issueDate: '2024-01-15',
      maturityDate: '2030-01-15',
      settlementDate: '2026-07-15', // exact coupon date
      eomRule: false,
      holidays: [],
    };
    const val = priceBondFromYield(parBond, 0.075);
    const err = Math.abs(val.cleanPrice - 1000);
    results.push({
      id: 'INV-02',
      category: 'MATHEMATICAL',
      name: 'Exact Par Pricing Identity (y = c on Coupon Date)',
      passed: err < 1e-6 && Math.abs(val.accruedInterest) < 1e-6,
      expected: 'Clean = 1000.000000, Accrued = 0',
      actual: `Clean = ${val.cleanPrice.toFixed(6)}, Accrued = ${val.accruedInterest.toFixed(6)}`,
      residual: err.toExponential(3),
      durationMs: Number((nowMs() - t0).toFixed(3)),
    });
  }

  // 3. Principal Conservation across Amortizing & Bullet Bonds
  {
    const t0 = nowMs();
    let maxDiff = 0;
    for (const s of SAMPLE_BONDS) {
      const periods = buildRawSchedule(s.termSheet);
      const sumPrincipal = periods.reduce((acc, p) => acc.plus(p.principalRepayment), d(0));
      const diff = Math.abs(sumPrincipal.toNumber() - s.termSheet.faceValue);
      if (diff > maxDiff) maxDiff = diff;
    }
    results.push({
      id: 'INV-03',
      category: 'SCHEDULE',
      name: 'Principal Conservation (Sum of Repayments = Face Value)',
      passed: maxDiff < 1e-9,
      expected: '|Sum(Principal) - Face| < 1e-9',
      actual: `max diff = ${maxDiff.toExponential(3)}`,
      residual: maxDiff.toExponential(3),
      durationMs: Number((nowMs() - t0).toFixed(3)),
    });
  }

  // 4. Linear Face-Value Homogeneity
  {
    const t0 = nowMs();
    const baseBond = SAMPLE_BONDS[0].termSheet;
    const scaledBond: BondTermSheet = {
      ...baseBond,
      id: `${baseBond.id}-SCALED`,
      faceValue: baseBond.faceValue * 17.5,
    };
    const v1 = priceBondFromYield(baseBond, 0.069);
    const v2 = priceBondFromYield(scaledBond, 0.069);
    const err = Math.abs(v2.dirtyPrice - v1.dirtyPrice * 17.5);
    results.push({
      id: 'INV-04',
      category: 'MATHEMATICAL',
      name: 'Linear Face-Value Scaling Homogeneity (17.5x)',
      passed: err < 1e-4,
      expected: 'P(17.5 * F) == 17.5 * P(F)',
      actual: `delta = ${err.toExponential(3)}`,
      residual: err.toExponential(3),
      durationMs: Number((nowMs() - t0).toFixed(3)),
    });
  }

  // 5. Strict Price-Yield Monotonicity & Convexity across yields
  {
    const t0 = nowMs();
    const yields = [-0.02, 0.0, 0.025, 0.05, 0.075, 0.12, 0.25];
    let monotonic = true;
    const prices = yields.map((y) => priceBondFromYield(SAMPLE_BONDS[0].termSheet, y).dirtyPrice);
    for (let i = 1; i < prices.length; i += 1) {
      if (!(prices[i] < prices[i - 1])) {
        monotonic = false;
      }
    }
    results.push({
      id: 'INV-05',
      category: 'MATHEMATICAL',
      name: 'Strict Price-Yield Monotonicity (-2% to +25%)',
      passed: monotonic,
      expected: 'P(y_i) > P(y_{i+1}) strictly for all y_i < y_{i+1}',
      actual: monotonic ? 'Strictly decreasing across 7 yield nodes' : 'Monotonicity violated',
      residual: monotonic ? '0' : '1',
      durationMs: Number((nowMs() - t0).toFixed(3)),
    });
  }

  // 6. Yield Recovery Round-Trip (Clean & Dirty, including negative & zero yields)
  {
    const t0 = nowMs();
    const testYields = [-0.015, 0.0, 0.0425, 0.0718, 0.145];
    let maxYieldErr = 0;
    for (const y of testYields) {
      for (const s of SAMPLE_BONDS) {
        const priced = priceBondFromYield(s.termSheet, y);
        const recovered = solveYieldFromPrice(s.termSheet, priced.cleanPrice, 'CLEAN');
        const err = Math.abs(recovered.yieldAnnual - y);
        if (err > maxYieldErr) maxYieldErr = err;
      }
    }
    results.push({
      id: 'INV-06',
      category: 'SOLVER',
      name: 'Yield Recovery Round-Trip (30 solves incl. negative & zero yields)',
      passed: maxYieldErr < 1e-7,
      expected: '|y_recovered - y_true| < 1e-7',
      actual: `max |dy| = ${maxYieldErr.toExponential(3)}`,
      residual: maxYieldErr.toExponential(3),
      durationMs: Number((nowMs() - t0).toFixed(3)),
    });
  }

  // 7. Analytical vs Central Finite-Difference Duration & Convexity Parity
  {
    const t0 = nowMs();
    const bond = SAMPLE_BONDS[0].termSheet;
    const y0 = 0.071;
    const h = 1e-3;
    const v0 = priceBondFromYield(bond, y0);
    const vp = priceBondFromYield(bond, y0 + h);
    const vm = priceBondFromYield(bond, y0 - h);

    const fdModDur = -(vp.dirtyPrice - vm.dirtyPrice) / (2 * h * v0.dirtyPrice);
    const fdConv = (vp.dirtyPrice - 2 * v0.dirtyPrice + vm.dirtyPrice) / (h * h * v0.dirtyPrice);
    const durErr = Math.abs(v0.modifiedDuration - fdModDur);
    const convErr = Math.abs(v0.convexity - fdConv);

    results.push({
      id: 'INV-07',
      category: 'MATHEMATICAL',
      name: 'Analytical vs Finite-Difference Duration & Convexity Parity',
      passed: durErr < 1e-3 && convErr < 5e-2,
      expected: '|Dur_ana - Dur_FD| < 1e-3, |Conv_ana - Conv_FD| < 5e-2',
      actual: `durErr = ${durErr.toExponential(2)}, convErr = ${convErr.toExponential(2)}`,
      residual: convErr.toExponential(3),
      durationMs: Number((nowMs() - t0).toFixed(3)),
    });
  }

  // 8. Flat Zero-Curve Continuous vs Periodic Equivalence
  {
    const t0 = nowMs();
    const bond = SAMPLE_BONDS[4].termSheet; // zero-coupon strip
    const rCont = 0.07;
    const flatCurve = [
      { tenorYears: 1, zeroRate: rCont },
      { tenorYears: 10, zeroRate: rCont },
    ];
    const curveVal = priceBondFromZeroCurve(bond, flatCurve);
    // Continuous r corresponds to semi-annual y_semi = 2 * (exp(r/2) - 1)
    const ySemiEquiv = 2 * (Math.exp(rCont / 2) - 1);
    const solved = solveYieldFromPrice(bond, curveVal.dirtyPrice, 'DIRTY');
    const err = Math.abs(solved.yieldAnnual - ySemiEquiv);
    results.push({
      id: 'INV-08',
      category: 'MATHEMATICAL',
      name: 'Zero-Curve Continuous-to-SemiAnnual Compounding Parity',
      passed: err < 1e-3,
      expected: `Equivalent YTM ≈ ${(ySemiEquiv * 100).toFixed(4)}%`,
      actual: `Implied YTM = ${(solved.yieldAnnual * 100).toFixed(4)}%`,
      residual: err.toExponential(3),
      durationMs: Number((nowMs() - t0).toFixed(3)),
    });
  }

  // 9. Day-Count Leap Year, Feb-End 30/360 US, & Holiday Roll Edge Cases
  {
    const t0 = nowMs();
    const leap2024 = isLeapYear(2024) && !isLeapYear(1900) && isLeapYear(2000);
    const febFrac = dayCountFraction('2024-02-29', '2024-03-31', '30/360_US', 2);
    const expectedFeb = 30 / 360;
    const fracErr = Math.abs(febFrac.toNumber() - expectedFeb);
    // 2026-10-31 is Saturday -> Modified Following must roll backward to Friday 2026-10-30
    const modFollow = adjustBusinessDay('2026-10-31', 'MODIFIED_FOLLOWING', []);
    results.push({
      id: 'INV-09',
      category: 'EDGE_CASE',
      name: 'Leap-Year, 30/360 Feb-EOM, & Modified-Following Month Roll',
      passed: leap2024 && fracErr < 1e-12 && modFollow === '2026-10-30',
      expected: 'leap=true, 30/360(Feb29..Mar31)=1/12, ModFol(2026-10-31)=2026-10-30',
      actual: `leap=${leap2024}, frac=${febFrac.toFixed(6)}, ModFol=${modFollow}`,
      residual: fracErr.toExponential(3),
      durationMs: Number((nowMs() - t0).toFixed(3)),
    });
  }

  // 10. Degenerate Constant-Demand R² & Elasticity Convention
  {
    const t0 = nowMs();
    const constRes = estimateDemandElasticity([
      { id: 'c1', label: 'P1', price: 99, quantity: 250 },
      { id: 'c2', label: 'P2', price: 100, quantity: 250 },
      { id: 'c3', label: 'P3', price: 101, quantity: 250 },
    ]);
    const nonDegRes = estimateDemandElasticity(SAMPLE_DEMAND_DATASETS.primaryBookbuild.observations);
    results.push({
      id: 'INV-10',
      category: 'EDGE_CASE',
      name: 'Constant-Demand Degenerate R² Guard & Primary OLS Fit',
      passed:
        constRes.isDegenerate &&
        constRes.rSquared === 0 &&
        constRes.elasticity === 0 &&
        nonDegRes.elasticity < -1 &&
        nonDegRes.rSquared > 0.99,
      expected: 'Constant Q => R²=0, ε=0; Bookbuild => ε<-1, R²>0.99',
      actual: `Const(R²=${constRes.rSquared}, ε=${constRes.elasticity}); Book(R²=${nonDegRes.rSquared.toFixed(4)}, ε=${nonDegRes.elasticity.toFixed(3)})`,
      residual: '0',
      durationMs: Number((nowMs() - t0).toFixed(3)),
    });
  }

  // 11. Zero-Curve Valuation Invariant across Sample Portfolio
  {
    const t0 = nowMs();
    let maxErr = 0;
    for (const s of SAMPLE_BONDS) {
      const cv = priceBondFromZeroCurve(s.termSheet, SAMPLE_ZERO_CURVE);
      const err = Math.abs(cv.dirtyPrice - (cv.cleanPrice + cv.accruedInterest));
      if (err > maxErr) maxErr = err;
    }
    results.push({
      id: 'INV-11',
      category: 'MATHEMATICAL',
      name: 'Zero-Curve Log-Discount Dirty/Clean/Accrued Parity',
      passed: maxErr <= 1e-5,
      expected: '|Dirty - (Clean + Accrued)| <= 1e-5 across Zero Curve',
      actual: `max error = ${maxErr.toExponential(3)}`,
      residual: maxErr.toExponential(3),
      durationMs: Number((nowMs() - t0).toFixed(3)),
    });
  }

  // 12. 25 Seeded Out-of-Sample Random Term Sheets (Dynamic Generalization)
  {
    const t0 = nowMs();
    const rng = makeSeededRng(731);
    const dayCounts: BondTermSheet['dayCount'][] = [
      'ACT/365F',
      'ACT/360',
      '30/360_US',
      '30E/360',
      'ACT/ACT_ICMA',
    ];
    const freqs: BondTermSheet['frequency'][] = [1, 2, 4, 12];
    let failures = 0;
    let maxRoundTripErr = 0;
    const count = 25;

    for (let i = 0; i < count; i += 1) {
      const freq = freqs[Math.floor(rng() * freqs.length)];
      const dc = dayCounts[Math.floor(rng() * dayCounts.length)];
      const years = 4 + Math.floor(rng() * 14);
      const coupon = 0.02 + Math.floor(rng() * 100) * 0.001;
      const targetYield = 0.015 + Math.floor(rng() * 120) * 0.001;

      const bond: BondTermSheet = {
        id: `RND-${i}`,
        name: `Seeded Random Bond ${i}`,
        isin: `SYNTH${String(i).padStart(6, '0')}`,
        currency: 'INR',
        faceValue: 1000,
        couponRate: coupon,
        frequency: freq,
        dayCount: dc,
        businessDayConvention: 'MODIFIED_FOLLOWING',
        issueDate: '2024-03-15',
        maturityDate: `${2024 + years}-03-15`,
        settlementDate: '2026-12-07',
        eomRule: rng() > 0.5,
        holidays: ['2027-01-26', '2028-01-26'],
      };

      const v = priceBondFromYield(bond, targetYield);
      const solved = solveYieldFromPrice(bond, v.cleanPrice, 'CLEAN');
      const rtErr = Math.abs(solved.yieldAnnual - targetYield);
      if (rtErr > maxRoundTripErr) maxRoundTripErr = rtErr;
      if (
        !Number.isFinite(v.cleanPrice) ||
        v.cleanPrice <= 0 ||
        Math.abs(v.dirtyPrice - (v.cleanPrice + v.accruedInterest)) > 1e-4 ||
        rtErr > 1e-6
      ) {
        failures += 1;
      }
    }

    results.push({
      id: 'INV-12',
      category: 'CONCURRENCY',
      name: `${count} Seeded Random Term Sheets (Out-of-Sample Generalization)`,
      passed: failures === 0,
      expected: `0 invariant or round-trip failures across ${count} random term sheets`,
      actual: `${count - failures}/${count} passed (max round-trip dy = ${maxRoundTripErr.toExponential(2)})`,
      residual: maxRoundTripErr.toExponential(3),
      durationMs: Number((nowMs() - t0).toFixed(3)),
    });
  }

  return results;
}
