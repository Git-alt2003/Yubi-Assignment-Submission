# Problem 1 - High-Precision Bond Pricing Engine

**Candidate Name:** [Your Full Name]  
**Institution & Roll Identifier:** [College Name | Roll Number]  
**GitHub Repository Link:** [https://github.com/<your-username>/yubi-challenge-bond-pricing]  
**Target Commit Hash:** [Exact 7-to-40 character SHA]

## 1. Problem Definition
PrecisionBond deterministically values contractual fixed-income instruments from explicit term sheets and market snapshots. It computes clean/dirty prices, accrued interest, analytical risk sensitivities, yield recovery, zero-curve valuations, and descriptive price-demand elasticity under strict financial math conventions.

## 2. Solution Approach with Usecase
1. A user supplies dated term sheets, holiday calendars, step coupons, amortization schedules, and yields or a zero curve via JSON or the interactive workbench.
2. The engine validates date ordering, principal bounds, and curve monotonicity prior to schedule generation.
3. It constructs immutable cash-flow schedules supporting front stubs, business-day adjustments, and five day-count conventions.
4. Settled claims are excluded, remaining cash flows are discounted in 50-digit Decimal arithmetic, and analytical duration, convexity, DV01, and demand elasticity are computed.
5. `make run` or `npm test && npm run demo` executes the entire verification and sample pipeline offline.

The design prioritizes exact numerical reproducibility and transparent convention boundaries over unsupported derivative optionality. Dependencies are pinned in `package.json` and `package-lock.json`, with a pinned Node.js 22 `Dockerfile` and `compose.yaml` for reproducible containerized execution.

## 3. User Interface Design
A three-zone institutional workbench provides live term-sheet editing, cash-flow schedule inspection with CSV export, zero-curve knot editing with convexity charts, log-log demand elasticity fitting, and real-time invariant verification. A companion CLI (`src/cli/index.ts`) supports headless `demo`, `price`, `curve`, `demand`, and `benchmark` commands writing JSON artifacts.

## 4. System Architecture & Technical Approach
Calculations execute inside an isolated 50-digit `decimal.js` context (`ROUND_HALF_EVEN`) eliminating IEEE-754 floating-point drift. Five day-count conventions (`ACT/365F`, `ACT/360`, `30/360_US`, `30E/360`, `ACT/ACT_ICMA`) feed an LRU-cached (512-entry) immutable schedule engine. Periodic discounting uses `(1 + y/m)^(-m * t)`; continuous zero-curve valuation applies log-linear discount factor interpolation (`ln DF(t)`). Analytical first and second derivatives yield Modified/Macaulay duration, convexity, DV01, and yield-price elasticity. Yield recovery pairs safeguarded Newton-Raphson with bracketed monotone bisection to `1e-13` relative price tolerance. Demand elasticity applies 50-digit log-log OLS (`ln Q = α + ε ln P`) with explicit degenerate-variance guards.

## 5. Invariants, Concurrency & Edge Conditions
Twelve automated invariant checks verify: Clean + Accrued = Dirty identity, exact par pricing on coupon dates, principal conservation on amortizing notes, linear face-value homogeneity (`17.5x`), strict price-yield monotonicity (`-2%` to `+25%`), 30-case negative/zero/high yield round trips (`max |dy| <= 4e-10`), analytical vs central finite-difference duration/convexity parity, continuous-to-periodic curve parity, leap-year/Feb-EOM day counts, constant-demand `R² = 0` guard, zero-curve parity, and 25 seeded out-of-sample random term sheets. Tests explicitly exercise holiday rolls, short front stubs, invalid date ordering, duplicate curve knots, and non-positive demand inputs.

## 6. Empirical Benchmarks & Performance Metrics
Recorded environment: Node.js v22.23.5, x86_64 Linux, single process, 50-digit Decimal precision. Synthetic seed `731` generates 20 instruments across 1–12 coupons/year and 3–17Y remaining maturities. Measured throughput: Cold full valuation `93 ops/s` (`p50 6.06 ms`, `p95 43.98 ms`); LRU-cached warm changing-yield valuation `100 ops/s` (`p50 5.68 ms`, `p95 40.57 ms`); safeguarded YTM root solver `38 ops/s` (`p50 26.32 ms`, `p95 30.29 ms`). The full test suite and demo pipeline complete in under 6 seconds locally.

## 7. Trade-Off Analysis & Scalability Limits
Using 50-digit arbitrary-precision Decimal arithmetic trades raw IEEE-754 hardware speed for exact decimal reproducibility across fractional exponentials and long monthly schedules. At 10× portfolio scale, repeated `Dec.exp` and `Dec.ln` evaluations across 240-period monthly schedules dominate CPU time, and unique instruments increase schedule-cache eviction. Worker-thread sharding by ISIN and precomputed per-snapshot discount-factor grids remediate 10× scale cleanly while preserving 50-digit oracle parity checks. Optionality, floating coupons, and default models remain explicitly outside scope.

## 8. AI Assistance Audit Log
Google Gemini assisted TypeScript module scaffolding, React workbench components, and test generation. During invariant testing, two AI-generated flaws were diagnosed and fixed: (1) an initial `30/360_US` unit test assumed `2024-01-31 -> 2024-02-29` equals `30/360`, whereas ISDA Bond Basis keeps `d2 = 29` unless the start date is also February-end; and (2) central finite-difference convexity validation using `h = 1e-5` on 6-decimal rounded prices triggered `O(1e-7 / 1e-10)` catastrophic cancellation (`convErr = 5.94`), resolved by calibrating `h = 1e-3` (`convErr = 5.97e-4`).
