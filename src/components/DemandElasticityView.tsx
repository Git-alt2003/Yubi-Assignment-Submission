import { useMemo, useState } from 'react';
import { Plus, Trash2, AlertCircle } from 'lucide-react';
import {
  DemandElasticityResult,
  DemandObservation,
  SAMPLE_DEMAND_DATASETS,
  estimateDemandElasticity,
} from '../engine/index';

export function DemandElasticityView() {
  const [datasetKey, setDatasetKey] = useState<string>('primaryBookbuild');
  const [observations, setObservations] = useState<DemandObservation[]>(
    SAMPLE_DEMAND_DATASETS.primaryBookbuild.observations
  );

  const handleSelectDataset = (key: string) => {
    setDatasetKey(key);
    const found = SAMPLE_DEMAND_DATASETS[key];
    if (found) setObservations(found.observations);
  };

  const { result, errorMsg } = useMemo<{
    result: DemandElasticityResult | null;
    errorMsg: string | null;
  }>(() => {
    try {
      return { result: estimateDemandElasticity(observations), errorMsg: null };
    } catch (err) {
      return {
        result: null,
        errorMsg: err instanceof Error ? err.message : 'Unable to estimate demand elasticity.',
      };
    }
  }, [observations]);

  const handleUpdateObs = (idx: number, field: 'label' | 'price' | 'quantity', val: string) => {
    setDatasetKey('custom');
    setObservations((prev) =>
      prev.map((row, i) =>
        i === idx
          ? {
              ...row,
              [field]: field === 'label' ? val : Number(val),
            }
          : row
      )
    );
  };

  const handleAddRow = () => {
    setDatasetKey('custom');
    const last = observations[observations.length - 1];
    const nextPrice = last ? Number((last.price + 0.5).toFixed(2)) : 100;
    const nextQty = last ? Math.max(10, Number((last.quantity * 0.94).toFixed(1))) : 300;
    setObservations((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        label: `Bid Bucket ${nextPrice.toFixed(2)}`,
        price: nextPrice,
        quantity: nextQty,
      },
    ]);
  };

  const handleRemoveRow = (idx: number) => {
    if (observations.length <= 2) return;
    setDatasetKey('custom');
    setObservations((prev) => prev.filter((_, i) => i !== idx));
  };

  const chart = useMemo(() => {
    if (!result || result.fittedPoints.length === 0) return null;
    const w = 520;
    const h = 230;
    const padL = 52;
    const padR = 20;
    const padT = 18;
    const padB = 32;

    const allP = [
      ...result.fittedPoints.map((p) => p.price),
      ...result.curveSamples.map((c) => c.price),
    ];
    const allQ = [
      ...result.fittedPoints.map((p) => p.actualQuantity),
      ...result.curveSamples.map((c) => c.predictedQuantity),
    ];

    const minP = Math.min(...allP);
    const maxP = Math.max(...allP);
    const minQ = Math.min(...allQ) * 0.96;
    const maxQ = Math.max(...allQ) * 1.04;

    const toXY = (p: number, q: number) => ({
      x: padL + ((p - minP) / Math.max(0.01, maxP - minP)) * (w - padL - padR),
      y: h - padB - ((q - minQ) / Math.max(0.01, maxQ - minQ)) * (h - padT - padB),
    });

    const curvePath = result.curveSamples
      .map((c, idx) => {
        const pt = toXY(c.price, c.predictedQuantity);
        return `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
      })
      .join(' ');

    const scatter = result.fittedPoints.map((p) => ({
      ...toXY(p.price, p.actualQuantity),
      label: p.label,
      price: p.price,
      qty: p.actualQuantity,
    }));

    return { w, h, padL, padR, padT, padB, minP, maxP, minQ, maxQ, curvePath, scatter };
  }, [result]);

  return (
    <div className="space-y-6">
      {/* Header & Dataset Preset Switcher */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Descriptive Price Elasticity of Demand
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Log-log OLS estimator: ln(Q) = α + ε · ln(P) · Synthetic primary bookbuild & auction data (non-causal descriptive fit)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg">
            {Object.entries(SAMPLE_DEMAND_DATASETS).map(([key, ds]) => (
              <button
                key={key}
                type="button"
                onClick={() => handleSelectDataset(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  datasetKey === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {ds.name}
              </button>
            ))}
          </div>
        </div>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-center gap-3 text-sm text-red-800"
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {result && result.isDegenerate && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900">
          Degenerate distribution detected: {result.degenerateReason}
        </div>
      )}

      {/* Regression KPIs */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Price Elasticity (ε)</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-blue-700">
            {result ? result.elasticity.toFixed(4) : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {result ? result.regime.replace('_', ' ') : '—'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Goodness of Fit (R²)</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {result ? result.rSquared.toFixed(4) : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {result ? `Adj R² ${result.adjustedRSquared.toFixed(4)}` : '—'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Standard Error (SE)</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {result ? result.standardError.toFixed(4) : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {result ? `t-stat ${result.tStatistic.toFixed(2)}` : '—'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Intercept (α)</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {result ? result.interceptAlpha.toFixed(4) : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">ln(Q) at ln(P)=0</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 col-span-2 sm:col-span-1">
          <p className="text-xs font-medium text-slate-500">Mean Abs Pct Error</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {result ? `${result.mapePct.toFixed(3)}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {result ? `${result.observationCount} observations` : '—'}
          </p>
        </div>
      </section>

      {/* Main Split: Editable Observations + Demand Curve Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Order-Book Observations</h2>
              <p className="text-xs text-slate-500">Edit bid prices & subscribed quantities</p>
            </div>
            <button
              type="button"
              onClick={handleAddRow}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              <span>Add Row</span>
            </button>
          </div>

          <div className="mt-3 max-h-[340px] overflow-y-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-500 border-b border-slate-200">
                  <th className="py-2 text-left font-medium">Bucket</th>
                  <th className="py-2 text-right font-medium">Price</th>
                  <th className="py-2 text-right font-medium">Quantity</th>
                  <th className="py-2 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {observations.map((obs, idx) => (
                  <tr key={obs.id}>
                    <td className="py-1.5 pr-2">
                      <input
                        aria-label={`Label row ${idx + 1}`}
                        type="text"
                        value={obs.label}
                        onChange={(e) => handleUpdateObs(idx, 'label', e.target.value)}
                        className="w-full px-2 py-1 bg-slate-50 border border-slate-200 rounded text-xs"
                      />
                    </td>
                    <td className="py-1.5 px-1 text-right">
                      <input
                        aria-label={`Price row ${idx + 1}`}
                        type="number"
                        step="0.25"
                        value={obs.price}
                        onChange={(e) => handleUpdateObs(idx, 'price', e.target.value)}
                        className="w-20 px-2 py-1 text-right font-mono tabular-nums bg-slate-50 border border-slate-200 rounded"
                      />
                    </td>
                    <td className="py-1.5 px-1 text-right">
                      <input
                        aria-label={`Quantity row ${idx + 1}`}
                        type="number"
                        step="1"
                        value={obs.quantity}
                        onChange={(e) => handleUpdateObs(idx, 'quantity', e.target.value)}
                        className="w-20 px-2 py-1 text-right font-mono tabular-nums bg-slate-50 border border-slate-200 rounded"
                      />
                    </td>
                    <td className="py-1.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(idx)}
                        disabled={observations.length <= 2}
                        aria-label={`Delete row ${idx + 1}`}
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

        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Observed Bids vs Power-Law Demand Fit
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Blue curve: Q(P) = exp(α) · P^ε · Slate points: observed order-book volume
            </p>
          </div>

          {chart && (
            <svg
              viewBox={`0 0 ${chart.w} ${chart.h}`}
              className="w-full h-56 border border-slate-100 rounded-lg bg-slate-50/40"
              role="img"
              aria-label="Bond Demand Elasticity Fitted Curve"
            >
              <line
                x1={chart.padL}
                y1={chart.h - chart.padB}
                x2={chart.w - chart.padR}
                y2={chart.h - chart.padB}
                stroke="#cbd5e1"
                strokeWidth="1"
              />
              <line
                x1={chart.padL}
                y1={chart.padT}
                x2={chart.padL}
                y2={chart.h - chart.padB}
                stroke="#cbd5e1"
                strokeWidth="1"
              />
              <text x="6" y={chart.padT + 8} className="fill-slate-500 text-[10px] font-mono">
                {chart.maxQ.toFixed(0)}
              </text>
              <text
                x="6"
                y={chart.h - chart.padB}
                className="fill-slate-500 text-[10px] font-mono"
              >
                {chart.minQ.toFixed(0)}
              </text>
              <text
                x={chart.padL}
                y={chart.h - 10}
                className="fill-slate-500 text-[10px] font-mono"
              >
                P={chart.minP.toFixed(2)}
              </text>
              <text
                x={chart.w - chart.padR}
                y={chart.h - 10}
                textAnchor="end"
                className="fill-slate-500 text-[10px] font-mono"
              >
                P={chart.maxP.toFixed(2)}
              </text>
              {chart.curvePath && (
                <path d={chart.curvePath} fill="none" stroke="#1d4ed8" strokeWidth="2.2" />
              )}
              {chart.scatter.map((pt, idx) => (
                <circle
                  key={idx}
                  cx={pt.x}
                  cy={pt.y}
                  r="4"
                  fill="#0f172a"
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
              ))}
            </svg>
          )}

          {result && (
            <div className="overflow-x-auto border-t border-slate-200 pt-3">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-200">
                    <th className="py-1.5">Bucket</th>
                    <th className="py-1.5 text-right">Price</th>
                    <th className="py-1.5 text-right">Actual Q</th>
                    <th className="py-1.5 text-right">Fitted Q</th>
                    <th className="py-1.5 text-right">Residual %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {result.fittedPoints.map((fp) => (
                    <tr key={fp.id} className="h-8">
                      <td className="py-1 font-sans text-slate-700">{fp.label}</td>
                      <td className="py-1 text-right">{fp.price.toFixed(2)}</td>
                      <td className="py-1 text-right">{fp.actualQuantity.toFixed(2)}</td>
                      <td className="py-1 text-right text-blue-700">{fp.predictedQuantity.toFixed(2)}</td>
                      <td className="py-1 text-right text-slate-600">
                        {fp.residualPct >= 0 ? '+' : ''}
                        {fp.residualPct.toFixed(3)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
