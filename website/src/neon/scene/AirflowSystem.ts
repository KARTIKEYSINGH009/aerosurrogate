import * as THREE from 'three';
import { DesignParams } from '../data/constants';
import { evaluateProceduralProfile } from './CarModels';
import type { SurfaceProfilePoint } from '@/lib/ffd';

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
  designParams: DesignParams;
  /** Measured deformed coupe surface (48 bins, tunnel coords). When the car
   *  has not loaded yet this is empty and the analytical procedural
   *  profile is used as a fallback. */
  surfaceProfile?: SurfaceProfilePoint[];
  camera?: THREE.Camera;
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
 * Smoke streamflow as continuous ribbon streaks.
 *
 * History: the old system drew 28 hard THREE.Line filaments; they read as
 * white wires tangling into a knot in the wake, so they were removed. The
 * replacement rendered the same trajectories as a THREE.Points cloud of
 * soft puffs, but the user reports the smoke still reads as visible
 * individual particles, not a streamflow: in a still frame the eye picks
 * out the round puff boundaries and the flow direction is unreadable.
 *
 * This system keeps the exact same analytical trajectories (surface-hugging
 * paths over bonnet/roof that query the car's live height profile, side lanes
 * just outside the body that wrap around the fenders and doors, underbody
 * lines exiting through the diffuser, separation at the rear glass into a
 * Cd-scaled wake) but renders each path as one continuous camera-facing
 * ribbon strip. The ribbon is a soft-edged streak: its width runs across
 * the flow, its alpha falls off smoothly to the edges, and a mottled
 * texture scrolls downstream inside it so the motion reads even in a
 * still frame. Ribbons overlap into a continuous sheet over the roof,
 * widen and fade into a churning mass in the wake, and never show a
 * discrete dot anywhere. Normal blending (not additive) so white smoke
 * over the red paint stays white instead of blooming pink.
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

  // Per-streamline trajectory samples, recomputed every frame. The ribbons
  // are built from these instead of the lines that used to draw them.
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

  // ---- Ribbon streaks ----------------------------------------------------
  // One continuous camera-facing strip per flow path. Two vertices per
  // trajectory sample, width across the flow, so the strip always presents
  // its face to the camera at every scroll beat (hero 3/4, nose, roof,
  // side, wake). Topology is constant; only positions/colours/alphas are
  // rewritten each frame. 50 paths x 84 samples = 8,400 vertices desktop,
  // 25 x 64 = 3,200 on mobile.
  const U_REPEAT = 3; // streak texture repeats along the 18 m path
  const vertsPerPath = samplesPerLine * 2;
  const totalVerts = defs.length * vertsPerPath;
  const ribPos = new Float32Array(totalVerts * 3);
  const ribCol = new Float32Array(totalVerts * 3);
  const ribAlpha = new Float32Array(totalVerts);
  const ribUv = new Float32Array(totalVerts * 2);
  for (let s = 0; s < defs.length; s++) {
    for (let i = 0; i < samplesPerLine; i++) {
      const u = (i / (samplesPerLine - 1)) * U_REPEAT;
      const o = (s * vertsPerPath + i * 2) * 2;
      ribUv[o] = u;
      ribUv[o + 1] = 0;
      ribUv[o + 2] = u;
      ribUv[o + 3] = 1;
    }
  }
  const ribIndex = new Uint32Array(defs.length * (samplesPerLine - 1) * 6);
  {
    let k = 0;
    for (let s = 0; s < defs.length; s++) {
      const base = s * vertsPerPath;
      for (let i = 0; i < samplesPerLine - 1; i++) {
        const a = base + i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        ribIndex[k++] = a;
        ribIndex[k++] = b;
        ribIndex[k++] = c;
        ribIndex[k++] = b;
        ribIndex[k++] = d;
        ribIndex[k++] = c;
      }
    }
  }

  const rGeo = new THREE.BufferGeometry();
  const rPosAttr = new THREE.BufferAttribute(ribPos, 3);
  const rColAttr = new THREE.BufferAttribute(ribCol, 3);
  const rAlphaAttr = new THREE.BufferAttribute(ribAlpha, 1);
  const rUvAttr = new THREE.BufferAttribute(ribUv, 2);
  rPosAttr.setUsage(THREE.DynamicDrawUsage);
  rColAttr.setUsage(THREE.DynamicDrawUsage);
  rAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  rGeo.setAttribute('position', rPosAttr);
  rGeo.setAttribute('aColor', rColAttr);
  rGeo.setAttribute('aAlpha', rAlphaAttr);
  rGeo.setAttribute('aUv', rUvAttr);
  rGeo.setIndex(new THREE.BufferAttribute(ribIndex, 1));

  // Streak texture: soft falloff across the ribbon (no hard edge, so
  // overlapping ribbons merge into a continuous sheet) with elongated
  // mottling along the flow, so the streak has internal texture that
  // scrolls downstream and the motion reads in a still frame.
  const streakCanvas = document.createElement('canvas');
  streakCanvas.width = 256;
  streakCanvas.height = 64;
  const tCtx = streakCanvas.getContext('2d');
  if (tCtx) {
    const img = tCtx.createImageData(256, 64);
    for (let y = 0; y < 64; y++) {
      const v = y / 63;
      const fall = Math.pow(Math.sin(Math.PI * v), 1.6);
      for (let x = 0; x < 256; x++) {
        const u = x / 255;
        const mottle =
          0.72 +
          0.16 * Math.sin(u * Math.PI * 2 * 3 + 0.7) +
          0.12 * Math.sin(u * Math.PI * 2 * 7 + 2.1);
        const a = Math.max(0, Math.min(1, fall * mottle));
        const o = (y * 256 + x) * 4;
        img.data[o] = 255;
        img.data[o + 1] = 255;
        img.data[o + 2] = 255;
        img.data[o + 3] = Math.round(a * 255);
      }
    }
    tCtx.putImageData(img, 0, 0);
  }
  const streakTex = new THREE.CanvasTexture(streakCanvas);
  streakTex.wrapS = THREE.RepeatWrapping;
  streakTex.wrapT = THREE.ClampToEdgeWrapping;

  // Custom shader: per-vertex colour/alpha, streak texture scrolled
  // downstream by uScroll. Normal blending, depth-tested (smoke behind the
  // car is occluded by it) but not depth-writing (ribbons never hide each
  // other). DoubleSide so a strip stays visible when the camera crosses
  // to the other side of the flow.
  const ribbonUniforms = {
    uMap: { value: streakTex },
    uScroll: { value: 0 },
    uOpacity: { value: 1 },
  };
  const ribbonMat = new THREE.ShaderMaterial({
    uniforms: ribbonUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aAlpha;
      attribute vec2 aUv;
      varying vec3 vColor;
      varying float vAlpha;
      varying vec2 vUv;
      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        vUv = aUv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      varying vec2 vUv;
      uniform sampler2D uMap;
      uniform float uScroll;
      uniform float uOpacity;
      void main() {
        vec4 tex = texture2D(uMap, vec2(vUv.x - uScroll, vUv.y));
        float a = tex.a * vAlpha * uOpacity;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vColor, a);
      }
    `,
  });
  const ribbons = new THREE.Mesh(rGeo, ribbonMat);
  ribbons.frustumCulled = false;
  group.add(ribbons);

  const tmpColor = new THREE.Color();
  const tmpTangent = new THREE.Vector3();
  const tmpView = new THREE.Vector3();
  const tmpWidth = new THREE.Vector3();
  const prevWidth = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const DEFAULT_VIEW = new THREE.Vector3(0.45, 0.25, 1).normalize();

  /**
   * Car envelope for smoke attachment. Prefers the coupe's measured deformed
   * surface (48 bins, tunnel coords, from the FFD rig): the smoke rides the
   * real morphed body with the airflow's own clearance, so it can never
   * clip inside the car (the calibrator v2 laneHeightMaps fix, applied to
   * the ribbon system). Before the GLB loads, the analytical procedural
   * profile is the fallback.
   */
  function sampleCarEnvelope(
    x: number,
    z: number,
    designParams: DesignParams,
    surfaceProfile?: SurfaceProfilePoint[],
  ): { yTop: number; yBottom: number; inWidth: boolean } {
    if (surfaceProfile && surfaceProfile.length > 1) {
      const first = surfaceProfile[0];
      const last = surfaceProfile[surfaceProfile.length - 1];
      if (x < first.x || x > last.x) return { yTop: 0, yBottom: 0, inWidth: false };
      // Linear interpolation between bins.
      let lo = 0;
      let hi = surfaceProfile.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (surfaceProfile[mid].x <= x) lo = mid;
        else hi = mid;
      }
      const a = surfaceProfile[lo];
      const b = surfaceProfile[hi];
      const t = b.x === a.x ? 0 : (x - a.x) / (b.x - a.x);
      const yTop = THREE.MathUtils.lerp(a.yTop, b.yTop, t);
      const yBottom = THREE.MathUtils.lerp(a.yBottom, b.yBottom, t);
      const halfWidth = THREE.MathUtils.lerp(a.halfWidth, b.halfWidth, t);
      const absZ = Math.abs(z);
      const inWidth = absZ <= halfWidth;
      // Cabin tumblehome: narrower roof above the beltline (same as the
      // analytical branch below).
      let top = yTop;
      const lat = absZ / Math.max(0.01, halfWidth);
      if (lat > 0.68 && x > -0.9 && x < 1.9) {
        top = THREE.MathUtils.lerp(top, 0.78, Math.min(1, (lat - 0.68) / 0.32) * 0.72);
      }
      return { yTop: top, yBottom, inWidth };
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

  let flowPhase = 0;

  const update = ({
    dt,
    windSpeedKmh,
    cd,
    pressureMode,
    designParams,
    surfaceProfile,
    camera,
  }: AirflowUpdateParams) => {
    // Calm, smooth advection speed scaling cleanly with wind speed (40..160 km/h).
    // At 110 km/h the flow crosses the tunnel in ~4 s; at 40 it drifts lazily,
    // at 160 it streaks. The streak texture scrolls at the same rate, and the
    // wake swirl below runs off flowPhase, so smoke speeds up over the roof
    // (speedRatio 1.38) and lingers in the wake (0.45).
    const speedFactor = 0.24 + ((windSpeedKmh - 40) / 120) * 0.68;
    flowPhase += dt * speedFactor;
    ribbonUniforms.uScroll.value =
      (ribbonUniforms.uScroll.value + dt * speedFactor * 0.45) % 1;

    // Normalize Cd intensity: higher Cd -> earlier separation, wider/wilder wake.
    const cdNorm = THREE.MathUtils.clamp((cd - 0.18) / 0.16, 0.05, 1.35);
    const wakeAmp = 0.06 + cdNorm * 0.34;
    const wakeSpread = 0.12 + cdNorm * 0.55;
    const separationX = THREE.MathUtils.lerp(1.55, 0.58, THREE.MathUtils.clamp(cdNorm, 0, 1));
    const swirlFreq = 1.45 + cdNorm * 0.9;

    const camPos = camera ? camera.position : null;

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

        const env = sampleCarEnvelope(x, z, designParams, surfaceProfile);

        if (def.underbody) {
          // Squeeze smoothly beneath the front splitter and exit upward out the diffuser
          if (x > -2.6 && x < 2.25) {
            const underClearance = env.inWidth ? Math.max(0.06, env.yBottom - 0.05) : 0.11;
            const blend = THREE.MathUtils.smoothstep(x, -2.6, -2.0);
            y = THREE.MathUtils.lerp(def.yBase, underClearance, blend);
            if (x > 1.35) {
              // Upwash exiting the rear diffuser (boost follows the live
              // diffuser-angle slider, as the procedural branch did).
              const diffT = THREE.MathUtils.smoothstep(x, 1.35, 2.35);
              const diffBoost = 0.24 + (designParams.diffuserAngle / 15) * 0.18;
              y += diffT * diffBoost;
            }
            speedRatio = 1.18;
          } else if (x >= 2.25) {
            const dx = x - 2.25;
            const decay = Math.exp(-dx * 0.16);
            const diffExitY = 0.34 + (designParams.diffuserAngle / 15) * 0.18;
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
        // stagnation blue). Fade is carried by per-vertex alpha, not by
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

      // 2. Build this path's ribbon strip from the freshly computed
      // trajectory. Each sample becomes two vertices, offset across the
      // flow by the billboard width vector (tangent x view direction), so
      // the strip always faces the camera. Width grows downstream and
      // billows in the wake; alpha fades in at the intake, holds over the
      // body, and dissolves through the far wake.
      //
      // Two things keep the strip from twisting into spiky triangles in
      // the wake, where the trajectory swirls: the tangent is taken over a
      // wide stencil (i±2) so it does not jitter sample to sample, and the
      // width vector is smoothed along the path (flip-guarded, then blended
      // with the previous sample's width) so it can never snap around.
      const isSideLane = Math.abs(def.zBase) >= 0.95;
      const baseHalfWidth = def.underbody ? 0.08 : isSideLane ? 0.085 : 0.1;
      let havePrevWidth = false;
      for (let i = 0; i < samplesPerLine; i++) {
        const a0 = i * 3;
        const iPrev = Math.max(0, i - 2) * 3;
        const iNext = Math.min(samplesPerLine - 1, i + 2) * 3;
        tmpTangent
          .set(
            posArr[iNext] - posArr[iPrev],
            posArr[iNext + 1] - posArr[iPrev + 1],
            posArr[iNext + 2] - posArr[iPrev + 2],
          )
          .normalize();
        if (camPos) {
          tmpView.set(
            camPos.x - posArr[a0],
            camPos.y - posArr[a0 + 1],
            camPos.z - posArr[a0 + 2],
          ).normalize();
        } else {
          tmpView.copy(DEFAULT_VIEW);
        }
        tmpWidth.crossVectors(tmpTangent, tmpView);
        if (tmpWidth.lengthSq() < 1e-6) tmpWidth.crossVectors(tmpTangent, UP);
        if (tmpWidth.lengthSq() < 1e-6) tmpWidth.set(0, 0, 1);
        tmpWidth.normalize();
        if (havePrevWidth) {
          if (tmpWidth.dot(prevWidth) < 0) tmpWidth.negate();
          tmpWidth.lerp(prevWidth, 0.45).normalize();
        }
        prevWidth.copy(tmpWidth);
        havePrevWidth = true;

        const u = i / (samplesPerLine - 1);
        const wake = wakeArr[i];
        let halfW = baseHalfWidth * (1 + u * 0.45) * (1 + wake * 1.5);
        halfW = Math.min(halfW, 0.55);

        let alpha = THREE.MathUtils.smoothstep(u, 0, 0.05);
        alpha *= 1 - THREE.MathUtils.smoothstep(u, 0.72, 0.95);
        const px = posArr[a0];
        if (px > 2.5) alpha *= Math.exp(-(px - 2.5) * 0.4);
        alpha *= 1 - wake * 0.55;
        // Laminar boost: streams still attached to the body (wake ~ 0) get
        // a higher peak alpha so the flow wrapping the car reads in a still
        // frame. Peak laminar alpha is 0.13 in smoke mode (0.20 in pressure
        // mode); wake streams keep a lower peak so the wake stays a soft
        // churning mass and never rebuilds a white fog wall. Side lanes are
        // a touch fainter so the flank streams stay legible without fogging
        // the paint.
        alpha *= 1 + (1 - wake) * 0.6;
        if (isSideLane) alpha *= 0.8;
        alpha *= pressureMode ? 0.2 : 0.13;

        const vBase = (s * vertsPerPath + i * 2) * 3;
        const cBase = vBase;
        const alBase = s * vertsPerPath + i * 2;
        const wx = tmpWidth.x * halfW;
        const wy = tmpWidth.y * halfW;
        const wz = tmpWidth.z * halfW;
        ribPos[vBase] = posArr[a0] - wx;
        ribPos[vBase + 1] = posArr[a0 + 1] - wy;
        ribPos[vBase + 2] = posArr[a0 + 2] - wz;
        ribPos[vBase + 3] = posArr[a0] + wx;
        ribPos[vBase + 4] = posArr[a0 + 1] + wy;
        ribPos[vBase + 5] = posArr[a0 + 2] + wz;
        ribCol[cBase] = colArr[a0];
        ribCol[cBase + 1] = colArr[a0 + 1];
        ribCol[cBase + 2] = colArr[a0 + 2];
        ribCol[cBase + 3] = colArr[a0];
        ribCol[cBase + 4] = colArr[a0 + 1];
        ribCol[cBase + 5] = colArr[a0 + 2];
        ribAlpha[alBase] = alpha;
        ribAlpha[alBase + 1] = alpha;
      }
    }

    rPosAttr.needsUpdate = true;
    rColAttr.needsUpdate = true;
    rAlphaAttr.needsUpdate = true;
  };

  const dispose = () => {
    rGeo.dispose();
    ribbonMat.dispose();
    streakTex.dispose();
  };

  return { group, update, dispose };
}
