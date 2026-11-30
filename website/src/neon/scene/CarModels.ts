/**
 * Shared longitudinal height profile for the triplane figure and as the
 * smoke-envelope fallback before the 458 GLB loads.
 * Car faces -X (nose at ~-2.25m, tail at ~+2.25m).
 *
 * The F40 hero rig and the procedural morphing car used to live here.
 * Both were removed when the Ferrari 458 Italia (FFD, src/lib/ffd.ts)
 * became the one car everywhere: the hero profile and the procedural
 * loft are gone, and the smoke now rides the 458's measured deformed
 * surface instead of an analytical envelope.
 */
import * as THREE from 'three';
import type { DesignParams } from '../data/constants';

export type { DesignParams } from '../data/constants';

/**
 * Shared longitudinal height profile for both airflow attachment and
 * procedural car lofting. Car faces -X (nose at ~-2.25m, tail at ~+2.25m).
 */
export function evaluateProceduralProfile(
  u: number, // 0 at nose -> 1 at tail
  params: DesignParams,
): { x: number; yTop: number; yBottom: number; halfWidth: number } {
  const halfLen = 2.24 + (params.carLength / 1000) * 0.5;
  const x = -halfLen + u * (halfLen * 2);

  const roofDeltaM = params.roofHeight / 1000;
  const windRad = THREE.MathUtils.degToRad(params.windscreenAngle);
  const rearWinRad = THREE.MathUtils.degToRad(params.rearWindowAngle);
  const diffRad = THREE.MathUtils.degToRad(params.diffuserAngle);
  const rampRad = THREE.MathUtils.degToRad(params.rampAngle);

  // Key x stations in normalized u
  const uBonnetEnd = 0.29 + windRad * 0.12;
  const uRoofStart = 0.43 + windRad * 0.28;
  const uRoofEnd = 0.66 - rearWinRad * 0.35;
  const uTail = 1.0;

  const yNose = 0.36;
  const yBonnet = 0.78 + roofDeltaM * 0.15;
  const yRoof = 1.34 + roofDeltaM;
  const yTailDeck = Math.max(0.76, 0.88 - rearWinRad * 0.7 + roofDeltaM * 0.25);

  let yTop: number;
  if (u < 0.05) {
    const t = u / 0.05;
    yTop = THREE.MathUtils.lerp(yNose, 0.64, Math.sqrt(t));
  } else if (u < uBonnetEnd) {
    const t = (u - 0.05) / Math.max(0.05, uBonnetEnd - 0.05);
    yTop = THREE.MathUtils.lerp(0.64, yBonnet, t * (2 - t));
  } else if (u < uRoofStart) {
    const t = (u - uBonnetEnd) / Math.max(0.05, uRoofStart - uBonnetEnd);
    const s = t * t * (3 - 2 * t);
    yTop = THREE.MathUtils.lerp(yBonnet, yRoof, s);
  } else if (u < uRoofEnd) {
    const t = (u - uRoofStart) / Math.max(0.05, uRoofEnd - uRoofStart);
    const arch = Math.sin(t * Math.PI) * 0.035;
    yTop = yRoof + arch;
  } else {
    const t = (u - uRoofEnd) / Math.max(0.05, uTail - uRoofEnd);
    const fastbackCurve = Math.pow(t, 1.18);
    yTop = THREE.MathUtils.lerp(yRoof, yTailDeck, fastbackCurve);
  }

  // Underbody with front splitter & rear diffuser upsweep
  let yBottom = 0.16;
  if (u < 0.1) {
    const t = 1 - u / 0.1;
    yBottom = 0.16 + t * 0.08;
  } else if (u > 0.78) {
    const t = (u - 0.78) / 0.22;
    const upsweep = Math.max(-0.04, Math.tan(diffRad * 0.85 + rampRad * 0.35) * 0.45);
    yBottom = Math.max(0.12, 0.16 + t * (0.14 + upsweep));
  }

  // Plan-view half width (clean tapered fastback)
  let halfWidth = 0.91;
  if (u < 0.14) {
    const t = u / 0.14;
    halfWidth = 0.66 + 0.25 * Math.sin(t * Math.PI * 0.5);
  } else if (u > 0.84) {
    const t = (u - 0.84) / 0.16;
    halfWidth = 0.91 - 0.14 * t * t;
  }

  return { x, yTop, yBottom, halfWidth };
}
