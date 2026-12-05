import fs from 'node:fs';
import path from 'node:path';
import {
  estimateDemandElasticity,
  priceBondFromYield,
  priceBondFromZeroCurve,
  runBenchmarks,
  runInvariantSuite,
  SAMPLE_BONDS,
  SAMPLE_DEMAND_DATASETS,
  SAMPLE_ZERO_CURVE,
  solveYieldFromPrice,
} from '../engine/index';
import type { BondTermSheet, DemandObservation, ZeroCurveNode } from '../engine/types';

function printHelp(): void {
  console.log(`PrecisionBond CLI — High-Precision 50-Digit Bond Pricing Engine

Usage:
  npx tsx src/cli/index.ts demo                       Run tests, sample valuations, elasticity, and benchmarks
  npx tsx src/cli/index.ts price <market.json>        Price a JSON portfolio of bonds
  npx tsx src/cli/index.ts curve <curve-market.json>  Price bonds against a zero-coupon curve
  npx tsx src/cli/index.ts demand <demand.json>       Estimate log-log price elasticity of demand
  npx tsx src/cli/index.ts benchmark [iterations]     Run throughput & latency benchmarks
`);
}

function runDemo(): void {
  console.log('=== 1. Running Invariant Verification Suite ===');
  const invariants = runInvariantSuite();
  const failed = invariants.filter((i) => !i.passed);
  for (const inv of invariants) {
    console.log(`  [${inv.passed ? 'PASS' : 'FAIL'}] ${inv.id} ${inv.name}: ${inv.actual}`);
  }
  if (failed.length > 0) {
    process.exitCode = 1;
    return;
  }

  console.log('\n=== 2. Sample Institutional Bond Valuations (Yield Mode) ===');
  const valuations = SAMPLE_BONDS.map((s) => {
    const val = priceBondFromYield(s.termSheet, s.defaultYieldAnnual);
    const rt = solveYieldFromPrice(s.termSheet, val.cleanPrice, 'CLEAN');
    console.log(
      `  ${val.bondId.padEnd(20)} | Clean: ${val.cleanPrice.toFixed(4).padStart(10)} | Dirty: ${val.dirtyPrice.toFixed(4).padStart(10)} | ModDur: ${val.modifiedDuration.toFixed(4)} | DV01: ${val.dv01.toFixed(4)} | YTM RT err: ${Math.abs(rt.yieldAnnual - s.defaultYieldAnnual).toExponential(2)}`
    );
    return val;
  });

  console.log('\n=== 3. Zero-Curve Log-Discount Valuation ===');
  for (const s of SAMPLE_BONDS.slice(0, 3)) {
    const cv = priceBondFromZeroCurve(s.termSheet, SAMPLE_ZERO_CURVE);
    console.log(
      `  ${cv.bondId.padEnd(20)} | Zero-Curve Clean: ${cv.cleanPrice.toFixed(4).padStart(10)} | Implied YTM: ${(cv.yieldAnnual * 100).toFixed(4)}%`
    );
  }

  console.log('\n=== 4. Demand Elasticity Estimation ===');
  const elastic = estimateDemandElasticity(SAMPLE_DEMAND_DATASETS.primaryBookbuild.observations);
  console.log(
    `  Primary Bookbuild | Elasticity: ${elastic.elasticity.toFixed(4)} | R²: ${elastic.rSquared.toFixed(4)} | Regime: ${elastic.regime}`
  );

  console.log('\n=== 5. Throughput & Latency Benchmarks ===');
  const bm = runBenchmarks(200);
  for (const row of bm) {
    console.log(
      `  ${row.workload.padEnd(32)} | ${String(row.throughputOpsPerSec).padStart(6)} ops/s | p50: ${row.p50Ms.toFixed(3)} ms | p95: ${row.p95Ms.toFixed(3)} ms`
    );
  }

  const artifactsDir = path.resolve(process.cwd(), 'artifacts');
  fs.mkdirSync(artifactsDir, { recursive: true });
  fs.writeFileSync(
    path.join(artifactsDir, 'valuations.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), valuations, invariants, benchmarks: bm }, null, 2)
  );
  console.log(`\nSaved verification output to ${path.join(artifactsDir, 'valuations.json')}`);
}

function main(): void {
  const [, , cmd, arg1] = process.argv;
  if (!cmd || cmd === '--help' || cmd === '-h') {
    printHelp();
    return;
  }

  if (cmd === 'demo') {
    runDemo();
    return;
  }

  if (cmd === 'price' && arg1) {
    const raw = JSON.parse(fs.readFileSync(path.resolve(arg1), 'utf8')) as {
      bonds: Array<{ termSheet: BondTermSheet; yieldAnnual: number }>;
    };
    const out = raw.bonds.map((b) => priceBondFromYield(b.termSheet, b.yieldAnnual));
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  if (cmd === 'curve' && arg1) {
    const raw = JSON.parse(fs.readFileSync(path.resolve(arg1), 'utf8')) as {
      curve: ZeroCurveNode[];
      bonds: BondTermSheet[];
    };
    const out = raw.bonds.map((b) => priceBondFromZeroCurve(b, raw.curve));
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  if (cmd === 'demand' && arg1) {
    const raw = JSON.parse(fs.readFileSync(path.resolve(arg1), 'utf8')) as {
      observations: DemandObservation[];
    };
    console.log(JSON.stringify(estimateDemandElasticity(raw.observations), null, 2));
    return;
  }

  if (cmd === 'benchmark') {
    const iters = arg1 ? Number(arg1) : 200;
    console.log(JSON.stringify(runBenchmarks(iters), null, 2));
    return;
  }

  printHelp();
  process.exitCode = 1;
}

main();
