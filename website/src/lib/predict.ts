/**
 * Local prediction service: runs the trained joint MLP in this browser
 * (src/lib/mlp.ts, same weights as models/aerosurrogate_joint_mlp.onnx)
 * and converts its [Cd, Cl, frontal area] into the full result set with the
 * repo's EV physics (src/physics/ev_range.py) at 110 km/h.
 */
import { predictGeometry } from './mlp';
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

/** Live prediction from the in-browser model. */
export function predictLocal(geometry: Record<string, number>): PredictionResult {
  const { cd, cl, frontalAreaM2, latencyMs } = predictGeometry(geometry);
  return toResult(cd, cl, frontalAreaM2, latencyMs, 'onnx-browser', true);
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
