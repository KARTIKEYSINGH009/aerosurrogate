/**
 * Exact AeroSurrogate project numbers, dataset reference, slider bounds,
 * and the live in-browser ONNX surrogate (src/lib/predict.ts).
 *
 * Ported from the Neon Vite build into website/src/neon/. The placeholder
 * response-surface predictor is gone: Cd comes from the shipped per-body
 * LightGBM (src/lib/lightgbm.ts, routed by body), Cl and frontal area from
 * the repo's ONNX joint MLP, and every EV number from repo physics
 * (src/lib/physics.ts, ported from src/physics/ev_range.py).
 */
import { predictLocal } from '@/lib/predict';
import { SAMPLE_DESIGN_BODY, SAMPLE_GEOMETRY } from '@/lib/data';
import type { WheelType } from '@/lib/pooledEnsemble';
import {
  aeroDragForceN,
  aeroPowerKw,
  cruisingRangeKm,
  HIGHWAY_SPEED_KMH,
} from '@/lib/physics';

export const AIR_DENSITY_RHO = 1.225; // kg/m^3

export const SAMPLE_DESIGN = {
  id: 'F_S_WWC_WM_520',
  bodyType: 'fastback',
  predicted: {
    cd: 0.2569,
    cl: 0.0365,
    frontalArea: 2.1966, // m^2
  },
  measured: {
    cd: 0.2667,
    cl: 0.0758,
    frontalArea: 2.19, // m^2
  },
} as const;

export const REFERENCE_EV = {
  batteryKwh: 75,
  cruiseSpeedKmh: 110,
  referenceCd: 0.285,
} as const;

export const DATASET_STATS = {
  usableDesigns: 4051,
  cdMean: 0.2541,
  cdMin: 0.2,
  cdMax: 0.32,
  bodyTypes: [
    { name: 'Fastback', meanCd: 0.244 },
    { name: 'Notchback', meanCd: 0.246 },
    { name: 'Estateback', meanCd: 0.272 },
  ],
} as const;

export const OPTIMIZER_RESULT = {
  cd: 0.2020,
  rangeDeltaKm: 40.2,
  trials: 493,
  elapsedMs: 219,
  trainingMinCd: 0.2,
  trainingMaxCd: 0.32,
} as const;

export interface MeasuredMetricRow {
  metric: string;
  measured: string;
  target: string;
  status: 'MET' | 'NOT MET' | 'INFO';
}

export const MEASURED_RESULTS: MeasuredMetricRow[] = [
  { metric: 'Cd MAE', measured: '0.0052', target: '< 0.005', status: 'NOT MET' },
  { metric: 'Cd R²', measured: '0.92', target: '> 0.96', status: 'NOT MET' },
  { metric: 'Cl R²', measured: '0.38', target: '—', status: 'INFO' },
  { metric: 'Inference latency', measured: '0.6 ms', target: '< 2 ms', status: 'MET' },
  { metric: 'Conformal coverage (90% nom.)', measured: '90.16%', target: '≥ 90%', status: 'MET' },
  { metric: 'Conformal coverage (95% nom.)', measured: '95.17%', target: '≥ 95%', status: 'MET' },
];

export type DesignParamKey =
  | 'diffuserAngle'
  | 'rearWindowAngle'
  | 'windscreenAngle'
  | 'roofHeight'
  | 'carLength'
  | 'rampAngle';

export interface DesignParams {
  diffuserAngle: number; // deg
  rearWindowAngle: number; // deg
  windscreenAngle: number; // deg
  roofHeight: number; // mm
  carLength: number; // mm
  rampAngle: number; // deg
}

export interface SliderSpec {
  key: DesignParamKey;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  optimizedValue: number;
}

export const DESIGN_SLIDERS: SliderSpec[] = [
  {
    key: 'diffuserAngle',
    label: 'Diffuser angle',
    unit: 'deg',
    min: -7.98,
    max: 14.97,
    step: 0.05,
    defaultValue: -6.94967,
    optimizedValue: -6.0,
  },
  {
    key: 'rearWindowAngle',
    label: 'Rear window angle',
    unit: 'deg',
    min: -1.79,
    max: 2.5,
    step: 0.05,
    defaultValue: -1.06,
    optimizedValue: -0.8,
  },
  {
    key: 'windscreenAngle',
    label: 'Windscreen angle',
    unit: 'deg',
    min: -1.8, // real DrivAerNet++ dataset min/max (Neon used -4.5..4.5)
    max: 2.5,
    step: 0.05,
    defaultValue: 1.12,
    optimizedValue: 1.34,
  },
  {
    key: 'roofHeight',
    label: 'Roof height',
    unit: 'mm',
    min: -59.98,
    max: 90.0,
    step: 0.5,
    defaultValue: 78.3138,
    optimizedValue: -18.26,
  },
  {
    key: 'carLength',
    label: 'Car length',
    unit: 'mm',
    min: -59.91,
    max: 129.84,
    step: 0.5,
    defaultValue: 22.2001,
    optimizedValue: 87.57,
  },
  {
    key: 'rampAngle',
    label: 'Ramp angle',
    unit: 'deg',
    min: -7.99,
    max: 15.0,
    step: 0.05,
    defaultValue: 4.71812,
    optimizedValue: 5.12,
  },
];

/**
 * Slider values are ABSOLUTE DrivAerNet++ parameter values (mm / deg deltas
 * from the baseline car), not offsets. The defaults are sample design
 * F_S_WWC_WM_520's own values, so the live model predicts exactly
 * Cd 0.2569 / Cl 0.0365 / A 2.1966 at the defaults.
 */
export const DEFAULT_DESIGN_PARAMS: DesignParams = {
  diffuserAngle: -6.94967,
  rearWindowAngle: -1.06,
  windscreenAngle: 1.12,
  roofHeight: 78.3138,
  carLength: 22.2001,
  rampAngle: 4.71812,
};

/**
 * Morph target for the optimizer animation: the true best 6-slider design
 * from the live pooled ensemble (seeded random search + coordinate descent, 425
 * trials, other 17 params pinned to the sample), Cd 0.2476, down from the
 * sample's 0.2569. The reported optimum (Cd 0.2020, +40.2 km, 493 trials)
 * is the console's measured 23-parameter result and stays displayed as
 * such; this morph target is only the visible 6-slider end-state, and it
 * genuinely improves on the sample instead of Neon's invented values,
 * which the real model rated worse (Cd 0.2611).
 */
export const OPTIMIZED_DESIGN_PARAMS: DesignParams = {
  diffuserAngle: -5.4,
  rearWindowAngle: -0.7995,
  windscreenAngle: 1.9025,
  roofHeight: -29.2626,
  carLength: 87.5716,
  rampAngle: 6.7164,
};

export interface AeroPrediction {
  cd: number;
  cl: number;
  frontalArea: number;
}

/** Maps the 6 live Design Lab sliders to their DrivAerNet++ parameter keys. */
const SLIDER_TO_GEOMETRY_KEY: Record<DesignParamKey, string> = {
  diffuserAngle: 'b_diffusor_angle',
  rearWindowAngle: 'd_rear_window_inclination',
  windscreenAngle: 'd_winscreen_inclination',
  roofHeight: 'a_car_roof_height',
  carLength: 'a_car_length',
  rampAngle: 'b_ramp_angle',
};

/**
 * LIVE SURROGATE MODEL — the shipped pooled ensemble running in this browser
 * (src/lib/predict.ts: pooled 3-model Cd ensemble + joint MLP Cl and area).
 * The 6 sliders set their parameters; the other 17 stay pinned to sample
 * design F_S_WWC_WM_520, a fastback with WWC wheels. At the defaults this
 * returns exactly Cd 0.2569 / Cl 0.0365 / frontal area 2.1966 m².
 */
export function predictAero(params: DesignParams, wheel: WheelType = 'WWC'): AeroPrediction {
  const result = predictLocal(designParamsToGeometry(params), SAMPLE_DESIGN_BODY, wheel);
  return { cd: result.cd, cl: result.cl, frontalArea: result.frontalAreaM2 };
}

/** Full 23-parameter geometry for a slider state (17 params pinned to the sample). */
export function designParamsToGeometry(params: DesignParams): Record<string, number> {
  const geometry: Record<string, number> = { ...SAMPLE_GEOMETRY };
  for (const key of Object.keys(SLIDER_TO_GEOMETRY_KEY) as DesignParamKey[]) {
    geometry[SLIDER_TO_GEOMETRY_KEY[key]] = params[key];
  }
  return geometry;
}

/**
 * Computes live local sensitivity |dCd/dp| * span for each slider, sorted descending.
 */
export function computeLiveSensitivities(
  params: DesignParams,
  wheel: WheelType = 'WWC',
): Array<{ key: DesignParamKey; label: string; impact: number; share: number }> {
  const entries = DESIGN_SLIDERS.map((spec) => {
    const eps = Math.max(spec.step, (spec.max - spec.min) * 0.01);
    const plus = { ...params, [spec.key]: Math.min(spec.max, params[spec.key] + eps) };
    const minus = { ...params, [spec.key]: Math.max(spec.min, params[spec.key] - eps) };
    const dCd = Math.abs(
      predictAero(plus, wheel).cd - predictAero(minus, wheel).cd,
    );
    const dP = Math.max(1e-5, plus[spec.key] - minus[spec.key]);
    const impact = (dCd / dP) * (spec.max - spec.min);
    return { key: spec.key, label: spec.label, impact };
  });

  entries.sort((a, b) => b.impact - a.impact);
  const maxImpact = Math.max(1e-5, entries[0]?.impact ?? 1);
  return entries.map((e) => ({ ...e, share: e.impact / maxImpact }));
}

export function computeDragForceN(cd: number, frontalArea: number, windSpeedKmh: number): number {
  return aeroDragForceN(cd, frontalArea, windSpeedKmh);
}

export function computeAeroPowerKw(cd: number, frontalArea: number, windSpeedKmh: number): number {
  return aeroPowerKw(cd, frontalArea, windSpeedKmh);
}

/** Highway range at 110 km/h for the 75 kWh reference EV (repo physics). */
export function computeEvRangeKm(cd: number, frontalArea: number): number {
  return cruisingRangeKm(cd, frontalArea, HIGHWAY_SPEED_KMH);
}

export const BEAT_NAMES = [
  'Test Section',
  'Nose',
  'Roof & Wake',
  'Design Lab',
  'Optimizer',
  'Results',
] as const;
