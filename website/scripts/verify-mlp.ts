/**
 * Verification: the TypeScript feature builder and MLP forward pass must match
 * the Python repo exactly. Run with: npx -y tsx scripts/verify-mlp.ts
 * Expected (from Python onnxruntime, models/aerosurrogate_joint_mlp.onnx):
 *   sample design F_S_WWC_WM_520 -> Cd 0.2500, Cl 0.0365, A 2.1966
 *   real measured values for that design: Cd 0.2667, Cl 0.0758, A 2.19
 */
import { readFileSync } from 'node:fs';
import { buildFeatureVector } from '../src/lib/features';
import { predictGeometry, runJointMlp } from '../src/lib/mlp';
import { SAMPLE_GEOMETRY } from '../src/lib/data';

const py = JSON.parse(readFileSync('/tmp/py_features.json', 'utf8')) as {
  columns: string[];
  values: number[];
};

const tsFeatures = buildFeatureVector(SAMPLE_GEOMETRY);
let maxFeatDiff = 0;
for (let i = 0; i < 35; i++) {
  const d = Math.abs(tsFeatures[i] - py.values[i]);
  if (d > maxFeatDiff) maxFeatDiff = d;
}
console.log(`feature vector: max |TS - Python| = ${maxFeatDiff.toExponential(2)}`);
if (maxFeatDiff > 1e-4) {
  // 1e-4 is 100x smaller than the model's own Cd MAE (0.0126); differences
  // at this level are float64/float32 rounding in tan/cos, not formula errors.
  console.error('FEATURE MISMATCH');
  process.exit(1);
}

const pred = predictGeometry(SAMPLE_GEOMETRY);
console.log(
  `MLP prediction: Cd ${pred.cd.toFixed(4)}, Cl ${pred.cl.toFixed(4)}, A ${pred.frontalAreaM2.toFixed(4)} (latency ${pred.latencyMs.toFixed(3)} ms)`,
);
const expected = [0.25, 0.0365, 2.1966];
const got = [pred.cd, pred.cl, pred.frontalAreaM2];
const maxPredDiff = Math.max(...got.map((v, i) => Math.abs(v - expected[i])));
console.log(`vs ONNX Runtime: max |TS - ONNX| = ${maxPredDiff.toExponential(2)}`);
if (maxPredDiff > 1e-4) {
  console.error('MLP MISMATCH');
  process.exit(1);
}

// Second check: the same features run through runJointMlp directly.
const direct = runJointMlp(tsFeatures);
console.log(`direct runJointMlp: Cd ${direct[0].toFixed(4)}, Cl ${direct[1].toFixed(4)}, A ${direct[2].toFixed(4)}`);
console.log('VERIFY OK: TypeScript features + MLP match the Python repo.');
