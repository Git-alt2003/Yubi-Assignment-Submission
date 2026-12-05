import assert from 'node:assert/strict';
import {
  adjustBusinessDay,
  buildRawSchedule,
  dayCountFraction,
  estimateDemandElasticity,
  priceBondFromYield,
  priceBondFromZeroCurve,
  runInvariantSuite,
  runParallelYieldScenarios,
  SAMPLE_BONDS,
  SAMPLE_DEMAND_DATASETS,
  SAMPLE_ZERO_CURVE,
  solveYieldFromPrice,
} from '../src/engine/index';
import type { BondTermSheet } from '../src/engine/types';

function testDayCountConventions(): void {
  // ACT/365F
  const act365 = dayCountFraction('2026-01-01', '2026-07-02', 'ACT/365F', 2);
  assert.equal(act365.toFixed(8), (182 / 365).toFixed(8));

  // ACT/360
  const act360 = dayCountFraction('2026-01-01', '2026-04-01', 'ACT/360', 4);
  assert.equal(act360.toFixed(8), (90 / 360).toFixed(8));

  // 30/360 US EOM February (ISDA Bond Basis: Jan 31->Feb 29 is 29/360; Feb 29->Mar 31 is 30/360)
  const us30JanFeb = dayCountFraction('2024-01-31', '2024-02-29', '30/360_US', 2);
  assert.equal(us30JanFeb.toFixed(8), (29 / 360).toFixed(8));
  const us30FebMar = dayCountFraction('2024-02-29', '2024-03-31', '30/360_US', 2);
  assert.equal(us30FebMar.toFixed(8), (30 / 360).toFixed(8));

  // 30E/360
  const euro30 = dayCountFraction('2025-01-31', '2025-03-31', '30E/360', 2);
  assert.equal(euro30.toFixed(8), (60 / 360).toFixed(8));

  // ACT/ACT ICMA regular period equals 1/frequency
  const icma = dayCountFraction(
    '2026-02-15',
    '2026-08-15',
    'ACT/ACT_ICMA',
    2,
    '2026-02-15',
    '2026-08-15'
  );
  assert.equal(icma.toFixed(12), '0.500000000000');
}

function testBusinessDayAndHolidayRoll(): void {
  // 2026-01-26 is Monday & synthetic holiday -> FOLLOWING moves to 2026-01-27
  assert.equal(adjustBusinessDay('2026-01-26', 'FOLLOWING', ['2026-01-26']), '2026-01-27');
  // 2026-10-31 is Saturday -> MODIFIED_FOLLOWING rolls backward to 2026-10-30
  assert.equal(adjustBusinessDay('2026-10-31', 'MODIFIED_FOLLOWING', []), '2026-10-30');
  // PRECEDING from Sunday 2026-11-01 -> Friday 2026-10-30
  assert.equal(adjustBusinessDay('2026-11-01', 'PRECEDING', []), '2026-10-30');
}

function testStepCouponAndAmortization(): void {
  const stepBond = SAMPLE_BONDS[1].termSheet;
  const periods = buildRawSchedule(stepBond);
  const firstRate = periods[0].couponRate.toNumber();
  const lastRate = periods[periods.length - 1].couponRate.toNumber();
  assert.equal(firstRate, 0.081);
  assert.equal(lastRate, 0.0885);

  const amortBond = SAMPLE_BONDS[2].termSheet;
  const amortPeriods = buildRawSchedule(amortBond);
  const sumPrincipal = amortPeriods.reduce(
    (acc, p) => acc + p.principalRepayment.toNumber(),
    0
  );
  assert.ok(Math.abs(sumPrincipal - amortBond.faceValue) < 1e-8);
}

function testErrorValidation(): void {
  const badBond: BondTermSheet = {
    ...SAMPLE_BONDS[0].termSheet,
    maturityDate: '2020-01-01', // precedes issueDate
  };
  assert.throws(() => priceBondFromYield(badBond, 0.07), /Maturity date/);

  assert.throws(
    () =>
      priceBondFromZeroCurve(SAMPLE_BONDS[0].termSheet, [
        { tenorYears: 2, zeroRate: 0.06 },
        { tenorYears: 2, zeroRate: 0.07 },
      ]),
    /Duplicate/
  );

  assert.throws(
    () =>
      estimateDemandElasticity([
        { id: '1', label: 'bad', price: -10, quantity: 100 },
        { id: '2', label: 'ok', price: 100, quantity: 90 },
      ]),
    /non-positive price/
  );
}

function testScenariosAndDemand(): void {
  const scenarios = runParallelYieldScenarios(SAMPLE_BONDS[0].termSheet, 0.0684);
  assert.equal(scenarios.length, 9);
  const zeroShock = scenarios.find((s) => s.shockBps === 0);
  assert.ok(zeroShock && Math.abs(zeroShock.priceChange) < 1e-9);

  const book = estimateDemandElasticity(SAMPLE_DEMAND_DATASETS.primaryBookbuild.observations);
  assert.equal(book.regime, 'ELASTIC');
  assert.ok(book.elasticity < -1);
  assert.ok(book.rSquared > 0.99);

  // Solver check on zero-coupon bond
  const zc = SAMPLE_BONDS[4].termSheet;
  const zcVal = priceBondFromYield(zc, 0.0695);
  const zcSolved = solveYieldFromPrice(zc, zcVal.dirtyPrice, 'DIRTY');
  assert.ok(Math.abs(zcSolved.yieldAnnual - 0.0695) < 1e-9);
}

function main(): void {
  testDayCountConventions();
  testBusinessDayAndHolidayRoll();
  testStepCouponAndAmortization();
  testErrorValidation();
  testScenariosAndDemand();

  const invariants = runInvariantSuite();
  let failed = 0;
  for (const inv of invariants) {
    const status = inv.passed ? 'PASS' : 'FAIL';
    console.log(`[${status}] ${inv.id} (${inv.category}): ${inv.name} -> ${inv.actual} (${inv.durationMs} ms)`);
    if (!inv.passed) failed += 1;
  }

  assert.equal(failed, 0, `${failed} invariant check(s) failed.`);
  console.log(`\nAll unit tests and ${invariants.length}/${invariants.length} invariant checks passed.`);
}

main();
