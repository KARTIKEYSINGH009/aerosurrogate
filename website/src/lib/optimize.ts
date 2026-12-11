/**
 * In-browser inverse design, mirroring src/optimize/inverse.py.
 * Same engineering bounds (PARAM_BOUNDS), same soft penalties, same judge:
 * the shipped pooled 3-model Cd ensemble (Spline/Poly2 Ridge + RBF SVR +
 * pooled LightGBM, src/lib/pooledEnsemble.ts) plus the joint MLP for Cl and
 * frontal area (src/lib/predict.ts). The
 * repo's server version uses Optuna TPE; this browser version uses a seeded
 * random search plus coordinate-descent refinement, which is the same
 * explore-then-refine idea without the Optuna dependency. Results are
 * reproducible: the search is seeded, so the same starting geometry always
 * returns the same optimum.
 */
import { predictHybrid } from './predict';
import { RAW_GEOMETRY_COLUMNS, type BodyType } from './features';
import { type WheelType } from './pooledEnsemble';
import { cruisingRangeKm, HIGHWAY_SPEED_KMH } from './physics';

/** Engineering limits from src/optimize/inverse.py PARAM_BOUNDS. */
export const PARAM_BOUNDS: Record<string, [number, number]> = {
  b_ramp_angle: [-6.0, 14.0],
  b_diffusor_angle: [-6.0, 14.0],
  b_trunklid_angle: [-5.0, 18.0],
  c_side_mirrors_rotation: [-15.0, 15.0],
  d_rear_window_inclination: [-1.5, 2.0],
  d_winscreen_inclination: [-1.5, 2.0],
  c_side_mirrors_translate_x: [-5.0, 15.0],
  c_side_mirrors_translate_z: [-3.0, 8.0],
  d_winscreen_length: [-30.0, 30.0],
  d_rear_window_length: [-50.0, 100.0],
  e_a_b_c_pillar_thickness: [-10.0, 3.0],
  g_trunklid_curvature: [-0.2, 0.6],
  g_trunklid_length: [-25.0, 25.0],
  h_front_bumper_curvature: [-0.2, 0.8],
  h_front_bumper_length: [-15.0, 45.0],
  f_door_handles_thickness: [-15.0, 20.0],
  f_door_handles_z_position: [-20.0, 20.0],
  e_fenders_arch_offset: [-15.0, 40.0],
  a_car_length: [-40.0, 100.0],
  f_door_handles_x_position: [-30.0, 30.0],
  a_car_width: [-40.0, 100.0],
  a_car_roof_height: [-40.0, 60.0],
  a_car_green_house_angle: [-150.0, 100.0],
};

export interface OptimizationResult {
  bestGeometry: Record<string, number>;
  bestCd: number;
  bestCl: number;
  bestFrontalAreaM2: number;
  baselineCd: number;
  cdDelta: number;
  rangeGainKm: number;
  trials: number;
  elapsedMs: number;
  /** True when the optimum beats the starting geometry on Cd. */
  improved: boolean;
  penaltiesApplied: string[];
}

/** Deterministic PRNG so the same start always returns the same optimum. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Objective from inverse.py: Cd plus the three soft engineering penalties. */
export function objective(
  geometry: Record<string, number>,
  body: BodyType = 'fastback',
  wheel: WheelType = 'WWC',
): { score: number; cd: number; cl: number; frontalArea: number; penalties: string[] } {
  const { cd, cl, frontalAreaM2 } = predictHybrid(geometry, body, wheel);
  let score = cd;
  const penalties: string[] = [];
  const underbody = geometry.b_ramp_angle + geometry.b_diffusor_angle;
  if (underbody > 22.0) {
    score += (underbody - 22.0) * 0.05;
    penalties.push(`Diffuser stall: ramp + diffuser ${underbody.toFixed(1)} deg over the 22 deg limit`);
  }
  if (cl > 0.05) {
    score += (cl - 0.05) * 0.1;
    penalties.push(`Lift: Cl ${cl.toFixed(3)} over the 0.05 limit`);
  }
  if (geometry.a_car_roof_height < -30.0) {
    score += (-30.0 - geometry.a_car_roof_height) * 0.01;
    penalties.push('Cabin envelope: roof height below -30 mm');
  }
  return { score, cd, cl, frontalArea: frontalAreaM2, penalties };
}

export function runInverseOptimization(
  startGeometry: Record<string, number>,
  randomTrials = 400,
  keys: string[] = RAW_GEOMETRY_COLUMNS,
  body: BodyType = 'fastback',
  wheel: WheelType = 'WWC',
): OptimizationResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const rand = mulberry32(42);

  const baseline = predictHybrid(startGeometry, body, wheel);
  let best = { ...startGeometry };
  let bestEval = objective(best, body, wheel);
  let trials = 1;

  // Phase 1: seeded random search inside the engineering bounds.
  for (let i = 0; i < randomTrials; i++) {
    const candidate: Record<string, number> = {};
    for (const key of RAW_GEOMETRY_COLUMNS) {
      const [lo, hi] = PARAM_BOUNDS[key];
      candidate[key] = keys.includes(key) ? lo + rand() * (hi - lo) : startGeometry[key];
    }
    const ev = objective(candidate, body, wheel);
    trials++;
    if (ev.score < bestEval.score) {
      best = candidate;
      bestEval = ev;
    }
  }

  // Phase 2: coordinate descent, two passes, step = 8% then 3% of each bound range.
  for (const frac of [0.08, 0.03]) {
    for (const key of keys) {
      const [lo, hi] = PARAM_BOUNDS[key];
      const step = (hi - lo) * frac;
      for (const dir of [-1, 1]) {
        const candidate = { ...best };
        candidate[key] = Math.min(hi, Math.max(lo, best[key] + dir * step));
        const ev = objective(candidate, body, wheel);
        trials++;
        if (ev.score < bestEval.score) {
          best = candidate;
          bestEval = ev;
        }
      }
    }
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  // Range gain of the optimum versus the starting geometry, each with its
  // own frontal area (same definition as range_delta_between_designs).
  const rangeGain =
    cruisingRangeKm(bestEval.cd, bestEval.frontalArea, HIGHWAY_SPEED_KMH) -
    cruisingRangeKm(baseline.cd, baseline.frontalAreaM2, HIGHWAY_SPEED_KMH);

  return {
    bestGeometry: best,
    bestCd: bestEval.cd,
    bestCl: bestEval.cl,
    bestFrontalAreaM2: bestEval.frontalArea,
    baselineCd: baseline.cd,
    cdDelta: bestEval.cd - baseline.cd,
    rangeGainKm: rangeGain,
    trials,
    elapsedMs: t1 - t0,
    improved: bestEval.cd < baseline.cd,
    penaltiesApplied: bestEval.penalties,
  };
}
