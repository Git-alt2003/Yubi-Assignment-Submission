import { Dec, DecValue, ONE, ZERO, d } from './decimal';
import { ZeroCurveNode } from './types';

export interface PreparedZeroCurve {
  nodes: Array<{
    tenorYears: DecValue;
    zeroRate: DecValue;
    lnDf: DecValue;
    label: string;
  }>;
}

/**
 * Validates zero-curve nodes and precomputes log-discount factors ln(DF) = -r * t
 * in 50-digit Decimal arithmetic.
 */
export function prepareZeroCurve(rawNodes: ZeroCurveNode[]): PreparedZeroCurve {
  if (!rawNodes || rawNodes.length === 0) {
    throw new Error('Zero curve requires at least one node.');
  }

  const sorted = [...rawNodes].sort((a, b) => a.tenorYears - b.tenorYears);
  const seenTenors = new Set<number>();

  const nodes = sorted.map((node) => {
    if (!Number.isFinite(node.tenorYears) || node.tenorYears <= 0) {
      throw new Error(`Zero curve tenor must be strictly positive (got ${node.tenorYears}).`);
    }
    if (!Number.isFinite(node.zeroRate)) {
      throw new Error(`Zero rate at tenor ${node.tenorYears} is not finite.`);
    }
    if (seenTenors.has(node.tenorYears)) {
      throw new Error(`Duplicate zero-curve tenor ${node.tenorYears}Y detected.`);
    }
    seenTenors.add(node.tenorYears);

    const t = d(node.tenorYears);
    const r = d(node.zeroRate);
    return {
      tenorYears: t,
      zeroRate: r,
      lnDf: r.neg().mul(t),
      label: node.label ?? `${node.tenorYears}Y`,
    };
  });

  return { nodes };
}

/**
 * Computes discount factor DF(t) via log-linear interpolation of ln(DF).
 * For t <= t_0 or t >= t_n, uses flat zero-rate extrapolation.
 */
export function discountFactorFromZeroCurve(curve: PreparedZeroCurve, tYears: DecValue): DecValue {
  if (tYears.lte(ZERO)) return ONE;

  const { nodes } = curve;
  if (nodes.length === 1) {
    return Dec.exp(nodes[0].zeroRate.neg().mul(tYears));
  }

  const first = nodes[0];
  if (tYears.lte(first.tenorYears)) {
    return Dec.exp(first.zeroRate.neg().mul(tYears));
  }

  const last = nodes[nodes.length - 1];
  if (tYears.gte(last.tenorYears)) {
    return Dec.exp(last.zeroRate.neg().mul(tYears));
  }

  for (let i = 0; i < nodes.length - 1; i += 1) {
    const left = nodes[i];
    const right = nodes[i + 1];
    if (tYears.gte(left.tenorYears) && tYears.lte(right.tenorYears)) {
      const weight = tYears.minus(left.tenorYears).div(right.tenorYears.minus(left.tenorYears));
      const lnDf = left.lnDf.plus(weight.mul(right.lnDf.minus(left.lnDf)));
      return Dec.exp(lnDf);
    }
  }

  return Dec.exp(last.zeroRate.neg().mul(tYears));
}

export function impliedZeroRateFromCurve(curve: PreparedZeroCurve, tYears: DecValue): DecValue {
  if (tYears.lte(ZERO)) return curve.nodes[0].zeroRate;
  const df = discountFactorFromZeroCurve(curve, tYears);
  return Dec.ln(df).neg().div(tYears);
}
