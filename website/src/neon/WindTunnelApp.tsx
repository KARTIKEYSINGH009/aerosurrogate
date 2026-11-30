import React, { useCallback, useEffect, useRef, useState } from 'react';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  DEFAULT_DESIGN_PARAMS,
  DesignParamKey,
  DesignParams,
  OPTIMIZED_DESIGN_PARAMS,
  OPTIMIZER_RESULT,
  predictAero,
  SAMPLE_DESIGN,
} from './data/constants';
import { CarDisplayMode } from './scene/CarModels';
import { StagnationScreenPos, WindTunnelEngine } from './scene/WindTunnelEngine';
import { HUD } from './components/HUD';

export const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<WindTunnelEngine | null>(null);
  const morphRafRef = useRef<number | null>(null);

  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [motionPaused, setMotionPaused] = useState(false);

  const [scrollProgress, setScrollProgress] = useState(0);
  const [windSpeedKmh, setWindSpeedKmh] = useState(110);
  const [pressureMode, setPressureMode] = useState(false);

  const [wakeCdOverride, setWakeCdOverride] = useState<number | null>(null);
  const [designParams, setDesignParams] = useState<DesignParams>(DEFAULT_DESIGN_PARAMS);

  const [isOptimizing, setIsOptimizing] = useState(false);
  const [optimizerDone, setOptimizerDone] = useState(false);

  const [stagnationPos, setStagnationPos] = useState<StagnationScreenPos>({
    x: 0,
    y: 0,
    visible: false,
  });

  // Detect prefers-reduced-motion media query
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = (matches: boolean) => {
      setPrefersReducedMotion(matches);
      setMotionPaused(matches);
    };
    apply(mq.matches);
    const handler = (e: MediaQueryListEvent) => apply(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Derive active beat (0..5) and car swap (Hero in beats 0-2, Procedural in beats 3-5).
  // The Design Lab panel becomes active at scrollProgress 2.5 (round -> 3),
  // so the car swaps just before that (2.45), not after (2.65): at 2.65 the
  // panel was up while the F40 was still on screen.
  const activeBeat = Math.min(5, Math.max(0, Math.round(scrollProgress)));
  const carMode: CarDisplayMode = scrollProgress >= 2.45 ? 'procedural' : 'hero';

  // Compute live aero predictions from the in-browser ONNX joint MLP
  const designPred = predictAero(designParams);

  let effectiveCd: number = SAMPLE_DESIGN.predicted.cd;
  let effectiveCl: number = SAMPLE_DESIGN.predicted.cl;
  let effectiveArea: number = SAMPLE_DESIGN.predicted.frontalArea;

  if (carMode === 'hero') {
    effectiveCd = wakeCdOverride ?? SAMPLE_DESIGN.predicted.cd;
  } else if (optimizerDone && !isOptimizing) {
    effectiveCd = OPTIMIZER_RESULT.cd;
    effectiveCl = designPred.cl;
    effectiveArea = SAMPLE_DESIGN.predicted.frontalArea;
  } else {
    effectiveCd = designPred.cd;
    effectiveCl = designPred.cl;
    effectiveArea = designPred.frontalArea;
  }

  // Initialize persistent full-screen Three.js WindTunnelEngine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new WindTunnelEngine(canvas, (pos) => {
      setStagnationPos((prev) =>
        Math.abs(prev.x - pos.x) > 0.75 ||
        Math.abs(prev.y - pos.y) > 0.75 ||
        prev.visible !== pos.visible
          ? pos
          : prev,
      );
    });
    engineRef.current = engine;

    // Load the Draco-compressed Ferrari F40 hero car into the hero slot.
    // The model ships as base64 text (public/models/ferrari-f40.glb.b64),
    // decoded here and parsed, because the repo push tooling cannot carry
    // binary files. Likewise the Draco decoder runs in its JS form
    // (decoderConfig type 'js'): the .wasm decoder is binary too, so the
    // self-hosted /draco/draco_decoder.js is used instead. One-time load,
    // the JS decoder is slower than wasm but the car is decoded once.
    // The file is Z-up in mesh coords, but the Sketchfab root node already
    // rotates it -90 deg about X into Y-up, so in the scene the length runs
    // along Z with the nose at +Z. One Y turn of -90 deg points the nose to
    // -X, as the tunnel expects. (An extra X turn would double-rotate it
    // and stand it on its nose; the mesh-local frame must not be confused
    // with the scene frame.) The slot then normalizes it to ~4.52 m and
    // seats the tires flush on y = 0. Until it loads, the white
    // placeholder car stays in place; on failure it stays too.
    let heroLoadCancelled = false;
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath('/draco/');
    dracoLoader.setDecoderConfig({ type: 'js' });
    const gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(dracoLoader);
    fetch('/models/ferrari-f40.glb.b64')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then((b64) => {
        const bin = atob(b64.replace(/\s/g, ''));
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return gltfLoader.parseAsync(bytes.buffer, '');
      })
      .then((gltf) => {
        if (heroLoadCancelled) return;
        gltf.scene.rotation.y = -Math.PI / 2;
        engine.mountHeroGltf(gltf.scene);
      })
      .catch((err) => {
        console.error('Failed to load Ferrari F40 hero model:', err);
      });

    return () => {
      heroLoadCancelled = true;
      dracoLoader.dispose();
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Push reactive state into Three.js engine
  useEffect(() => {
    engineRef.current?.setState({
      scrollProgress,
      windSpeedKmh,
      cd: effectiveCd,
      pressureMode,
      carMode,
      designParams,
      motionPaused,
    });
  }, [
    scrollProgress,
    windSpeedKmh,
    effectiveCd,
    pressureMode,
    carMode,
    designParams,
    motionPaused,
  ]);

  // Continuous scroll -> camera beat progress [0..5]
  useEffect(() => {
    const computeProgress = () => {
      const sections = [0, 1, 2, 3, 4, 5].map((i) => document.getElementById(`beat-${i}`));
      if (!sections[0] || !sections[5]) return;

      const viewportMid = window.scrollY + window.innerHeight * 0.45;
      const centers = sections.map((el) => {
        if (!el) return 0;
        const rect = el.getBoundingClientRect();
        return window.scrollY + rect.top + rect.height * 0.45;
      });

      if (viewportMid <= centers[0]) {
        setScrollProgress(0);
        return;
      }
      if (viewportMid >= centers[5]) {
        setScrollProgress(5);
        return;
      }

      for (let i = 0; i < 5; i++) {
        if (viewportMid >= centers[i] && viewportMid <= centers[i + 1]) {
          const span = Math.max(1, centers[i + 1] - centers[i]);
          setScrollProgress(i + (viewportMid - centers[i]) / span);
          return;
        }
      }
    };

    computeProgress();
    window.addEventListener('scroll', computeProgress, { passive: true });
    window.addEventListener('resize', computeProgress);
    return () => {
      window.removeEventListener('scroll', computeProgress);
      window.removeEventListener('resize', computeProgress);
    };
  }, []);

  const handleDesignParamChange = useCallback((key: DesignParamKey, val: number) => {
    setOptimizerDone(false);
    setDesignParams((prev) => ({ ...prev, [key]: val }));
  }, []);

  const handleResetDesign = useCallback(() => {
    if (morphRafRef.current !== null) cancelAnimationFrame(morphRafRef.current);
    setIsOptimizing(false);
    setOptimizerDone(false);
    setWakeCdOverride(null);
    setDesignParams(DEFAULT_DESIGN_PARAMS);
  }, []);

  // 2-second visible 3D morph toward lowest-drag shape
  const handleRunOptimizer = useCallback(() => {
    if (morphRafRef.current !== null) cancelAnimationFrame(morphRafRef.current);
    setIsOptimizing(true);
    setOptimizerDone(false);

    if (motionPaused) {
      setDesignParams(OPTIMIZED_DESIGN_PARAMS);
      setIsOptimizing(false);
      setOptimizerDone(true);
      return;
    }

    const startParams = { ...designParams };
    const startTime = performance.now();
    const durationMs = 2000;

    const tick = (now: number) => {
      const raw = Math.min(1, (now - startTime) / durationMs);
      // Smooth cubic ease-in-out
      const t = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;

      const next: DesignParams = {
        diffuserAngle:
          startParams.diffuserAngle +
          (OPTIMIZED_DESIGN_PARAMS.diffuserAngle - startParams.diffuserAngle) * t,
        rearWindowAngle:
          startParams.rearWindowAngle +
          (OPTIMIZED_DESIGN_PARAMS.rearWindowAngle - startParams.rearWindowAngle) * t,
        windscreenAngle:
          startParams.windscreenAngle +
          (OPTIMIZED_DESIGN_PARAMS.windscreenAngle - startParams.windscreenAngle) * t,
        roofHeight:
          startParams.roofHeight +
          (OPTIMIZED_DESIGN_PARAMS.roofHeight - startParams.roofHeight) * t,
        carLength:
          startParams.carLength +
          (OPTIMIZED_DESIGN_PARAMS.carLength - startParams.carLength) * t,
        rampAngle:
          startParams.rampAngle +
          (OPTIMIZED_DESIGN_PARAMS.rampAngle - startParams.rampAngle) * t,
      };

      setDesignParams(next);

      if (raw < 1) {
        morphRafRef.current = requestAnimationFrame(tick);
      } else {
        morphRafRef.current = null;
        setIsOptimizing(false);
        setOptimizerDone(true);
      }
    };

    morphRafRef.current = requestAnimationFrame(tick);
  }, [designParams, motionPaused]);

  useEffect(() => {
    return () => {
      if (morphRafRef.current !== null) cancelAnimationFrame(morphRafRef.current);
    };
  }, []);

  const handleJumpToBeat = useCallback(
    (beatIdx: number) => {
      const el = document.getElementById(`beat-${beatIdx}`);
      if (!el) return;
      el.scrollIntoView({ behavior: motionPaused ? 'auto' : 'smooth', block: 'start' });
    },
    [motionPaused],
  );

  // Dim tunnel cleanly behind Section 6 panels (tunnel stays live underneath)
  const dimOpacity = Math.max(0, Math.min(0.62, (scrollProgress - 4.35) * 0.95));

  return (
    <>
      <div className="tunnel-canvas-wrap">
        <canvas
          ref={canvasRef}
          className="tunnel-canvas"
          tabIndex={0}
          role="img"
          aria-label="Interactive 3D wind tunnel simulation showing airflow streamlines over the car. Drag to orbit, scroll to fly through tunnel sections."
        />
      </div>

      <div
        className="tunnel-dim-scrim"
        style={{ opacity: dimOpacity }}
        aria-hidden="true"
      />

      <HUD
        activeBeat={activeBeat}
        scrollProgress={scrollProgress}
        windSpeedKmh={windSpeedKmh}
        onWindSpeedChange={setWindSpeedKmh}
        pressureMode={pressureMode}
        onTogglePressureMode={() => setPressureMode((p) => !p)}
        effectiveCd={effectiveCd}
        effectiveCl={effectiveCl}
        effectiveArea={effectiveArea}
        wakeCdOverride={wakeCdOverride}
        onWakeCdChange={setWakeCdOverride}
        designParams={designParams}
        onDesignParamChange={handleDesignParamChange}
        onResetDesign={handleResetDesign}
        isOptimizing={isOptimizing}
        optimizerDone={optimizerDone}
        onRunOptimizer={handleRunOptimizer}
        onJumpToBeat={handleJumpToBeat}
        stagnationPos={stagnationPos}
        prefersReducedMotion={prefersReducedMotion}
        motionPaused={motionPaused}
        onToggleMotion={() => setMotionPaused((p) => !p)}
      />
    </>
  );
};

export default App;
