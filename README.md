# PrecisionBond — High-Precision Bond Pricing Engine

Deterministic 50-digit fixed-income pricing engine and institutional workbench built for **Yubi Engineering Campus Challenge — Problem Statement 1**.

## Capabilities

- **50-Digit Decimal Core**: Isolated `decimal.js` arithmetic (`ROUND_HALF_EVEN`) eliminating IEEE-754 rounding drift across fractional exponentials and long monthly schedules.
- **Day-Count Conventions**: `ACT/365F`, `ACT/360`, `30/360_US` (NASD/ISDA Bond Basis), `30E/360` (Eurobond), and `ACT/ACT_ICMA` with notional reference period indexing.
- **Complex Term-Sheet Conventions**: Short/long front stubs, End-of-Month (EOM) preservation, holiday calendars, `UNADJUSTED` / `FOLLOWING` / `MODIFIED_FOLLOWING` / `PRECEDING` roll rules, step-up/step-down coupons, and amortizing principal paydowns.
- **Analytical Risk & Yield Recovery**: Clean price, dirty price, accrued interest, Macaulay duration, modified duration, convexity, DV01, yield-price elasticity, and safeguarded Newton-Bisection YTM recovery (`1e-13` relative price tolerance).
- **Zero-Curve Valuation**: Continuous zero-coupon curve valuation via log-linear discount factor interpolation (`ln DF(t)`).
- **Price Elasticity of Demand**: Descriptive log-log OLS estimator (`ln Q = α + ε · ln P`) with explicit degenerate constant-demand guards.
- **Interactive Workbench & Headless CLI**: React + Vite + Tailwind interactive workbench alongside a zero-network Node/TSX CLI and automated invariant verification suite.

All supplied market quotes, zero curves, and demand observations are synthetic.

## Repository Architecture

```text
yubi-challenge-bond-pricing/
├── README.md                 # Architectural execution flow & run commands
├── SUBMISSION.md             # 800-word technical report (Yubi template)
├── Dockerfile                # Pinned Node.js 22 container image
├── compose.yaml              # Single-command Docker Compose runner
├── Makefile                  # One-command `make run` routine
├── package.json              # Pinned runtime & dev dependencies
├── samples/
│   ├── market.json           # Synthetic yield-mode portfolio
│   ├── curve-market.json     # Synthetic continuous zero curve + bonds
│   └── demand.json           # Synthetic primary bookbuild observations
├── src/
│   ├── engine/               # Deterministic 50-digit pricing engine
│   ├── cli/                  # Headless CLI runner
│   └── components/           # Interactive Fixed-Income Workbench UI
└── tests/
    └── run_tests.ts          # Unit, edge-case, and 12-invariant test suite
```

## One-Command Execution Routine

### Option 1: Make / Node.js (`make run`)

```bash
npm install
make run
```

This single command builds/checks types, executes the full unit + 12-invariant verification suite (`tests/run_tests.ts`), prices all six synthetic instruments, runs zero-curve & elasticity estimations, runs throughput benchmarks, and writes verification results to `artifacts/valuations.json`.

### Option 2: Docker Compose

```bash
docker compose up --build --abort-on-container-exit --exit-code-from precisionbond
```

### Option 3: Interactive Workbench UI

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.

## CLI Usage

```bash
# Run full test suite
npm test

# Run complete verification demo
npm run demo

# Price custom market JSON
npx tsx src/cli/index.ts price samples/market.json

# Price against a zero-coupon yield curve
npx tsx src/cli/index.ts curve samples/curve-market.json

# Estimate price elasticity of demand
npx tsx src/cli/index.ts demand samples/demand.json

# Run throughput & latency benchmarks
npx tsx src/cli/index.ts benchmark 200
```

## Uploading to Your GitHub Repository

1. Update `[Deshdeep Negi]`, `[VIT Bhopal | 23BAI11333]`, and `[https://github.com/Git-alt2003/Yubi-Assignment-Submission]` in `SUBMISSION.md`.
2. Initialize Git, commit, and push to your public GitHub repository:

```bash
git init
git add .
git commit -m "feat: PrecisionBond 50-digit bond pricing engine for Yubi Challenge"
git branch -M main
git remote add origin https://github.com/<your-username>/yubi-challenge-bond-pricing.git
git push -u origin main
```

3. Copy your frozen commit hash via `git rev-parse HEAD` and update `Target Commit Hash` in `SUBMISSION.md` prior to the Sunday 5:00 PM IST freeze.
