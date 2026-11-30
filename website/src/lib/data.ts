/**
 * Verified product data, all from the AeroSurrogate repo (github.com/KARTIKEYSINGH009/aerosurrogate).
 * Numbers are measured values from benchmarks/, not targets and not rounded up.
 */
import type { BodyType } from './features';

export type PredictionSource = 'fastapi' | 'onnx-browser' | 'sample';

export interface PredictionResult {
  cd: number;
  cl: number;
  frontalAreaM2: number;
  cdaM2: number;
  /** Calibrated 95% conformal interval (LightGBM, marginal, half-width 0.0301). */
  cdCiLow: number;
  cdCiHigh: number;
  aeroPowerKw: number;
  cruisingRangeKm: number;
  rangeDeltaKm: number;
  consumptionWhPerKm: number;
  latencyMs: number;
  source: PredictionSource;
  /** True when the numbers come from a running model (FastAPI or browser ONNX). */
  isLive: boolean;
}

/** Conformal half-widths for Cd, LightGBM, from benchmarks/conformal_day4.md. */
export const CONFORMAL_HALF_WIDTH_90 = 0.0245;
export const CONFORMAL_HALF_WIDTH_95 = 0.0301;
export const CONFORMAL_COVERAGE_90 = 93.15;
export const CONFORMAL_COVERAGE_95 = 96.76;

/**
 * Default car: real DrivAerNet++ design F_S_WWC_WM_520 (fastback, validation split).
 * Measured: Cd 0.2667, Cl 0.0758, frontal area 2.19 m2.
 * Its 23 parameters are the pinned baseline; the 6 sliders move the deltas.
 */
export const SAMPLE_DESIGN_ID = 'F_S_WWC_WM_520';
export const SAMPLE_DESIGN_BODY: BodyType = 'fastback';
export const SAMPLE_DESIGN_MEASURED = { cd: 0.2667, cl: 0.0758, frontalAreaM2: 2.19 };
export const SAMPLE_GEOMETRY: Record<string, number> = {
  b_ramp_angle: 4.71812,
  b_diffusor_angle: -6.94967,
  b_trunklid_angle: -5.46415,
  c_side_mirrors_rotation: -2.14607,
  d_rear_window_inclination: -1.06,
  d_winscreen_inclination: 1.12,
  c_side_mirrors_translate_x: -8.63355,
  c_side_mirrors_translate_z: 2.59004,
  d_winscreen_length: -17.408,
  d_rear_window_length: -52.3539,
  e_a_b_c_pillar_thickness: -7.58671,
  g_trunklid_curvature: 0.1,
  g_trunklid_length: -26.3712,
  h_front_bumper_curvature: 0.0,
  h_front_bumper_length: 3.4767,
  f_door_handles_thickness: -13.9675,
  f_door_handles_z_position: 24.5038,
  e_fenders_arch_offset: 31.4924,
  a_car_length: 22.2001,
  f_door_handles_x_position: 12.8001,
  a_car_width: -35.2866,
  a_car_roof_height: 78.3138,
  a_car_green_house_angle: -28.8651,
};

/** The six geometry sliders. Ranges are the real dataset min/max for each parameter. */
export interface SliderDef {
  key: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  why: string;
}

export const SLIDERS: SliderDef[] = [
  {
    key: 'b_diffusor_angle',
    label: 'Diffuser angle',
    unit: 'deg',
    min: -7.98,
    max: 14.97,
    step: 0.1,
    why: 'Strongest single drag signal in the dataset (correlation 0.40 with Cd).',
  },
  {
    key: 'd_rear_window_inclination',
    label: 'Rear window inclination',
    unit: 'deg',
    min: -1.79,
    max: 2.5,
    step: 0.05,
    why: 'Sets the rear glass slope; drives wake separation on fastbacks.',
  },
  {
    key: 'd_winscreen_inclination',
    label: 'Windscreen inclination',
    unit: 'deg',
    min: -1.8,
    max: 2.5,
    step: 0.05,
    why: 'Sets the front glass slope feeding the roofline.',
  },
  {
    key: 'a_car_roof_height',
    label: 'Roof height',
    unit: 'mm',
    min: -59.98,
    max: 90.0,
    step: 1,
    why: 'Roof height above the 1,440 mm baseline; changes frontal area directly.',
  },
  {
    key: 'a_car_length',
    label: 'Car length',
    unit: 'mm',
    min: -59.91,
    max: 129.84,
    step: 1,
    why: 'Length above the 4,610 mm baseline; sets slenderness.',
  },
  {
    key: 'b_ramp_angle',
    label: 'Underbody ramp angle',
    unit: 'deg',
    min: -7.99,
    max: 15.0,
    step: 0.1,
    why: 'Underbody ramp into the diffuser; pairs with diffuser angle.',
  },
];

/** The 17 parameters pinned to the sample car, shown read-only in the full list. */
export const PINNED_PARAM_LABELS: Record<string, string> = {
  b_trunklid_angle: 'Trunklid angle',
  c_side_mirrors_rotation: 'Mirror rotation',
  c_side_mirrors_translate_x: 'Mirror offset X',
  c_side_mirrors_translate_z: 'Mirror offset Z',
  d_winscreen_length: 'Windscreen length',
  d_rear_window_length: 'Rear window length',
  e_a_b_c_pillar_thickness: 'Pillar thickness',
  g_trunklid_curvature: 'Trunklid curvature',
  g_trunklid_length: 'Trunklid length',
  h_front_bumper_curvature: 'Front bumper curvature',
  h_front_bumper_length: 'Front bumper length',
  f_door_handles_thickness: 'Door handle thickness',
  f_door_handles_z_position: 'Door handle height',
  e_fenders_arch_offset: 'Fender arch offset',
  f_door_handles_x_position: 'Door handle position',
  a_car_width: 'Car width',
  a_car_green_house_angle: 'Greenhouse angle',
};

export interface MeasuredResultRow {
  metric: string;
  modelOrScope: string;
  measured: string;
  target: string;
  status: 'MET' | 'NOT MET' | 'BASELINE';
  note: string;
}

/** Measured results, 22 Nov 2026, laptop CPU, official val split (555 designs). */
export const MEASURED_RESULTS: MeasuredResultRow[] = [
  {
    metric: 'Cd MAE',
    modelOrScope: 'LightGBM',
    measured: '0.0103',
    target: '< 0.005',
    status: 'NOT MET',
    note: 'Best single-model MAE; about 2x above the target threshold.',
  },
  {
    metric: 'Cd R²',
    modelOrScope: 'LightGBM',
    measured: '0.64',
    target: '> 0.96',
    status: 'NOT MET',
    note: 'Tabular geometry alone misses fine wake variance; estateback is weakest.',
  },
  {
    metric: 'Cd MAE',
    modelOrScope: 'CatBoost',
    measured: '0.0110',
    target: '< 0.005',
    status: 'NOT MET',
    note: 'Ensemble member alongside LightGBM and Residual MLP.',
  },
  {
    metric: 'Cd MAE',
    modelOrScope: 'Residual MLP',
    measured: '0.0126',
    target: '< 0.005',
    status: 'NOT MET',
    note: 'PyTorch Residual MLP, the model that runs in this browser.',
  },
  {
    metric: 'Cl R²',
    modelOrScope: 'Best baseline',
    measured: '0.38',
    target: '—',
    status: 'BASELINE',
    note: 'Lift is more sensitive to underbody and wake pressure than drag.',
  },
  {
    metric: 'Frontal area R²',
    modelOrScope: 'Geometry regressor',
    measured: '0.999',
    target: '—',
    status: 'BASELINE',
    note: 'Frontal area is nearly deterministic from the 23 parameters.',
  },
  {
    metric: 'Inference latency',
    modelOrScope: 'Joint MLP ONNX, single prediction (CPU)',
    measured: '0.051 ms',
    target: '< 2 ms',
    status: 'MET',
    note: '39x faster than the 2 ms budget on laptop CPU.',
  },
  {
    metric: 'Conformal coverage (90%)',
    modelOrScope: 'Calibrated interval (90% nominal)',
    measured: '93.15%',
    target: '90% nominal',
    status: 'MET',
    note: 'Empirical coverage on the 555-design validation split; half-width ±0.0245.',
  },
  {
    metric: 'Conformal coverage (95%)',
    modelOrScope: 'Calibrated interval (95% nominal)',
    measured: '96.76%',
    target: '95% nominal',
    status: 'MET',
    note: 'Empirical coverage on the 555-design validation split; half-width ±0.0301.',
  },
];

export const DATASET_STATS = {
  usableDesigns: 4051,
  fullDesigns: 8150,
  train: 2937,
  val: 555,
  test: 559,
  licence: 'CC BY-NC 4.0',
  source: 'DrivAerNet++ (MIT, NeurIPS 2024)',
  bodyCounts: { fastback: 1262, notchback: 1403, estateback: 1386 },
  meanCdByBody: { fastback: 0.244, notchback: 0.246, estateback: 0.272 },
  cdMean: 0.2541,
  cdRange: [0.2, 0.32] as [number, number],
  cdR2ByBody: { fastback: 0.6664, notchback: 0.5991, estateback: 0.1687 },
  valErrorShare: { fastback: 19.4, notchback: 18.4, estateback: 62.2 },
};

export const PIPELINE_STEPS = [
  {
    step: '01',
    title: 'Data',
    summary: 'DrivAerNet++ merged tabular dataset (MIT, NeurIPS 2024).',
    detail:
      '4,051 usable designs across fastback, notchback, and estateback; 555 designs held out in the official validation split.',
  },
  {
    step: '02',
    title: 'Features',
    summary: '23 parametric geometry deltas plus 12 engineered ratios.',
    detail:
      '35 model inputs in total, built from the raw deltas with the exact formulas in src/features/build_features.py.',
  },
  {
    step: '03',
    title: 'Ensemble',
    summary: 'LightGBM + CatBoost + PyTorch Residual MLP.',
    detail:
      'The joint MLP is exported to ONNX and runs in this browser at 0.051 ms per prediction on laptop CPU.',
  },
  {
    step: '04',
    title: 'Conformal intervals',
    summary: 'Calibrated uncertainty bounds around every Cd estimate.',
    detail:
      '93.15% empirical coverage at 90% nominal and 96.76% at 95% nominal on the validation split.',
  },
  {
    step: '05',
    title: 'EV range bridge',
    summary: 'Drag area and aero power into highway range.',
    detail:
      'Cd·A and aero power at 110 km/h convert to range in km for a 75 kWh reference EV, using src/physics/ev_range.py.',
  },
];

export const REPO_LINKS = {
  github: 'https://github.com/KARTIKEYSINGH009/aerosurrogate',
  live: 'https://aerosurrogate.vercel.app',
};
