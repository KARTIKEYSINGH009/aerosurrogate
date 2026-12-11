/**
 * Local prediction service: the shipped POOLED 3-MODEL ENSEMBLE, running in
 * this browser with no WASM and no network.
 *   Cd  — pooled ensemble (src/lib/pooledEnsemble.ts): Spline/Poly2 Ridge +
 *         RBF SVR + pooled LightGBM, OOF-blended (weights 0.4457 / 0.1236 /
 *         0.4308). Takes body_style and wheel_type as inputs.
 *   Cl, frontal area — the joint MLP (src/lib/mlp.ts), same weights as
 *         models/aerosurrogate_joint_mlp.onnx.
 * The [Cd, Cl, frontal area] triple is converted into the full result set
 * with the repo's EV physics (src/physics/ev_range.py) at 110 km/h.
 *
 * Shipped numbers are measured on the sealed 559-design test split:
 * Cd MAE 0.00522, R² 0.9168 (val R² 0.9042).
 */
import { predictGeometry } from './mlp';
import { type BodyType } from './features';
import { predictCdPooled, type WheelType } from './pooledEnsemble';
import {
  aeroPowerKw,
  consumptionWhPerKm,
  cruisingRangeKm,
  HIGHWAY_SPEED_KMH,
  rangeDeltaKm,
  REFERENCE_CD,
} from './physics';
import {
  CONFORMAL_HALF_WIDTH_95,
  PredictionResult,
  SAMPLE_DESIGN_BODY,
  SAMPLE_DESIGN_MEASURED,
} from './data';

function toResult(
  cd: number,
  cl: number,
  frontalAreaM2: number,
  latencyMs: number,
  source: PredictionResult['source'],
  isLive: boolean,
): PredictionResult {
  const cda = cd * frontalAreaM2;
  return {
    cd,
    cl,
    frontalAreaM2,
    cdaM2: cda,
    cdCiLow: cd - CONFORMAL_HALF_WIDTH_95,
    cdCiHigh: cd + CONFORMAL_HALF_WIDTH_95,
    aeroPowerKw: aeroPowerKw(cd, frontalAreaM2, HIGHWAY_SPEED_KMH),
    cruisingRangeKm: cruisingRangeKm(cd, frontalAreaM2, HIGHWAY_SPEED_KMH),
    rangeDeltaKm: rangeDeltaKm(cd, frontalAreaM2, REFERENCE_CD, HIGHWAY_SPEED_KMH),
    consumptionWhPerKm: consumptionWhPerKm(cd, frontalAreaM2, HIGHWAY_SPEED_KMH),
    latencyMs,
    source,
    isLive,
  };
}

/**
 * Pooled-ensemble prediction: Cd from the pooled 3-model ensemble, Cl and
 * frontal area from the joint MLP. `body` is the design's body_style and
 * `wheel` its wheel_type; the sample design F_S_WWC_WM_520 is a fastback
 * with WWC wheels, and the 6 sliders never change the body.
 */
export function predictHybrid(
  geometry: Record<string, number>,
  body: BodyType = SAMPLE_DESIGN_BODY,
  wheel: WheelType = 'WWC',
): { cd: number; cl: number; frontalAreaM2: number; latencyMs: number } {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const cd = predictCdPooled(geometry, body, wheel);
  const { cl, frontalAreaM2 } = predictGeometry(geometry);
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { cd, cl, frontalAreaM2, latencyMs: t1 - t0 };
}

/** Live prediction from the in-browser pooled ensemble. */
export function predictLocal(
  geometry: Record<string, number>,
  body: BodyType = SAMPLE_DESIGN_BODY,
  wheel: WheelType = 'WWC',
): PredictionResult {
  const { cd, cl, frontalAreaM2, latencyMs } = predictHybrid(geometry, body, wheel);
  return toResult(cd, cl, frontalAreaM2, latencyMs, 'pooled-browser', true);
}

/**
 * Sample fallback, used only when no model can run. Values are the measured
 * numbers for the real validation-split design F_S_WWC_WM_520; the EV figures
 * are computed from them with the repo formula, not copied from the old site.
 */
export function samplePrediction(): PredictionResult {
  const { cd, cl, frontalAreaM2 } = SAMPLE_DESIGN_MEASURED;
  return toResult(cd, cl, frontalAreaM2, 0.051, 'sample', false);
}
