import { BondTermSheet, DemandObservation, ZeroCurveNode } from './types';

export interface SampleInstrument {
  termSheet: BondTermSheet;
  defaultYieldAnnual: number;
  category: string;
  notes: string;
}

export const SYNTHETIC_HOLIDAYS: string[] = [
  '2026-01-01',
  '2026-01-26',
  '2026-04-03',
  '2026-08-15',
  '2026-10-02',
  '2026-12-25',
  '2027-01-01',
  '2027-01-26',
  '2028-01-26',
  '2029-01-26',
  '2030-01-26',
];

export const SAMPLE_BONDS: SampleInstrument[] = [
  {
    category: 'Sovereign Benchmark',
    notes: 'Semi-annual ACT/ACT ICMA sovereign benchmark with modified-following roll.',
    defaultYieldAnnual: 0.0684,
    termSheet: {
      id: 'SYN-IN-10Y-718',
      name: '7.18% Sovereign Benchmark 2033',
      isin: 'IN0020230085',
      currency: 'INR',
      faceValue: 1000,
      couponRate: 0.0718,
      frequency: 2,
      dayCount: 'ACT/ACT_ICMA',
      businessDayConvention: 'MODIFIED_FOLLOWING',
      issueDate: '2023-08-14',
      maturityDate: '2033-08-14',
      settlementDate: '2026-12-07',
      eomRule: true,
      holidays: SYNTHETIC_HOLIDAYS,
    },
  },
  {
    category: 'Step-Up Corporate',
    notes: 'Corporate senior secured note with step-up coupon schedule and 30/360 US convention.',
    defaultYieldAnnual: 0.0845,
    termSheet: {
      id: 'SYN-CORP-STEP-31',
      name: '8.10% -> 8.85% Step-Up Senior Note 2031',
      isin: 'INE001A07SYN2',
      currency: 'INR',
      faceValue: 1000,
      couponRate: 0.081,
      frequency: 2,
      dayCount: '30/360_US',
      businessDayConvention: 'FOLLOWING',
      issueDate: '2024-06-30',
      maturityDate: '2031-06-30',
      settlementDate: '2026-12-07',
      eomRule: true,
      holidays: SYNTHETIC_HOLIDAYS,
      stepCoupons: [
        { effectiveDate: '2027-06-30', annualRate: 0.085 },
        { effectiveDate: '2029-06-30', annualRate: 0.0885 },
      ],
    },
  },
  {
    category: 'Amortizing Infrastructure',
    notes: 'Quarterly ACT/365F infrastructure debenture with scheduled principal paydowns.',
    defaultYieldAnnual: 0.0792,
    termSheet: {
      id: 'SYN-INFRA-AMORT-29',
      name: '8.40% Amortizing Infra Bond 2029',
      isin: 'INE020B08SYN3',
      currency: 'INR',
      faceValue: 1000,
      couponRate: 0.084,
      frequency: 4,
      dayCount: 'ACT/365F',
      businessDayConvention: 'MODIFIED_FOLLOWING',
      issueDate: '2024-03-31',
      maturityDate: '2029-03-31',
      settlementDate: '2026-12-07',
      eomRule: true,
      holidays: SYNTHETIC_HOLIDAYS,
      amortizationSchedule: [
        { paymentDate: '2027-03-31', principalRepaid: 200 },
        { paymentDate: '2027-09-30', principalRepaid: 200 },
        { paymentDate: '2028-03-31', principalRepaid: 200 },
        { paymentDate: '2028-09-29', principalRepaid: 200 },
      ],
    },
  },
  {
    category: 'Short Front Stub',
    notes: 'Corporate bond issued mid-cycle with short front stub and 30E/360 Eurobond basis.',
    defaultYieldAnnual: 0.0765,
    termSheet: {
      id: 'SYN-STUB-2030',
      name: '7.95% Short-Stub Corporate 2030',
      isin: 'INE040A08SYN4',
      currency: 'INR',
      faceValue: 1000,
      couponRate: 0.0795,
      frequency: 2,
      dayCount: '30E/360',
      businessDayConvention: 'UNADJUSTED',
      issueDate: '2025-11-10',
      firstCouponDate: '2026-03-15',
      maturityDate: '2030-09-15',
      settlementDate: '2026-12-07',
      eomRule: false,
      holidays: SYNTHETIC_HOLIDAYS,
    },
  },
  {
    category: 'Zero-Coupon Strip',
    notes: 'Pure discount zero-coupon bond (0% coupon) exhibiting high convexity and duration.',
    defaultYieldAnnual: 0.0695,
    termSheet: {
      id: 'SYN-ZERO-2032',
      name: '0.00% Sovereign Zero Strip 2032',
      isin: 'IN002022SYN5',
      currency: 'INR',
      faceValue: 1000,
      couponRate: 0.0,
      frequency: 2,
      dayCount: 'ACT/ACT_ICMA',
      businessDayConvention: 'UNADJUSTED',
      issueDate: '2022-06-15',
      maturityDate: '2032-06-15',
      settlementDate: '2026-12-07',
      eomRule: false,
      holidays: [],
    },
  },
  {
    category: 'Monthly PTC Tranche',
    notes: 'Monthly ACT/360 pass-through certificate with high coupon cadence.',
    defaultYieldAnnual: 0.091,
    termSheet: {
      id: 'SYN-PTC-MTH-28',
      name: '9.25% Monthly PTC Senior A1 2028',
      isin: 'INE555P07SYN6',
      currency: 'INR',
      faceValue: 1000,
      couponRate: 0.0925,
      frequency: 12,
      dayCount: 'ACT/360',
      businessDayConvention: 'MODIFIED_FOLLOWING',
      issueDate: '2025-05-31',
      maturityDate: '2028-05-31',
      settlementDate: '2026-12-07',
      eomRule: true,
      holidays: SYNTHETIC_HOLIDAYS,
    },
  },
];

export const SAMPLE_ZERO_CURVE: ZeroCurveNode[] = [
  { tenorYears: 0.25, zeroRate: 0.0635, label: '3M' },
  { tenorYears: 0.5, zeroRate: 0.0648, label: '6M' },
  { tenorYears: 1.0, zeroRate: 0.0662, label: '1Y' },
  { tenorYears: 2.0, zeroRate: 0.0674, label: '2Y' },
  { tenorYears: 3.0, zeroRate: 0.0683, label: '3Y' },
  { tenorYears: 5.0, zeroRate: 0.0698, label: '5Y' },
  { tenorYears: 7.0, zeroRate: 0.0711, label: '7Y' },
  { tenorYears: 10.0, zeroRate: 0.0724, label: '10Y' },
  { tenorYears: 15.0, zeroRate: 0.0736, label: '15Y' },
];

export const SAMPLE_DEMAND_DATASETS: Record<
  string,
  { name: string; description: string; observations: DemandObservation[] }
> = {
  primaryBookbuild: {
    name: 'Institutional Primary Bookbuild (Elastic)',
    description:
      'Synthetic primary corporate issuance bid-schedule across price buckets showing price-elastic institutional demand.',
    observations: [
      { id: 'd1', label: 'Bid Bucket 98.25', price: 98.25, quantity: 420.0 },
      { id: 'd2', label: 'Bid Bucket 98.75', price: 98.75, quantity: 396.5 },
      { id: 'd3', label: 'Bid Bucket 99.25', price: 99.25, quantity: 374.0 },
      { id: 'd4', label: 'Bid Bucket 99.75', price: 99.75, quantity: 353.2 },
      { id: 'd5', label: 'Bid Bucket 100.25', price: 100.25, quantity: 332.8 },
      { id: 'd6', label: 'Bid Bucket 100.75', price: 100.75, quantity: 314.1 },
      { id: 'd7', label: 'Bid Bucket 101.25', price: 101.25, quantity: 295.4 },
      { id: 'd8', label: 'Bid Bucket 101.75', price: 101.75, quantity: 279.0 },
    ],
  },
  sovereignAuction: {
    name: 'Sovereign G-Sec Auction (Inelastic)',
    description:
      'Synthetic statutory liquidity demand schedule exhibiting low price sensitivity (|ε| < 1).',
    observations: [
      { id: 's1', label: 'Tranche 99.10', price: 99.1, quantity: 512.0 },
      { id: 's2', label: 'Tranche 99.60', price: 99.6, quantity: 509.8 },
      { id: 's3', label: 'Tranche 100.10', price: 100.1, quantity: 507.4 },
      { id: 's4', label: 'Tranche 100.60', price: 100.6, quantity: 505.2 },
      { id: 's5', label: 'Tranche 101.10', price: 101.1, quantity: 502.9 },
      { id: 's6', label: 'Tranche 101.60', price: 101.6, quantity: 500.8 },
    ],
  },
};
