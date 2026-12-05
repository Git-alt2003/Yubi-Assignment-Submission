import { clearScheduleCache } from './schedule';
import { priceBondFromYield, solveYieldFromPrice } from './pricing';
import { SAMPLE_BONDS } from './samples';
import { BenchmarkWorkloadResult, BondTermSheet } from './types';

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

function makeSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function generateBenchmarkBonds(count: number): BondTermSheet[] {
  const rng = makeSeededRng(731);
  const freqs: BondTermSheet['frequency'][] = [1, 2, 4, 12];
  const dcs: BondTermSheet['dayCount'][] = ['ACT/ACT_ICMA', '30/360_US', 'ACT/365F', 'ACT/360'];
  const list: BondTermSheet[] = [];

  for (let i = 0; i < count; i += 1) {
    const years = 3 + Math.floor(rng() * 15);
    list.push({
      id: `BM-${i}`,
      name: `Benchmark Bond ${i}`,
      isin: `BMSYN${i}`,
      currency: 'INR',
      faceValue: 1000,
      couponRate: 0.05 + (i % 10) * 0.004,
      frequency: freqs[i % freqs.length],
      dayCount: dcs[i % dcs.length],
      businessDayConvention: 'MODIFIED_FOLLOWING',
      issueDate: '2024-06-15',
      maturityDate: `${2024 + years}-06-15`,
      settlementDate: '2026-12-07',
      eomRule: true,
      holidays: ['2027-01-26'],
    });
  }
  return list;
}

export function runBenchmarks(iterations = 200): BenchmarkWorkloadResult[] {
  const pool = generateBenchmarkBonds(20);
  const results: BenchmarkWorkloadResult[] = [];

  // 1. Cold Valuation (cache cleared before every op)
  {
    const latencies: number[] = [];
    const totalStart = nowMs();
    for (let i = 0; i < iterations; i += 1) {
      clearScheduleCache();
      const b = pool[i % pool.length];
      const t0 = nowMs();
      priceBondFromYield(b, 0.068 + (i % 15) * 0.001);
      latencies.push(nowMs() - t0);
    }
    const totalMs = Math.max(0.01, nowMs() - totalStart);
    latencies.sort((a, b) => a - b);
    results.push({
      workload: 'Cold Full Valuation',
      description: 'Schedule construction + 50-digit DCF + analytical risk with cold cache.',
      operations: iterations,
      totalMs: Number(totalMs.toFixed(2)),
      throughputOpsPerSec: Math.round((iterations / totalMs) * 1000),
      meanMs: Number((totalMs / iterations).toFixed(4)),
      p50Ms: Number(percentile(latencies, 50).toFixed(4)),
      p95Ms: Number(percentile(latencies, 95).toFixed(4)),
      p99Ms: Number(percentile(latencies, 99).toFixed(4)),
    });
  }

  // 2. Warm Dynamic Yield Valuation (schedule cached, yields changing)
  {
    for (const b of pool) priceBondFromYield(b, 0.07);
    const latencies: number[] = [];
    const totalStart = nowMs();
    for (let i = 0; i < iterations; i += 1) {
      const b = pool[i % pool.length];
      const t0 = nowMs();
      priceBondFromYield(b, 0.055 + (i % 50) * 0.0007);
      latencies.push(nowMs() - t0);
    }
    const totalMs = Math.max(0.01, nowMs() - totalStart);
    latencies.sort((a, b) => a - b);
    results.push({
      workload: 'Warm Changing-Yield Valuation',
      description: 'Reuses cached immutable schedule while recomputing 50-digit discount factors.',
      operations: iterations,
      totalMs: Number(totalMs.toFixed(2)),
      throughputOpsPerSec: Math.round((iterations / totalMs) * 1000),
      meanMs: Number((totalMs / iterations).toFixed(4)),
      p50Ms: Number(percentile(latencies, 50).toFixed(4)),
      p95Ms: Number(percentile(latencies, 95).toFixed(4)),
      p99Ms: Number(percentile(latencies, 99).toFixed(4)),
    });
  }

  // 3. Safeguarded YTM Root Solver
  {
    const solverOps = Math.max(40, Math.floor(iterations / 2));
    const baseBond = SAMPLE_BONDS[0].termSheet;
    const latencies: number[] = [];
    const totalStart = nowMs();
    for (let i = 0; i < solverOps; i += 1) {
      const targetClean = 940 + (i % 25) * 5;
      const t0 = nowMs();
      solveYieldFromPrice(baseBond, targetClean, 'CLEAN');
      latencies.push(nowMs() - t0);
    }
    const totalMs = Math.max(0.01, nowMs() - totalStart);
    latencies.sort((a, b) => a - b);
    results.push({
      workload: 'Yield-to-Maturity Root Solver',
      description: 'Bracketed Newton-Bisection hybrid converging to < 1e-13 price residual.',
      operations: solverOps,
      totalMs: Number(totalMs.toFixed(2)),
      throughputOpsPerSec: Math.round((solverOps / totalMs) * 1000),
      meanMs: Number((totalMs / solverOps).toFixed(4)),
      p50Ms: Number(percentile(latencies, 50).toFixed(4)),
      p95Ms: Number(percentile(latencies, 95).toFixed(4)),
      p99Ms: Number(percentile(latencies, 99).toFixed(4)),
    });
  }

  return results;
}
