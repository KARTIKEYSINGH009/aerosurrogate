/**
 * Free-Form Deformation (FFD) car rig — the de-logoed sports coupe
 * (a 2016 Mustang GT with all badges and lettering removed) as the one
 * car everywhere, replacing the Ferrari 458 Italia.
 *
 * Ported from the calibrator v2
 * (~/workspace/user/files/aerosurrogate_2016_ford_mustang_gt_3d_calibrator.html):
 * it snapshots a real GLB mesh's vertices in car space, then deforms them
 * live per frame while explicitly SKIPPING wheel meshes, so the wheels stay
 * perfectly round. Two v2 fixes are carried over:
 *   1. isSteeringNode() (steer / volant / cockpit) strictly excludes the
 *      steering wheel from road-wheel detection — only the 4 exterior road
 *      wheels are treated as wheels.
 *   2. The deformed upper-surface height is recorded per length bin
 *      (48 bins, the calibrator's laneHeightMaps idea generalized to one
 *      centreline profile) so the smoke envelope rides above the real
 *      deformed surface instead of clipping inside the car; the active span
 *      accounts for tail stretch.
 *
 * Adapted to three@0.169.0 (module imports, no CDN) and to the site's 6
 * Design Lab sliders (the other 17 of the 23 DrivAerNet++ parameters stay
 * pinned to sample design F_S_WWC_WM_520, exactly like the ONNX model).
 * The calibrator's hand-written telemetry formula is NOT ported: every
 * number on the site still comes from the real ONNX joint MLP.
 *
 * The Mustang GLB is pre-rotated in the file so the nose faces -Z and
 * scaled to ~4.78 m, matching this rig's car-space convention (the source
 * model was ~6.49 m with the nose at +Z; see
 * ~/workspace/mustang/delogo_mustang.py). Unlike the 458 Spider, the
 * coupe has a real roof, so the roofHeight slider raises/lowers the roof
 * itself rather than just the windscreen header and rear humps.
 *
 * Car space (calibrator convention): front faces -Z, rear +Z, width along
 * X, height along Y, ground at Y = 0. The rig root carries rotation.y =
 * +PI/2, which maps car -Z (front) to tunnel -X (nose), matching the
 * tunnel's frame. The FFD math runs in car space; the snapshot stores
 * vertices in the root's local frame, so the rotation is transparent to it.
 */
import * as THREE from 'three';
import {
  DEFAULT_DESIGN_PARAMS,
  DESIGN_SLIDERS,
  type DesignParams,
  type DesignParamKey,
} from '../neon/data/constants';

/** One station of the measured deformed-surface profile, tunnel coords. */
export interface SurfaceProfilePoint {
  /** Tunnel x (metres, nose -2.26 .. tail +2.26); equals car-space z. */
  x: number;
  /** Highest deformed body point at this station (metres). */
  yTop: number;
  /** Lowest deformed body point at this station (metres). */
  yBottom: number;
  /** Widest deformed body half-width at this station (metres). */
  halfWidth: number;
}

export interface FfdCarRig {
  /** Group added to the scene. rotation.y = +PI/2 (car -Z -> tunnel -X). */
  root: THREE.Group;
  /** The 4 exterior road-wheel nodes; spin on local X (car-space axle). */
  wheels: THREE.Group[];
  /** True once a GLB is mounted and the FFD snapshot exists. */
  loaded: boolean;
  /** Current deformed half-length (m), for the contact shadow. */
  halfLength: number;
  /** Measured deformed-surface profile (48 bins), tunnel coords. */
  surfaceProfile: SurfaceProfilePoint[];
  mountGltf: (scene: THREE.Object3D) => void;
  updateGeometry: (params: DesignParams) => void;
  dispose: () => void;
}

const HMAP_BINS = 48;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(0.0001, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** v2 fix: the steering wheel is never a road wheel. */
function isSteeringNode(nameLower: string): boolean {
  return (
    nameLower.indexOf('steer') !== -1 ||
    nameLower.indexOf('volant') !== -1 ||
    nameLower.indexOf('cockpit') !== -1
  );
}

function isWheelOrChild(obj: THREE.Object3D, root: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur && cur !== root) {
    const n = (cur.name || '').toLowerCase();
    if (isSteeringNode(n)) return false;
    if (
      n.indexOf('wheel') !== -1 ||
      n.indexOf('tire') !== -1 ||
      n.indexOf('tyre') !== -1 ||
      n.indexOf('rim') !== -1
    ) {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

/**
 * Normalised slider position around the sample default: -1 at the dataset
 * min, 0 at the sample value, +1 at the dataset max. At the defaults every
 * control is 0, so the car renders stock.
 */
function sliderT(key: DesignParamKey, value: number): number {
  const spec = DESIGN_SLIDERS.find((s) => s.key === key);
  const def = DEFAULT_DESIGN_PARAMS[key];
  if (!spec) return 0;
  const t =
    value >= def
      ? (value - def) / Math.max(1e-6, spec.max - def)
      : (value - def) / Math.max(1e-6, def - spec.min);
  return Math.max(-1, Math.min(1, t));
}

/**
 * The 6 sliders mapped to FFD controls. Scales are chosen so the full
 * slider range gives a clearly visible but believable deformation:
 *   rearWindowAngle -> rear-deck taper (calibrator -100..100, we use ±60)
 *   roofHeight      -> greenhouse crown (calibrator -15..20%, we use ±15;
 *                      the coupe has a real roof, so this raises/lowers
 *                      the roof itself)
 *   windscreenAngle -> windscreen slope band (new, ±1 normalised)
 *   carLength       -> rear-overhang stretch (calibrator -15..35%, we use ±20)
 *   diffuserAngle   -> rear diffuser ramp rise (new, ±1 normalised)
 *   rampAngle       -> underbody ramp (new, ±1 normalised, subtle: the
 *                      underbody is barely visible)
 * widebody and ride height have no site slider, so they stay 0.
 */
interface FfdControls {
  rearDeck: number;
  roof: number;
  windscreen: number;
  longtail: number;
  diffuser: number;
  ramp: number;
}

function designParamsToControls(params: DesignParams): FfdControls {
  return {
    rearDeck: sliderT('rearWindowAngle', params.rearWindowAngle) * 60,
    roof: sliderT('roofHeight', params.roofHeight) * 15,
    windscreen: sliderT('windscreenAngle', params.windscreenAngle),
    longtail: sliderT('carLength', params.carLength) * 20,
    diffuser: sliderT('diffuserAngle', params.diffuserAngle),
    ramp: sliderT('rampAngle', params.rampAngle),
  };
}

interface DeformableMesh {
  mesh: THREE.Mesh;
  origCarPos: Float32Array;
  fromCar: THREE.Matrix4;
  count: number;
}

export function createFfdCarRig(): FfdCarRig {
  const root = new THREE.Group();
  root.name = 'FFD_MUSTANG_ROOT';

  let deformableMeshes: DeformableMesh[] = [];
  let wheelNodes: THREE.Group[] = [];
  let baseBounds = { minX: -1.05, maxX: 1.05, minY: 0, maxY: 1.35, minZ: -2.39, maxZ: 2.39 };
  let loaded = false;
  let halfLength = 2.39;
  let surfaceProfile: SurfaceProfilePoint[] = [];
  let lastNormalRecompute = 0;
  let mountedScene: THREE.Object3D | null = null;

  const disposeObject = (obj: THREE.Object3D) => {
    obj.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => m?.dispose?.());
      }
    });
  };

  const mountGltf = (gltfScene: THREE.Object3D) => {
    // Dispose any previously mounted model cleanly.
    if (mountedScene) {
      root.remove(mountedScene);
      disposeObject(mountedScene);
      mountedScene = null;
    }
    deformableMeshes = [];
    wheelNodes = [];
    loaded = false;
    surfaceProfile = [];
    halfLength = 2.26;

    // Normalise in car space with the root at identity (world == car
    // space), exactly like the calibrator. The +PI/2 rotation is applied
    // only after normalisation, so the box/centre math stays in car space.
    root.rotation.y = 0;
    root.add(gltfScene);
    root.updateMatrixWorld(true);

    let box = new THREE.Box3().setFromObject(gltfScene);
    let size = new THREE.Vector3();
    let center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    // If the GLB has length along X instead of Z, rotate 90 deg so length
    // is always along Z (front -Z, rear +Z).
    if (size.x > size.z * 1.15) {
      gltfScene.rotation.y += Math.PI / 2;
      root.updateMatrixWorld(true);
      box = new THREE.Box3().setFromObject(gltfScene);
      box.getSize(size);
      box.getCenter(center);
    }

    // Normalise real-world scale if the model is in cm/mm or tiny units
    // (target ~4.55 m length). The coupe is already ~4.78 m, so this is a
    // no-op for it.
    const longest = Math.max(size.x, size.y, size.z);
    if (longest > 0.001 && (longest < 2.2 || longest > 8.5)) {
      const scaleFactor = 4.55 / longest;
      gltfScene.scale.multiplyScalar(scaleFactor);
      root.updateMatrixWorld(true);
      box = new THREE.Box3().setFromObject(gltfScene);
      box.getSize(size);
      box.getCenter(center);
    }

    // Centre X/Z at 0 and place the tires flush on floor Y = 0.
    gltfScene.position.x -= center.x;
    gltfScene.position.z -= center.z;
    gltfScene.position.y -= box.min.y;
    root.updateMatrixWorld(true);

    box = new THREE.Box3().setFromObject(gltfScene);
    box.getSize(size);
    baseBounds = {
      minX: box.min.x,
      maxX: box.max.x,
      minY: box.min.y,
      maxY: box.max.y,
      minZ: box.min.z,
      maxZ: box.max.z,
    };

    // Now rotate car space into tunnel space: car -Z (front) -> tunnel -X.
    root.rotation.y = Math.PI / 2;
    root.updateMatrixWorld(true);

    // Find ONLY the 4 exterior road wheel assemblies (v2: strictly
    // exclude the steering wheel). The coupe names its wheel parts
    // 'Wheel back/front L/R', 'Wheel_Tyre_Plane.*' and
    // 'Wheel_Disk_Circle.*' — all leaf meshes, so the calibrator's rule
    // applies: any wheel-named node whose parent is not itself a wheel.
    // (The 458's groups had children; the coupe's parts do not, so the
    // old children.length > 0 test would find no wheels at all.)
    const wheelNamesFound = new Set<string>();
    root.traverse((obj) => {
      const n = (obj.name || '').toLowerCase();
      if (isSteeringNode(n)) return;
      const hasWheelName =
        n.indexOf('wheel') !== -1 ||
        n.indexOf('tire') !== -1 ||
        n.indexOf('tyre') !== -1;
      if (
        hasWheelName &&
        !isWheelOrChild(obj.parent as THREE.Object3D, root) &&
        !wheelNamesFound.has(obj.uuid)
      ) {
        wheelNamesFound.add(obj.uuid);
        wheelNodes.push(obj as THREE.Group);
      }
    });

    // Prepare materials & snapshot undeformed car-space vertices.
    // toCar maps world -> root-local (car space); fromCar maps back.
    const rootInv = root.matrixWorld.clone().invert();
    const vTmp = new THREE.Vector3();
    root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh || !(obj as THREE.Mesh).geometry) return;
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      // Paint / glass response to the tunnel environment map. The coupe's
      // body paint is the 'Car paint' material; its paint gets a glossy
      // clearcoat response, the glass goes transparent.
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        if (!m) return;
        const mName = (m.name || '').toLowerCase();
        const oName = (mesh.name || '').toLowerCase();
        if (
          mName === 'body' ||
          mName.indexOf('paint') !== -1 ||
          mName.indexOf('carpaint') !== -1 ||
          oName === 'body' ||
          oName.indexOf('body_paint') !== -1
        ) {
          const std = m as THREE.MeshStandardMaterial;
          if (std.isMeshStandardMaterial) {
            std.metalness = 0.55;
            std.roughness = 0.22;
            // Keep the paint from blowing out under the tunnel env map
            // (the F40 needed the same 0.8 for its bonnet highlight).
            std.envMapIntensity = 0.8;
            if ('clearcoat' in std) {
              (std as unknown as { clearcoat: number }).clearcoat = 1.0;
              (std as unknown as { clearcoatRoughness: number }).clearcoatRoughness = 0.06;
            }
          }
        }
        if (
          mName.indexOf('glass') !== -1 ||
          mName.indexOf('window') !== -1 ||
          oName.indexOf('glass') !== -1 ||
          oName.indexOf('window') !== -1
        ) {
          m.transparent = true;
          m.opacity = 0.72;
          const std = m as THREE.MeshStandardMaterial;
          if (std.isMeshStandardMaterial) {
            std.metalness = 0.2;
            std.roughness = 0.08;
          }
        }
      });

      // Skip wheel meshes from body vertex deformation so wheels stay
      // perfectly round (v2: steering-wheel meshes are NOT skipped — they
      // sit inside the cabin and move with the greenhouse).
      if (isWheelOrChild(mesh, root)) return;

      mesh.geometry = mesh.geometry.clone();
      const posAttr = mesh.geometry.attributes.position as
        | THREE.BufferAttribute
        | undefined;
      if (!posAttr) return;

      const toCar = rootInv.clone().multiply(mesh.matrixWorld);
      const fromCar = toCar.clone().invert();
      const count = posAttr.count;
      const origCarPos = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        vTmp.fromBufferAttribute(posAttr, i).applyMatrix4(toCar);
        origCarPos[i * 3] = vTmp.x;
        origCarPos[i * 3 + 1] = vTmp.y;
        origCarPos[i * 3 + 2] = vTmp.z;
      }
      deformableMeshes.push({ mesh, origCarPos, fromCar, count });
    });

    mountedScene = gltfScene;
    loaded = true;
    // First deformation: stock controls, forces the profile + halfLength
    // and a full normal recompute so the car is correct from frame one.
    lastNormalRecompute = 0;
    updateGeometry(DEFAULT_DESIGN_PARAMS);
  };

  const updateGeometry = (params: DesignParams) => {
    if (!loaded || deformableMeshes.length === 0) return;

    const c = designParamsToControls(params);
    const { minY, maxY, minZ, maxZ } = baseBounds;
    const spanZ = Math.max(0.1, maxZ - minZ);
    const spanY = Math.max(0.1, maxY - minY);
    const midZ = (minZ + maxZ) * 0.5;

    const rearDeckT = c.rearDeck / 100; // -0.6 .. +0.6 (sleek taper at +)
    const roofScale = c.roof / 100; // -0.15 .. +0.15
    const noseT = 0; // calibrator nose rake: no site slider, stays 0
    const widthScale = 1; // calibrator widebody: no site slider, stays 1
    const tailStretch = c.longtail / 100; // -0.2 .. +0.2
    const windscreenT = c.windscreen; // -1 .. +1 (laid back at +)
    const diffuserT = c.diffuser; // -1 .. +1 (steeper ramp at +)
    const rampT = c.ramp; // -1 .. +1

    // Active span accounts for tail stretch (v2 fix).
    const curMinZ = minZ;
    const curMaxZ = maxZ + Math.max(0, tailStretch) * 0.52;
    const curSpanZ = Math.max(0.01, curMaxZ - curMinZ);

    // Per-bin deformed surface (v2 laneHeightMaps, one centreline profile):
    // max/min height and half-width per length bin.
    const binMaxY = new Float32Array(HMAP_BINS).fill(-Infinity);
    const binMinY = new Float32Array(HMAP_BINS).fill(Infinity);
    const binHalfW = new Float32Array(HMAP_BINS).fill(0);

    const tmpVec = new THREE.Vector3();
    for (const item of deformableMeshes) {
      const posAttr = item.mesh.geometry.attributes.position as THREE.BufferAttribute;
      const orig = item.origCarPos;
      const fromCar = item.fromCar;
      const count = item.count;

      for (let i = 0; i < count; i++) {
        let cx = orig[i * 3];
        let cy = orig[i * 3 + 1];
        let cz = orig[i * 3 + 2];

        // Normalised car-space coordinates: uZ -1 (nose) -> +1 (tail),
        // uY 0 (ground) -> 1 (roofline top).
        const uZ = (cz - midZ) / (spanZ * 0.5);
        const uY = (cy - minY) / spanY;

        // 1. Widebody (0: no site slider; kept for parity with the
        //    calibrator so the term exists if a slider is added later).
        if (widthScale !== 1) {
          cx *= widthScale;
        }

        // 2. Ride height (0: no site slider).
        // cy += rideM;

        // 3. Roofline crown (upper greenhouse smoothly above beltline).
        //    On the coupe this raises/lowers the roof itself.
        const roofWeight = smoothstep(0.42, 0.78, uY);
        cy += roofWeight * roofScale * spanY * 0.58;

        // 4. Rear deck & fastback taper (rear upper body / engine deck).
        const rearWeight = smoothstep(0.05, 0.92, uZ) * smoothstep(0.32, 0.75, uY);
        cy -= rearWeight * rearDeckT * 0.22;

        // 5. Nose rake (0: no site slider).
        if (noseT !== 0) {
          const noseWeight = smoothstep(-0.22, -0.96, uZ);
          cy += noseWeight * noseT * 0.14;
        }

        // 6. Rear overhang / longtail stretch (behind the rear axle).
        const tailWeight = smoothstep(0.48, 1.0, uZ);
        cz += tailWeight * tailStretch * 0.52;

        // 7. Windscreen slope (new: the windscreen slider). Band around
        //    the windscreen (uZ ~ -0.18, upper body): more inclined moves
        //    the header back and down.
        const wsBand =
          smoothstep(-0.36, -0.18, uZ) *
          (1 - smoothstep(-0.18, 0.0, uZ)) *
          smoothstep(0.55, 0.8, uY);
        cy -= wsBand * windscreenT * 0.05;
        cz += wsBand * windscreenT * 0.04;

        // 8. Rear diffuser ramp (new: the diffuser slider). Rear lower
        //    body: a steeper diffuser angle raises the diffuser exit.
        const diffWeight =
          smoothstep(0.45, 0.95, uZ) * smoothstep(0.35, 0.05, uY);
        cy += diffWeight * diffuserT * 0.09;

        // 9. Underbody ramp (new: the ramp slider). Mid-rear underbody.
        //    Subtle: the flat underbody is barely visible.
        const rampWeight =
          smoothstep(0.15, 0.6, uZ) * smoothstep(0.3, 0.05, uY);
        cy += rampWeight * rampT * 0.05;

        // Record the deformed upper surface per length bin (v2 fix).
        const zFrac = (cz - curMinZ) / curSpanZ;
        if (zFrac >= 0 && zFrac <= 1) {
          const bIdx = Math.min(HMAP_BINS - 1, Math.floor(zFrac * HMAP_BINS));
          if (cy > binMaxY[bIdx]) binMaxY[bIdx] = cy;
          if (cy < binMinY[bIdx]) binMinY[bIdx] = cy;
          const ax = Math.abs(cx);
          if (ax > binHalfW[bIdx]) binHalfW[bIdx] = ax;
        }

        tmpVec.set(cx, cy, cz).applyMatrix4(fromCar);
        posAttr.setXYZ(i, tmpVec.x, tmpVec.y, tmpVec.z);
      }

      posAttr.needsUpdate = true;
    }

    // Normals are expensive on ~233k verts, so recompute at most every
    // 150 ms during a drag (the calibrator recomputes only on change-end).
    // The shape moves every frame; the lighting catches up within 150 ms.
    const now = performance.now();
    if (now - lastNormalRecompute > 150) {
      for (const item of deformableMeshes) {
        item.mesh.geometry.computeVertexNormals();
      }
      lastNormalRecompute = now;
    }

    // Build the centreline surface profile from the bins, filling sparse
    // bins by carrying the last valid value forward (v2's cleanMap), and
    // backward-filling leading bins. Tunnel x = car z.
    const prof: SurfaceProfilePoint[] = [];
    let lastTop = 0.45;
    let lastBot = 0.12;
    let lastHalf = 0.9;
    for (let b = 0; b < HMAP_BINS; b++) {
      if (binMaxY[b] > -Infinity) {
        lastTop = binMaxY[b];
        lastBot = binMinY[b] === Infinity ? 0.12 : binMinY[b];
        lastHalf = binHalfW[b] || 0.9;
      }
      prof.push({
        x: curMinZ + ((b + 0.5) / HMAP_BINS) * curSpanZ,
        yTop: lastTop,
        yBottom: lastBot,
        halfWidth: lastHalf,
      });
    }
    // Backward pass for leading nose bins (v2).
    for (let b = HMAP_BINS - 2; b >= 0; b--) {
      if (binMaxY[b] === -Infinity && prof[b + 1].yTop > 0.05) {
        prof[b].yTop = Math.max(prof[b].yTop, prof[b + 1].yTop * 0.85);
      }
    }
    surfaceProfile = prof;
    halfLength = (curMaxZ - curMinZ) / 2;
  };

  const dispose = () => {
    if (mountedScene) {
      root.remove(mountedScene);
      disposeObject(mountedScene);
      mountedScene = null;
    }
    deformableMeshes = [];
    wheelNodes = [];
    loaded = false;
  };

  return {
    root,
    get wheels() {
      return wheelNodes;
    },
    get loaded() {
      return loaded;
    },
    get halfLength() {
      return halfLength;
    },
    get surfaceProfile() {
      return surfaceProfile;
    },
    mountGltf,
    updateGeometry,
    dispose,
  };
}
