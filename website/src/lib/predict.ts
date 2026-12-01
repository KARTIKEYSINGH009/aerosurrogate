/**
 * Local prediction service: the shipped HYBRID model, running in this
 * browser with no WASM and no network.
 *   Cd  — per-body LightGBM (src/lib/lightgbm.ts), 39 estateback features,
 *         routed by body: estateback-only model for estateback designs,
 *         global model for fastback / notchback.
 *   Cl, frontal area — the joint MLP (src/lib/mlp.ts), same weights as
 *         models/aerosurrogate_joint_mlp.onnx.
 * The [Cd, Cl, frontal area] triple is converted into the full result set
 * with the repo's EV physics (src/physics/ev_range.py) at 110 km/h.
 *
 * Shipped numbers are measured on the sealed 559-design test split:
 * Cd MAE 0.0077, R² 0.7921 (see benchmarks/estateback_test_eval_results.md).
 * The old val numbers (0.0076 / 0.8074) are not quoted as live.
 */
import { predictGeometry } from './mlp';
import { buildFeatureVector39, type BodyType } from './features';
import { predictCdLightGBM } from './lightgbm';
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
 * Hybrid prediction: Cd from the per-body LightGBM, Cl and frontal area
 * from the joint MLP. `body` is the design's body_style; the sample design
 * F_S_WWC_WM_520 is a fastback, and the 6 sliders never change the body.
 */
export function predictHybrid(
  geometry: Record<string, number>,
  body: BodyType = SAMPLE_DESIGN_BODY,
): { cd: number; cl: number; frontalAreaM2: number; latencyMs: number } {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const cd = predictCdLightGBM(buildFeatureVector39(geometry), body);
  const { cl, frontalAreaM2 } = predictGeometry(geometry);
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { cd, cl, frontalAreaM2, latencyMs: t1 - t0 };
}

/** Live prediction from the in-browser hybrid model. */
export function predictLocal(
  geometry: Record<string, number>,
  body: BodyType = SAMPLE_DESIGN_BODY,
): PredictionResult {
  const { cd, cl, frontalAreaM2, latencyMs } = predictHybrid(geometry, body);
  return toResult(cd, cl, frontalAreaM2, latencyMs, 'hybrid-browser', true);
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
