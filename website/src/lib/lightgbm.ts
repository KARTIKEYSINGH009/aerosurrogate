/**
 * Forward pass of the shipped per-body LightGBM heads for Cd, in plain
 * TypeScript. Same trees as models/lightgbm_global_39f.pkl and
 * models/lightgbm_estateback_39f.pkl, flattened verbatim into
 * lightgbmWeights.ts by src/models/dump_lightgbm_to_ts.py. No WASM, no
 * network, no approximation beyond float32 leaf values (verified against
 * the pickles on the 555-design val split: max diff 1.5e-08).
 *
 * Routing (the per-body route): estateback designs use the estateback-only
 * model; fastback and notchback use the global model. Prediction is the
 * plain sum of the 500 trees' leaf values; the pickles carry no base score
 * (sum-of-leaves reproduces booster.predict to ~1e-15).
 */
import {
  LIGHTGBM_ESTATEBACK_39F,
  LIGHTGBM_GLOBAL_39F,
  type LightGBMModelData,
} from './lightgbmWeights';
import type { BodyType } from './features';

const LEAF = 255;

function decodeB64(b64: string): Uint8Array {
  const bin =
    typeof atob === 'function'
      ? atob(b64)
      : Buffer.from(b64, 'base64').toString('binary');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

interface DecodedModel {
  feature: Uint8Array;
  threshold: Float64Array;
  left: Uint16Array;
  right: Uint16Array;
  leafValue: Float32Array;
  defaultLeft: Uint8Array;
  roots: Uint16Array;
}

const cache = new Map<LightGBMModelData, DecodedModel>();

function decoded(model: LightGBMModelData): DecodedModel {
  const hit = cache.get(model);
  if (hit) return hit;
  const out: DecodedModel = {
    feature: decodeB64(model.featureB64),
    threshold: new Float64Array(decodeB64(model.thresholdB64).buffer),
    left: new Uint16Array(decodeB64(model.leftB64).buffer),
    right: new Uint16Array(decodeB64(model.rightB64).buffer),
    leafValue: new Float32Array(decodeB64(model.leafValueB64).buffer),
    defaultLeft: decodeB64(model.defaultLeftB64),
    roots: new Uint16Array(decodeB64(model.rootsB64).buffer),
  };
  cache.set(model, out);
  return out;
}

/** Walk one tree and return its leaf value. */
function walkTree(m: DecodedModel, root: number, features: number[]): number {
  let node = root;
  for (;;) {
    const f = m.feature[node];
    if (f === LEAF) return m.leafValue[node];
    const v = features[f];
    if (Number.isNaN(v)) {
      node = m.defaultLeft[node] ? m.left[node] : m.right[node];
    } else {
      node = v <= m.threshold[node] ? m.left[node] : m.right[node];
    }
  }
}

/** Run one LightGBM model on a 39-number feature vector. Returns Cd. */
export function runLightGBM(model: LightGBMModelData, features39: number[]): number {
  if (features39.length !== 39) throw new Error(`Expected 39 features, got ${features39.length}`);
  const m = decoded(model);
  let total = 0;
  for (let t = 0; t < m.roots.length; t++) total += walkTree(m, m.roots[t], features39);
  return total;
}

/** The per-body route: estateback gets its own model, the rest the global one. */
export function modelForBody(body: BodyType): LightGBMModelData {
  return body === 'estateback' ? LIGHTGBM_ESTATEBACK_39F : LIGHTGBM_GLOBAL_39F;
}

/** Cd from the per-body LightGBM for a 39-number feature vector. */
export function predictCdLightGBM(features39: number[], body: BodyType): number {
  return runLightGBM(modelForBody(body), features39);
}
