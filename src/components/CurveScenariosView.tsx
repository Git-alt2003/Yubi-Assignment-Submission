import { useMemo, useState } from 'react';
import { Plus, Trash2, AlertCircle } from 'lucide-react';
import {
  BondTermSheet,
  SAMPLE_BONDS,
  SAMPLE_ZERO_CURVE,
  ZeroCurveNode,
  priceBondFromYield,
  priceBondFromZeroCurve,
  runParallelYieldScenarios,
} from '../engine/index';

interface CurveScenariosViewProps {
  activeBond: BondTermSheet;
  baseYieldPct: number;
}

export function CurveScenariosView({ activeBond, baseYieldPct }: CurveScenariosViewProps) {
  const [curveNodes, setCurveNodes] = useState<ZeroCurveNode[]>(SAMPLE_ZERO_CURVE);

  const { portfolioComparison, curveError } = useMemo(() => {
    try {
      const rows = SAMPLE_BONDS.map((s) => {
        const ytmVal = priceBondFromYield(s.termSheet, s.defaultYieldAnnual);
        const curveVal = priceBondFromZeroCurve(s.termSheet, curveNodes);
        const basisDiff = curveVal.cleanPrice - ytmVal.cleanPrice;
        return {
          id: s.termSheet.id,
          name: s.termSheet.name,
          dayCount: s.termSheet.dayCount,
          inputYieldPct: s.defaultYieldAnnual * 100,
          ytmClean: ytmVal.cleanPrice,
          curveClean: curveVal.cleanPrice,
          impliedCurveYieldPct: curveVal.yieldAnnual * 100,
          basisDiff,
        };
      });
      return { portfolioComparison: rows, curveError: null as string | null };
    } catch (err) {
      return {
        portfolioComparison: [],
        curveError: err instanceof Error ? err.message : 'Invalid zero curve.',
      };
    }
  }, [curveNodes]);

  const scenarios = useMemo(() => {
    try {
      return runParallelYieldScenarios(activeBond, baseYieldPct / 100);
    } catch {
      return [];
    }
  }, [activeBond, baseYieldPct]);

  const handleUpdateNode = (idx: number, field: 'tenorYears' | 'zeroRate', val: number) => {
    setCurveNodes((prev) =>
      prev.map((n, i) => (i === idx ? { ...n, [field]: val } : n))
    );
  };

  const handleAddNode = () => {
    const maxTenor = curveNodes.reduce((m, n) => Math.max(m, n.tenorYears), 0);
    const nextTenor = Number((maxTenor + 5).toFixed(2));
    setCurveNodes((prev) => [
      ...prev,
      { tenorYears: nextTenor, zeroRate: 0.0745, label: `${nextTenor}Y` },
    ]);
  };

  const handleRemoveNode = (idx: number) => {
    if (curveNodes.length <= 2) return;
    setCurveNodes((prev) => prev.filter((_, i) => i !== idx));
  };

  // SVG Term Structure Plot Coordinates
  const sortedNodes = useMemo(
    () => [...curveNodes].sort((a, b) => a.tenorYears - b.tenorYears),
    [curveNodes]
  );

  const curveChart = useMemo(() => {
    const w = 520;
    const h = 200;
    const padL = 44;
    const padR = 16;
    const padT = 16;
    const padB = 28;
    const minT = 0;
    const maxT = Math.max(1, ...sortedNodes.map((n) => n.tenorYears));
    const ratesPct = sortedNodes.map((n) => n.zeroRate * 100);
    const minR = Math.min(...ratesPct) - 0.3;
    const maxR = Math.max(...ratesPct) + 0.3;
    const spanR = Math.max(0.5, maxR - minR);

    const pts = sortedNodes.map((n) => {
      const x = padL + ((n.tenorYears - minT) / (maxT - minT)) * (w - padL - padR);
      const y = h - padB - ((n.zeroRate * 100 - minR) / spanR) * (h - padT - padB);
      return { x, y, tenor: n.tenorYears, ratePct: n.zeroRate * 100 };
    });

    const pathD = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');

    return { w, h, padL, padR, padT, padB, minR, maxR, pts, pathD };
  }, [sortedNodes]);

  // SVG Price-Yield Convexity Chart
  const convexityChart = useMemo(() => {
    if (scenarios.length === 0) return null;
    const w = 520;
    const h = 210;
    const padL = 52;
    const padR = 18;
    const padT = 16;
    const padB = 30;
    const baseRow = scenarios.find((s) => s.shockBps === 0) ?? scenarios[Math.floor(scenarios.length / 2)];
    const minY = Math.min(...scenarios.map((s) => s.shockedYield * 100));
    const maxY = Math.max(...scenarios.map((s) => s.shockedYield * 100));
    const allPrices = scenarios.flatMap((s) => [
      s.dirtyPrice,
      baseRow.dirtyPrice + s.durationApproxChange,
    ]);
    const minP = Math.min(...allPrices) * 0.995;
    const maxP = Math.max(...allPrices) * 1.005;

    const toXY = (yieldPct: number, price: number) => ({
      x: padL + ((yieldPct - minY) / Math.max(0.01, maxY - minY)) * (w - padL - padR),
      y: h - padB - ((price - minP) / Math.max(1, maxP - minP)) * (h - padT - padB),
    });

    const exactPath = scenarios
      .map((s, i) => {
        const pt = toXY(s.shockedYield * 100, s.dirtyPrice);
        return `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
      })
      .join(' ');

    const linearPath = scenarios
      .map((s, i) => {
        const pt = toXY(s.shockedYield * 100, baseRow.dirtyPrice + s.durationApproxChange);
        return `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
      })
      .join(' ');

    const basePt = toXY(baseRow.shockedYield * 100, baseRow.dirtyPrice);

    return { w, h, padL, padB, padT, padR, minP, maxP, minY, maxY, exactPath, linearPath, basePt };
  }, [scenarios]);

  return (
    <div className="space-y-6">
      {curveError && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-center gap-3 text-sm text-red-800"
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600" aria-hidden="true" />
          <span>Zero-curve error: {curveError}</span>
        </div>
      )}

      {/* Top Split: Zero Curve Editor + Term Structure Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Zero-Coupon Yield Curve</h2>
              <p className="text-xs text-slate-500">Log-linear discount interpolation knots</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCurveNodes(SAMPLE_ZERO_CURVE)}
                className="px-2.5 py-1 text-xs font-medium text-slate-600 border border-slate-200 rounded-md hover:text-slate-900 cursor-pointer"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={handleAddNode}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
                <span>Add Knot</span>
              </button>
            </div>
          </div>

          <div className="mt-3 max-h-[300px] overflow-y-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-500 border-b border-slate-200">
                  <th className="py-2 text-left font-medium">Tenor (Yrs)</th>
                  <th className="py-2 text-left font-medium">Zero Rate (%)</th>
                  <th className="py-2 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {curveNodes.map((node, idx) => (
                  <tr key={`${node.label}-${idx}`}>
                    <td className="py-1.5 pr-2">
                      <input
                        aria-label={`Tenor years for knot ${idx + 1}`}
                        type="number"
                        step="0.25"
                        min="0.05"
                        value={node.tenorYears}
                        onChange={(e) =>
                          handleUpdateNode(idx, 'tenorYears', Number(e.target.value))
                        }
                        className="w-24 px-2 py-1 font-mono tabular-nums bg-slate-50 border border-slate-200 rounded"
                      />
                    </td>
                    <td className="py-1.5 pr-2">
                      <input
                        aria-label={`Zero rate percentage for knot ${idx + 1}`}
                        type="number"
                        step="0.05"
                        value={Number((node.zeroRate * 100).toFixed(4))}
                        onChange={(e) =>
                          handleUpdateNode(idx, 'zeroRate', Number(e.target.value) / 100)
                        }
                        className="w-28 px-2 py-1 font-mono tabular-nums bg-slate-50 border border-slate-200 rounded"
                      />
                    </td>
                    <td className="py-1.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveNode(idx)}
                        disabled={curveNodes.length <= 2}
                        aria-label={`Remove knot ${idx + 1}`}
                        className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Continuous Spot Term Structure & Price-Yield Convexity
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Zero-curve spot rates (top) and exact vs linear-duration repricing for {activeBond.name} (bottom)
            </p>
          </div>

          {/* Spot Curve SVG */}
          <svg
            viewBox={`0 0 ${curveChart.w} ${curveChart.h}`}
            className="w-full h-44 border border-slate-100 rounded-lg bg-slate-50/40"
            role="img"
            aria-label="Continuous Zero Coupon Term Structure Chart"
          >
            <line
              x1={curveChart.padL}
              y1={curveChart.h - curveChart.padB}
              x2={curveChart.w - curveChart.padR}
              y2={curveChart.h - curveChart.padB}
              stroke="#cbd5e1"
              strokeWidth="1"
            />
            <line
              x1={curveChart.padL}
              y1={curveChart.padT}
              x2={curveChart.padL}
              y2={curveChart.h - curveChart.padB}
              stroke="#cbd5e1"
              strokeWidth="1"
            />
            <text x="8" y={curveChart.padT + 8} className="fill-slate-500 text-[10px] font-mono">
              {curveChart.maxR.toFixed(2)}%
            </text>
            <text
              x="8"
              y={curveChart.h - curveChart.padB}
              className="fill-slate-500 text-[10px] font-mono"
            >
              {curveChart.minR.toFixed(2)}%
            </text>
            <path d={curveChart.pathD} fill="none" stroke="#1d4ed8" strokeWidth="2.2" />
            {curveChart.pts.map((p, idx) => (
              <g key={idx}>
                <circle cx={p.x} cy={p.y} r="3.5" fill="#1d4ed8" />
                <text
                  x={p.x}
                  y={curveChart.h - 10}
                  textAnchor="middle"
                  className="fill-slate-500 text-[9px] font-mono"
                >
                  {p.tenor}Y
                </text>
              </g>
            ))}
          </svg>

          {/* Convexity SVG */}
          {convexityChart && (
            <div>
              <div className="flex items-center justify-between text-xs text-slate-600 mb-1.5">
                <span className="font-medium">Convexity Curve (-200 bps to +200 bps)</span>
                <span className="font-mono text-[11px]">
                  Solid Blue: Exact DCF · Dashed Slate: Linear Duration Tangent
                </span>
              </div>
              <svg
                viewBox={`0 0 ${convexityChart.w} ${convexityChart.h}`}
                className="w-full h-44 border border-slate-100 rounded-lg bg-slate-50/40"
                role="img"
                aria-label="Bond Price-Yield Convexity Comparison Chart"
              >
                <line
                  x1={convexityChart.padL}
                  y1={convexityChart.h - convexityChart.padB}
                  x2={convexityChart.w - convexityChart.padR}
                  y2={convexityChart.h - convexityChart.padB}
                  stroke="#cbd5e1"
                  strokeWidth="1"
                />
                <line
                  x1={convexityChart.padL}
                  y1={convexityChart.padT}
                  x2={convexityChart.padL}
                  y2={convexityChart.h - convexityChart.padB}
                  stroke="#cbd5e1"
                  strokeWidth="1"
                />
                <text x="6" y={convexityChart.padT + 8} className="fill-slate-500 text-[10px] font-mono">
                  {convexityChart.maxP.toFixed(0)}
                </text>
                <text
                  x="6"
                  y={convexityChart.h - convexityChart.padB}
                  className="fill-slate-500 text-[10px] font-mono"
                >
                  {convexityChart.minP.toFixed(0)}
                </text>
                <path
                  d={convexityChart.linearPath}
                  fill="none"
                  stroke="#64748b"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
                <path d={convexityChart.exactPath} fill="none" stroke="#1d4ed8" strokeWidth="2.2" />
                <circle
                  cx={convexityChart.basePt.x}
                  cy={convexityChart.basePt.y}
                  r="4.5"
                  fill="#0f172a"
                />
              </svg>
            </div>
          )}
        </section>
      </div>

      {/* Zero-Curve vs YTM Portfolio Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Portfolio Zero-Curve vs Flat-YTM Valuation
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Prices all six sample instruments using continuous log-linear discount interpolation
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
              <tr>
                <th className="py-2.5 px-4">Instrument</th>
                <th className="py-2.5 px-4">Convention</th>
                <th className="py-2.5 px-4 text-right">Flat YTM</th>
                <th className="py-2.5 px-4 text-right">YTM Clean Price</th>
                <th className="py-2.5 px-4 text-right">Zero-Curve Clean</th>
                <th className="py-2.5 px-4 text-right">Implied YTM</th>
                <th className="py-2.5 px-4 text-right">Curve Basis</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {portfolioComparison.map((row) => (
                <tr key={row.id} className="h-10 hover:bg-slate-50">
                  <td className="py-2 px-4 font-medium text-slate-900">{row.name}</td>
                  <td className="py-2 px-4 font-mono text-slate-500">{row.dayCount}</td>
                  <td className="py-2 px-4 font-mono tabular-nums text-right">
                    {row.inputYieldPct.toFixed(2)}%
                  </td>
                  <td className="py-2 px-4 font-mono tabular-nums text-right">
                    {row.ytmClean.toFixed(4)}
                  </td>
                  <td className="py-2 px-4 font-mono tabular-nums text-right font-semibold text-slate-900">
                    {row.curveClean.toFixed(4)}
                  </td>
                  <td className="py-2 px-4 font-mono tabular-nums text-right text-blue-700">
                    {row.impliedCurveYieldPct.toFixed(4)}%
                  </td>
                  <td
                    className={`py-2 px-4 font-mono tabular-nums text-right ${
                      row.basisDiff >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {row.basisDiff >= 0 ? '+' : ''}
                    {row.basisDiff.toFixed(4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Parallel Yield Shock Scenario Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Parallel Yield Shock Matrix — {activeBond.name}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Exact repricing compared against 1st-order Duration and 2nd-order Duration+Convexity Taylor approximations
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
              <tr>
                <th className="py-2.5 px-4">Shock (bps)</th>
                <th className="py-2.5 px-4 text-right">Shocked YTM</th>
                <th className="py-2.5 px-4 text-right">Clean Price</th>
                <th className="py-2.5 px-4 text-right">Dirty Price</th>
                <th className="py-2.5 px-4 text-right">Exact Δ Price</th>
                <th className="py-2.5 px-4 text-right">Dur Approx Δ</th>
                <th className="py-2.5 px-4 text-right">Dur+Conv Approx Δ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {scenarios.map((s) => (
                <tr
                  key={s.shockBps}
                  className={`h-10 ${s.shockBps === 0 ? 'bg-slate-50 font-semibold' : 'hover:bg-slate-50'}`}
                >
                  <td className="py-2 px-4 font-mono tabular-nums">
                    {s.shockBps > 0 ? `+${s.shockBps}` : s.shockBps} bps
                  </td>
                  <td className="py-2 px-4 font-mono tabular-nums text-right">
                    {(s.shockedYield * 100).toFixed(2)}%
                  </td>
                  <td className="py-2 px-4 font-mono tabular-nums text-right">
                    {s.cleanPrice.toFixed(4)}
                  </td>
                  <td className="py-2 px-4 font-mono tabular-nums text-right">
                    {s.dirtyPrice.toFixed(4)}
                  </td>
                  <td
                    className={`py-2 px-4 font-mono tabular-nums text-right ${
                      s.priceChange > 0
                        ? 'text-emerald-700'
                        : s.priceChange < 0
                        ? 'text-red-700'
                        : 'text-slate-600'
                    }`}
                  >
                    {s.priceChange >= 0 ? '+' : ''}
                    {s.priceChange.toFixed(4)} ({s.priceChangePct >= 0 ? '+' : ''}
                    {s.priceChangePct.toFixed(2)}%)
                  </td>
                  <td className="py-2 px-4 font-mono tabular-nums text-right text-slate-600">
                    {s.durationApproxChange >= 0 ? '+' : ''}
                    {s.durationApproxChange.toFixed(4)}
                  </td>
                  <td className="py-2 px-4 font-mono tabular-nums text-right text-slate-800">
                    {s.durationConvexityApproxChange >= 0 ? '+' : ''}
                    {s.durationConvexityApproxChange.toFixed(4)}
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
