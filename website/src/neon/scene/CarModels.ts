import * as THREE from 'three';
import { DesignParams, DEFAULT_DESIGN_PARAMS } from '../data/constants';

export type CarDisplayMode = 'hero' | 'procedural';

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

/**
 * Evaluates the Hero F40 placeholder upper/lower body envelope for airflow attachment.
 */
export function evaluateHeroProfile(
  x: number,
  z: number,
): { yTop: number; yBottom: number; inWidth: boolean; halfWidth: number } {
  const halfLen = 2.26;
  const u = (x + halfLen) / (halfLen * 2);
  if (u < 0 || u > 1) {
    return { yTop: 0, yBottom: 0, inWidth: false, halfWidth: 0 };
  }

  let halfWidth = 0.94;
  if (u < 0.16) {
    halfWidth = 0.68 + 0.26 * Math.sin((u / 0.16) * Math.PI * 0.5);
  } else if (u > 0.55 && u < 0.88) {
    // Wide rear fenders
    const bulge = Math.sin(((u - 0.55) / 0.33) * Math.PI);
    halfWidth = 0.94 + bulge * 0.08;
  } else if (u >= 0.88) {
    const t = (u - 0.88) / 0.12;
    halfWidth = 0.94 - t * 0.12;
  }

  let yTop: number;
  if (u < 0.06) {
    yTop = THREE.MathUtils.lerp(0.28, 0.58, Math.sqrt(u / 0.06));
  } else if (u < 0.29) {
    const t = (u - 0.06) / 0.23;
    yTop = THREE.MathUtils.lerp(0.58, 0.74, t);
  } else if (u < 0.46) {
    const t = (u - 0.29) / 0.17;
    yTop = THREE.MathUtils.lerp(0.74, 1.28, t * t * (3 - 2 * t));
  } else if (u < 0.66) {
    const t = (u - 0.46) / 0.2;
    yTop = 1.28 + Math.sin(t * Math.PI) * 0.03;
  } else if (u < 0.94) {
    const t = (u - 0.66) / 0.28;
    yTop = THREE.MathUtils.lerp(1.28, 0.84, Math.pow(t, 1.12));
  } else {
    // Swan-neck rear wing plane elevation near rear edge
    yTop = Math.abs(z) < 0.88 ? 1.26 : 0.84;
  }

  // Cabin tumblehome: narrower roof above beltline
  const absZ = Math.abs(z);
  const lateralRatio = absZ / Math.max(0.01, halfWidth);
  if (lateralRatio > 0.68 && u > 0.28 && u < 0.88) {
    const drop = Math.min(1, (lateralRatio - 0.68) / 0.32);
    yTop = THREE.MathUtils.lerp(yTop, 0.82, drop * 0.75);
  }

  let yBottom = 0.13;
  if (u > 0.82) {
    const t = (u - 0.82) / 0.18;
    yBottom = 0.13 + t * 0.21;
  }

  return { yTop, yBottom, inWidth: absZ <= halfWidth, halfWidth };
}

/**
 * Helper to create a clean matte wheel assembly (rotates around +Z).
 */
function createWheel(radius: number, width: number, isHero: boolean): THREE.Group {
  const wheel = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x1e2022,
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.15,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: isHero ? 0x34383b : 0x8f9491,
    roughness: 0.75,
    metalness: 0.1,
    envMapIntensity: 0.7,
  });

  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 28), tireMat);
  tire.rotation.x = Math.PI / 2;
  wheel.add(tire);

  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.66, radius * 0.66, width + 0.012, 20),
    rimMat,
  );
  rim.rotation.x = Math.PI / 2;
  wheel.add(rim);

  // Minimal spoke crossbars so rotation reads cleanly at all wind speeds
  const spokeMat = new THREE.MeshStandardMaterial({
    color: isHero ? 0x16181a : 0x626764,
    roughness: 0.85,
    metalness: 0.0,
    envMapIntensity: 0.3,
  });
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.18, 0.032, width + 0.02), spokeMat);
    spoke.rotation.z = (i * Math.PI) / 5;
    wheel.add(spoke);
  }

  return wheel;
}

/**
 * HERO CAR PLACEHOLDER (Ferrari F40 proportions)
 * --------------------------------------------------------------------------
 * ELLIE GLTF DROP-IN SLOT:
 * Keep `heroSlot` at local origin with floor on y = 0, car nose pointing -X,
 * overall length ~4.52m, width ~1.94m. The compressed Sketchfab Ferrari F40
 * glTF (public/models/ferrari-f40.glb) is mounted here by WindTunnelApp via
 * `mountHeroGltf()`; the placeholder below shows until it loads.
 * --------------------------------------------------------------------------
 */
export interface HeroCarRig {
  root: THREE.Group;
  gltfSlot: THREE.Group;
  wheels: THREE.Group[];
  mountHeroGltf: (gltfScene: THREE.Object3D) => void;
}

/**
 * Wheel centers of the Sketchfab Ferrari F40 glTF, in the file's mesh-local
 * frame (Z-up: X = width, Y = length with nose at -Y, Z = up, ground Z = 0).
 * Each wheel is two meshes: a tire (~0.67 m diameter) and a rim (~0.49 m).
 * The rims were split per wheel when the GLB was re-authored (mesh 28
 * originally held three rims in one mesh), so every wheel has its own pair.
 * NOTE: the Sketchfab root node already rotates the model -90 deg about X
 * into the scene's Y-up frame, so a mesh-local point (x, y, z) sits at
 * (x, z, -y) in gltfScene-local coords; `fileToSceneLocal` does that step.
 */
const F40_WHEEL_CENTERS_FILE: THREE.Vector3[] = [
  new THREE.Vector3(-0.8, -1.28, 0.34), // left-front (nose at -Y)
  new THREE.Vector3(0.81, -1.28, 0.34), // right-front
  new THREE.Vector3(0.81, 1.24, 0.34), // right-rear
  new THREE.Vector3(-0.8, 1.24, 0.34), // left-rear
];

/** Mesh-local (Z-up) point -> gltfScene-local (Y-up) point. */
function fileToSceneLocal(p: THREE.Vector3): THREE.Vector3 {
  return new THREE.Vector3(p.x, p.z, -p.y);
}

/**
 * Bounding-box center over the vertices a mesh's index actually references.
 * (The split rim meshes share one POSITION accessor spanning all three rims,
 * so the plain geometry bounding box would cover the whole car and match
 * nothing; the indexed subset is the rim itself.)
 */
function indexedLocalCenter(mesh: THREE.Mesh): THREE.Vector3 | null {
  const geo = mesh.geometry as THREE.BufferGeometry;
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  if (!pos) return null;
  const index = geo.index;
  const min = new THREE.Vector3(Infinity, Infinity, Infinity);
  const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  const v = new THREE.Vector3();
  const count = index ? index.count : pos.count;
  for (let i = 0; i < count; i++) {
    const vi = index ? index.getX(i) : i;
    v.fromBufferAttribute(pos, vi);
    min.min(v);
    max.max(v);
  }
  if (!isFinite(min.x)) return null;
  return min.add(max).multiplyScalar(0.5);
}

/**
 * Finds the F40's tire + rim meshes by bounding-box center and re-parents
 * each wheel's pair under a pivot group at the wheel center. Pivots live in
 * slot space (unrotated), so a pivot's local +Z is the world axle direction
 * and the engine's `rotation.z` wheel spin applies directly. `attach()`
 * keeps every mesh's world placement exact. Returns one pivot per wheel
 * found (a wheel is skipped, with a warning, unless exactly its tire and
 * rim are identified).
 */
function buildGltfWheelPivots(
  gltfScene: THREE.Object3D,
  gltfSlot: THREE.Group,
): THREE.Group[] {
  gltfSlot.updateWorldMatrix(true, true);

  // Expected wheel centers in slot coords, through the real transform chain.
  const expected = F40_WHEEL_CENTERS_FILE.map((c) =>
    gltfSlot.worldToLocal(gltfScene.localToWorld(fileToSceneLocal(c))),
  );

  const byWheel: THREE.Mesh[][] = expected.map(() => []);
  gltfScene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const localCenter = indexedLocalCenter(obj);
    if (!localCenter) return;
    const slotCenter = gltfSlot.worldToLocal(obj.localToWorld(localCenter));
    // Nearest other part (the merged brake-disc mesh) sits >1 m from any
    // wheel center, so a 0.15 m tolerance is unambiguous.
    let best = -1;
    let bestDist = 0.15;
    expected.forEach((ec, i) => {
      const d = slotCenter.distanceTo(ec);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    if (best >= 0) byWheel[best].push(obj);
  });

  const pivots: THREE.Group[] = [];
  byWheel.forEach((meshes, i) => {
    if (meshes.length !== 2) {
      console.warn(
        `[hero] wheel ${i}: expected tire + rim, found ${meshes.length} meshes; skipping`,
      );
      return;
    }
    const pivot = new THREE.Group();
    pivot.name = `F40_WHEEL_PIVOT_${i}`;
    pivot.position.copy(expected[i]);
    gltfSlot.add(pivot);
    for (const mesh of meshes) pivot.attach(mesh);
    pivots.push(pivot);
  });
  return pivots;
}

/**
 * Tune the dropped-in F40 GLB's reflection response to the scene
 * environment map. The GLB paint has roughness ~0, so the env map is what
 * makes it read as glossy car paint instead of flat red plastic. Classified
 * by material name, with a red-base-color fallback for the paint (its
 * material is just named "material").
 */
function tuneGltfMaterials(gltfScene: THREE.Object3D) {
  gltfScene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mat = obj.material as THREE.MeshStandardMaterial | undefined;
    if (!mat || !('envMapIntensity' in mat)) return;
    const name = mat.name || '';
    const c = mat.color;
    if (/rim/i.test(name)) mat.envMapIntensity = 1.0;
    else if (/glass|window/i.test(name)) mat.envMapIntensity = 1.6;
    else if (/skin/i.test(name)) mat.envMapIntensity = 0.15; // tires
    else if (/carbon/i.test(name)) mat.envMapIntensity = 0.8;
    else if (/chrome|brake|pedali|mechanics/i.test(name)) mat.envMapIntensity = 0.9;
    else if (c && c.r > 0.15 && c.g < 0.06 && c.b < 0.06) mat.envMapIntensity = 0.8; // red paint (was 1.2, hot bonnet blob; 0.9 still too hot)
    else mat.envMapIntensity = 0.5;
  });
}

export function createHeroCarRig(): HeroCarRig {
  const root = new THREE.Group();
  root.name = 'HERO_CAR_ROOT';

  const gltfSlot = new THREE.Group();
  gltfSlot.name = 'F40_GLTF_SLOT';
  root.add(gltfSlot);

  const placeholderGroup = new THREE.Group();
  placeholderGroup.name = 'F40_PLACEHOLDER_MESH';
  gltfSlot.add(placeholderGroup);

  const whiteBodyMat = new THREE.MeshStandardMaterial({
    color: 0xf4f5f3,
    roughness: 0.55,
    metalness: 0.02,
    envMapIntensity: 0.7,
  });
  const blackTrimMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c1e,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.4,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x262b30,
    roughness: 0.45,
    metalness: 0.05,
    envMapIntensity: 1.2,
  });

  // 1. Sculpted F40 fastback body via lofted BufferGeometry
  const stations = 44;
  const ringPts = 22;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= stations; i++) {
    const u = i / stations;
    const x = THREE.MathUtils.lerp(-2.26, 2.22, u);
    const center = evaluateHeroProfile(x, 0);
    const hw = center.halfWidth;
    const yBot = center.yBottom;
    const yRoof = center.yTop;
    const yBelt = Math.min(yRoof - 0.04, 0.72 + (u > 0.5 ? 0.08 : 0));

    for (let j = 0; j <= ringPts; j++) {
      const a = (j / ringPts) * Math.PI * 2;
      const sinA = Math.sin(a);
      const cosA = Math.cos(a);

      let z = sinA * hw;
      let y: number;
      if (cosA < 0) {
        // Underbody & rocker
        const t = -cosA;
        y = THREE.MathUtils.lerp(yBelt * 0.72, yBot, Math.pow(t, 0.6));
        z *= 0.94 + 0.06 * (1 - t);
      } else {
        // Upper fender -> greenhouse tumblehome -> roofline
        const t = cosA;
        if (t < 0.42) {
          const s = t / 0.42;
          y = THREE.MathUtils.lerp(yBelt * 0.72, yBelt, s);
        } else {
          const s = (t - 0.42) / 0.58;
          const cabinNarrow = u > 0.26 && u < 0.9 ? 0.72 : 0.88;
          z *= THREE.MathUtils.lerp(1.0, cabinNarrow, Math.pow(s, 1.2));
          y = THREE.MathUtils.lerp(yBelt, yRoof, Math.pow(s, 0.78));
        }
      }

      positions.push(x, y, z);
    }
  }

  const stride = ringPts + 1;
  for (let i = 0; i < stations; i++) {
    for (let j = 0; j < ringPts; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const bodyGeo = new THREE.BufferGeometry();
  bodyGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  bodyGeo.setIndex(indices);
  bodyGeo.computeVertexNormals();
  const bodyMesh = new THREE.Mesh(bodyGeo, whiteBodyMat);
  placeholderGroup.add(bodyMesh);

  // 2. Dark cabin windscreen + side glass visor insert
  const cabinGeo = new THREE.BoxGeometry(1.75, 0.42, 1.32);
  const cabinMesh = new THREE.Mesh(cabinGeo, glassMat);
  cabinMesh.position.set(0.08, 1.03, 0);
  placeholderGroup.add(cabinMesh);

  // 3. Black twin bonnet stripes & bonnet aero vents
  for (const zOff of [-0.22, 0.22]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.015, 0.13), blackTrimMat);
    stripe.position.set(-1.38, 0.71, zOff);
    stripe.rotation.z = -0.14;
    placeholderGroup.add(stripe);

    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.18), blackTrimMat);
    vent.position.set(-1.26, 0.725, zOff * 1.4);
    vent.rotation.z = -0.14;
    placeholderGroup.add(vent);
  }

  // 4. Front splitter & air intake grille
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.035, 1.84), blackTrimMat);
  splitter.position.set(-2.12, 0.15, 0);
  placeholderGroup.add(splitter);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 1.36), blackTrimMat);
  grille.position.set(-2.22, 0.31, 0);
  placeholderGroup.add(grille);

  // 5. Big F40 rear wing on swan-neck mounts
  const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.045, 1.82), whiteBodyMat);
  wingBlade.position.set(2.08, 1.27, 0);
  wingBlade.rotation.z = 0.09;
  placeholderGroup.add(wingBlade);

  const wingFlap = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.025, 1.8), blackTrimMat);
  wingFlap.position.set(2.22, 1.31, 0);
  wingFlap.rotation.z = 0.22;
  placeholderGroup.add(wingFlap);

  for (const side of [-1, 1]) {
    // Endplates
    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.025), blackTrimMat);
    endplate.position.set(2.1, 1.24, side * 0.91);
    placeholderGroup.add(endplate);

    // Swan-neck uprights (mounting from top of blade down to rear deck)
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.44, 0.035), blackTrimMat);
    pylon.position.set(1.94, 1.07, side * 0.34);
    pylon.rotation.z = -0.18;
    placeholderGroup.add(pylon);

    const gooseneck = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.035), blackTrimMat);
    gooseneck.position.set(2.03, 1.31, side * 0.34);
    placeholderGroup.add(gooseneck);
  }

  // 6. Rear diffuser with vertical strakes
  const diffuserBase = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.05, 1.56), blackTrimMat);
  diffuserBase.position.set(1.96, 0.22, 0);
  diffuserBase.rotation.z = 0.24;
  placeholderGroup.add(diffuserBase);

  for (let s = -2; s <= 2; s++) {
    const strake = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.022), blackTrimMat);
    strake.position.set(2.0, 0.24, s * 0.28);
    placeholderGroup.add(strake);
  }

  // 7. Wheels (touching y = 0)
  const wheels: THREE.Group[] = [];
  const wheelConfigs = [
    { x: -1.36, z: 0.86, r: 0.34, w: 0.27 },
    { x: -1.36, z: -0.86, r: 0.34, w: 0.27 },
    { x: 1.34, z: 0.89, r: 0.355, w: 0.32 },
    { x: 1.34, z: -0.89, r: 0.355, w: 0.32 },
  ];
  for (const cfg of wheelConfigs) {
    const w = createWheel(cfg.r, cfg.w, true);
    w.position.set(cfg.x, cfg.r, cfg.z);
    placeholderGroup.add(w);
    wheels.push(w);
  }

  const mountHeroGltf = (gltfScene: THREE.Object3D) => {
    gltfSlot.clear();
    // Auto-scale and ground the dropped-in Ferrari F40 glTF to match tunnel test section
    const box = new THREE.Box3().setFromObject(gltfScene);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.z, 0.001);
    const scale = 4.52 / maxDim;
    gltfScene.scale.setScalar(scale);

    const scaledBox = new THREE.Box3().setFromObject(gltfScene);
    const center = scaledBox.getCenter(new THREE.Vector3());
    gltfScene.position.set(-center.x, -scaledBox.min.y, -center.z);
    gltfSlot.add(gltfScene);

    // Tune the GLB materials' response to the scene environment map so
    // the paint reads as glossy car paint (see tuneGltfMaterials).
    tuneGltfMaterials(gltfScene);

    // Rebuild the wheels array from the F40's own tire + rim meshes so the
    // engine spins the real wheels instead of the detached placeholder
    // groups. Each wheel gets a pivot in slot space (unrotated, so its
    // local +Z is the world axle direction and the engine's rotation.z
    // spin applies); tire and rim are attached preserving world placement.
    const pivots = buildGltfWheelPivots(gltfScene, gltfSlot);
    wheels.length = 0;
    wheels.push(...pivots);
  };

  return { root, gltfSlot, wheels, mountHeroGltf };
}

/**
 * Proper alloy wheel for the procedural car: rounded lathe-profile tire,
 * silver rim face with seven recessed spokes and a hub, instead of the
 * old black cylinder with a flat star disc. Spins around +Z like the
 * hero wheels. Reads as a real alloy wheel from either side.
 */
function createProceduralWheel(radius: number, width: number): THREE.Group {
  const wheel = new THREE.Group();

  // Rounded tire cross-section, revolved around the axle.
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x17181a,
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.15,
  });
  const hw = width / 2;
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(radius * 0.58, -hw),
    new THREE.Vector2(radius * 0.86, -hw),
    new THREE.Vector2(radius * 0.97, -hw * 0.82),
    new THREE.Vector2(radius, -hw * 0.4),
    new THREE.Vector2(radius, hw * 0.4),
    new THREE.Vector2(radius * 0.97, hw * 0.82),
    new THREE.Vector2(radius * 0.86, hw),
    new THREE.Vector2(radius * 0.58, hw),
  ];
  const tire = new THREE.Mesh(new THREE.LatheGeometry(profile, 28), tireMat);
  tire.rotation.x = Math.PI / 2;
  wheel.add(tire);

  // Silver rim face disc, slightly thinner than the spokes so they read.
  // Kept only semi-metallic: a near-mirror metal reflects this dark
  // tunnel and renders black, so the diffuse component has to carry the
  // silver. (First version used metalness 0.9 and the rims went black.)
  // NOTE: no dark inner barrel here. The first version had a solid barrel
  // cylinder the same radius as the rim face (0.6r) and wider than the
  // spokes, so it swallowed both and the wheels rendered as black discs.
  // The solid rim face already covers the tire's sidewall opening.
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xccd0d4,
    roughness: 0.35,
    metalness: 0.45,
    envMapIntensity: 1.0,
  });
  const rimFace = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.6, radius * 0.6, width * 0.1, 24),
    rimMat,
  );
  rimFace.rotation.x = Math.PI / 2;
  wheel.add(rimFace);

  // Seven slim spokes, recessed inside the tire sidewalls, protruding a
  // hair past the rim face on both sides so they read from either side.
  const spokeMat = new THREE.MeshStandardMaterial({
    color: 0xd8dbde,
    roughness: 0.35,
    metalness: 0.45,
    envMapIntensity: 0.9,
  });
  for (let i = 0; i < 7; i++) {
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(radius * 0.52, 0.075, width * 0.14),
      spokeMat,
    );
    spoke.position.x = radius * 0.31;
    const pivot = new THREE.Group();
    pivot.rotation.z = (i * Math.PI * 2) / 7;
    pivot.add(spoke);
    wheel.add(pivot);
  }

  // Hub cap.
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.13, radius * 0.13, width * 0.18, 16),
    spokeMat,
  );
  hub.rotation.x = Math.PI / 2;
  wheel.add(hub);

  return wheel;
}

/**
 * PROCEDURAL MORPHING CAR (Design Lab & Optimizer)
 * Clean, unbranded light-grey fastback silhouette — zero badges, zero textures.
 * Reshapes live in place from the 6 geometry parameters.
 */
export interface ProceduralCarRig {
  root: THREE.Group;
  wheels: THREE.Group[];
  updateGeometry: (params: DesignParams) => void;
}

export function createProceduralCarRig(): ProceduralCarRig {
  const root = new THREE.Group();
  root.name = 'PROCEDURAL_FASTBACK_ROOT';

  const stations = 46;
  const ringPts = 24;
  const stride = ringPts + 1;
  const vertCount = (stations + 1) * stride;

  const positions = new Float32Array(vertCount * 3);
  const indices: number[] = [];
  for (let i = 0; i < stations; i++) {
    for (let j = 0; j < ringPts; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const bodyGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  bodyGeo.setAttribute('position', posAttr);
  bodyGeo.setIndex(indices);

  // Deep green glossy paint: the site's single accent (#166B45) as car
  // paint, so the design-lab car reads as a real car next to the red F40.
  // Low roughness + env map response gives it the same studio reflections
  // the F40 paint gets; it stays glossy after every morph (material is
  // set once, updateGeometry only rewrites vertex positions).
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x166b45,
    roughness: 0.22,
    metalness: 0.45,
    envMapIntensity: 1.0,
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  root.add(bodyMesh);

  // Dark glass canopy band over the cabin (windshield, side glass, rear
  // glass in one lofted strip that hugs the body surface). Same ring math
  // as the body, upper band only (cosA >= 0.44), offset proud of the
  // paint so it never z-fights. Rebuilt from the params on every
  // morph, exactly like the body loft.
  // NOTE: 20 ring points, not 10, and a 12 mm / 2% offset. The first
  // version used 10 points and a 6 mm offset, and the coarse chords sagged
  // inside the body's curve between vertices, so only a thin strip at
  // the beltline and a line at the roof edge ever showed (found with a
  // temporary magenta material, screenshots mag-50/mag-75).
  const glassStations = 14;
  const glassRingPts = 20;
  const glassStride = glassRingPts + 1;
  const glassVertCount = (glassStations + 1) * glassStride;
  const glassPositions = new Float32Array(glassVertCount * 3);
  const glassIndices: number[] = [];
  for (let i = 0; i < glassStations; i++) {
    for (let j = 0; j < glassRingPts; j++) {
      const a = i * glassStride + j;
      const b = (i + 1) * glassStride + j;
      const c = (i + 1) * glassStride + (j + 1);
      const d = i * glassStride + (j + 1);
      glassIndices.push(a, b, d, b, c, d);
    }
  }
  const glassGeo = new THREE.BufferGeometry();
  const glassPosAttr = new THREE.BufferAttribute(glassPositions, 3);
  glassPosAttr.setUsage(THREE.DynamicDrawUsage);
  glassGeo.setAttribute('position', glassPosAttr);
  glassGeo.setIndex(glassIndices);
  // DoubleSide is required, not cosmetic: this loft strip shares the
  // body's winding, which faces away from the +z beat cameras, so with
  // FrontSide the canopy was culled outright (proved by the orange
  // DoubleSide test, which showed the full canopy at once). three.js
  // flips the normal for back faces under DoubleSide, so lighting stays
  // correct. The body itself survives FrontSide only because it is a
  // closed solid whose far wall faces the camera; the open glass strip
  // has no such fallback.
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1b2126,
    roughness: 0.15,
    metalness: 0.55,
    envMapIntensity: 1.6,
    side: THREE.DoubleSide,
  });
  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  root.add(glassMesh);

  // Rear diffuser flap that pivots visibly with diffuserAngle
  const diffuserMat = new THREE.MeshStandardMaterial({
    color: 0x3b3f42,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.3,
  });
  const diffuserPlate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.035, 1.46), diffuserMat);
  root.add(diffuserPlate);

  // Four proper alloy wheels (rounded tire, silver 7-spoke rim).
  const wheels: THREE.Group[] = [];
  const baseWheelX = [-1.35, -1.35, 1.35, 1.35];
  const wheelZ = [0.84, -0.84, 0.84, -0.84];
  const r = 0.34;
  for (let i = 0; i < 4; i++) {
    const w = createProceduralWheel(r, 0.25);
    w.position.set(baseWheelX[i], r, wheelZ[i]);
    root.add(w);
    wheels.push(w);
  }

  // Detail meshes, all positioned from the live profile in
  // updateGeometry so they survive every morph. Restrained on purpose:
  // this is a design-lab model, not a second hero car.
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0xe8e4d8,
    roughness: 0.15,
    metalness: 0.1,
    emissive: 0xfff6d8,
    emissiveIntensity: 0.35,
    envMapIntensity: 1.2,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x8a1216,
    roughness: 0.3,
    metalness: 0.1,
    emissive: 0x8f1a20,
    emissiveIntensity: 0.3,
    envMapIntensity: 0.8,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c1e,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.4,
  });

  // Headlight lenses, sunk halfway into the nose so they sit on the slope.
  const headlights: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.3), lensMat);
    lens.position.z = side * 0.52;
    root.add(lens);
    headlights.push(lens);
  }

  // Taillight strip across the tail.
  const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 1.15), tailMat);
  root.add(tailLight);

  // Nose intake grille + front splitter.
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 1.05), trimMat);
  root.add(grille);
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 1.7), trimMat);
  root.add(splitter);

  // Side mirrors in body paint.
  const mirrors: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.16), bodyMat);
    mirror.position.z = side * 0.98;
    root.add(mirror);
    mirrors.push(mirror);
  }

  const updateGeometry = (params: DesignParams) => {
    let ptr = 0;
    for (let i = 0; i <= stations; i++) {
      const u = i / stations;
      const p = evaluateProceduralProfile(u, params);
      const yBelt = Math.min(p.yTop - 0.05, 0.76 + (params.roofHeight / 1000) * 0.15);

      for (let j = 0; j <= ringPts; j++) {
        const angle = (j / ringPts) * Math.PI * 2;
        const sinA = Math.sin(angle);
        const cosA = Math.cos(angle);

        let z = sinA * p.halfWidth;
        let y: number;

        if (cosA < 0) {
          const t = -cosA;
          y = THREE.MathUtils.lerp(yBelt * 0.68, p.yBottom, Math.pow(t, 0.62));
          z *= 0.92 + 0.08 * (1 - t);
        } else {
          const t = cosA;
          if (t < 0.44) {
            const s = t / 0.44;
            y = THREE.MathUtils.lerp(yBelt * 0.68, yBelt, s);
          } else {
            const s = (t - 0.44) / 0.56;
            const tumblehome = u > 0.25 && u < 0.92 ? 0.74 : 0.9;
            z *= THREE.MathUtils.lerp(1.0, tumblehome, Math.pow(s, 1.15));
            y = THREE.MathUtils.lerp(yBelt, p.yTop, Math.pow(s, 0.8));
          }
        }

        // Taper nose and tail caps smoothly
        if (i === 0 || i === stations) {
          z *= 0.48;
          y = THREE.MathUtils.lerp(p.yBottom, p.yTop, 0.45);
        }

        positions[ptr++] = p.x;
        positions[ptr++] = y;
        positions[ptr++] = z;
      }
    }

    posAttr.needsUpdate = true;
    bodyGeo.computeVertexNormals();

    // Update wheelbase & diffuser plate position with car length and diffuser angle
    const halfLenShift = (params.carLength / 1000) * 0.5;
    wheels[0].position.x = -1.35 - halfLenShift * 0.45;
    wheels[1].position.x = -1.35 - halfLenShift * 0.45;
    wheels[2].position.x = 1.35 + halfLenShift * 0.45;
    wheels[3].position.x = 1.35 + halfLenShift * 0.45;

    const tailProfile = evaluateProceduralProfile(0.92, params);
    diffuserPlate.position.set(tailProfile.x - 0.08, tailProfile.yBottom + 0.02, 0);
    diffuserPlate.rotation.z = THREE.MathUtils.degToRad(10 + params.diffuserAngle * 0.9);

    // Glass canopy: upper band of the cabin loft, a hair proud of the paint.
    const glassU0 = 0.4;
    const glassU1 = 0.68;
    const a0 = Math.acos(0.44);
    let gptr = 0;
    for (let i = 0; i <= glassStations; i++) {
      const u = glassU0 + (i / glassStations) * (glassU1 - glassU0);
      const p = evaluateProceduralProfile(u, params);
      const yBeltG = Math.min(p.yTop - 0.05, 0.76 + (params.roofHeight / 1000) * 0.15);
      for (let j = 0; j <= glassRingPts; j++) {
        const angle = -a0 + (j / glassRingPts) * 2 * a0;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        const t = Math.max(0.44, cosA);
        const s = (t - 0.44) / 0.56;
        const tumblehome = u > 0.25 && u < 0.92 ? 0.74 : 0.9;
        const z =
          sinA *
          p.halfWidth *
          THREE.MathUtils.lerp(1.0, tumblehome, Math.pow(s, 1.15)) *
          1.02;
        const y = THREE.MathUtils.lerp(yBeltG, p.yTop, Math.pow(s, 0.8)) + 0.012;
        glassPositions[gptr++] = p.x;
        glassPositions[gptr++] = y;
        glassPositions[gptr++] = z;
      }
    }
    glassPosAttr.needsUpdate = true;
    glassGeo.computeVertexNormals();

    // Details follow the live profile.
    const pNose = evaluateProceduralProfile(0.03, params);
    for (let k = 0; k < 2; k++) {
      headlights[k].position.set(pNose.x + 0.01, pNose.yTop - 0.1, (k === 0 ? -1 : 1) * 0.52);
    }
    const pTail = evaluateProceduralProfile(0.97, params);
    tailLight.position.set(pTail.x + 0.01, pTail.yTop - 0.15, 0);
    const pGrille = evaluateProceduralProfile(0.02, params);
    grille.position.set(pGrille.x + 0.01, pGrille.yBottom + 0.1, 0);
    const pSplit = evaluateProceduralProfile(0.05, params);
    splitter.position.set(pSplit.x - 0.05, 0.14, 0);
    const pMir = evaluateProceduralProfile(0.44, params);
    const mirY =
      Math.min(pMir.yTop - 0.05, 0.76 + (params.roofHeight / 1000) * 0.15) + 0.16;
    for (let k = 0; k < 2; k++) {
      mirrors[k].position.set(pMir.x, mirY, (k === 0 ? -1 : 1) * (pMir.halfWidth * 0.98 + 0.05));
    }
  };

  updateGeometry(DEFAULT_DESIGN_PARAMS);

  return { root, wheels, updateGeometry };
}
