import { useMemo, useState } from 'react';
import { Download, RotateCcw, AlertCircle } from 'lucide-react';
import {
  BondTermSheet,
  BusinessDayConvention,
  DayCountConvention,
  Frequency,
  SAMPLE_BONDS,
  ValuationResult,
  priceBondFromYield,
  solveYieldFromPrice,
} from '../engine/index';

interface PricerWorkspaceProps {
  selectedSampleIndex: number;
  onSelectSample: (index: number) => void;
  bond: BondTermSheet;
  onChangeBond: (next: BondTermSheet) => void;
  yieldInputPct: number;
  onChangeYieldPct: (pct: number) => void;
  onResetSample: () => void;
}

const DAY_COUNTS: Array<{ value: DayCountConvention; label: string }> = [
  { value: 'ACT/ACT_ICMA', label: 'ACT/ACT ICMA' },
  { value: '30/360_US', label: '30/360 US' },
  { value: '30E/360', label: '30E/360 Eurobond' },
  { value: 'ACT/365F', label: 'ACT/365 Fixed' },
  { value: 'ACT/360', label: 'ACT/360' },
];

const BIZ_DAY_CONVENTIONS: Array<{ value: BusinessDayConvention; label: string }> = [
  { value: 'MODIFIED_FOLLOWING', label: 'Modified Following' },
  { value: 'FOLLOWING', label: 'Following' },
  { value: 'PRECEDING', label: 'Preceding' },
  { value: 'UNADJUSTED', label: 'Unadjusted' },
];

export function PricerWorkspace({
  selectedSampleIndex,
  onSelectSample,
  bond,
  onChangeBond,
  yieldInputPct,
  onChangeYieldPct,
  onResetSample,
}: PricerWorkspaceProps) {
  const [solveMode, setSolveMode] = useState<'FROM_YIELD' | 'FROM_CLEAN_PRICE'>('FROM_YIELD');
  const [targetCleanPrice, setTargetCleanPrice] = useState<number>(1000);
  const [cashFlowFilter, setCashFlowFilter] = useState<'ACTIVE' | 'ALL'>('ACTIVE');

  const { valuation, errorMsg } = useMemo<{
    valuation: ValuationResult | null;
    errorMsg: string | null;
  }>(() => {
    try {
      if (solveMode === 'FROM_YIELD') {
        return {
          valuation: priceBondFromYield(bond, yieldInputPct / 100),
          errorMsg: null,
        };
      }
      return {
        valuation: solveYieldFromPrice(bond, targetCleanPrice, 'CLEAN'),
        errorMsg: null,
      };
    } catch (err) {
      return {
        valuation: null,
        errorMsg: err instanceof Error ? err.message : 'Invalid valuation input.',
      };
    }
  }, [bond, solveMode, yieldInputPct, targetCleanPrice]);

  const handleDownloadScheduleCsv = () => {
    if (!valuation) return;
    const headers = [
      'Period',
      'Status',
      'AccrualStart',
      'AccrualEnd',
      'PaymentDate',
      'OpeningPrincipal',
      'CouponRate',
      'AccrualFraction',
      'CouponAmount',
      'PrincipalRepayment',
      'TotalCashFlow',
      'TimeYears',
      'DiscountFactor',
      'PresentValue',
    ];
    const rows = valuation.cashFlows.map((cf) =>
      [
        cf.periodIndex,
        cf.isSettled ? 'Settled' : cf.isStub ? 'Stub' : 'Active',
        cf.accrualStart,
        cf.accrualEnd,
        cf.paymentDate,
        cf.openingPrincipal.toFixed(6),
        cf.couponRate.toFixed(8),
        cf.accrualFraction.toFixed(10),
        cf.couponAmount.toFixed(6),
        cf.principalRepayment.toFixed(6),
        cf.totalCashFlow.toFixed(6),
        cf.timeFromSettlementYears.toFixed(8),
        cf.discountFactor.toFixed(10),
        cf.presentValue.toFixed(6),
      ].join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${bond.id.toLowerCase()}-cashflows.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const displayedFlows = useMemo(() => {
    if (!valuation) return [];
    if (cashFlowFilter === 'ALL') return valuation.cashFlows;
    return valuation.cashFlows.filter((f) => !f.isSettled);
  }, [valuation, cashFlowFilter]);

  const activeSampleMeta = SAMPLE_BONDS[selectedSampleIndex];

  return (
    <div className="space-y-6">
      {/* Instrument Preset Selector Strip */}
      <section aria-label="Sample Instrument Selector" className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              {bond.name}
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              {activeSampleMeta.category}
              <span aria-hidden="true" className="mx-1.5">·</span>
              <span className="font-mono">{bond.isin}</span>
              <span aria-hidden="true" className="mx-1.5">·</span>
              <span>{bond.dayCount.replace('_', ' ')}</span>
              <span aria-hidden="true" className="mx-1.5">·</span>
              <span>{bond.frequency}x/year</span>
              <span aria-hidden="true" className="mx-1.5">·</span>
              <span>Settlement {bond.settlementDate}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg">
            {SAMPLE_BONDS.map((s, idx) => {
              const active = idx === selectedSampleIndex;
              return (
                <button
                  key={s.termSheet.id}
                  type="button"
                  onClick={() => onSelectSample(idx)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {s.category}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-center gap-3 text-sm text-red-800"
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600" aria-hidden="true" />
          <span>Validation error: {errorMsg}</span>
        </div>
      )}

      {/* Full-Width 5-Column KPI Valuation Strip */}
      <section aria-label="Valuation Summary" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Clean Price</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {valuation ? valuation.cleanPrice.toFixed(4) : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {valuation ? `${valuation.cleanPricePctOfPar.toFixed(4)}% of par` : '—'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Dirty Price</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {valuation ? valuation.dirtyPrice.toFixed(4) : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {valuation ? `Accrued ${valuation.accruedInterest.toFixed(4)}` : '—'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">
            {solveMode === 'FROM_CLEAN_PRICE' ? 'Solved YTM (Annual)' : 'Yield to Maturity'}
          </p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-blue-700">
            {valuation ? `${(valuation.yieldAnnual * 100).toFixed(4)}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {valuation
              ? valuation.solveIterations
                ? `${valuation.solveIterations} iters · res ${valuation.priceResidual?.toExponential(1)}`
                : `Current Yield ${(valuation.currentYield * 100).toFixed(3)}%`
              : '—'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Modified Duration</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {valuation ? valuation.modifiedDuration.toFixed(4) : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {valuation ? `Macaulay ${valuation.macaulayDuration.toFixed(4)} yrs` : '—'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 col-span-2 sm:col-span-1">
          <p className="text-xs font-medium text-slate-500">DV01 & Convexity</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {valuation ? valuation.dv01.toFixed(4) : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {valuation
              ? `Conv ${valuation.convexity.toFixed(2)} · Elast ${valuation.yieldPriceElasticity.toFixed(4)}`
              : '—'}
          </p>
        </div>
      </section>

      {/* Main 2-Column Split: Term Sheet Parameters + Deterministic Cash-Flow Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Term Sheet & Pricing Mode Controls */}
        <section
          aria-label="Term Sheet Parameters"
          className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-5"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">Term Sheet & Inputs</h2>
            <button
              type="button"
              onClick={onResetSample}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Reset</span>
            </button>
          </div>

          {/* Pricing Direction Toggle */}
          <div>
            <span className="block text-xs font-medium text-slate-600 mb-1.5">
              Calculation Mode
            </span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setSolveMode('FROM_YIELD')}
                className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  solveMode === 'FROM_YIELD'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Yield to Price
              </button>
              <button
                type="button"
                onClick={() => {
                  if (valuation) setTargetCleanPrice(Number(valuation.cleanPrice.toFixed(4)));
                  setSolveMode('FROM_CLEAN_PRICE');
                }}
                className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  solveMode === 'FROM_CLEAN_PRICE'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Clean Price to Yield
              </button>
            </div>
          </div>

          {/* Yield or Clean Price Input */}
          {solveMode === 'FROM_YIELD' ? (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="ytm-input" className="text-xs font-medium text-slate-600">
                  Annualized Yield (%)
                </label>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {(yieldInputPct * 100).toFixed(0)} bps
                </span>
              </div>
              <input
                id="ytm-input"
                type="number"
                step="0.05"
                value={yieldInputPct}
                onChange={(e) => onChangeYieldPct(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              />
              <input
                aria-label="Annualized Yield Slider"
                type="range"
                min="-2"
                max="18"
                step="0.05"
                value={yieldInputPct}
                onChange={(e) => onChangeYieldPct(Number(e.target.value))}
                className="mt-2 w-full accent-blue-700 cursor-pointer"
              />
            </div>
          ) : (
            <div>
              <label htmlFor="clean-price-input" className="block text-xs font-medium text-slate-600 mb-1">
                Target Clean Price ({bond.currency})
              </label>
              <input
                id="clean-price-input"
                type="number"
                step="0.25"
                min="1"
                value={targetCleanPrice}
                onChange={(e) => setTargetCleanPrice(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              />
              <p className="mt-1 text-xs text-slate-500">
                Safeguarded Newton-Bisection solver recovers YTM to 10⁻¹¹ price tolerance.
              </p>
            </div>
          )}

          {/* Core Term Sheet Fields */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="face-input" className="block text-xs font-medium text-slate-600 mb-1">
                Face Value
              </label>
              <input
                id="face-input"
                type="number"
                min="1"
                step="100"
                value={bond.faceValue}
                onChange={(e) =>
                  onChangeBond({ ...bond, faceValue: Math.max(1, Number(e.target.value)) })
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label htmlFor="coupon-input" className="block text-xs font-medium text-slate-600 mb-1">
                Coupon Rate (%)
              </label>
              <input
                id="coupon-input"
                type="number"
                min="0"
                max="50"
                step="0.05"
                value={Number((bond.couponRate * 100).toFixed(4))}
                onChange={(e) =>
                  onChangeBond({
                    ...bond,
                    couponRate: Math.max(0, Number(e.target.value) / 100),
                  })
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label htmlFor="freq-select" className="block text-xs font-medium text-slate-600 mb-1">
                Frequency
              </label>
              <select
                id="freq-select"
                value={bond.frequency}
                onChange={(e) =>
                  onChangeBond({ ...bond, frequency: Number(e.target.value) as Frequency })
                }
                className="w-full px-2.5 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              >
                <option value={1}>Annual (1x)</option>
                <option value={2}>Semi-Annual (2x)</option>
                <option value={4}>Quarterly (4x)</option>
                <option value={12}>Monthly (12x)</option>
              </select>
            </div>

            <div>
              <label htmlFor="dc-select" className="block text-xs font-medium text-slate-600 mb-1">
                Day Count
              </label>
              <select
                id="dc-select"
                value={bond.dayCount}
                onChange={(e) =>
                  onChangeBond({ ...bond, dayCount: e.target.value as DayCountConvention })
                }
                className="w-full px-2.5 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              >
                {DAY_COUNTS.map((dc) => (
                  <option key={dc.value} value={dc.value}>
                    {dc.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="settle-input" className="block text-xs font-medium text-slate-600 mb-1">
                Settlement Date
              </label>
              <input
                id="settle-input"
                type="date"
                value={bond.settlementDate}
                onChange={(e) => onChangeBond({ ...bond, settlementDate: e.target.value })}
                className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label htmlFor="maturity-input" className="block text-xs font-medium text-slate-600 mb-1">
                Maturity Date
              </label>
              <input
                id="maturity-input"
                type="date"
                value={bond.maturityDate}
                onChange={(e) => onChangeBond({ ...bond, maturityDate: e.target.value })}
                className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 items-end">
            <div>
              <label htmlFor="bdc-select" className="block text-xs font-medium text-slate-600 mb-1">
                Business-Day Roll
              </label>
              <select
                id="bdc-select"
                value={bond.businessDayConvention}
                onChange={(e) =>
                  onChangeBond({
                    ...bond,
                    businessDayConvention: e.target.value as BusinessDayConvention,
                  })
                }
                className="w-full px-2.5 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              >
                {BIZ_DAY_CONVENTIONS.map((b) => (
                  <option key={b.value} value={b.value}>
                    {b.label}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center gap-2 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={bond.eomRule}
                onChange={(e) => onChangeBond({ ...bond, eomRule: e.target.checked })}
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-700"
              />
              <span>Preserve EOM</span>
            </label>
          </div>

          {/* Term-sheet structural notes */}
          <div className="pt-3 border-t border-slate-200 text-xs text-slate-500 space-y-1.5">
            <p>{activeSampleMeta.notes}</p>
            {bond.stepCoupons && bond.stepCoupons.length > 0 && (
              <p className="font-mono text-slate-700">
                Step Coupons:{' '}
                {bond.stepCoupons
                  .map((sc) => `${sc.effectiveDate} -> ${(sc.annualRate * 100).toFixed(2)}%`)
                  .join(' · ')}
              </p>
            )}
            {bond.amortizationSchedule && bond.amortizationSchedule.length > 0 && (
              <p className="font-mono text-slate-700">
                Amortization steps: {bond.amortizationSchedule.length} scheduled paydowns
              </p>
            )}
          </div>
        </section>

        {/* Right Column: Cash-Flow Schedule & Discounting Ledger */}
        <section
          aria-label="Cash-Flow Schedule"
          className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Deterministic Cash-Flow Schedule
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                50-digit Decimal DCF · {valuation ? valuation.cashFlows.length : 0} total periods
                <span aria-hidden="true" className="mx-1.5">·</span>
                {valuation ? valuation.cashFlows.filter((c) => !c.isSettled).length : 0} future claims
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setCashFlowFilter('ACTIVE')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    cashFlowFilter === 'ACTIVE'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Future Only
                </button>
                <button
                  type="button"
                  onClick={() => setCashFlowFilter('ALL')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    cashFlowFilter === 'ALL'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All Periods
                </button>
              </div>

              <button
                type="button"
                onClick={handleDownloadScheduleCsv}
                disabled={!valuation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>CSV</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[560px]">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10">
                <tr className="text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 px-3">#</th>
                  <th className="py-2.5 px-3">Payment Date</th>
                  <th className="py-2.5 px-3">Accrual Window</th>
                  <th className="py-2.5 px-3 text-right">Rate</th>
                  <th className="py-2.5 px-3 text-right">Frac</th>
                  <th className="py-2.5 px-3 text-right">Coupon</th>
                  <th className="py-2.5 px-3 text-right">Principal</th>
                  <th className="py-2.5 px-3 text-right">DF</th>
                  <th className="py-2.5 px-3 text-right">PV</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {displayedFlows.map((cf) => (
                  <tr
                    key={cf.periodIndex}
                    className={`h-10 transition-colors ${
                      cf.isSettled
                        ? 'bg-slate-50/70 text-slate-400'
                        : 'hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <td className="py-2 px-3 font-mono tabular-nums">
                      {cf.periodIndex}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                      <span>{cf.paymentDate}</span>
                      {cf.isSettled && (
                        <span className="ml-2 text-[11px] text-slate-400 font-sans">Settled</span>
                      )}
                      {!cf.isSettled && cf.isStub && (
                        <span className="ml-2 text-[11px] text-amber-700 font-sans font-medium">
                          Stub
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {cf.accrualStart} → {cf.accrualEnd}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right">
                      {(cf.couponRate * 100).toFixed(2)}%
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right">
                      {cf.accrualFraction.toFixed(6)}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right">
                      {cf.couponAmount.toFixed(2)}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right">
                      {cf.principalRepayment > 0 ? cf.principalRepayment.toFixed(2) : '0.00'}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-500">
                      {cf.isSettled ? '—' : cf.discountFactor.toFixed(6)}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right font-semibold text-slate-900">
                      {cf.isSettled ? '—' : cf.presentValue.toFixed(4)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
