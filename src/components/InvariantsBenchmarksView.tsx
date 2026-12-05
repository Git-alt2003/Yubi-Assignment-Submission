import { useState } from 'react';
import { CheckCircle2, XCircle, Play, Gauge } from 'lucide-react';
import {
  BenchmarkWorkloadResult,
  InvariantCheckResult,
  runBenchmarks,
  runInvariantSuite,
} from '../engine/index';

export function InvariantsBenchmarksView() {
  const [invariants, setInvariants] = useState<InvariantCheckResult[]>(() => runInvariantSuite());
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [benchmarks, setBenchmarks] = useState<BenchmarkWorkloadResult[]>(() => runBenchmarks(120));
  const [iterations, setIterations] = useState<number>(120);

  const handleRerunInvariants = () => {
    setInvariants(runInvariantSuite());
  };

  const handleRunBenchmarks = () => {
    setBenchmarks(runBenchmarks(iterations));
  };

  const filteredInvariants =
    categoryFilter === 'ALL'
      ? invariants
      : invariants.filter((inv) => inv.category === categoryFilter);

  const passedCount = invariants.filter((i) => i.passed).length;
  const totalInvMs = invariants.reduce((acc, i) => acc + i.durationMs, 0);
  const maxThroughput = Math.max(1, ...benchmarks.map((b) => b.throughputOpsPerSec));

  return (
    <div className="space-y-6">
      {/* Invariant Verification Section */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Empirical Proof via Invariant Verification
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              {passedCount}/{invariants.length} invariants verified live in browser
              <span aria-hidden="true" className="mx-1.5">·</span>
              <span className="font-mono tabular-nums">{totalInvMs.toFixed(1)} ms total</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {['ALL', 'MATHEMATICAL', 'SCHEDULE', 'SOLVER', 'EDGE_CASE', 'CONCURRENCY'].map(
                (cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      categoryFilter === cat
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {cat === 'ALL'
                      ? 'All'
                      : cat === 'CONCURRENCY'
                      ? 'Random Corpus'
                      : cat.replace('_', ' ')}
                  </button>
                )
              )}
            </div>

            <button
              type="button"
              onClick={handleRerunInvariants}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Re-run Suite</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
              <tr>
                <th className="py-2.5 px-4">ID</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Invariant Condition</th>
                <th className="py-2.5 px-4">Expected Contract</th>
                <th className="py-2.5 px-4">Measured Output</th>
                <th className="py-2.5 px-4 text-right">Time (ms)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredInvariants.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                    {inv.id}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    {inv.passed ? (
                      <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>PASS</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-red-700 font-semibold">
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>FAIL</span>
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{inv.name}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-600">{inv.expected}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-800">{inv.actual}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-500">
                    {inv.durationMs.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Benchmarks Section */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Throughput & Latency Percentiles (Browser Runtime)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Measures cold schedule construction vs LRU-cached dynamic pricing vs safeguarded root solver at 50-digit precision
            </p>
          </div>

          <div className="flex items-center gap-3">
            <label className="text-xs text-slate-600 flex items-center gap-2">
              <span>Ops:</span>
              <select
                value={iterations}
                onChange={(e) => setIterations(Number(e.target.value))}
                className="px-2 py-1 text-xs font-mono bg-slate-50 border border-slate-200 rounded-md"
              >
                <option value={80}>80</option>
                <option value={120}>120</option>
                <option value={250}>250</option>
                <option value={500}>500</option>
              </select>
            </label>

            <button
              type="button"
              onClick={handleRunBenchmarks}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Run Benchmark</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
              <tr>
                <th className="py-2.5 px-4">Workload</th>
                <th className="py-2.5 px-4 text-right">Ops</th>
                <th className="py-2.5 px-4 text-right">Throughput (ops/s)</th>
                <th className="py-2.5 px-4">Relative Scale</th>
                <th className="py-2.5 px-4 text-right">Mean (ms)</th>
                <th className="py-2.5 px-4 text-right">p50 (ms)</th>
                <th className="py-2.5 px-4 text-right">p95 (ms)</th>
                <th className="py-2.5 px-4 text-right">p99 (ms)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {benchmarks.map((bm) => (
                <tr key={bm.workload} className="hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{bm.workload}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{bm.description}</div>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-right">
                    {bm.operations}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-right font-semibold text-slate-900">
                    {bm.throughputOpsPerSec.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 w-44">
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-700 rounded-full"
                        style={{
                          width: `${Math.max(6, Math.round((bm.throughputOpsPerSec / maxThroughput) * 100))}%`,
                        }}
                      />
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-right">
                    {bm.meanMs.toFixed(3)}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-right">
                    {bm.p50Ms.toFixed(3)}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-right">
                    {bm.p95Ms.toFixed(3)}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-right">
                    {bm.p99Ms.toFixed(3)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
