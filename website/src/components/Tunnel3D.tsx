import { useEffect, useRef } from "react";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { WindTunnelEngine } from "@/neon/scene/WindTunnelEngine";
import type { DesignParams } from "@/neon/data/constants";

export type TunnelMode = "hero" | "design";

const HERO_BEAT = 0; // Test section — sports coupe showcase, gentle slow orbit
const DESIGN_BEAT = 3; // Design Lab — clean 3/4 side overview

/**
 * The real 3D wind tunnel, embedded in the Virtual Wind Tunnel section.
 * One car everywhere: the de-logoed sports coupe, loaded as a base64 GLB
 * from public/models/ (hosted by us, never a CDN) and deformed live by the
 * FFD engine (src/lib/ffd.ts) from the 6 Design Lab sliders. There is no
 * car swap: the mode only flies the camera between the hero beat and the
 * Design Lab beat. Ribbon smoke streamflow, rolling road, outlet fan, and
 * the real ONNX numbers stay.
 */
export default function Tunnel3D({
  designParams,
  cd,
  windSpeedKmh,
  mode,
  motionPaused,
}: {
  designParams: DesignParams;
  cd: number;
  windSpeedKmh: number;
  mode: TunnelMode;
  motionPaused: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<WindTunnelEngine | null>(null);
  const flightRef = useRef(0);
  const liveRef = useRef({ designParams, cd, windSpeedKmh, mode, motionPaused });
  liveRef.current = { designParams, cd, windSpeedKmh, mode, motionPaused };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new WindTunnelEngine(canvas);
    engineRef.current = engine;
    // Debug hook for screenshot verification (no other use): exposes the
    // engine so the FFD rig's measured surface profile and half-length can
    // be read back to prove the mesh actually deforms.
    (window as unknown as { __windTunnelEngine?: WindTunnelEngine }).__windTunnelEngine = engine;

    // Load the de-logoed sports coupe. The GLB ships as
    // base64 text (public/models/ford-mustang-gt-2016.glb.b64), decoded here with
    // atob, because the GitHub push tool only carries UTF-8 text and
    // cannot ship the binary .glb. The model is a 2016 coupe with all
    // badges and lettering removed; the file itself is pre-rotated so the
    // nose faces -Z and scaled to ~4.78 m, matching the FFD car-space
    // convention. The Draco decoder runs in its JS form
    // (decoderConfig type 'js'): the .wasm decoder is binary too, so
    // the self-hosted /draco/draco_decoder.js is used.
    let carLoadCancelled = false;
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath("/draco/");
    dracoLoader.setDecoderConfig({ type: "js" });
    const gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(dracoLoader);
    fetch("/models/ford-mustang-gt-2016.glb.b64")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then((b64) => {
        const bin = atob(b64.trim());
        const buf = new ArrayBuffer(bin.length);
        const bytes = new Uint8Array(buf);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return gltfLoader.parseAsync(buf, "");
      })
      .then((gltf) => {
        if (carLoadCancelled) return;
        engine.mountCarGltf(gltf.scene);
        // Debug hook for screenshot verification (no other use).
        (window as unknown as { __ffdCarLoaded?: boolean }).__ffdCarLoaded = true;
      })
      .catch((err) => {
        console.error("Failed to load sports coupe model:", err);
      });

    // Camera flight: ease scrollProgress toward the mode's beat. When
    // motion is paused, only push state when the target actually changes,
    // so the engine renders one static frame instead of re-rendering
    // every frame. The lerp uses the real elapsed time, not the
    // frame-clamped dt: on a slow device (or software rendering) frames
    // can be seconds apart, and a dt clamped to 0.05 s would make the
    // flight crawl in frame time instead of real time. The exponential
    // approach is unconditionally stable, so a large dt just snaps
    // progress to the target.
    let progress = HERO_BEAT;
    let lastSent = -1;
    let last = performance.now();
    const fly = (now: number) => {
      const dt = Math.min(1, Math.max(0, (now - last) / 1000));
      last = now;
      const { mode: m, motionPaused: paused } = liveRef.current;
      const target = m === "design" ? DESIGN_BEAT : HERO_BEAT;
      if (paused) {
        progress = target;
      } else {
        progress += (target - progress) * (1 - Math.exp(-dt * 2.5));
        if (Math.abs(target - progress) < 0.002) progress = target;
      }
      if (!paused || progress !== lastSent) {
        engine.setState({ scrollProgress: progress });
        lastSent = progress;
      }
      flightRef.current = requestAnimationFrame(fly);
    };
    flightRef.current = requestAnimationFrame(fly);

    return () => {
      carLoadCancelled = true;
      cancelAnimationFrame(flightRef.current);
      dracoLoader.dispose();
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Push live state into the engine (design params, Cd, wind, motion).
  useEffect(() => {
    engineRef.current?.setState({
      designParams,
      cd,
      windSpeedKmh,
      motionPaused,
    });
  }, [designParams, cd, windSpeedKmh, motionPaused]);

  return (
    <div
      className="relative aspect-[16/9] min-h-[320px] w-full overflow-hidden rounded-lg border border-chamber-line bg-chamber sm:aspect-[16/7]"
    >
      <canvas ref={canvasRef} className="block h-full w-full" aria-label="Real 3D wind tunnel: sports coupe with smoke ribbons flowing over the body. Drag to orbit." />
      <div className="label pointer-events-none absolute inset-0 text-inverse/60">
        <span className="absolute left-3 top-3">V∞ {windSpeedKmh} km/h · 3D · Sports Coupe</span>
        <span className="absolute right-3 top-3 hidden sm:block">Ribbon smoke · live</span>
        <span className="absolute bottom-3 left-3 hidden sm:block">Fig. 02 — test section 04</span>
        <span className="absolute bottom-3 right-3 text-accent-light">Live · browser inference</span>
      </div>
    </div>
  );
}
