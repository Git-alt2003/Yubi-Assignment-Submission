import { useState } from 'react';
import {
  BondTermSheet,
  SAMPLE_BONDS,
  SAMPLE_DEMAND_DATASETS,
  SAMPLE_ZERO_CURVE,
  estimateDemandElasticity,
  priceBondFromYield,
  priceBondFromZeroCurve,
  runInvariantSuite,
} from './engine/index';
import { TopNav, WorkspaceTab } from './components/TopNav';
import { PricerWorkspace } from './components/PricerWorkspace';
import { CurveScenariosView } from './components/CurveScenariosView';
import { DemandElasticityView } from './components/DemandElasticityView';
import { InvariantsBenchmarksView } from './components/InvariantsBenchmarksView';
import { DocsSubmissionView } from './components/DocsSubmissionView';

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('pricer');
  const [selectedSampleIndex, setSelectedSampleIndex] = useState<number>(0);
  const [bond, setBond] = useState<BondTermSheet>(() => structuredClone(SAMPLE_BONDS[0].termSheet));
  const [yieldInputPct, setYieldInputPct] = useState<number>(() =>
    Number((SAMPLE_BONDS[0].defaultYieldAnnual * 100).toFixed(4))
  );

  const handleSelectSample = (index: number) => {
    const sample = SAMPLE_BONDS[index];
    if (!sample) return;
    setSelectedSampleIndex(index);
    setBond(structuredClone(sample.termSheet));
    setYieldInputPct(Number((sample.defaultYieldAnnual * 100).toFixed(4)));
  };

  const handleResetSample = () => {
    handleSelectSample(selectedSampleIndex);
  };

  const handleExportReport = () => {
    const activeValuation = priceBondFromYield(bond, yieldInputPct / 100);
    const portfolioYieldValuations = SAMPLE_BONDS.map((s) =>
      priceBondFromYield(s.termSheet, s.defaultYieldAnnual)
    );
    const portfolioCurveValuations = SAMPLE_BONDS.map((s) =>
      priceBondFromZeroCurve(s.termSheet, SAMPLE_ZERO_CURVE)
    );
    const elasticity = estimateDemandElasticity(
      SAMPLE_DEMAND_DATASETS.primaryBookbuild.observations
    );
    const invariants = runInvariantSuite();

    const payload = {
      generatedAt: new Date().toISOString(),
      precisionDigits: 50,
      activeInstrument: activeValuation,
      portfolioYieldValuations,
      portfolioCurveValuations,
      demandElasticity: elasticity,
      invariants,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `precisionbond-valuation-report-${bond.id.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onExportReport={handleExportReport}
      />

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {activeTab === 'pricer' && (
          <PricerWorkspace
            selectedSampleIndex={selectedSampleIndex}
            onSelectSample={handleSelectSample}
            bond={bond}
            onChangeBond={setBond}
            yieldInputPct={yieldInputPct}
            onChangeYieldPct={setYieldInputPct}
            onResetSample={handleResetSample}
          />
        )}

        {activeTab === 'curve' && (
          <CurveScenariosView activeBond={bond} baseYieldPct={yieldInputPct} />
        )}

        {activeTab === 'demand' && <DemandElasticityView />}

        {activeTab === 'invariants' && <InvariantsBenchmarksView />}

        {activeTab === 'docs' && <DocsSubmissionView />}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>PrecisionBond · Deterministic 50-Digit Fixed-Income Pricing Engine</span>
          <span>All supplied bond term sheets, curves, and demand schedules are synthetic.</span>
        </div>
      </footer>
    </div>
  );
}
