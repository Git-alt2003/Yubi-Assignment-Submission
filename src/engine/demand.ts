import { Dec, DecValue, ZERO, d, toFixedNumber } from './decimal';
import { DemandElasticityResult, DemandObservation } from './types';

/**
 * Descriptive Price Elasticity of Demand estimation via 50-digit log-log OLS:
 *   ln(Q_i) = alpha + epsilon * ln(P_i) + error_i
 *
 * Includes explicit degenerate handling when price variance or demand variance is
 * near zero so floating/decimal rounding residue never fabricates spurious R^2.
 */
export function estimateDemandElasticity(
  observations: DemandObservation[]
): DemandElasticityResult {
  if (!observations || observations.length < 2) {
    throw new Error('Demand elasticity estimation requires at least 2 observations.');
  }

  const pts = observations.map((obs) => {
    if (!Number.isFinite(obs.price) || obs.price <= 0) {
      throw new Error(`Observation "${obs.label}" has non-positive price ${obs.price}.`);
    }
    if (!Number.isFinite(obs.quantity) || obs.quantity <= 0) {
      throw new Error(`Observation "${obs.label}" has non-positive quantity ${obs.quantity}.`);
    }
    const pDec = d(obs.price);
    const qDec = d(obs.quantity);
    return {
      obs,
      pDec,
      qDec,
      x: Dec.ln(pDec),
      y: Dec.ln(qDec),
    };
  });

  const n = d(pts.length);
  let sumX = ZERO;
  let sumY = ZERO;
  for (const pt of pts) {
    sumX = sumX.plus(pt.x);
    sumY = sumY.plus(pt.y);
  }
  const meanX = sumX.div(n);
  const meanY = sumY.div(n);

  let sxx = ZERO;
  let syy = ZERO;
  let sxy = ZERO;
  for (const pt of pts) {
    const dx = pt.x.minus(meanX);
    const dy = pt.y.minus(meanY);
    sxx = sxx.plus(dx.mul(dx));
    syy = syy.plus(dy.mul(dy));
    sxy = sxy.plus(dx.mul(dy));
  }

  const varianceTol = new Dec('1e-24');

  // Degenerate case 1: Zero price dispersion (cannot identify slope)
  if (sxx.lte(varianceTol)) {
    return {
      observationCount: pts.length,
      elasticity: 0,
      interceptAlpha: toFixedNumber(meanY, 6),
      rSquared: 0,
      adjustedRSquared: 0,
      standardError: 0,
      tStatistic: 0,
      mapePct: 0,
      regime: 'DEGENERATE',
      isDegenerate: true,
      degenerateReason: 'Zero price variation across observations; slope epsilon is unidentifiable.',
      fittedPoints: pts.map((pt) => ({
        id: pt.obs.id,
        label: pt.obs.label,
        price: pt.obs.price,
        actualQuantity: pt.obs.quantity,
        predictedQuantity: toFixedNumber(Dec.exp(meanY), 4),
        lnPrice: toFixedNumber(pt.x, 6),
        lnActualQuantity: toFixedNumber(pt.y, 6),
        lnPredictedQuantity: toFixedNumber(meanY, 6),
        residualPct: toFixedNumber(
          pt.qDec.minus(Dec.exp(meanY)).div(pt.qDec).mul(100),
          4
        ),
      })),
      curveSamples: [],
    };
  }

  // Degenerate case 2: Constant demand across varying prices -> epsilon = 0, R^2 = 0 by convention
  if (syy.lte(varianceTol)) {
    const predQ = Dec.exp(meanY);
    return {
      observationCount: pts.length,
      elasticity: 0,
      interceptAlpha: toFixedNumber(meanY, 6),
      rSquared: 0,
      adjustedRSquared: 0,
      standardError: 0,
      tStatistic: 0,
      mapePct: 0,
      regime: 'DEGENERATE',
      isDegenerate: true,
      degenerateReason: 'Constant demand quantity across varying prices; R² defined as 0.0000.',
      fittedPoints: pts.map((pt) => ({
        id: pt.obs.id,
        label: pt.obs.label,
        price: pt.obs.price,
        actualQuantity: pt.obs.quantity,
        predictedQuantity: toFixedNumber(predQ, 4),
        lnPrice: toFixedNumber(pt.x, 6),
        lnActualQuantity: toFixedNumber(pt.y, 6),
        lnPredictedQuantity: toFixedNumber(meanY, 6),
        residualPct: 0,
      })),
      curveSamples: buildCurveSamples(pts.map((p) => p.obs.price), ZERO, meanY),
    };
  }

  const epsilon = sxy.div(sxx);
  const alpha = meanY.minus(epsilon.mul(meanX));

  let sse = ZERO;
  let absPctErrSum = ZERO;

  const fittedPoints = pts.map((pt) => {
    const yHat = alpha.plus(epsilon.mul(pt.x));
    const qHat = Dec.exp(yHat);
    const resid = pt.y.minus(yHat);
    sse = sse.plus(resid.mul(resid));

    const pctErr = pt.qDec.minus(qHat).abs().div(pt.qDec).mul(100);
    absPctErrSum = absPctErrSum.plus(pctErr);

    return {
      id: pt.obs.id,
      label: pt.obs.label,
      price: pt.obs.price,
      actualQuantity: pt.obs.quantity,
      predictedQuantity: toFixedNumber(qHat, 4),
      lnPrice: toFixedNumber(pt.x, 6),
      lnActualQuantity: toFixedNumber(pt.y, 6),
      lnPredictedQuantity: toFixedNumber(yHat, 6),
      residualPct: toFixedNumber(pt.qDec.minus(qHat).div(pt.qDec).mul(100), 4),
    };
  });

  const rawR2 = Dec.max(ZERO, Dec.min(new Dec(1), new Dec(1).minus(sse.div(syy))));
  const dof = pts.length - 2;
  const adjR2 =
    dof > 0
      ? new Dec(1).minus(
          new Dec(1).minus(rawR2).mul(pts.length - 1).div(dof)
        )
      : rawR2;

  let stdErr = ZERO;
  let tStat = ZERO;
  if (dof > 0) {
    const residualVar = sse.div(dof);
    stdErr = Dec.sqrt(residualVar.div(sxx));
    if (stdErr.gt(new Dec('1e-18'))) {
      tStat = epsilon.div(stdErr);
    }
  }

  const absEps = epsilon.abs();
  let regime: DemandElasticityResult['regime'] = 'INELASTIC';
  if (absEps.minus(1).abs().lte(new Dec('0.05'))) {
    regime = 'UNIT_ELASTIC';
  } else if (absEps.gt(1)) {
    regime = 'ELASTIC';
  }

  return {
    observationCount: pts.length,
    elasticity: toFixedNumber(epsilon, 6),
    interceptAlpha: toFixedNumber(alpha, 6),
    rSquared: toFixedNumber(rawR2, 6),
    adjustedRSquared: toFixedNumber(adjR2, 6),
    standardError: toFixedNumber(stdErr, 6),
    tStatistic: toFixedNumber(tStat, 4),
    mapePct: toFixedNumber(absPctErrSum.div(n), 4),
    regime,
    isDegenerate: false,
    fittedPoints,
    curveSamples: buildCurveSamples(pts.map((p) => p.obs.price), epsilon, alpha),
  };
}

function buildCurveSamples(
  prices: number[],
  epsilon: DecValue,
  alpha: DecValue
): Array<{ price: number; predictedQuantity: number }> {
  const minP = Math.min(...prices) * 0.96;
  const maxP = Math.max(...prices) * 1.04;
  const steps = 24;
  const out: Array<{ price: number; predictedQuantity: number }> = [];
  for (let i = 0; i <= steps; i += 1) {
    const p = minP + ((maxP - minP) * i) / steps;
    const qHat = Dec.exp(alpha.plus(epsilon.mul(Dec.ln(d(p)))));
    out.push({
      price: Number(p.toFixed(4)),
      predictedQuantity: toFixedNumber(qHat, 4),
    });
  }
  return out;
}
