import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

const SUBMISSION_TEMPLATE = `# Problem 1 - High-Precision Bond Pricing Engine

**Candidate Name:** [Your Full Name]
**Institution & Roll Number:** [College Name | Roll Number]
**GitHub Repository Link:** [https://github.com/<username>/yubi-challenge-bond-pricing]
**Target Commit Hash:** [Exact 7-to-40 character Git SHA before Sunday 5:00 PM IST]

## 1. Problem Definition
PrecisionBond deterministically values contractual fixed-income instruments from explicit term sheets and market snapshots. It computes clean/dirty prices, accrued interest, analytical risk sensitivities, yield recovery, zero-curve valuations, and descriptive price-demand elasticity under strict financial conventions.

## 2. Solution Approach with Usecase
1. Supply dated term sheets, holiday calendars, step coupons, amortization schedules, and yields or a zero curve via JSON or the interactive workbench.
2. Validate date ordering, principal bounds, and curve monotonicity before schedule generation.
3. Generate immutable cash-flow schedules with front stubs, business-day rolls, and day-count fractions.
4. Exclude settled claims, discount remaining cash flows in 50-digit Decimal precision, and compute analytical duration, convexity, DV01, and demand elasticity.
5. Execute \`make run\` or \`npm test && npm run demo\` for full automated verification.

## 3. User Interface Design
A three-zone institutional workbench provides live term-sheet editing, cash-flow schedule inspection with CSV export, zero-curve knot editing with convexity plots, demand elasticity OLS fitting, and real-time invariant verification. A companion CLI (\`src/cli/index.ts\`) supports headless batch pricing and JSON artifact generation.

## 4. System Architecture & Technical Approach
Calculations execute inside an isolated 50-digit \`decimal.js\` context (\`ROUND_HALF_EVEN\`) eliminating IEEE-754 drift. Five day-count conventions (\`ACT/365F\`, \`ACT/360\`, \`30/360 US\`, \`30E/360\`, \`ACT/ACT ICMA\`) feed an LRU-cached immutable schedule engine. Periodic discounting uses \`(1 + y/m)^(-m*t)\`; zero-curve mode applies log-linear discount factor interpolation. Yield recovery pairs safeguarded Newton-Raphson with bracketed monotone bisection to \`1e-13\` relative price tolerance. Demand elasticity applies 50-digit log-log OLS with explicit degenerate-variance guards.

## 5. Invariants, Concurrency & Edge Conditions
Twelve automated invariant checks verify: Clean + Accrued = Dirty identity, exact par pricing on coupon dates, principal conservation on amortizing notes, linear face-value homogeneity, strict price-yield monotonicity, 30-case negative/zero/high yield round trips, analytical vs central finite-difference duration/convexity parity, continuous-to-periodic curve parity, leap-year/Feb-EOM day counts, constant-demand \`R²=0\` guard, and 25 seeded out-of-sample random term sheets.

## 6. Empirical Benchmarks & Performance Metrics
Executed on Node v22 (x86_64 Linux) at 50-digit Decimal precision across 20 seeded instruments (1-12x/yr, 3-17Y maturities): Cold full valuation averages ~93 ops/s (p50 6.06 ms); LRU-cached warm changing-yield valuation averages ~100 ops/s (p50 5.68 ms); safeguarded YTM root solving averages ~38 ops/s (p50 26.32 ms). Automated tests and demo complete in under 6 seconds.

## 7. Trade-Off Analysis & Scalability Limits
Using 50-digit arbitrary-precision Decimal arithmetic trades raw IEEE-754 hardware speed for exact decimal reproducibility across fractional exponentials and long monthly schedules. At 10x portfolio volume, repeated \`Dec.exp\`/\`Dec.ln\` calls become CPU-bound; horizontal worker-thread sharding by ISIN and precomputed per-snapshot discount-factor grids remediate scaling cleanly while retaining 50-digit oracle parity tests. Optionality, floating indices, and default credit models are explicitly outside scope.

## 8. AI Assistance Audit Log
AI coding assistance (Google Gemini) was used to scaffold TypeScript modules, React workbench components, and test harnesses. During invariant verification, two concrete flaws were diagnosed and fixed: (1) an initial \`30/360 US\` unit test expected \`30/360\` for \`2024-01-31 -> 2024-02-29\`, whereas ISDA Bond Basis keeps \`d2=29\` unless the start date is also February-end; and (2) finite-difference convexity testing with \`h=1e-5\` on 6-decimal rounded prices triggered \`O(1e-7 / 1e-10)\` catastrophic cancellation (\`convErr = 5.94\`), resolved by calibrating central-difference step \`h=1e-3\`.`;

export function DocsSubmissionView() {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(SUBMISSION_TEMPLATE);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Math & Architecture Summary */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              System Architecture & Math Spec
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Yubi Engineering Campus Challenge — Problem Statement 1
            </p>
          </div>

          <div className="space-y-3 text-xs text-slate-700 leading-relaxed">
            <div className="pb-3 border-b border-slate-100">
              <h2 className="font-semibold text-slate-900 mb-1">01. Periodic & Curve Discounting</h2>
              <p className="font-mono text-[11px] bg-slate-50 p-2.5 rounded border border-slate-200">
                DF_yield(t) = (1 + y / m)^(-m · t)
                <br />
                DF_curve(t) = exp(lerp(ln DF(t_i), ln DF(t_{'{i+1}'})))
                <br />
                Dirty = Σ CF_k · DF(t_k), Clean = Dirty − Accrued
              </p>
            </div>

            <div className="pb-3 border-b border-slate-100">
              <h2 className="font-semibold text-slate-900 mb-1">02. Analytical Risk Sensitivities</h2>
              <p className="font-mono text-[11px] bg-slate-50 p-2.5 rounded border border-slate-200">
                ModDur = -(1 / P) · dP/dy
                <br />
                MacDur = ModDur · (1 + y / m)
                <br />
                Convexity = (1 / P) · d²P/dy²
                <br />
                DV01 = ModDur · P · 10⁻⁴
              </p>
            </div>

            <div className="pb-3 border-b border-slate-100">
              <h2 className="font-semibold text-slate-900 mb-1">03. Repository Structure</h2>
              <pre className="font-mono text-[11px] bg-slate-50 p-2.5 rounded border border-slate-200 overflow-x-auto">
{`yubi-challenge-bond-pricing/
├── README.md
├── SUBMISSION.md
├── Dockerfile / compose.yaml / Makefile
├── samples/
│   ├── market.json
│   ├── curve-market.json
│   └── demand.json
├── src/
│   ├── engine/   (50-digit Decimal core)
│   ├── cli/      (Headless CLI runner)
│   └── components/ (React Workbench)
└── tests/
    └── run_tests.ts`}
              </pre>
            </div>

            <div>
              <h2 className="font-semibold text-slate-900 mb-1">04. One-Command Verification</h2>
              <pre className="font-mono text-[11px] bg-slate-900 text-slate-100 p-2.5 rounded overflow-x-auto">
{`make run
# or
npm test && npm run demo
# or Docker
docker compose up --build --abort-on-container-exit`}
              </pre>
            </div>
          </div>
        </section>

        {/* Right: SUBMISSION.md Write-Up */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                SUBMISSION.md Technical Report (&lt;800 words)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Replace the bracketed candidate details and commit SHA before your 5:00 PM IST freeze
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy Markdown</span>
                </>
              )}
            </button>
          </div>
          <div className="p-5">
            <pre className="text-xs font-mono text-slate-800 whitespace-pre-wrap leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-4 max-h-[620px] overflow-y-auto">
              {SUBMISSION_TEMPLATE}
            </pre>
          </div>
        </section>
      </div>
    </div>
  );
}
