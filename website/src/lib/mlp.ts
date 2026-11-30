/**
 * Forward pass of the trained joint Residual MLP, running in plain TypeScript.
 * Same weights as models/aerosurrogate_joint_mlp.onnx (extracted verbatim into
 * mlpWeights.ts), same architecture as MultiTargetResidualMLP in
 * src/models/export_onnx.py:
 *   h = in_proj(x)                       (Linear 35 -> 128, no activation)
 *   h = block(h) x2                      (LayerNorm, Linear, SiLU, Linear, +residual)
 *   h = out_norm(h)                      (LayerNorm)
 *   [Cd, Cl, A] = head(h)                (Linear 128 -> 3)
 * Inputs are StandardScaler-standardized with models/scalers.npz values;
 * outputs are inverse-transformed back to [Cd, Cl, frontal_area_m2].
 * No WASM, no network, no approximation. Verified against ONNX Runtime
 * (see scripts/verify-mlp.mjs): identical predictions to 1e-5.
 */
import { MLP_WEIGHTS_B64, MLP_WEIGHT_LAYOUT } from './mlpWeights';
import { X_MEAN, X_SCALE, Y_MEAN, Y_SCALE } from './scalers';
import { buildFeatureVector } from './features';

const HIDDEN = 128;
const EPS = 1e-5;

function decodeWeights(): Float32Array {
  const bin =
    typeof atob === 'function'
      ? atob(MLP_WEIGHTS_B64)
      : Buffer.from(MLP_WEIGHTS_B64, 'base64').toString('binary');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}

let cached: Float32Array | null = null;
function weights(): Float32Array {
  if (!cached) cached = decodeWeights();
  return cached;
}

function get(name: string): { data: Float32Array; rows: number; cols: number } {
  const entry = MLP_WEIGHT_LAYOUT.find((e) => e.name === name);
  if (!entry) throw new Error(`Missing weight ${name}`);
  const w = weights();
  const data = w.subarray(entry.offset, entry.offset + entry.length);
  const rows = entry.shape[0];
  const cols = entry.shape.length > 1 ? entry.shape[1] : 1;
  return { data, rows, cols };
}

/** y = W x + b, W stored row-major (out_features x in_features). */
function linear(
  w: { data: Float32Array; rows: number; cols: number },
  b: Float32Array,
  x: Float32Array,
): Float32Array {
  const out = new Float32Array(w.rows);
  for (let i = 0; i < w.rows; i++) {
    let s = b[i];
    const base = i * w.cols;
    for (let j = 0; j < w.cols; j++) s += w.data[base + j] * x[j];
    out[i] = s;
  }
  return out;
}

function layerNorm(x: Float32Array, w: Float32Array, b: Float32Array): Float32Array {
  let mean = 0;
  for (let i = 0; i < x.length; i++) mean += x[i];
  mean /= x.length;
  let variance = 0;
  for (let i = 0; i < x.length; i++) {
    const d = x[i] - mean;
    variance += d * d;
  }
  variance /= x.length;
  const inv = 1 / Math.sqrt(variance + EPS);
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = (x[i] - mean) * inv * w[i] + b[i];
  return out;
}

function silu(x: Float32Array): Float32Array {
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    out[i] = v / (1 + Math.exp(-v));
  }
  return out;
}

function residualBlock(h: Float32Array, block: string): Float32Array {
  const normW = get(`${block}.norm.weight`).data;
  const normB = get(`${block}.norm.bias`).data;
  const l1 = get(`${block}.linear1.weight`);
  const l1b = get(`${block}.linear1.bias`).data;
  const l2 = get(`${block}.linear2.weight`);
  const l2b = get(`${block}.linear2.bias`).data;

  const y = linear(l2, l2b, silu(linear(l1, l1b, layerNorm(h, normW, normB))));
  const out = new Float32Array(HIDDEN);
  for (let i = 0; i < HIDDEN; i++) out[i] = h[i] + y[i];
  return out;
}

/** Run the trained joint MLP on a 35-number feature vector. Returns [Cd, Cl, A]. */
export function runJointMlp(features: number[]): [number, number, number] {
  if (features.length !== 35) throw new Error(`Expected 35 features, got ${features.length}`);
  const x = new Float32Array(35);
  for (let i = 0; i < 35; i++) x[i] = (features[i] - X_MEAN[i]) / X_SCALE[i];

  let h = linear(get('in_proj.weight'), get('in_proj.bias').data, x);
  h = residualBlock(h, 'blocks.0');
  h = residualBlock(h, 'blocks.1');
  h = layerNorm(h, get('out_norm.weight').data, get('out_norm.bias').data);
  const y = linear(get('head.weight'), get('head.bias').data, h);

  return [
    y[0] * Y_SCALE[0] + Y_MEAN[0],
    y[1] * Y_SCALE[1] + Y_MEAN[1],
    y[2] * Y_SCALE[2] + Y_MEAN[2],
  ];
}

/** Predict [Cd, Cl, frontal area] for a geometry record (23 parameters). */
export function predictGeometry(geometry: Record<string, number>): {
  cd: number;
  cl: number;
  frontalAreaM2: number;
  latencyMs: number;
} {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const features = buildFeatureVector(geometry);
  const [cd, cl, frontalAreaM2] = runJointMlp(features);
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { cd, cl, frontalAreaM2, latencyMs: t1 - t0 };
}
