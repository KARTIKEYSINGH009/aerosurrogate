import * as THREE from 'three';

interface CameraBeat {
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

/**
 * Six scroll beats keeping a narrow, steady 34 deg FOV with the car always in frame.
 * Coordinates: car nose at -X (-2.25), tail/wake at +X (+2.25 to +8), floor at Y=0.
 */
const CAMERA_BEATS: CameraBeat[] = [
  // 0. Test section (hero) — balanced 3/4 front-left showcase (orbits gently)
  {
    pos: new THREE.Vector3(-5.8, 2.05, 4.3),
    target: new THREE.Vector3(0.15, 0.72, 0.0),
  },
  // 1. Nose — front-left close view; nose & stagnation point framed left of equation panel
  {
    pos: new THREE.Vector3(-5.4, 1.15, 2.35),
    target: new THREE.Vector3(-1.35, 0.62, -0.35),
  },
  // 2. Roof and wake — elevated rear-quarter showcasing roof separation, diffuser & wake
  {
    pos: new THREE.Vector3(3.15, 2.05, 4.35),
    target: new THREE.Vector3(1.85, 0.78, -0.35),
  },
  // 3. Design Lab — clean 3/4 side overview shifted left so right-hand sliders stay clear
  {
    pos: new THREE.Vector3(-3.3, 1.75, 5.1),
    target: new THREE.Vector3(0.65, 0.76, 0.0),
  },
  // 4. Optimizer — crisp low side-rear angle highlighting morphing profile & collapsing wake
  {
    pos: new THREE.Vector3(1.2, 1.45, 5.25),
    target: new THREE.Vector3(0.85, 0.74, 0.0),
  },
  // 5. Results and dataset — calm longitudinal tunnel view behind dimmed scrim
  {
    pos: new THREE.Vector3(-7.4, 2.25, 2.65),
    target: new THREE.Vector3(0.8, 0.9, 0.0),
  },
];

export class ScrollOrbitCameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private currentPos = CAMERA_BEATS[0].pos.clone();
  private currentTarget = CAMERA_BEATS[0].target.clone();

  private orbitYaw = 0;
  private orbitPitch = 0;
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private lastScrollProgress = 0;
  private heroOrbitAngle = 0;

  private aspect = 1.6;
  // Portrait framing: 0 on landscape, grows toward ~0.54 on a phone
  // (390x844, aspect 0.46). Drives the wider FOV and the pull-back below.
  private portraitBoost = 0;
  private distFactor = 1;

  private tmpPos = new THREE.Vector3();
  private tmpTarget = new THREE.Vector3();
  private tmpOffset = new THREE.Vector3();
  private tmpSpherical = new THREE.Spherical();

  constructor(aspect: number) {
    // Narrow, steady FOV — no fish-eye, no zoom punch-ins
    this.camera = new THREE.PerspectiveCamera(34, aspect, 0.1, 60);
    this.setAspect(aspect);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentTarget);
  }

  setAspect(aspect: number) {
    this.aspect = aspect;
    this.camera.aspect = aspect;
    // Portrait (width < height): the 34 deg desktop FOV sees only a
    // ~16 deg horizontal slice on a phone, so the 4.5 m car fills and
    // clips the frame. Widen the vertical FOV (up to ~69 deg at
    // 390x844) and pull the camera back along its view ray (~1.32x)
    // so the whole car fits with margin. Landscape is untouched:
    // aspect >= 1 keeps FOV 34 and distFactor 1 exactly.
    this.portraitBoost = aspect < 1 ? 1 - aspect : 0;
    this.camera.fov = 34 + this.portraitBoost * 65;
    this.distFactor = 1 + this.portraitBoost * 0.6;
    this.camera.updateProjectionMatrix();
  }

  onPointerDown(clientX: number, clientY: number) {
    this.isDragging = true;
    this.lastPointerX = clientX;
    this.lastPointerY = clientY;
  }

  onPointerMove(clientX: number, clientY: number) {
    if (!this.isDragging) return;
    const dx = clientX - this.lastPointerX;
    const dy = clientY - this.lastPointerY;
    this.lastPointerX = clientX;
    this.lastPointerY = clientY;

    this.orbitYaw -= dx * 0.0055;
    this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch - dy * 0.004, -0.32, 0.42);
  }

  onPointerUp() {
    this.isDragging = false;
  }

  /**
   * Advances camera flight smoothly along scrollProgress in [0, 5].
   * Scrolling decays any manual orbit offset back to the flight path.
   */
  update(dt: number, scrollProgress: number, reducedMotion: boolean) {
    const clamped = THREE.MathUtils.clamp(scrollProgress, 0, CAMERA_BEATS.length - 1);
    const scrollDelta = Math.abs(clamped - this.lastScrollProgress);
    this.lastScrollProgress = clamped;

    // Return smoothly to flight path whenever user scrolls again
    if (!this.isDragging && scrollDelta > 0.0004) {
      const decay = 1 - Math.exp(-dt * 7.5);
      this.orbitYaw = THREE.MathUtils.lerp(this.orbitYaw, 0, decay);
      this.orbitPitch = THREE.MathUtils.lerp(this.orbitPitch, 0, decay);
    }

    const segIdx = Math.min(CAMERA_BEATS.length - 2, Math.floor(clamped));
    const localT = clamped - segIdx;
    // Cubic smoothstep for calm, eased beat-to-beat flight
    const easedT = localT * localT * (3 - 2 * localT);

    const a = CAMERA_BEATS[segIdx];
    const b = CAMERA_BEATS[segIdx + 1];

    this.tmpPos.lerpVectors(a.pos, b.pos, easedT);
    this.tmpTarget.lerpVectors(a.target, b.target, easedT);

    // Gentle continuous slow orbit in Beat 0 (Hero Test Section)
    if (!reducedMotion && clamped < 0.85) {
      const heroWeight = 1 - THREE.MathUtils.smoothstep(clamped, 0.05, 0.85);
      this.heroOrbitAngle += dt * 0.095;
      const yaw = Math.sin(this.heroOrbitAngle) * 0.24 * heroWeight;
      this.applyOrbitOffset(this.tmpPos, this.tmpTarget, yaw, 0);
    }

    // Apply user's interactive drag-orbit offset
    if (Math.abs(this.orbitYaw) > 0.0001 || Math.abs(this.orbitPitch) > 0.0001) {
      this.applyOrbitOffset(this.tmpPos, this.tmpTarget, this.orbitYaw, this.orbitPitch);
    }

    // Portrait framing: pull the camera back along its view ray so the
    // whole car fits a narrow frame. Applied every frame from setAspect,
    // so resize / orientation change reframes immediately.
    if (this.distFactor > 1) {
      this.tmpOffset.copy(this.tmpPos).sub(this.tmpTarget).multiplyScalar(this.distFactor);
      this.tmpPos.copy(this.tmpTarget).add(this.tmpOffset);
    }

    // Clamp camera strictly inside tunnel walls so wall planes never clip
    this.tmpPos.x = THREE.MathUtils.clamp(this.tmpPos.x, -11.5, 10.5);
    this.tmpPos.y = THREE.MathUtils.clamp(this.tmpPos.y, 0.55, 4.1);
    this.tmpPos.z = THREE.MathUtils.clamp(this.tmpPos.z, -4.8, 4.8);

    const followAlpha = reducedMotion ? 1 : 1 - Math.exp(-dt * 8.5);
    this.currentPos.lerp(this.tmpPos, followAlpha);
    this.currentTarget.lerp(this.tmpTarget, followAlpha);

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentTarget);
  }

  private applyOrbitOffset(
    pos: THREE.Vector3,
    target: THREE.Vector3,
    yaw: number,
    pitch: number,
  ) {
    this.tmpOffset.copy(pos).sub(target);
    this.tmpSpherical.setFromVector3(this.tmpOffset);
    this.tmpSpherical.theta += yaw;
    this.tmpSpherical.phi = THREE.MathUtils.clamp(
      this.tmpSpherical.phi + pitch,
      0.42,
      Math.PI * 0.48,
    );
    this.tmpOffset.setFromSpherical(this.tmpSpherical);
    pos.copy(target).add(this.tmpOffset);
  }

  projectToScreen(
    worldPoint: THREE.Vector3,
    width: number,
    height: number,
  ): { x: number; y: number; visible: boolean } {
    const v = worldPoint.clone().project(this.camera);
    const visible = v.z >= -1 && v.z <= 1;
    return {
      x: (v.x * 0.5 + 0.5) * width,
      y: (-v.y * 0.5 + 0.5) * height,
      visible,
    };
  }
}
