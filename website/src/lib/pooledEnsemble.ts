/**
 * Pure TypeScript port of the pooled 3-model aerodynamic Cd surrogate.
 *
 * Reproduces the Python ensemble from export_model_params.py bit-for-bit using
 * only the fitted parameters in ./model_params.json:
 *   - Model A: StandardScaler + Poly2 + cubic B-splines + 3-way terms -> Ridge
 *   - Model B: StandardScaler -> RBF SVR on pruned geometric + categorical features
 *   - Model C: 600-tree pooled LightGBM on 23 raw params + categoricals + interactions
 *   - Blend  : non-negative OOF-weighted combination of (A, B, C)
 */
import type { BodyType } from './features';
import MODEL_PARAMS from './model_params.json';

export type WheelType = 'WW' | 'WWC' | 'WWS';

interface LgbmLeafNode {
  leaf_value: number;
}

interface LgbmSplitNode {
  split_feature: number;
  threshold: number;
  left: LgbmNode;
  right: LgbmNode;
}

type LgbmNode = LgbmLeafNode | LgbmSplitNode;

interface PooledModelParams {
  meta: {
    blend_weights: [number, number, number];
    geo_cols: string[];
    pruned_geo_cols: string[];
    nonlinear_cols: string[];
    body_styles: string[];
    wheel_types: string[];
    subgroups: string[];
    body_inter_feats: string[];
    wheel_inter_feats: string[];
    cont_pairs: [string, string][];
    val_r2: number;
    test_r2: number;
  };
  model_a: {
    coef: number[];
    intercept: number;
    poly2: {
      input_cols: string[];
      scaler_mean: number[];
      scaler_scale: number[];
      powers: number[][];
    };
    spline: {
      input_cols: string[];
      n_knots: number;
      degree: number;
      include_bias: boolean;
      extrapolation: string;
      dropped_basis_index: number;
      knots: number[][];
      scaler_mean: number[];
      scaler_scale: number[];
    };
    three_way: {
      input_cols: string[];
      scaler_mean: number[];
      scaler_scale: number[];
    };
  };
  model_b: {
    input_cols: string[];
    scaler_mean: number[];
    scaler_scale: number[];
    gamma: number;
    intercept: number;
    dual_coef: number[];
    support_vectors: number[][];
  };
  model_c: {
    input_cols: string[];
    decision_type: string;
    trees: LgbmNode[];
  };
}

const PARAMS = MODEL_PARAMS as unknown as PooledModelParams;

/** Sparse representation of one PolynomialFeatures row: list of [colIndex, exponent]. */
type SparsePowerTerm = Array<[number, number]>;

/**
 * Precompute sparse polynomial terms and a flat Float64Array of SVR support vectors
 * once at module load for sub-millisecond inference during live slider interaction.
 */
const POLY2_SPARSE_TERMS: SparsePowerTerm[] = PARAMS.model_a.poly2.powers.map((row) => {
  const active: SparsePowerTerm = [];
  for (let j = 0; j < row.length; j++) {
    if (row[j] !== 0) {
      active.push([j, row[j]]);
    }
  }
  return active;
});

const SVR_NUM_SV = PARAMS.model_b.support_vectors.length;
const SVR_NUM_FEATS = PARAMS.model_b.input_cols.length;
const SVR_FLAT_SV = new Float64Array(SVR_NUM_SV * SVR_NUM_FEATS);
for (let i = 0; i < SVR_NUM_SV; i++) {
  const row = PARAMS.model_b.support_vectors[i];
  const offset = i * SVR_NUM_FEATS;
  for (let j = 0; j < SVR_NUM_FEATS; j++) {
    SVR_FLAT_SV[offset + j] = row[j];
  }
}

const SVR_DUAL_COEF = Float64Array.from(PARAMS.model_b.dual_coef);

// Sanity-check Model A feature alignment at module load (expected: 560 + 36 + 2 = 598)
const EXPECTED_MODEL_A_DIM =
  PARAMS.model_a.poly2.powers.length +
  PARAMS.model_a.spline.scaler_mean.length +
  PARAMS.model_a.three_way.input_cols.length;
if (EXPECTED_MODEL_A_DIM !== PARAMS.model_a.coef.length) {
  throw new Error(
    `Model A dimension mismatch: expected ${PARAMS.model_a.coef.length}, got ${EXPECTED_MODEL_A_DIM}`,
  );
}

function extractVector(
  feats: Record<string, number>,
  cols: string[],
): number[] {
  const vec = new Array<number>(cols.length);
  for (let i = 0; i < cols.length; i++) {
    const v = feats[cols[i]];
    vec[i] = v === undefined ? 0 : v;
  }
  return vec;
}

function standardize(
  values: number[],
  mean: number[],
  scale: number[],
): number[] {
  const out = new Array<number>(values.length);
  for (let i = 0; i < values.length; i++) {
    out[i] = (values[i] - mean[i]) / scale[i];
  }
  return out;
}

function evaluateBSplineBasis(
  x: number,
  knots: number[],
  degree: number,
  extrapolation: string,
): number[] {
  const m = knots.length; // n_knots + 2 * degree (11 for n_knots=5, degree=3)
  const nBasis = m - degree - 1; // 7 full basis functions
  const xMin = knots[degree];
  const xMax = knots[nBasis];
  let xc = x;
  if (extrapolation === 'constant') {
    if (xc < xMin) xc = xMin;
    else if (xc > xMax) xc = xMax;
  }
  // Degree-0 basis: indicator of the single active knot interval
  let basis = new Array<number>(m - 1).fill(0);
  let span = -1;
  if (xc >= xMax) {
    // Right boundary belongs to the last non-degenerate interior interval
    for (let i = nBasis - 1; i >= degree; i--) {
      if (knots[i] < knots[i + 1]) {
        span = i;
        break;
      }
    }
  } else {
    for (let i = degree; i < nBasis; i++) {
      if (xc >= knots[i] && xc < knots[i + 1]) {
        span = i;
        break;
      }
    }
  }
  if (span === -1) {
    span = degree;
  }
  basis[span] = 1.0;
  // Cox-de Boor recursion from degree 1 up to `degree`
  for (let d = 1; d <= degree; d++) {
    const nextLen = m - 1 - d;
    const next = new Array<number>(nextLen);
    for (let i = 0; i < nextLen; i++) {
      const denom1 = knots[i + d] - knots[i];
      const term1 = denom1 !== 0 ? ((xc - knots[i]) / denom1) * basis[i] : 0;
      const denom2 = knots[i + d + 1] - knots[i + 1];
      const term2 = denom2 !== 0 ? ((knots[i + d + 1] - xc) / denom2) * basis[i + 1] : 0;
      next[i] = term1 + term2;
    }
    basis = next;
  }
  return basis; // length === nBasis (7)
}

function evalLgbmTree(node: LgbmNode, x: number[]): number {
  let cur: LgbmNode = node;
  while (!('leaf_value' in cur)) {
    cur = x[cur.split_feature] <= cur.threshold ? cur.left : cur.right;
  }
  return cur.leaf_value;
}

export function buildPooledFeatures(
  geometry: Record<string, number>,
  body: BodyType,
  wheel: WheelType,
): Record<string, number> {
  const feats: Record<string, number> = {};
  // 1. Raw geometry (23, in GEO_COLS order)
  for (const col of PARAMS.meta.geo_cols) {
    const v = geometry[col];
    feats[col] = v === undefined ? 0 : v;
  }
  // 2. One-hot body_style (3) / wheel_type (3)
  for (const bs of PARAMS.meta.body_styles) {
    feats[`bs_${bs}`] = body === bs ? 1 : 0;
  }
  for (const wt of PARAMS.meta.wheel_types) {
    feats[`wt_${wt}`] = wheel === wt ? 1 : 0;
  }
  // 3. One-hot subgroup (7): body_style + '_' + wheel_type
  const subgroup = `${body}_${wheel}`;
  for (const sg of PARAMS.meta.subgroups) {
    feats[`sg_${sg}`] = subgroup === sg ? 1 : 0;
  }
  // 4. Body interactions (3 x 4 = 12) and wheel interactions (3 x 3 = 9)
  for (const bs of PARAMS.meta.body_styles) {
    for (const f of PARAMS.meta.body_inter_feats) {
      feats[`ix_bs_${bs}_${f}`] = feats[`bs_${bs}`] * feats[f];
    }
  }
  for (const wt of PARAMS.meta.wheel_types) {
    for (const f of PARAMS.meta.wheel_inter_feats) {
      feats[`ix_wt_${wt}_${f}`] = feats[`wt_${wt}`] * feats[f];
    }
  }
  // 5. Continuous pairs (7)
  for (const [c1, c2] of PARAMS.meta.cont_pairs) {
    feats[`ix_${c1}_x_${c2}`] = feats[c1] * feats[c2];
  }
  // 6. 3-way estateback interactions (2)
  const isEb = feats['bs_estateback'];
  feats['ix3_rw_trunk_eb'] = feats['d_rear_window_length'] * feats['b_trunklid_angle'] * isEb;
  feats['ix3_fender_width_eb'] = feats['e_fenders_arch_offset'] * feats['a_car_width'] * isEb;
  return feats;
}

export function predictModelA(feats: Record<string, number>): number {
  // Poly2 branch: standardize pruned base (32), then sparse polynomial terms (560)
  const zPoly = standardize(
    extractVector(feats, PARAMS.model_a.poly2.input_cols),
    PARAMS.model_a.poly2.scaler_mean,
    PARAMS.model_a.poly2.scaler_scale,
  );
  const poly: number[] = new Array(POLY2_SPARSE_TERMS.length);
  for (let r = 0; r < POLY2_SPARSE_TERMS.length; r++) {
    const term = POLY2_SPARSE_TERMS[r];
    let v = 1;
    for (const [j, p] of term) {
      v *= zPoly[j] ** p;
    }
    poly[r] = v;
  }
  // Spline branch: one cubic B-spline basis per nonlinear column (6 x 7 = 42),
  // dropping the basis function at dropped_basis_index (0) -> 36, then standardize.
  const splineRaw: number[] = [];
  const spline = PARAMS.model_a.spline;
  for (let i = 0; i < spline.input_cols.length; i++) {
    const col = spline.input_cols[i];
    const basis = evaluateBSplineBasis(
      feats[col],
      spline.knots[i],
      spline.degree,
      spline.extrapolation,
    );
    for (let j = 0; j < basis.length; j++) {
      if (j === spline.dropped_basis_index) continue;
      splineRaw.push(basis[j]);
    }
  }
  const splineStd = standardize(
    splineRaw,
    spline.scaler_mean,
    spline.scaler_scale,
  );
  // Three-way branch: standardize the 2 estateback terms
  const threeWay = standardize(
    extractVector(feats, PARAMS.model_a.three_way.input_cols),
    PARAMS.model_a.three_way.scaler_mean,
    PARAMS.model_a.three_way.scaler_scale,
  );
  // Concatenate 560 + 36 + 2 = 598, then Ridge dot product
  const X = [...poly, ...splineStd, ...threeWay];
  let sum = PARAMS.model_a.intercept;
  for (let i = 0; i < X.length; i++) {
    sum += X[i] * PARAMS.model_a.coef[i];
  }
  return sum;
}

export function predictModelB(feats: Record<string, number>): number {
  const z = standardize(
    extractVector(feats, PARAMS.model_b.input_cols),
    PARAMS.model_b.scaler_mean,
    PARAMS.model_b.scaler_scale,
  );
  const gamma = PARAMS.model_b.gamma;
  let sum = 0;
  for (let i = 0; i < SVR_NUM_SV; i++) {
    let dist2 = 0;
    const offset = i * SVR_NUM_FEATS;
    for (let j = 0; j < SVR_NUM_FEATS; j++) {
      const diff = z[j] - SVR_FLAT_SV[offset + j];
      dist2 += diff * diff;
    }
    sum += SVR_DUAL_COEF[i] * Math.exp(-gamma * dist2);
  }
  return PARAMS.model_b.intercept + sum;
}

export function predictModelC(feats: Record<string, number>): number {
  const x = extractVector(feats, PARAMS.model_c.input_cols);
  let sum = 0;
  for (const tree of PARAMS.model_c.trees) {
    sum += evalLgbmTree(tree, x);
  }
  return sum;
}

export function predictCdPooled(
  geometry: Record<string, number>,
  body: BodyType,
  wheel: WheelType,
): number {
  const feats = buildPooledFeatures(geometry, body, wheel);
  const [wA, wB, wC] = PARAMS.meta.blend_weights;
  return (
    wA * predictModelA(feats) +
    wB * predictModelB(feats) +
    wC * predictModelC(feats)
  );
}
