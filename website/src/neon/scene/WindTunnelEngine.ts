import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DesignParams, DEFAULT_DESIGN_PARAMS } from '../data/constants';
import {
  CarDisplayMode,
  createHeroCarRig,
  createProceduralCarRig,
  HeroCarRig,
  ProceduralCarRig,
} from './CarModels';
import { createTunnelEnvironment, TunnelRig } from './TunnelEnvironment';
import { createAirflowSystem, AirflowRig } from './AirflowSystem';
import { ScrollOrbitCameraRig } from './CameraRig';

export interface EngineStateInput {
  scrollProgress: number;
  windSpeedKmh: number;
  cd: number;
  pressureMode: boolean;
  carMode: CarDisplayMode;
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
  private heroCar: HeroCarRig;
  private proceduralCar: ProceduralCarRig;

  private canvas: HTMLCanvasElement;
  private envTexture: THREE.Texture | null = null;
  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;
  private stagnationWorld = new THREE.Vector3(-2.26, 0.46, 0);

  private state: EngineStateInput = {
    scrollProgress: 0,
    windSpeedKmh: 110,
    cd: 0.25,
    pressureMode: false,
    carMode: 'hero',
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

    const isMobile = window.innerWidth <= 768;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Photographic tone mapping (was NoToneMapping: flat, clipped whites).
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1b1d1f);

    // Studio environment map: RoomEnvironment through PMREM gives the F40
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

    this.cameraRig = new ScrollOrbitCameraRig(window.innerWidth / window.innerHeight);

    this.tunnel = createTunnelEnvironment();
    this.scene.add(this.tunnel.group);

    this.heroCar = createHeroCarRig();
    this.scene.add(this.heroCar.root);

    this.proceduralCar = createProceduralCarRig();
    this.proceduralCar.root.visible = false;
    this.scene.add(this.proceduralCar.root);

    this.airflow = createAirflowSystem(isMobile);
    this.scene.add(this.airflow.group);

    this.bindEvents();
    this.lastTime = performance.now();

    // Render initial frame immediately (supports static reduced-motion view)
    this.stepFrame(0.016, true);
    this.loop(performance.now());
  }

  /**
   * Public hook for the compressed Ferrari F40 glTF hero car.
   */
  public mountHeroGltf(gltfScene: THREE.Object3D) {
    this.heroCar.mountHeroGltf(gltfScene);
  }

  public setState(partial: Partial<EngineStateInput>) {
    const prevMode = this.state.carMode;
    const prevParams = this.state.designParams;
    this.state = { ...this.state, ...partial };

    if (this.state.carMode !== prevMode) {
      this.heroCar.root.visible = this.state.carMode === 'hero';
      this.proceduralCar.root.visible = this.state.carMode === 'procedural';
    }

    if (this.state.designParams !== prevParams) {
      this.proceduralCar.updateGeometry(this.state.designParams);
    }

    // If paused (prefers-reduced-motion), re-render single static frame on control/scroll changes
    if (this.state.motionPaused) {
      this.stepFrame(0, true);
    }
  }

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
  }

  private handleResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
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
      carMode,
      designParams,
      motionPaused,
    } = this.state;

    const effectiveDt = motionPaused ? 0 : Math.min(dt, 0.05);
    this.elapsed += effectiveDt;

    if (!motionPaused) {
      this.tunnel.update(effectiveDt, windSpeedKmh);

      // Rotate wheels in sync with rolling road speed (bottom moves +X)
      const vMs = windSpeedKmh / 3.6;
      // Real F40 tire radius 0.335 m (placeholder radius was 0.345 m).
      const wheelOmega = (vMs / 0.335) * 0.25;
      const activeWheels = carMode === 'hero' ? this.heroCar.wheels : this.proceduralCar.wheels;
      for (const w of activeWheels) {
        w.rotation.z += wheelOmega * effectiveDt;
      }
    }

    if (!motionPaused || forceAirflowCompute) {
      this.airflow.update({
        dt: effectiveDt,
        elapsed: this.elapsed,
        windSpeedKmh,
        cd,
        pressureMode,
        carMode,
        designParams,
      });
    }

    this.cameraRig.update(Math.min(dt || 0.016, 0.05), scrollProgress, motionPaused);

    // Contact shadow follows the active car's length (hero 4.52 m, or the
    // procedural car as its sliders morph it).
    const halfLen = carMode === 'hero' ? 2.26 : 2.24 + (designParams.carLength / 1000) * 0.5;
    this.tunnel.setCarShadowLength(halfLen);

    if (this.onStagnationMove) {
      this.stagnationWorld.set(-halfLen, 0.44, 0);
      const screen = this.cameraRig.projectToScreen(
        this.stagnationWorld,
        window.innerWidth,
        window.innerHeight,
      );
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
    window.removeEventListener('resize', this.handleResize);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.tunnel.dispose();
    this.airflow.dispose();
    if (this.envTexture) this.envTexture.dispose();
    this.renderer.dispose();
  }
}
