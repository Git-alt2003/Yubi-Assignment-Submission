export type DayCountConvention =
  | 'ACT/365F'
  | 'ACT/360'
  | '30/360_US'
  | '30E/360'
  | 'ACT/ACT_ICMA';

export type BusinessDayConvention =
  | 'UNADJUSTED'
  | 'FOLLOWING'
  | 'MODIFIED_FOLLOWING'
  | 'PRECEDING';

export type Frequency = 1 | 2 | 4 | 12;

export interface StepCoupon {
  effectiveDate: string; // YYYY-MM-DD
  annualRate: number; // decimal e.g. 0.075 for 7.5%
}

export interface AmortizationStep {
  paymentDate: string; // YYYY-MM-DD
  principalRepaid: number; // absolute currency amount
}

export interface BondTermSheet {
  id: string;
  name: string;
  isin: string;
  currency: string;
  faceValue: number;
  couponRate: number; // decimal e.g. 0.0725 for 7.25%
  frequency: Frequency;
  dayCount: DayCountConvention;
  businessDayConvention: BusinessDayConvention;
  issueDate: string; // YYYY-MM-DD
  datedDate?: string; // YYYY-MM-DD
  firstCouponDate?: string; // YYYY-MM-DD (supports front stub)
  maturityDate: string; // YYYY-MM-DD
  settlementDate: string; // YYYY-MM-DD
  eomRule: boolean;
  holidays: string[]; // YYYY-MM-DD[]
  stepCoupons?: StepCoupon[];
  amortizationSchedule?: AmortizationStep[];
  redemptionValue?: number; // default equals remaining principal
}

export interface CashFlowPeriod {
  periodIndex: number;
  accrualStart: string;
  accrualEnd: string;
  unadjustedPaymentDate: string;
  paymentDate: string;
  refStart: string;
  refEnd: string;
  isStub: boolean;
  isSettled: boolean;
  openingPrincipal: number;
  couponRate: number;
  accrualFraction: number;
  couponAmount: number;
  principalRepayment: number;
  totalCashFlow: number;
  timeFromSettlementYears: number;
  discountFactor: number;
  presentValue: number;
}

export interface ZeroCurveNode {
  tenorYears: number;
  zeroRate: number; // continuous compounding decimal, e.g. 0.0685
  label?: string;
}

export interface ValuationResult {
  bondId: string;
  bondName: string;
  settlementDate: string;
  pricingMode: 'YIELD' | 'ZERO_CURVE';
  yieldAnnual: number; // decimal
  cleanPrice: number;
  dirtyPrice: number;
  accruedInterest: number;
  cleanPricePctOfPar: number;
  dirtyPricePctOfPar: number;
  accruedPctOfPar: number;
  remainingPrincipal: number;
  macaulayDuration: number;
  modifiedDuration: number;
  convexity: number;
  dv01: number;
  yieldPriceElasticity: number;
  currentYield: number;
  cashFlows: CashFlowPeriod[];
  precisionDigits: number;
  solveIterations?: number;
  priceResidual?: number;
}

export interface ScenarioShockRow {
  shockBps: number;
  shockedYield: number;
  cleanPrice: number;
  dirtyPrice: number;
  priceChange: number;
  priceChangePct: number;
  durationApproxChange: number;
  durationConvexityApproxChange: number;
}

export interface DemandObservation {
  id: string;
  label: string;
  price: number;
  quantity: number;
}

export interface DemandElasticityResult {
  observationCount: number;
  elasticity: number; // epsilon = d(ln Q)/d(ln P)
  interceptAlpha: number;
  rSquared: number;
  adjustedRSquared: number;
  standardError: number;
  tStatistic: number;
  mapePct: number;
  regime: 'ELASTIC' | 'UNIT_ELASTIC' | 'INELASTIC' | 'DEGENERATE';
  isDegenerate: boolean;
  degenerateReason?: string;
  fittedPoints: Array<{
    id: string;
    label: string;
    price: number;
    actualQuantity: number;
    predictedQuantity: number;
    lnPrice: number;
    lnActualQuantity: number;
    lnPredictedQuantity: number;
    residualPct: number;
  }>;
  curveSamples: Array<{
    price: number;
    predictedQuantity: number;
  }>;
}

export interface InvariantCheckResult {
  id: string;
  category: 'MATHEMATICAL' | 'SCHEDULE' | 'SOLVER' | 'EDGE_CASE' | 'CONCURRENCY';
  name: string;
  passed: boolean;
  expected: string;
  actual: string;
  residual: string;
  durationMs: number;
}

export interface BenchmarkWorkloadResult {
  workload: string;
  description: string;
  operations: number;
  totalMs: number;
  throughputOpsPerSec: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
}
