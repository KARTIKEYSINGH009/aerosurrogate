/**
 * Embedded wind-tunnel engine for the AeroSurrogate site.
 *
 * Ported from the Next.js site's src/neon/scene/WindTunnelEngine.ts with one
 * change: the original is a full-screen experience sized to the window; this
 * one renders into a contained canvas sized to its parent element, so it can
 * live inside the Virtual Wind Tunnel section.
 *
 * The car is now a single Ferrari 458 Italia (FFD, src/lib/ffd.ts): the F40
 * hero car and the morphing procedural car are gone. The 458 deforms live
 * from the 6 Design Lab sliders, its wheels spin on their car-space axle,
 * and the ribbon smoke rides the 458's measured deformed surface instead
 * of an analytical envelope.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DesignParams, DEFAULT_DESIGN_PARAMS } from '../data/constants';
import { createFfdCarRig, type FfdCarRig } from '@/lib/ffd';
import { createTunnelEnvironment, TunnelRig } from './TunnelEnvironment';
import { createAirflowSystem, AirflowRig } from './AirflowSystem';
import { ScrollOrbitCameraRig } from './CameraRig';

export interface EngineStateInput {
  scrollProgress: number;
  windSpeedKmh: number;
  cd: number;
  pressureMode: boolean;
  designParams: DesignParams;
  motionPaused: boolean;
}

export interface StagnationScreenPos {
  x: number;
  y: number;
  visible: boolean;
}

export class WindTunnelEngine {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private cameraRig: ScrollOrbitCameraRig;
  private tunnel: TunnelRig;
  private airflow: AirflowRig;
  private car: FfdCarRig;

  private canvas: HTMLCanvasElement;
  private envTexture: THREE.Texture | null = null;
  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;
  private stagnationWorld = new THREE.Vector3(-2.26, 0.46, 0);
  private resizeObserver: ResizeObserver | null = null;

  private state: EngineStateInput = {
    scrollProgress: 0,
    windSpeedKmh: 110,
    cd: 0.25,
    pressureMode: false,
    designParams: DEFAULT_DESIGN_PARAMS,
    motionPaused: false,
  };

  private onStagnationMove?: (pos: StagnationScreenPos) => void;
  private disposed = false;

  constructor(
    canvas: HTMLCanvasElement,
    onStagnationMove?: (pos: StagnationScreenPos) => void,
  ) {
    this.canvas = canvas;
    this.onStagnationMove = onStagnationMove;

    const parent = canvas.parentElement;
    const cw = parent?.clientWidth ?? window.innerWidth;
    const ch = parent?.clientHeight ?? window.innerHeight;
    const isMobile = cw <= 768;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2));
    this.renderer.setSize(cw, ch, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Photographic tone mapping (was NoToneMapping: flat, clipped whites).
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1b1d1f);

    // Studio environment map: RoomEnvironment through PMREM gives the 458
    // paint something real to reflect. The GLB paint has roughness ~0, so
    // with flat lights only it had nothing to reflect and read as flat
    // red plastic. environmentIntensity stays low so the tunnel itself
    // stays dark; the env map is for reflections, not fill light.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = envRT.texture;
    this.envTexture = envRT.texture;
    this.scene.environmentIntensity = 0.5;
    pmrem.dispose();

    this.cameraRig = new ScrollOrbitCameraRig(cw / Math.max(1, ch));

    this.tunnel = createTunnelEnvironment();
    this.scene.add(this.tunnel.group);

    // The one car: Ferrari 458 Italia, FFD-deformed from the sliders.
    // The GLB is mounted by Tunnel3D once it loads; until then the tunnel
    // renders empty (the smoke falls back to the analytical profile).
    this.car = createFfdCarRig();
    this.scene.add(this.car.root);

    this.airflow = createAirflowSystem(isMobile);
    this.scene.add(this.airflow.group);

    this.bindEvents();
    if (parent && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(parent);
    }
    this.lastTime = performance.now();

    // Render initial frame immediately (supports static reduced-motion view)
    this.stepFrame(0.016, true);
    this.loop(performance.now());
  }

  /**
   * Public hook for the Ferrari 458 Italia glTF. Registers the FFD snapshot
   * (undeformed vertices + wheel nodes) so the sliders can deform it.
   */
  public mountCarGltf(gltfScene: THREE.Object3D) {
    this.car.mountGltf(gltfScene);
    // Apply the current slider state to the freshly mounted car.
    this.car.updateGeometry(this.state.designParams);
  }

  public setState(partial: Partial<EngineStateInput>) {
    const prevParams = this.state.designParams;
    this.state = { ...this.state, ...partial };

    if (this.state.designParams !== prevParams) {
      this.car.updateGeometry(this.state.designParams);
    }

    // If paused (prefers-reduced-motion), re-render single static frame on control/scroll changes
    if (this.state.motionPaused) {
      this.stepFrame(0, true);
    }
  }

  private bindEvents() {
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
  }

  private handleResize = () => {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    if (w === 0 || h === 0) return;
    this.cameraRig.setAspect(w / h);
    this.renderer.setSize(w, h, false);
    if (this.state.motionPaused) {
      this.stepFrame(0, true);
    }
  };

  private handlePointerDown = (e: PointerEvent) => {
    this.cameraRig.onPointerDown(e.clientX, e.clientY);
  };

  private handlePointerMove = (e: PointerEvent) => {
    this.cameraRig.onPointerMove(e.clientX, e.clientY);
    if (this.state.motionPaused) {
      this.stepFrame(0, true);
    }
  };

  private handlePointerUp = () => {
    this.cameraRig.onPointerUp();
  };

  private stepFrame(dt: number, forceAirflowCompute: boolean) {
    const {
      scrollProgress,
      windSpeedKmh,
      cd,
      pressureMode,
      designParams,
      motionPaused,
    } = this.state;

    const effectiveDt = motionPaused ? 0 : Math.min(dt, 0.05);
    this.elapsed += effectiveDt;

    if (!motionPaused) {
      this.tunnel.update(effectiveDt, windSpeedKmh);

      // Rotate the 458's wheels in sync with rolling road speed (bottom
      // moves +X). The FFD rig's wheel pivots spin on their car-space axle
      // (local X); the calibrator spins them the same way.
      const vMs = windSpeedKmh / 3.6;
      // 458 tire radius ~0.34 m (wheel centre height 0.358 m).
      const wheelOmega = (vMs / 0.34) * 0.25;
      for (const w of this.car.wheels) {
        w.rotation.x -= wheelOmega * effectiveDt;
      }
    }

    if (!motionPaused || forceAirflowCompute) {
      this.airflow.update({
        dt: effectiveDt,
        elapsed: this.elapsed,
        windSpeedKmh,
        cd,
        pressureMode,
        designParams,
        surfaceProfile: this.car.surfaceProfile,
        camera: this.cameraRig.camera,
      });
    }

    this.cameraRig.update(Math.min(dt || 0.016, 0.05), scrollProgress, motionPaused);

    // Contact shadow follows the 458's deformed length (longtail stretch
    // extends the rear, so the shadow grows with car length).
    const halfLen = this.car.halfLength;
    this.tunnel.setCarShadowLength(halfLen);

    if (this.onStagnationMove) {
      const parent = this.canvas.parentElement;
      const w = parent?.clientWidth ?? window.innerWidth;
      const h = parent?.clientHeight ?? window.innerHeight;
      this.stagnationWorld.set(-halfLen, 0.44, 0);
      const screen = this.cameraRig.projectToScreen(this.stagnationWorld, w, h);
      this.onStagnationMove(screen);
    }

    this.renderer.render(this.scene, this.cameraRig.camera);
  }

  private loop = (now: number) => {
    if (this.disposed) return;
    const dt = (now - this.lastTime) / 1000;
    this.lastTime = now;

    if (!this.state.motionPaused) {
      this.stepFrame(dt, false);
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  public dispose() {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.tunnel.dispose();
    this.airflow.dispose();
    if (this.envTexture) this.envTexture.dispose();
    this.renderer.dispose();
  }
}
