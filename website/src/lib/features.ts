/**
 * Feature engineering ported exactly from src/features/build_features.py.
 * The 23 raw parameters are morphing deltas from the DrivAer baseline model,
 * NOT absolute measurements. Baseline: length 4,610 mm, width 1,800 mm,
 * roof height 1,440 mm, wheelbase fixed at 2,785 mm.
 *
 * Model input order is get_feature_columns(): the 23 raw parameters in the
 * order below, then the 12 engineered features. The ONNX joint MLP expects
 * exactly this 35-number order.
 */

export type BodyType = 'fastback' | 'notchback' | 'estateback';

export const RAW_GEOMETRY_COLUMNS: string[] = [
  'b_ramp_angle',
  'b_diffusor_angle',
  'b_trunklid_angle',
  'c_side_mirrors_rotation',
  'd_rear_window_inclination',
  'd_winscreen_inclination',
  'c_side_mirrors_translate_x',
  'c_side_mirrors_translate_z',
  'd_winscreen_length',
  'd_rear_window_length',
  'e_a_b_c_pillar_thickness',
  'g_trunklid_curvature',
  'g_trunklid_length',
  'h_front_bumper_curvature',
  'h_front_bumper_length',
  'f_door_handles_thickness',
  'f_door_handles_z_position',
  'e_fenders_arch_offset',
  'a_car_length',
  'f_door_handles_x_position',
  'a_car_width',
  'a_car_roof_height',
  'a_car_green_house_angle',
];

export const ENGINEERED_FEATURE_NAMES: string[] = [
  'slenderness_ratio',
  'width_to_height_ratio',
  'frontal_box_area_proxy',
  'effective_frontal_area_ratio',
  'glazing_to_length_ratio',
  'front_bumper_to_length_ratio',
  'trunklid_to_length_ratio',
  'wheel_to_body_ratio',
  'wheel_arch_to_height_ratio',
  'mirror_projected_area_ratio',
  'underbody_diffuser_expansion_ratio',
  'boat_tailing_angle_sum',
];

export function getFeatureColumns(): string[] {
  return [...RAW_GEOMETRY_COLUMNS, ...ENGINEERED_FEATURE_NAMES];
}

const BASE_LENGTH_MM = 4610.0;
const BASE_WIDTH_MM = 1800.0;
const BASE_HEIGHT_MM = 1440.0;
const BASE_WINDSCREEN_MM = 850.0;
const BASE_REAR_WINDOW_MM = 700.0;
const BASE_FRONT_BUMPER_MM = 800.0;
const BASE_TRUNKLID_MM = 450.0;
const BASE_PILLAR_THICKNESS_MM = 70.0;
const BASE_MIRROR_AREA_MM2 = 200.0 * 120.0;

const deg2rad = (d: number) => (d * Math.PI) / 180;

/**
 * Compute the 12 engineered features from a geometry record.
 * Formulas mirror add_engineered_features() in build_features.py exactly.
 */
export function engineeredFeatures(g: Record<string, number>): number[] {
  const length = BASE_LENGTH_MM + g.a_car_length;
  const width = BASE_WIDTH_MM + g.a_car_width;
  const height = BASE_HEIGHT_MM + g.a_car_roof_height;
  const boxArea = width * height;
  const baseBox = BASE_WIDTH_MM * BASE_HEIGHT_MM;

  const slenderness = length / height;
  const widthToHeight = width / height;
  const frontalBoxProxy = boxArea / 1e6;
  const effectiveFrontal =
    (boxArea * (1.0 + (g.e_a_b_c_pillar_thickness / BASE_PILLAR_THICKNESS_MM) * 0.03)) / baseBox;
  const glazing =
    (BASE_WINDSCREEN_MM + g.d_winscreen_length + (BASE_REAR_WINDOW_MM + g.d_rear_window_length)) /
    length;
  const bumperRatio = (BASE_FRONT_BUMPER_MM + g.h_front_bumper_length) / length;
  const trunklidRatio = (BASE_TRUNKLID_MM + g.g_trunklid_length) / length;
  const wheelToBody = g.e_fenders_arch_offset / (width * 0.5);
  const wheelArchToHeight = g.e_fenders_arch_offset / height;
  const mirrorRatio =
    (2.0 * BASE_MIRROR_AREA_MM2 * Math.abs(Math.cos(deg2rad(g.c_side_mirrors_rotation)))) /
    boxArea;
  const diffuserExpansion =
    Math.tan(deg2rad(g.b_ramp_angle)) + Math.tan(deg2rad(g.b_diffusor_angle));
  const boatTailing =
    g.d_rear_window_inclination + g.b_trunklid_angle;

  return [
    slenderness,
    widthToHeight,
    frontalBoxProxy,
    effectiveFrontal,
    glazing,
    bumperRatio,
    trunklidRatio,
    wheelToBody,
    wheelArchToHeight,
    mirrorRatio,
    diffuserExpansion,
    boatTailing,
  ];
}

export const ESTATEBACK_FEATURE_NAMES: string[] = [
  'diffusor_angle_x_rear_window_length',
  'diffusor_angle_squared',
  'rear_window_length_x_roof_height',
  'diffusor_angle_x_trunklid_angle',
];

export function getEstatebackFeatureColumns(): string[] {
  return [...getFeatureColumns(), ...ESTATEBACK_FEATURE_NAMES];
}

/**
 * The 4 estateback interaction features from add_estateback_features() in
 * build_features.py. The blunt estateback tail separates differently, so its
 * Cd drivers are interactions, not main effects: diffuser angle leads
 * (r = +0.51), then rear-window length. Note the data spells the column
 * `b_diffusor_angle`.
 */
export function estatebackFeatures(g: Record<string, number>): number[] {
  const diffusor = g.b_diffusor_angle;
  return [
    diffusor * g.d_rear_window_length,
    diffusor * diffusor,
    g.d_rear_window_length * g.a_car_roof_height,
    diffusor * g.b_trunklid_angle,
  ];
}

/** Build the 35-number model input vector in get_feature_columns() order. */
export function buildFeatureVector(g: Record<string, number>): number[] {
  const raw = RAW_GEOMETRY_COLUMNS.map((c) => g[c]);
  return [...raw, ...engineeredFeatures(g)];
}

/**
 * Build the 39-number Cd input vector in get_estateback_feature_columns()
 * order: the 35 base features plus the 4 estateback interactions. This is
 * what the per-body LightGBM heads take.
 */
export function buildFeatureVector39(g: Record<string, number>): number[] {
  return [...buildFeatureVector(g), ...estatebackFeatures(g)];
}

/** Clamp a value into the range the model was trained on (dataset min/max). */
export function clampToRange(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
