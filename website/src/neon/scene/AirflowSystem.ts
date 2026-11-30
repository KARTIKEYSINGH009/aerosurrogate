import * as THREE from 'three';
import { DesignParams } from '../data/constants';
import {
  CarDisplayMode,
  evaluateHeroProfile,
  evaluateProceduralProfile,
} from './CarModels';

interface StreamlineDef {
  zBase: number;
  yBase: number;
  underbody: boolean;
  phase: number;
  vortexSign: number;
}

export interface AirflowUpdateParams {
  dt: number;
  elapsed: number;
  windSpeedKmh: number;
  cd: number;
  pressureMode: boolean;
  carMode: CarDisplayMode;
  designParams: DesignParams;
}

export interface AirflowRig {
  group: THREE.Group;
  update: (params: AirflowUpdateParams) => void;
  dispose: () => void;
}

const WHITE_COLOR = new THREE.Color(0xffffff);
const FAST_GREEN = new THREE.Color(0x166b45);
const WAKE_AMBER = new THREE.Color(0xd9822b);
const STAG_BLUE = new THREE.Color(0x2563eb);
const NEUTRAL_GREY = new THREE.Color(0xd5d8d6);

/**
 * Smoke streamflow, not streamlines.
 *
 * The old system drew 28 hard THREE.Line filaments over the car. Even at
 * low opacity they read as white wires tangling into a knot in the wake.
 * This system keeps the exact same analytical trajectories (surface-hugging
 * paths over bonnet/roof that query the car's live height profile, side lanes
 * just outside the body that wrap around the fenders and doors, underbody
 * lines exiting through the diffuser, separation at the rear glass into a
 * Cd-scaled wake) but renders the flow as smoke: one THREE.Points cloud of
 * soft billboards advected along those trajectories. Each puff is born small
 * and faint at the intake, grows and softens as it travels, and dissolves
 * in the far wake. Laminar puffs over the roof stay tight and fast; wake
 * puffs spread, slow and churn. Normal blending (not additive) so white
 * smoke over the red paint stays white instead of blooming pink.
 */
export function createAirflowSystem(isMobile: boolean): AirflowRig {
  const group = new THREE.Group();
  group.name = 'AIRFLOW_SMOKE';

  const defs: StreamlineDef[] = [];

  // Over-body flow paths: centre lanes that ride up over the bonnet and roof
  // (concentrated near centreline & cabin), plus a low row over the nose.
  const zCols = isMobile ? [-0.62, -0.22, 0.22, 0.62] : [-0.8, -0.45, -0.12, 0.12, 0.45, 0.8];
  const yRows = isMobile ? [0.32, 0.62, 0.95, 1.3] : [0.3, 0.55, 0.85, 1.15, 1.45];

  let idx = 0;
  for (const zBase of zCols) {
    for (const yBase of yRows) {
      defs.push({
        zBase,
        yBase,
        underbody: false,
        phase: idx * 0.71,
        vortexSign: zBase >= 0 ? 1 : -1,
      });
      idx++;
    }
  }

  // Side-body flow paths: lanes just outside the car's half-width (~0.95)
  // that wrap around the fenders and doors, so the airflow reads along the
  // flanks instead of only over the roof. They never ride over the roof;
  // they bulge out around the widest part of the body and ease back in
  // behind the car (see the side branch in the trajectory loop).
  const sideZ = isMobile ? [-1.05, 1.05] : [-1.18, -1.0, 1.0, 1.18];
  const sideY = isMobile ? [0.35, 0.7, 1.05] : [0.3, 0.6, 0.9, 1.15];
  for (const zBase of sideZ) {
    for (const yBase of sideY) {
      defs.push({
        zBase,
        yBase,
        underbody: false,
        phase: idx * 0.71,
        vortexSign: zBase >= 0 ? 1 : -1,
      });
      idx++;
    }
  }

  // Underbody flow paths that squeeze beneath splitter and exit up through diffuser
  const underZ = isMobile ? [-0.42, 0.0, 0.42] : [-0.5, -0.17, 0.17, 0.5];
  for (const zBase of underZ) {
    defs.push({
      zBase,
      yBase: 0.14,
      underbody: true,
      phase: idx * 0.93,
      vortexSign: zBase >= 0 ? -1 : 1,
    });
    idx++;
  }

  const samplesPerLine = isMobile ? 64 : 84;
  const xStart = -8.6;
  const xEnd = 9.4;
  const totalLen = xEnd - xStart;

  // Per-streamline trajectory samples, recomputed every frame. Puffs
  // interpolate from these instead of the lines that used to draw them.
  interface Traj {
    pos: Float32Array;
    col: Float32Array;
    speed: Float32Array;
    wake: Float32Array;
  }
  const trajs: Traj[] = defs.map(() => ({
    pos: new Float32Array(samplesPerLine * 3),
    col: new Float32Array(samplesPerLine * 3),
    speed: new Float32Array(samplesPerLine),
    wake: new Float32Array(samplesPerLine),
  }));

  // ---- Smoke puffs -------------------------------------------------------
  // 46 puffs per path on desktop (50 paths = 2,300 puffs), 24 on mobile
  // (25 paths = 600 puffs). Spacing along the 18 m tunnel is ~0.39 m;
  // laminar puffs are ~0.5 m wide so neighbouring puffs overlap and merge
  // into continuous streams instead of a bead chain. Puffs bunch where the
  // flow is slow (wake) and stretch where it is fast (roof), which is
  // exactly how real smoke behaves.
  const puffsPerLine = isMobile ? 24 : 46;
  const totalPuffs = defs.length * puffsPerLine;
  const puffT = new Float32Array(totalPuffs);
  const puffSeed = new Float32Array(totalPuffs);
  for (let i = 0; i < totalPuffs; i++) {
    const line = Math.floor(i / puffsPerLine);
    const k = i % puffsPerLine;
    puffT[i] = (((k / puffsPerLine) + (line * 0.373) % 1 + ((i * 0.037) % 0.05)) % 1 + 1) % 1;
    puffSeed[i] = 0.85 + ((i * 0.7919) % 0.3);
  }

  const puffPos = new Float32Array(totalPuffs * 3);
  const puffCol = new Float32Array(totalPuffs * 3);
  const puffSize = new Float32Array(totalPuffs);
  const puffAlpha = new Float32Array(totalPuffs);

  const pGeo = new THREE.BufferGeometry();
  const pPosAttr = new THREE.BufferAttribute(puffPos, 3);
  const pColAttr = new THREE.BufferAttribute(puffCol, 3);
  const pSizeAttr = new THREE.BufferAttribute(puffSize, 1);
  const pAlphaAttr = new THREE.BufferAttribute(puffAlpha, 1);
  pPosAttr.setUsage(THREE.DynamicDrawUsage);
  pColAttr.setUsage(THREE.DynamicDrawUsage);
  pSizeAttr.setUsage(THREE.DynamicDrawUsage);
  pAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  pGeo.setAttribute('position', pPosAttr);
  pGeo.setAttribute('aColor', pColAttr);
  pGeo.setAttribute('aSize', pSizeAttr);
  pGeo.setAttribute('aAlpha', pAlphaAttr);

  // Soft smoke texture: a very gentle gaussian-like falloff. A hard-edged
  // disc reads as a dot; this one has no visible edge at all, so overlapping
  // puffs merge into a continuous wisp.
  const smokeCanvas = document.createElement('canvas');
  smokeCanvas.width = 128;
  smokeCanvas.height = 128;
  const sCtx = smokeCanvas.getContext('2d');
  if (sCtx) {
    const grad = sCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,0.55)');
    grad.addColorStop(0.4, 'rgba(255,255,255,0.26)');
    grad.addColorStop(0.7, 'rgba(255,255,255,0.07)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, 128, 128);
  }
  const smokeTex = new THREE.CanvasTexture(smokeCanvas);

  // Custom shader: per-puff world size with perspective attenuation and
  // per-puff alpha. Normal blending, depth-tested (smoke behind the car is
  // occluded by it) but not depth-writing (puffs never hide each other).
  const smokeUniforms = {
    uMap: { value: smokeTex },
    uScale: { value: 1400 },
    uOpacity: { value: 1 },
  };
  const smokeMat = new THREE.ShaderMaterial({
    uniforms: smokeUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      varying vec3 vColor;
      varying float vAlpha;
      uniform float uScale;
      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float px = aSize * uScale / max(0.1, -mv.z);
        gl_PointSize = min(px, 512.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      uniform sampler2D uMap;
      uniform float uOpacity;
      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float a = tex.a * vAlpha * uOpacity;
        if (a < 0.003) discard;
        gl_FragColor = vec4(vColor, a);
      }
    `,
  });
  const points = new THREE.Points(pGeo, smokeMat);
  points.frustumCulled = false;
  group.add(points);

  const tmpColor = new THREE.Color();

  function sampleCarEnvelope(
    x: number,
    z: number,
    carMode: CarDisplayMode,
    designParams: DesignParams,
  ): { yTop: number; yBottom: number; inWidth: boolean } {
    if (carMode === 'hero') {
      return evaluateHeroProfile(x, z);
    }
    const halfLen = 2.24 + (designParams.carLength / 1000) * 0.5;
    const u = (x + halfLen) / (halfLen * 2);
    if (u < 0 || u > 1) return { yTop: 0, yBottom: 0, inWidth: false };
    const p = evaluateProceduralProfile(u, designParams);
    const absZ = Math.abs(z);
    const inWidth = absZ <= p.halfWidth;
    let yTop = p.yTop;
    const lat = absZ / Math.max(0.01, p.halfWidth);
    if (lat > 0.68 && u > 0.25 && u < 0.92) {
      yTop = THREE.MathUtils.lerp(yTop, 0.78, Math.min(1, (lat - 0.68) / 0.32) * 0.72);
    }
    return { yTop, yBottom: p.yBottom, inWidth };
  }

  // Linear interpolation of a per-sample scalar array at parameter t in [0, 1].
  function sampleScalar(arr: Float32Array, t: number): number {
    const f = THREE.MathUtils.clamp(t, 0, 1) * (samplesPerLine - 1);
    const i0 = Math.floor(f);
    const i1 = Math.min(samplesPerLine - 1, i0 + 1);
    const frac = f - i0;
    return arr[i0] + (arr[i1] - arr[i0]) * frac;
  }

  let flowPhase = 0;

  const update = ({
    dt,
    windSpeedKmh,
    cd,
    pressureMode,
    carMode,
    designParams,
  }: AirflowUpdateParams) => {
    // Calm, smooth advection speed scaling cleanly with wind speed (40..160 km/h).
    // At 110 km/h a puff crosses the tunnel in ~4 s; at 40 it drifts lazily,
    // at 160 it streaks. Puffs additionally speed up/slow down with the local
    // flow (roof acceleration, wake slowdown) via the per-sample speed ratio.
    const speedFactor = 0.24 + ((windSpeedKmh - 40) / 120) * 0.68;
    flowPhase += dt * speedFactor;
    const advect = 0.42 * speedFactor;

    // Pixel scale for world-size point sprites at the 34 deg camera FOV.
    smokeUniforms.uScale.value =
      window.innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(17)));

    // Normalize Cd intensity: higher Cd -> earlier separation, wider/wilder wake.
    const cdNorm = THREE.MathUtils.clamp((cd - 0.18) / 0.16, 0.05, 1.35);
    const wakeAmp = 0.06 + cdNorm * 0.34;
    const wakeSpread = 0.12 + cdNorm * 0.55;
    const separationX = THREE.MathUtils.lerp(1.55, 0.58, THREE.MathUtils.clamp(cdNorm, 0, 1));
    const swirlFreq = 1.45 + cdNorm * 0.9;

    for (let s = 0; s < defs.length; s++) {
      const def = defs[s];
      const traj = trajs[s];
      const posArr = traj.pos;
      const colArr = traj.col;
      const speedArr = traj.speed;
      const wakeArr = traj.wake;

      // 1. Recompute this path's trajectory samples.
      for (let i = 0; i < samplesPerLine; i++) {
        const u = i / (samplesPerLine - 1);
        const x = xStart + u * totalLen;

        let y = def.yBase;
        let z = def.zBase;
        let speedRatio = 1.0; // 1 = freestream, <1 = stagnation/wake, >1 = roof acceleration
        let isWake = 0;
        let isStag = 0;

        const env = sampleCarEnvelope(x, z, carMode, designParams);

        if (def.underbody) {
          // Squeeze smoothly beneath the front splitter and exit upward out the diffuser
          if (x > -2.6 && x < 2.25) {
            const underClearance = env.inWidth ? Math.max(0.06, env.yBottom - 0.05) : 0.11;
            const blend = THREE.MathUtils.smoothstep(x, -2.6, -2.0);
            y = THREE.MathUtils.lerp(def.yBase, underClearance, blend);
            if (x > 1.35) {
              // Upwash exiting the rear diffuser
              const diffT = THREE.MathUtils.smoothstep(x, 1.35, 2.35);
              const diffBoost =
                carMode === 'procedural'
                  ? 0.24 + (designParams.diffuserAngle / 15) * 0.18
                  : 0.34;
              y += diffT * diffBoost;
            }
            speedRatio = 1.18;
          } else if (x >= 2.25) {
            const dx = x - 2.25;
            const decay = Math.exp(-dx * 0.16);
            const diffExitY =
              carMode === 'procedural'
                ? 0.34 + (designParams.diffuserAngle / 15) * 0.18
                : 0.44;
            const swirl =
              Math.sin(dx * swirlFreq - flowPhase * 8.2 + def.phase) * wakeAmp * 0.72 * decay;
            const latSwirl =
              Math.cos(dx * swirlFreq * 0.85 - flowPhase * 7.6 + def.phase) *
              wakeSpread *
              0.42 *
              decay;
            y = Math.max(0.08, diffExitY + swirl + dx * 0.04 * cdNorm);
            z = def.zBase + latSwirl * def.vortexSign;
            isWake = THREE.MathUtils.clamp(decay * 1.15, 0, 1);
            speedRatio = 0.55;
          }
        } else {
          // Over-body and around-body flow paths
          // 1. Nose stagnation pressure deflection just ahead of x = -2.25
          if (x > -3.4 && x < -1.8) {
            const distNose = Math.abs(x + 2.26);
            const nearCenter = Math.max(0, 1 - Math.abs(def.zBase) / 0.95);
            const nearLow = Math.max(0, 1 - Math.abs(def.yBase - 0.52) / 0.55);
            isStag = Math.exp(-distNose * distNose * 3.8) * nearCenter * nearLow;
          }

          if (Math.abs(def.zBase) >= 0.95) {
            // Side-body flow: lanes just outside the body that wrap around
            // the fenders and doors. They never ride over the roof; instead
            // they bulge outward around the widest part of the body and ease
            // back in behind the car, churning into the wake.
            if (x > -2.6 && x < 2.3) {
              const bump = Math.sin(
                THREE.MathUtils.clamp((x + 2.6) / 4.9, 0, 1) * Math.PI,
              );
              // Wider bulge for low paths (around splitter/fenders), less up high.
              const bulge = bump * (0.22 - Math.min(0.12, def.yBase * 0.08));
              z += Math.sign(def.zBase || 0.001) * bulge;
              // Low side paths dip slightly around the splitter.
              if (def.yBase < 0.55) y -= bump * 0.05;
            }
            // Behind the car, churn into the wake like the centre lanes.
            if (x > separationX && def.yBase < 1.42) {
              const dx = x - separationX;
              const wakeGrow = THREE.MathUtils.smoothstep(dx, 0, 1.35);
              const wakeDecay = Math.exp(-Math.max(0, dx - 1.5) * 0.14);
              const intensity = wakeGrow * wakeDecay;
              const theta = dx * swirlFreq - flowPhase * 7.4 + def.phase;
              const vortexY = Math.sin(theta) * wakeAmp * intensity * 0.8;
              const vortexZ =
                Math.cos(theta) * wakeSpread * intensity * def.vortexSign * 0.8;
              y = Math.max(0.1, y + vortexY);
              z += vortexZ;
              isWake = THREE.MathUtils.clamp(intensity * 1.1, 0, 1);
              speedRatio = THREE.MathUtils.lerp(speedRatio, 0.5, isWake);
            }
          } else {
            // 2. Smooth body attachment over bonnet & roof
            if (x > -2.75 && x < 2.28 && Math.abs(def.zBase) < 1.15) {
              const influenceZ = Math.max(0, 1 - Math.abs(def.zBase) / 1.15);
              const aheadRamp = THREE.MathUtils.smoothstep(x, -2.75, -2.05);
              const clearance = 0.065 + Math.max(0, def.yBase - 0.45) * 0.48;
              const targetY = env.inWidth ? env.yTop + clearance : def.yBase + 0.12 * influenceZ;
              const liftAmount = aheadRamp * influenceZ;
              y = Math.max(def.yBase, THREE.MathUtils.lerp(def.yBase, targetY, liftAmount));

              // Gentle lateral displacement around nose & fenders
              const latPush =
                Math.sin(THREE.MathUtils.clamp((x + 2.5) / 4.8, 0, 1) * Math.PI) *
                0.11 *
                Math.sign(def.zBase || 0.001) *
                Math.max(0, 1 - def.yBase / 1.4);
              z += latPush;

              // Fast air acceleration over roof crown
              if (x > -0.6 && x < 1.25 && y > 1.0 && y < 1.85) {
                speedRatio = 1.38;
              }
            }

            // 3. Separation at rear glass -> swirling turbulent wake scaled by Cd
            if (x > separationX && Math.abs(def.zBase) < 1.05 && def.yBase < 1.42) {
              const dx = x - separationX;
              const wakeGrow = THREE.MathUtils.smoothstep(dx, 0, 1.35);
              const wakeDecay = Math.exp(-Math.max(0, dx - 1.5) * 0.14);
              const intensity = wakeGrow * wakeDecay * (1 - Math.abs(def.zBase) / 1.25);

              // Counter-rotating trailing vortex pair + shedding oscillation
              const theta = dx * swirlFreq - flowPhase * 7.4 + def.phase;
              const vortexY = Math.sin(theta) * wakeAmp * intensity;
              const vortexZ = Math.cos(theta) * wakeSpread * intensity * def.vortexSign;

              // Wake vertical expansion increases with higher Cd
              const downwashY = THREE.MathUtils.lerp(
                y,
                Math.max(0.28, def.yBase + 0.15 + cdNorm * 0.34),
                THREE.MathUtils.smoothstep(dx, 0, 2.2) * 0.72,
              );

              y = Math.max(0.1, downwashY + vortexY);
              z += vortexZ;
              isWake = THREE.MathUtils.clamp(intensity * 1.25, 0, 1);
              speedRatio = THREE.MathUtils.lerp(speedRatio, 0.45, isWake);
            }
          }
        }

        const idx3 = i * 3;
        posArr[idx3] = x;
        posArr[idx3 + 1] = y;
        posArr[idx3 + 2] = z;
        speedArr[i] = speedRatio;
        wakeArr[i] = isWake;

        // Base colour: pure white in smoke mode; physical pressure mapping
        // in pressure mode (fast roof air green, slow wake amber, nose
        // stagnation blue). Fade is carried by per-puff alpha, not by
        // darkening the colour, so pressure tints stay true.
        if (!pressureMode) {
          tmpColor.copy(WHITE_COLOR);
        } else {
          tmpColor.copy(NEUTRAL_GREY);
          if (speedRatio > 1.08) {
            const t = THREE.MathUtils.clamp((speedRatio - 1.08) / 0.32, 0, 1);
            tmpColor.lerp(FAST_GREEN, t);
          }
          if (isWake > 0.05) {
            tmpColor.lerp(WAKE_AMBER, THREE.MathUtils.clamp(isWake * 0.95, 0, 1));
          }
          if (isStag > 0.08) {
            tmpColor.lerp(STAG_BLUE, THREE.MathUtils.clamp(isStag * 1.25, 0, 1));
          }
        }
        colArr[idx3] = tmpColor.r;
        colArr[idx3 + 1] = tmpColor.g;
        colArr[idx3 + 2] = tmpColor.b;
      }

      // 2. Advect this path's puffs along the freshly computed trajectory.
      const pBase = s * puffsPerLine;
      for (let k = 0; k < puffsPerLine; k++) {
        const pIdx = pBase + k;
        let t = puffT[pIdx];

        // Advance by the local flow speed: puffs streak over the roof
        // (speedRatio 1.38) and linger in the wake (0.45), so smoke bunches
        // into a churning cloud behind the car instead of marching evenly.
        const localSpeed = Math.max(0.25, sampleScalar(speedArr, t));
        t += dt * advect * localSpeed;
        if (t >= 1) t -= 1;
        puffT[pIdx] = t;

        // Interpolate position, colour and wake factor at the puff's age.
        const f = THREE.MathUtils.clamp(t, 0, 1) * (samplesPerLine - 1);
        const i0 = Math.floor(f);
        const i1 = Math.min(samplesPerLine - 1, i0 + 1);
        const frac = f - i0;
        const a0 = i0 * 3;
        const a1 = i1 * 3;
        const p3 = pIdx * 3;

        puffPos[p3] = posArr[a0] + (posArr[a1] - posArr[a0]) * frac;
        puffPos[p3 + 1] = posArr[a0 + 1] + (posArr[a1 + 1] - posArr[a0 + 1]) * frac;
        puffPos[p3 + 2] = posArr[a0 + 2] + (posArr[a1 + 2] - posArr[a0 + 2]) * frac;

        puffCol[p3] = colArr[a0] + (colArr[a1] - colArr[a0]) * frac;
        puffCol[p3 + 1] = colArr[a0 + 1] + (colArr[a1 + 1] - colArr[a0 + 1]) * frac;
        puffCol[p3 + 2] = colArr[a0 + 2] + (colArr[a1 + 2] - colArr[a0 + 2]) * frac;

        const wake = wakeArr[i0] + (wakeArr[i1] - wakeArr[i0]) * frac;

        // Size: born small at the intake, growing as it travels; laminar
        // puffs over the body stay tight, wake puffs billow. The billow is
        // capped: at 1.9x the wake merged into a solid white wall, so wake
        // puffs grow less and are made fainter as they grow (bigger but
        // softer reads as dissipating cloud, not fog).
        const grow = THREE.MathUtils.smoothstep(t, 0, 0.6);
        let size = (0.2 + 0.34 * grow) * puffSeed[pIdx];
        size *= 1 + wake * 1.2;
        // Side-body puffs run slightly smaller: the side lanes sit close
        // together (z 1.0 vs 1.18, y rows 0.3 apart) and would otherwise
        // stack into a white veil over the car's flank.
        if (Math.abs(def.zBase) >= 0.95) size *= 0.85;
        puffSize[pIdx] = size;

        // Alpha: fade in at the intake, hold through the body, dissolve
        // through the far wake so the smoke thins out instead of ending in
        // a hard edge. Kept low per puff so overlaps merge into a
        // continuous stream instead of blowing out white; wake puffs fade
        // extra because they bunch up (slow flow) and would otherwise
        // stack into a solid wall.
        let alpha = THREE.MathUtils.smoothstep(t, 0, 0.06);
        alpha *= 1 - THREE.MathUtils.smoothstep(t, 0.45, 0.85);
        const px = puffPos[p3];
        if (px > 2.5) alpha *= Math.exp(-(px - 2.5) * 0.4);
        alpha *= 1 - wake * 0.55;
        // Laminar boost: puffs still attached to the body (wake ~ 0) get a
        // higher peak alpha so the stream wrapping the car reads in a still
        // frame. Peak laminar alpha is 0.13 * 2.1 = 0.273 in smoke mode
        // (0.18 * 2.1 = 0.378 in pressure mode); wake puffs keep the old
        // peak, so the wake stays a soft haze and never rebuilds the white
        // fog wall. Laminar puffs are fast and spread ~0.39 m apart, so
        // they accumulate far less than the bunching wake puffs.
        const laminarBoost = 1 + (1 - wake) * 1.1;
        // Side-body puffs are a touch fainter for the same reason as the
        // smaller size above: keep the flank streams legible without
        // fogging the paint.
        const sideFade = Math.abs(def.zBase) >= 0.95 ? 0.8 : 1;
        puffAlpha[pIdx] = alpha * (pressureMode ? 0.18 : 0.13) * laminarBoost * sideFade;
      }
    }

    pPosAttr.needsUpdate = true;
    pColAttr.needsUpdate = true;
    pSizeAttr.needsUpdate = true;
    pAlphaAttr.needsUpdate = true;
  };

  const dispose = () => {
    pGeo.dispose();
    smokeMat.dispose();
    smokeTex.dispose();
  };

  return { group, update, dispose };
}
