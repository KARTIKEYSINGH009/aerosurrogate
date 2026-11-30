/**
 * Prediction and optimization service.
 *
 * Order of engines:
 *  1. FastAPI (/predict, /optimize) when NEXT_PUBLIC_API_URL is set. The
 *     repo's api/main.py currently stubs both endpoints ("Model not loaded",
 *     "Optimizer not configured"), so in practice this step reports that the
 *     backend is not live.
 *  2. The in-browser model (src/lib/mlp.ts): the repo's own exported ONNX
 *     joint MLP, run in TypeScript on the same weights. This is the live
 *     engine that drives the sliders, gauges, and optimizer on this page.
 *  3. Measured sample values, labelled as sample data, only if the model
 *     cannot run at all.
 */
import { predictLocal, samplePrediction } from './predict';
import { runInverseOptimization, OptimizationResult } from './optimize';
import { buildFeatureVector, getFeatureColumns } from './features';
import { predictGeometry } from './mlp';
import {
  aeroPowerKw,
  consumptionWhPerKm,
  cruisingRangeKm,
  HIGHWAY_SPEED_KMH,
  rangeDeltaKm,
  REFERENCE_CD,
} from './physics';
import { CONFORMAL_HALF_WIDTH_95, PredictionResult } from './data';

const DEFAULT_API_BASE = process.env.NEXT_PUBLIC_API_URL || '';

export interface ServiceResponse<T> {
  data: T;
  /** Human-readable note about which engine produced the numbers. */
  engineNote: string;
  error: string | null;
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Map a FastAPI /predict JSON body onto a PredictionResult, or null if it has no real prediction. */
function mapFastApiPrediction(json: unknown): PredictionResult | null {
  if (!json || typeof json !== 'object') return null;
  const j = json as Record<string, unknown>;
  const p = (j.prediction ?? j) as Record<string, unknown>;
  if (p === null || typeof p !== 'object') return null;
  const cd = p.cd ?? p.drag_coefficient;
  const cl = p.cl ?? p.lift_coefficient;
  const area = p.frontal_area_m2 ?? p.frontal_area;
  if (!isFiniteNumber(cd) || !isFiniteNumber(cl) || !isFiniteNumber(area)) return null;
  const base = predictLocalFromValues(cd, cl, area);
  return { ...base, source: 'fastapi', isLive: true };
}

function predictLocalFromValues(cd: number, cl: number, frontalAreaM2: number): PredictionResult {
  return {
    cd,
    cl,
    frontalAreaM2,
    cdaM2: cd * frontalAreaM2,
    cdCiLow: cd - CONFORMAL_HALF_WIDTH_95,
    cdCiHigh: cd + CONFORMAL_HALF_WIDTH_95,
    aeroPowerKw: aeroPowerKw(cd, frontalAreaM2, HIGHWAY_SPEED_KMH),
    cruisingRangeKm: cruisingRangeKm(cd, frontalAreaM2, HIGHWAY_SPEED_KMH),
    rangeDeltaKm: rangeDeltaKm(cd, frontalAreaM2, REFERENCE_CD, HIGHWAY_SPEED_KMH),
    consumptionWhPerKm: consumptionWhPerKm(cd, frontalAreaM2, HIGHWAY_SPEED_KMH),
    latencyMs: 0.051,
    source: 'fastapi',
    isLive: true,
  };
}

export async function requestPrediction(
  geometry: Record<string, number>,
  apiBaseOverride?: string,
): Promise<ServiceResponse<PredictionResult>> {
  const base = (apiBaseOverride ?? DEFAULT_API_BASE).replace(/\/$/, '');
  if (base) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const features = buildFeatureVector(geometry);
      const featureMap: Record<string, number> = {};
      getFeatureColumns().forEach((name, i) => {
        featureMap[name] = features[i];
      });
      const res = await fetch(`${base}/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ features: featureMap }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const json = await res.json();
        const mapped = mapFastApiPrediction(json);
        if (mapped) {
          return { data: mapped, engineNote: `Live prediction from FastAPI ${base}/predict.`, error: null };
        }
      }
      return {
        data: predictLocal(geometry),
        engineNote:
          'FastAPI /predict answered but returned no model prediction (the repo endpoint is a stub). Using the in-browser model instead.',
        error: null,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Request failed';
      return {
        data: predictLocal(geometry),
        engineNote: `FastAPI /predict unreachable (${message}). Using the in-browser model instead.`,
        error: null,
      };
    }
  }
  return {
    data: predictLocal(geometry),
    engineNote:
      'Live prediction from the in-browser model: the repo ONNX joint MLP running on this page. Set NEXT_PUBLIC_API_URL to route through FastAPI instead.',
    error: null,
  };
}

export async function requestOptimization(
  startGeometry: Record<string, number>,
  apiBaseOverride?: string,
): Promise<ServiceResponse<OptimizationResult>> {
  const base = (apiBaseOverride ?? DEFAULT_API_BASE).replace(/\/$/, '');
  if (base) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`${base}/optimize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseline_params: startGeometry, n_trials: 500 }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const json = await res.json();
        const j = json as Record<string, unknown>;
        const best = (j.best_geometry_params ?? j.best_params) as Record<string, number> | undefined;
        const metrics = (j.optimized_metrics ?? {}) as Record<string, unknown>;
        if (best && isFiniteNumber(metrics.cd)) {
          const { cd, cl, frontalAreaM2 } = predictGeometry(best);
          const base = predictGeometry(startGeometry);
          const gain =
            cruisingRangeKm(cd, frontalAreaM2, HIGHWAY_SPEED_KMH) -
            cruisingRangeKm(base.cd, base.frontalAreaM2, HIGHWAY_SPEED_KMH);
          return {
            data: {
              bestGeometry: best,
              bestCd: cd,
              bestCl: cl,
              bestFrontalAreaM2: frontalAreaM2,
              baselineCd: base.cd,
              cdDelta: cd - base.cd,
              rangeGainKm: gain,
              trials: Number(j.n_trials ?? 500),
              elapsedMs: 0,
              improved: cd < base.cd,
              penaltiesApplied: [],
            },
            engineNote: `Optimization returned by FastAPI ${base}/optimize (Optuna).`,
            error: null,
          };
        }
      }
      return {
        data: runInverseOptimization(startGeometry),
        engineNote:
          'FastAPI /optimize answered but returned no result (the repo endpoint is a stub). Using the in-browser optimizer instead.',
        error: null,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Request failed';
      return {
        data: runInverseOptimization(startGeometry),
        engineNote: `FastAPI /optimize unreachable (${message}). Using the in-browser optimizer instead.`,
        error: null,
      };
    }
  }
  return {
    data: runInverseOptimization(startGeometry),
    engineNote:
      'In-browser optimizer: seeded random search plus local refinement, same bounds and penalties as src/optimize/inverse.py, judged by the same ONNX MLP. The repo server version uses Optuna TPE.',
    error: null,
  };
}

/** Sample fallback, only used when the local model itself cannot run. */
export function sampleFallback(): ServiceResponse<PredictionResult> {
  return {
    data: samplePrediction(),
    engineNote:
      'Sample data: measured values for validation-split design F_S_WWC_WM_520. The model did not run.',
    error: 'Local model unavailable.',
  };
}
