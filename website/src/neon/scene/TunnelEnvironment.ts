import * as THREE from 'three';

export interface TunnelRig {
  group: THREE.Group;
  update: (dt: number, windSpeedKmh: number) => void;
  /** Scale the soft contact shadow under the car to the car's half length. */
  setCarShadowLength: (halfLen: number) => void;
  dispose: () => void;
}

/**
 * Builds the flat, matte charcoal wind tunnel test section:
 * - Walls #1B1D1F, Floor #232629, zero reflections, zero bloom/glow
 * - Thin panel seams on walls and flat white centre line down floor
 * - Rolling road belt scrolling backwards with wind speed
 * - Rear outlet fan with visible blades spinning faster with wind speed
 * - Even rectangular matte ceiling lights
 */
export function createTunnelEnvironment(): TunnelRig {
  const group = new THREE.Group();
  group.name = 'WIND_TUNNEL_ENVIRONMENT';

  const disposables: Array<{ dispose: () => void }> = [];

  const tunnelLen = 28;
  const tunnelHalfW = 5.4;
  const tunnelH = 4.6;

  // 1. Matte floor (#232629)
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x232629,
    roughness: 1.0,
    metalness: 0.0,
  });
  const floorGeo = new THREE.PlaneGeometry(tunnelLen, tunnelHalfW * 2);
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, 0);
  group.add(floor);
  disposables.push(floorGeo, floorMat);

  // Flat white centre line running along floor
  const centreLineMat = new THREE.MeshBasicMaterial({ color: 0xe6e8e6 });
  const centreLineGeo = new THREE.PlaneGeometry(tunnelLen - 2, 0.045);
  const centreLine = new THREE.Mesh(centreLineGeo, centreLineMat);
  centreLine.rotation.x = -Math.PI / 2;
  centreLine.position.set(0, 0.002, 0);
  group.add(centreLine);
  disposables.push(centreLineGeo, centreLineMat);

  // 2. Matte walls & ceiling (#1B1D1F)
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x1b1d1f,
    roughness: 1.0,
    metalness: 0.0,
  });
  disposables.push(wallMat);

  const sideWallGeo = new THREE.PlaneGeometry(tunnelLen, tunnelH);
  disposables.push(sideWallGeo);

  const leftWall = new THREE.Mesh(sideWallGeo, wallMat);
  leftWall.position.set(0, tunnelH / 2, -tunnelHalfW);
  group.add(leftWall);

  const rightWall = new THREE.Mesh(sideWallGeo, wallMat);
  rightWall.rotation.y = Math.PI;
  rightWall.position.set(0, tunnelH / 2, tunnelHalfW);
  group.add(rightWall);

  const ceilingGeo = new THREE.PlaneGeometry(tunnelLen, tunnelHalfW * 2);
  const ceiling = new THREE.Mesh(ceilingGeo, wallMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, tunnelH, 0);
  group.add(ceiling);
  disposables.push(ceilingGeo);

  // Far intake wall (matte dark charcoal honeycomb frame)
  const endWallGeo = new THREE.PlaneGeometry(tunnelHalfW * 2, tunnelH);
  const frontWall = new THREE.Mesh(endWallGeo, wallMat);
  frontWall.rotation.y = Math.PI / 2;
  frontWall.position.set(-tunnelLen / 2, tunnelH / 2, 0);
  group.add(frontWall);

  const rearWall = new THREE.Mesh(endWallGeo, wallMat);
  rearWall.rotation.y = -Math.PI / 2;
  rearWall.position.set(tunnelLen / 2, tunnelH / 2, 0);
  group.add(rearWall);
  disposables.push(endWallGeo);

  // 3. Thin wall panel seams & floor bay ticks
  const seamPoints: number[] = [];
  for (let x = -12; x <= 12; x += 2.0) {
    // Left wall vertical seam
    seamPoints.push(x, 0, -tunnelHalfW + 0.01, x, tunnelH, -tunnelHalfW + 0.01);
    // Right wall vertical seam
    seamPoints.push(x, 0, tunnelHalfW - 0.01, x, tunnelH, tunnelHalfW - 0.01);
    // Ceiling cross seam
    seamPoints.push(x, tunnelH - 0.01, -tunnelHalfW, x, tunnelH - 0.01, tunnelHalfW);
  }
  for (const y of [1.5, 3.0]) {
    seamPoints.push(-14, y, -tunnelHalfW + 0.01, 14, y, -tunnelHalfW + 0.01);
    seamPoints.push(-14, y, tunnelHalfW - 0.01, 14, y, tunnelHalfW - 0.01);
  }
  const seamGeo = new THREE.BufferGeometry();
  seamGeo.setAttribute('position', new THREE.Float32BufferAttribute(seamPoints, 3));
  const seamMat = new THREE.LineBasicMaterial({ color: 0x2b2f33 });
  const seams = new THREE.LineSegments(seamGeo, seamMat);
  group.add(seams);
  disposables.push(seamGeo, seamMat);

  // 4. Rolling road belt under the car (procedural matte scrolling canvas texture)
  const beltCanvas = document.createElement('canvas');
  beltCanvas.width = 256;
  beltCanvas.height = 128;
  const ctx = beltCanvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#181A1C';
    ctx.fillRect(0, 0, 256, 128);
    // Subtle transverse steel belt slats & centre alignment dash
    ctx.fillStyle = '#202326';
    for (let x = 0; x < 256; x += 32) {
      ctx.fillRect(x, 0, 4, 128);
    }
    ctx.fillStyle = '#2A2E32';
    ctx.fillRect(0, 0, 256, 4);
    ctx.fillRect(0, 124, 256, 4);
    ctx.fillStyle = '#555A5E';
    ctx.fillRect(0, 62, 16, 4);
    ctx.fillRect(128, 62, 16, 4);
  }
  const beltTex = new THREE.CanvasTexture(beltCanvas);
  beltTex.wrapS = THREE.RepeatWrapping;
  beltTex.wrapT = THREE.ClampToEdgeWrapping;
  beltTex.repeat.set(9, 1);
  beltTex.colorSpace = THREE.SRGBColorSpace;

  const beltMat = new THREE.MeshStandardMaterial({
    map: beltTex,
    roughness: 1.0,
    metalness: 0.0,
  });
  const beltGeo = new THREE.PlaneGeometry(7.2, 2.5);
  const beltMesh = new THREE.Mesh(beltGeo, beltMat);
  beltMesh.rotation.x = -Math.PI / 2;
  beltMesh.position.set(0, 0.004, 0);
  group.add(beltMesh);
  disposables.push(beltTex, beltMat, beltGeo);

  // Flush steel border frame around rolling road
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x2f3337,
    roughness: 0.95,
    metalness: 0.0,
  });
  const frameGeo = new THREE.RingGeometry(0, 0.1, 4); // unused placeholder avoided below
  frameGeo.dispose();
  const beltBorderGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(7.24, 0.01, 2.54));
  const beltBorderMat = new THREE.LineBasicMaterial({ color: 0x3b4045 });
  const beltBorder = new THREE.LineSegments(beltBorderGeo, beltBorderMat);
  beltBorder.position.set(0, 0.006, 0);
  group.add(beltBorder);
  disposables.push(frameMat, beltBorderGeo, beltBorderMat);

  // Soft contact shadow grounding the car on the rolling road: a radial
  // gradient blob (no shadow-map pass). It sits just above the belt and
  // scales with the active car length via setCarShadowLength, so it follows
  // the coupe as its sliders morph it (the shadow grows with car length).
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 256;
  shadowCanvas.height = 128;
  const sCtx = shadowCanvas.getContext('2d');
  if (sCtx) {
    sCtx.clearRect(0, 0, 256, 128);
    sCtx.save();
    sCtx.translate(128, 64);
    sCtx.scale(1, 0.5);
    const grad = sCtx.createRadialGradient(0, 0, 8, 0, 0, 120);
    grad.addColorStop(0, 'rgba(0,0,0,0.62)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.36)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    sCtx.fillStyle = grad;
    sCtx.fillRect(-128, -128, 256, 256);
    sCtx.restore();
  }
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });
  const shadowGeo = new THREE.PlaneGeometry(5.6, 2.8);
  const carShadow = new THREE.Mesh(shadowGeo, shadowMat);
  carShadow.rotation.x = -Math.PI / 2;
  carShadow.position.set(0, 0.009, 0);
  carShadow.renderOrder = 1;
  group.add(carShadow);
  disposables.push(shadowTex, shadowMat, shadowGeo);

  const setCarShadowLength = (halfLen: number) => {
    const s = THREE.MathUtils.clamp(halfLen / 2.26, 0.85, 1.3);
    carShadow.scale.set(s, 1, 1);
  };

  // 5. Large rear outlet fan at x = +13.3 (recessed toward the rear wall so
  // it stops reading as a flat grey cartoon wheel; darkened to match the
  // tunnel instead of contrasting with it)
  const fanGroup = new THREE.Group();
  fanGroup.position.set(13.3, 2.1, 0);
  group.add(fanGroup);

  const shroudMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c1e,
    roughness: 0.95,
    metalness: 0.0,
  });
  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0x232629,
    roughness: 0.9,
    metalness: 0.0,
  });
  disposables.push(shroudMat, bladeMat);

  const shroudGeo = new THREE.TorusGeometry(2.15, 0.16, 12, 48);
  const shroud = new THREE.Mesh(shroudGeo, shroudMat);
  shroud.rotation.y = Math.PI / 2;
  fanGroup.add(shroud);
  disposables.push(shroudGeo);

  // Stator struts holding hub
  const strutGeo = new THREE.BoxGeometry(0.12, 4.2, 0.08);
  for (let i = 0; i < 3; i++) {
    const strut = new THREE.Mesh(strutGeo, shroudMat);
    strut.position.x = 0.22;
    strut.rotation.x = (i * Math.PI) / 3;
    fanGroup.add(strut);
  }
  disposables.push(strutGeo);

  // Rotating rotor hub + 9 blades
  const rotor = new THREE.Group();
  fanGroup.add(rotor);

  const hubGeo = new THREE.CylinderGeometry(0.42, 0.48, 0.5, 24);
  const hub = new THREE.Mesh(hubGeo, bladeMat);
  hub.rotation.z = Math.PI / 2;
  rotor.add(hub);
  disposables.push(hubGeo);

  const bladeGeo = new THREE.BoxGeometry(0.06, 1.65, 0.34);
  const bladeCount = 9;
  for (let i = 0; i < bladeCount; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.x = (i / bladeCount) * Math.PI * 2;
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.y = 1.22;
    blade.rotation.y = 0.36; // aerodynamic pitch angle
    pivot.add(blade);
    rotor.add(pivot);
  }
  disposables.push(bladeGeo);

  // 6. Plain rectangular matte ceiling light panels (soft white, no glow/bloom)
  const panelLightMat = new THREE.MeshBasicMaterial({ color: 0xf1f3f1 });
  const panelLightGeo = new THREE.PlaneGeometry(2.2, 0.72);
  disposables.push(panelLightMat, panelLightGeo);

  for (let x = -9; x <= 9; x += 3.6) {
    for (const z of [-1.5, 1.5]) {
      const panel = new THREE.Mesh(panelLightGeo, panelLightMat);
      panel.rotation.x = Math.PI / 2;
      panel.position.set(x, tunnelH - 0.02, z);
      group.add(panel);
    }
  }

  // Flat, even tunnel lighting (pure soft white, zero coloured tints, zero spotlights).
  // Hemisphere dropped from 1.35: the scene environment map now supplies
  // ambient bounce, so the old level would wash the tunnel out.
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x3b3f42, 0.85);
  group.add(hemiLight);

  const topKeyLight = new THREE.DirectionalLight(0xffffff, 1.15);
  topKeyLight.position.set(-2, 8, 3);
  group.add(topKeyLight);

  const fillLight = new THREE.DirectionalLight(0xffffff, 0.65);
  fillLight.position.set(4, 6, -4);
  group.add(fillLight);

  const update = (dt: number, windSpeedKmh: number) => {
    const vMetersPerSec = windSpeedKmh / 3.6;
    // Scroll rolling road backwards (+X direction under car)
    // Repeat = 9 over 7.2m => 1.25 repeats per meter
    beltTex.offset.x = (beltTex.offset.x - vMetersPerSec * dt * 0.22) % 1;
    // Spin outlet fan proportional to wind speed (calm, smooth angular velocity)
    rotor.rotation.x += dt * (1.2 + (windSpeedKmh / 160) * 5.2);
  };

  const dispose = () => {
    disposables.forEach((d) => d.dispose());
  };

  return { group, update, setCarShadowLength, dispose };
}
