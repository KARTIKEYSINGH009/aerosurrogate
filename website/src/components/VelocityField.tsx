import { useEffect, useRef, useState } from "react";
import { usePrefersReducedMotion } from "@/lib/hooks";

/**
 * Hero CFD-style flow visualization. Canvas streamlines flow left to right
 * over a simple dark car silhouette, like smoke or water in a wind tunnel:
 * the flow speeds up over the roof and separates into a turbulent wake
 * behind the rear deck.
 *
 * Three modes of the same schematic visualization (tabs at the top):
 *  - Velocity: streamlines + a velocity contour, colored by local flow
 *    speed on a blue → cyan → green → yellow → red scale, with a colorbar
 *    (Velocity, m/s) on the right.
 *  - Pressure: the same flow shaded by an illustrative Cp field
 *    (stagnation at the nose, suction over the roof, mild wake deficit),
 *    with a Cp colorbar. NOT real CFD pressure.
 *  - Streamlines: plain cobalt/slate streamlines, no color fill.
 *
 * COLOR SCALE NOTE: the colorbar spans the schematic field's own range,
 * 0 to 1.42 × freestream (the roof-acceleration peak of the speed model),
 * in m/s — at 110 km/h that is 0–45 m/s. The freestream is therefore NOT
 * the top color; the roof is. This is the standard CFD-plot convention
 * (the bar spans the data range in the field) and it is what makes the
 * far field read blue and the roof read red, like the reference. The
 * scale is derived from the model's own field max, not invented.
 *
 * This is a flow VISUALIZATION, not a CFD result and not a wind tunnel
 * measurement. The probe HUD is a visualization probe: P_aero is the
 * live closed form P = ½ρ·Cd·A·v³ with the LIVE Cd and area from the
 * geometry state, and Cp is a probe-local coefficient from the flow
 * field, not a measured pressure tap.
 *
 * Controls: play/pause starts and stops the animation; the speed slider
 * (60–160 km/h) scales particle velocity and streak length and drives
 * the probe HUD values. The Cd chip shows the LIVE Cd from the geometry
 * state. No 3D model in the hero; the only 3D car on the page is in the
 * wind tunnel section. Animation pauses under prefers-reduced-motion.
 */

function getBodyY(xn: number): number {
  const c = Math.max(0.18, Math.min(0.82, xn));
  if (c < 0.35) return 0.69 - 0.12 * Math.pow((c - 0.18) / 0.17, 0.72);
  if (c < 0.49) {
    const t = (c - 0.35) / 0.14;
    return 0.57 - 0.16 * (t * t * (3 - 2 * t));
  }
  if (c < 0.65) return 0.41;
  return 0.41 + 0.18 * Math.pow((c - 0.65) / 0.17, 1.15);
}

function getFlowEnvelopeY(xn: number): number {
  if (xn >= 0.18 && xn <= 0.82) return getBodyY(xn);
  if (xn < 0.18) {
    const t = Math.min(1, (0.18 - xn) / 0.14);
    const s = t * t * (3 - 2 * t);
    return 0.69 * (1 - s) + 0.7 * s;
  }
  const t = Math.min(1, (xn - 0.82) / 0.14);
  const s = t * t * (3 - 2 * t);
  return 0.59 * (1 - s) + 0.63 * s;
}

/** Normalised streamline height for a lane `off` above the body. */
function streamlineY(xn: number, off: number): number {
  const envY = getFlowEnvelopeY(xn);
  const freeY = 0.69 - off * 1.22;
  const inf = Math.max(0.22, 1 - off * 1.85);
  return (envY - off * 0.86) * inf + freeY * (1 - inf);
}

/**
 * Local speed as a fraction of freestream, at a point (xn, yn) in
 * normalised stage coordinates (yn 0 top, 1 bottom, ground at 0.80).
 * Freestream 1.0; accelerates over the roof (peak 1.42); fast under the
 * car (1.18); slow in the separated wake (0.42, recovering downstream).
 * Used by the contour, the streamline colors, and the particle advance,
 * so the picture and the motion agree.
 */
function velocityFactor(xn: number, yn: number): number {
  if (xn > 0.82) {
    const d = Math.min(1, (xn - 0.82) / 0.16);
    const wake = 0.42 + 0.28 * d;
    // Above the rear deck the flow recovers toward freestream, so the
    // wake boundary reads as a soft diagonal, not a hard vertical seam.
    const yDeck = 0.59;
    const above = Math.max(0, Math.min(1, (yDeck - yn) / 0.25));
    return wake + (1.0 - wake) * above * 0.7;
  }
  if (xn < 0.18) return 1.0;
  const yTop = getBodyY(xn);
  if (yn < yTop) {
    const h = yTop - yn;
    const roof = Math.exp(-Math.pow((xn - 0.5) / 0.24, 2));
    const near = Math.exp(-h / 0.1);
    return 1 + 0.42 * roof * near;
  }
  if (yn > 0.745) return 1.18;
  return 0; // inside the body (covered by the silhouette)
}

/** Illustrative Cp field. NOT real CFD pressure. */
function cpField(xn: number, yn: number): number {
  if (xn > 0.82) {
    // Wake deficit, recovering toward freestream above the rear deck.
    const yDeck = 0.59;
    const above = Math.max(0, Math.min(1, (yDeck - yn) / 0.25));
    return -0.15 * (1 - above * 0.7);
  }
  if (xn < 0.18) return 0;
  const yTop = getBodyY(xn);
  if (yn < yTop) {
    const h = yTop - yn;
    const decay = Math.exp(-h / 0.12);
    const stag = Math.exp(-Math.pow((xn - 0.18) / 0.05, 2));
    const suction = -0.6 * Math.exp(-Math.pow((xn - 0.5) / 0.22, 2));
    return Math.max(-0.7, Math.min(1, (stag + suction) * decay));
  }
  if (yn > 0.745) return 0.05;
  return 0;
}

const FIELD_MAX_FACTOR = 1.42; // peak of velocityFactor (roof)

type RGB = [number, number, number];
const JET_STOPS: [number, RGB][] = [
  [0, [0, 0, 143]],
  [0.15, [0, 80, 255]],
  [0.35, [0, 200, 255]],
  [0.5, [0, 220, 120]],
  [0.65, [180, 230, 0]],
  [0.8, [255, 200, 0]],
  [0.9, [255, 80, 0]],
  [1, [200, 0, 0]],
];
const JET_GRADIENT =
  "linear-gradient(to top, rgb(0,0,143) 0%, rgb(0,80,255) 15%, rgb(0,200,255) 35%, rgb(0,220,120) 50%, rgb(180,230,0) 65%, rgb(255,200,0) 80%, rgb(255,80,0) 90%, rgb(200,0,0) 100%)";
const CP_GRADIENT =
  "linear-gradient(to top, rgb(0,90,200) 0%, rgb(255,255,255) 41%, rgb(200,0,0) 100%)";

function lerpStops(stops: [number, RGB][], t: number): RGB {
  const c = Math.max(0, Math.min(1, t));
  for (let i = 1; i < stops.length; i++) {
    if (c <= stops[i][0]) {
      const [t0, c0] = stops[i - 1];
      const [t1, c1] = stops[i];
      const f = (c - t0) / (t1 - t0 || 1);
      return [
        c0[0] + (c1[0] - c0[0]) * f,
        c0[1] + (c1[1] - c0[1]) * f,
        c0[2] + (c1[2] - c0[2]) * f,
      ];
    }
  }
  return stops[stops.length - 1][1];
}

function jet(t: number): RGB {
  return lerpStops(JET_STOPS, t);
}

function cpColor(cp: number): RGB {
  const t = Math.max(0, Math.min(1, (cp + 0.7) / 1.7));
  if (t < 0.41) {
    const f = t / 0.41;
    return [0 + 255 * f, 90 + 165 * f, 200 + 55 * f];
  }
  const f = (t - 0.41) / 0.59;
  return [255 - 55 * f, 255 - 255 * f, 255 - 255 * f];
}

function mixWhite(c: RGB, f: number): RGB {
  return [c[0] + (255 - c[0]) * f, c[1] + (255 - c[1]) * f, c[2] + (255 - c[2]) * f];
}

function rgba(c: RGB, a: number): string {
  return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

type Mode = "velocity" | "pressure" | "streamlines";

type Particle = {
  off: number; // lane offset above the body (0.02..0.36)
  x: number; // px position along the canvas
  mul: number; // per-particle speed multiplier 0.85..1.15
  seed: number; // random phase for the wake wobble
  under: boolean; // underbody lane (hidden behind the silhouette)
  cobalt: boolean; // cobalt streak vs slate streak (streamlines mode)
};

export default function VelocityField({
  liveCd,
  liveArea,
}: {
  liveCd: number;
  liveArea: number;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reduced = usePrefersReducedMotion();
  const [mode, setMode] = useState<Mode>("velocity");
  const [speedKmh, setSpeedKmh] = useState(110);
  const [playing, setPlaying] = useState(!reduced);
  const [hud, setHud] = useState("PROBE x/L 0.50 · Cp -0.18 · P_aero 9.81 kW");
  const stateRef = useRef({
    time: 0,
    speedKmh: 110,
    mode: "velocity" as Mode,
    playing: !reduced,
    dirty: true,
    pointer: { x: 0.52, y: 0.55, active: false },
    particles: [] as Particle[],
    liveCd: 0.2557,
    liveArea: 2.1966,
    contourKey: "",
    contour: null as HTMLCanvasElement | null,
  });
  const updateHudRef = useRef(() => {});
  const drawRef = useRef(() => {});
  stateRef.current.speedKmh = speedKmh;
  stateRef.current.mode = mode;
  stateRef.current.playing = playing;
  stateRef.current.liveCd = liveCd;
  stateRef.current.liveArea = liveArea;

  // Redraw the static frame when the mode or speed changes while paused.
  useEffect(() => {
    stateRef.current.dirty = true;
  }, [mode, speedKmh]);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const updateHud = () => {
      const s = stateRef.current;
      const vMs = s.speedKmh / 3.6;
      const pKw = (0.5 * 1.225 * s.liveCd * s.liveArea * Math.pow(vMs, 3)) / 1000;
      const xNorm = s.pointer.active
        ? Math.max(0, Math.min(1, (s.pointer.x - 0.18) / 0.64))
        : 0.5;
      const cp = s.pointer.active
        ? 0.45 * Math.cos(xNorm * Math.PI * 2) - 0.22
        : -0.18;
      setHud(
        `PROBE x/L ${xNorm.toFixed(2)} · Cp ${cp >= 0 ? "+" : ""}${cp.toFixed(2)} · P_aero ${pKw.toFixed(2)} kW`,
      );
    };
    updateHudRef.current = updateHud;

    const initParticles = (W: number) => {
      const count = W < 480 ? 120 : 230;
      const parts: Particle[] = [];
      for (let i = 0; i < count; i++) {
        const under = Math.random() < 0.12;
        const off = under ? 0 : 0.02 + Math.pow(Math.random(), 1.6) * 0.34;
        parts.push({
          off,
          x: -24 + Math.random() * (W + 48),
          mul: 0.85 + Math.random() * 0.3,
          seed: Math.random(),
          under,
          cobalt: Math.random() < 0.55,
        });
      }
      stateRef.current.particles = parts;
    };

    const renderContour = (off: HTMLCanvasElement, W: number, H: number, m: Mode) => {
      const octx = off.getContext("2d");
      if (!octx) return;
      const cell = 7;
      for (let y = 0; y < H; y += cell) {
        for (let x = 0; x < W; x += cell) {
          const xn = (x + cell / 2) / W;
          const yn = (y + cell / 2) / H;
          let c: RGB;
          if (m === "velocity") {
            c = mixWhite(jet(clamp01(velocityFactor(xn, yn) / FIELD_MAX_FACTOR)), 0.45);
          } else {
            c = mixWhite(cpColor(cpField(xn, yn)), 0.35);
          }
          octx.fillStyle = `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
          octx.fillRect(x, y, cell + 0.5, cell + 0.5);
        }
      }
    };

    const draw = () => {
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(r.width * dpr);
      const h = Math.round(r.height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        initParticles(r.width);
        stateRef.current.contourKey = "";
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      const W = r.width;
      const H = r.height;
      const groundY = H * 0.8;
      const s = stateRef.current;
      const t = s.time;
      const pointer = s.pointer;

      if (s.mode === "streamlines") {
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, W, H);
        // Drafting coordinate grid
        ctx.strokeStyle = "#EFF2F6";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let gx = 32; gx < W; gx += 32) {
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, H);
        }
        for (let gy = 32; gy < H; gy += 32) {
          ctx.moveTo(0, gy);
          ctx.lineTo(W, gy);
        }
        ctx.stroke();
      } else {
        // Velocity / pressure contour, cached per mode + size.
        const key = `${s.mode}|${Math.round(W)}|${Math.round(H)}`;
        if (s.contourKey !== key || !s.contour) {
          if (!s.contour) s.contour = document.createElement("canvas");
          s.contour.width = Math.round(W);
          s.contour.height = Math.round(H);
          renderContour(s.contour, W, H, s.mode);
          s.contourKey = key;
        }
        ctx.drawImage(s.contour, 0, 0, W, H);
      }

      // Ground datum
      ctx.strokeStyle = s.mode === "streamlines" ? "#B6BFC9" : "rgba(17,19,24,0.45)";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(W * 0.05, groundY);
      ctx.lineTo(W * 0.95, groundY);
      ctx.stroke();

      // Flow streaks: each particle is a streak along its streamline,
      // colored by the field at its position (velocity / Cp) or plain
      // cobalt/slate in streamlines mode.
      const vBase = (W / 2.6) * (s.speedKmh / 110);
      ctx.lineCap = "round";
      for (const p of s.particles) {
        const xn = p.x / W;
        let yn: number;
        if (p.under) {
          yn = 0.8 - 0.028 - p.seed * 0.012;
        } else {
          yn = streamlineY(Math.max(0.02, Math.min(0.98, xn)), p.off);
          if (xn > 0.82) {
            const d = Math.min(1, (xn - 0.82) / 0.16);
            yn += Math.sin(xn * 26 - t * 2.4 + p.seed * Math.PI * 2) * 0.016 * d;
          }
        }
        const py = Math.max(10, Math.min(groundY - 4, yn * H));
        const f = velocityFactor(Math.max(0, Math.min(1, xn)), yn);
        const vx = vBase * Math.max(0.35, f) * p.mul;
        const trail = Math.max(6, Math.min(52, vx * 0.085));
        const near = p.under ? 0.5 : Math.max(0, 1 - p.off / 0.36);
        const alpha = 0.3 + near * 0.55;
        if (s.mode === "velocity") {
          ctx.strokeStyle = rgba(jet(clamp01(f / FIELD_MAX_FACTOR)), alpha);
        } else if (s.mode === "pressure") {
          ctx.strokeStyle = rgba(cpColor(cpField(Math.max(0, Math.min(1, xn)), yn)), alpha);
        } else {
          ctx.strokeStyle = p.cobalt
            ? `rgba(29, 78, 216, ${alpha.toFixed(2)})`
            : `rgba(120, 134, 155, ${(alpha * 0.8).toFixed(2)})`;
        }
        ctx.lineWidth = 1.1 + near * 1.3;
        ctx.beginPath();
        ctx.moveTo(p.x - trail, py);
        ctx.lineTo(p.x, py);
        ctx.stroke();
      }

      // Simple dark car silhouette. The fluid is the star, not the outline.
      ctx.fillStyle = "#111318";
      ctx.beginPath();
      for (let i = 0; i <= 54; i++) {
        const xn = 0.18 + (i / 54) * 0.64;
        const yn = getBodyY(xn);
        if (i === 0) ctx.moveTo(xn * W, yn * H);
        else ctx.lineTo(xn * W, yn * H);
      }
      ctx.lineTo(0.82 * W, groundY - H * 0.055);
      ctx.lineTo(0.18 * W, groundY - H * 0.055);
      ctx.closePath();
      ctx.fill();

      // Wheels, kept minimal: darker discs with a thin rim ring.
      [0.3 * W, 0.7 * W].forEach((wx) => {
        const wy = groundY - H * 0.075;
        const wr = H * 0.075;
        ctx.fillStyle = "#2A3140";
        ctx.strokeStyle = "#4A5568";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(wx, wy, wr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });

      // Precision cursor probe reticle when hovering inside the scope
      if (pointer.active) {
        const cx = pointer.x * W;
        const cy = pointer.y * H;
        ctx.strokeStyle = s.mode === "streamlines" ? "#1D4ED8" : "#FFFFFF";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, 8, 0, Math.PI * 2);
        ctx.moveTo(cx - 14, cy);
        ctx.lineTo(cx - 4, cy);
        ctx.moveTo(cx + 4, cy);
        ctx.lineTo(cx + 14, cy);
        ctx.moveTo(cx, cy - 14);
        ctx.lineTo(cx, cy - 4);
        ctx.moveTo(cx, cy + 4);
        ctx.lineTo(cx, cy + 14);
        ctx.stroke();
      }

      ctx.restore();
    };
    drawRef.current = draw;

    const onMove = (e: PointerEvent) => {
      const r = stage.getBoundingClientRect();
      stateRef.current.pointer.x = (e.clientX - r.left) / r.width;
      stateRef.current.pointer.y = (e.clientY - r.top) / r.height;
      stateRef.current.pointer.active = true;
      stateRef.current.dirty = true;
      updateHud();
    };
    const onLeave = () => {
      stateRef.current.pointer.active = false;
      stateRef.current.dirty = true;
      updateHud();
    };
    stage.addEventListener("pointermove", onMove);
    stage.addEventListener("pointerleave", onLeave);

    const onResize = () => {
      stateRef.current.dirty = true;
      drawRef.current();
    };
    window.addEventListener("resize", onResize);
    draw();

    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = stateRef.current;
      if (s.playing) {
        s.time += dt;
        const r = canvas.getBoundingClientRect();
        const W = r.width || 1;
        const vBase = (W / 2.6) * (s.speedKmh / 110);
        for (const p of s.particles) {
          const xn = p.x / W;
          const yn = p.under
            ? 0.77
            : streamlineY(Math.max(0.02, Math.min(0.98, xn)), p.off);
          const f = velocityFactor(Math.max(0, Math.min(1, xn)), yn);
          p.x += vBase * Math.max(0.35, f) * p.mul * dt;
          if (p.x > W + 24) {
            p.x = -24 - Math.random() * 40;
            p.under = Math.random() < 0.12;
            p.off = p.under ? 0 : 0.02 + Math.pow(Math.random(), 1.6) * 0.34;
            p.seed = Math.random();
            p.cobalt = Math.random() < 0.55;
          }
        }
        drawRef.current();
      } else if (s.dirty) {
        drawRef.current();
        s.dirty = false;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      stage.removeEventListener("pointermove", onMove);
      stage.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("resize", onResize);
    };
  }, [reduced]);

  // Keep the HUD in sync when the live Cd/area or the speed changes.
  useEffect(() => {
    updateHudRef.current();
  }, [liveCd, liveArea, speedKmh]);

  const pickSpeed = (v: number) => {
    setSpeedKmh(v);
    stateRef.current.speedKmh = v;
    updateHudRef.current();
  };

  const vMs = speedKmh / 3.6;
  const vMax = Math.ceil((FIELD_MAX_FACTOR * vMs) / 5) * 5;
  const velTicks = [vMax, vMax * 0.75, vMax * 0.5, vMax * 0.25, 0];

  return (
    <div className="field-frame">
      <div className="field-bar">
        <span>LIQUID FLOW VISUALIZATION</span>
        <div className="vel-group" role="tablist" aria-label="Flow visualization mode">
          {(
            [
              ["velocity", "Velocity"],
              ["pressure", "Pressure"],
              ["streamlines", "Streamlines"],
            ] as [Mode, string][]
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              className={`vel-btn${mode === m ? " active" : ""}`}
              onClick={() => setMode(m)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="field-stage" ref={stageRef}>
        <canvas
          ref={canvasRef}
          aria-label="Animated CFD-style flow visualization streaming over a car silhouette; move the cursor to probe the flow"
        />
        {mode !== "streamlines" && (
          <div
            className="absolute right-3 top-3 flex flex-col items-end gap-1 rounded-md bg-white/85 px-2 py-2"
            aria-hidden="true"
          >
            <span className="font-mono text-[9px] tracking-wide text-ink-3">
              {mode === "velocity" ? "Velocity (m/s)" : "Cp · illustrative"}
            </span>
            <div className="flex gap-1.5">
              <div className="flex flex-col justify-between py-0.5 text-right font-mono text-[9px] leading-none text-ink-3">
                {mode === "velocity" ? (
                  velTicks.map((tv) => <span key={tv}>{Math.round(tv)}</span>)
                ) : (
                  <>
                    <span>+1.0</span>
                    <span>0</span>
                    <span>−0.7</span>
                  </>
                )}
              </div>
              <div
                className="h-[120px] w-[10px] rounded-[2px]"
                style={{ background: mode === "velocity" ? JET_GRADIENT : CP_GRADIENT }}
              />
            </div>
          </div>
        )}
      </div>
      <div className="field-foot">
        <div className="flex w-full flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? "Pause flow animation" : "Play flow animation"}
            className="play-btn"
          >
            {playing ? "⏸" : "▶"}
          </button>
          <input
            type="range"
            min={60}
            max={160}
            step={1}
            value={speedKmh}
            onChange={(e) => pickSpeed(Number(e.target.value))}
            aria-label="Freestream wind speed"
            className="speed-range"
          />
          <span className="num whitespace-nowrap text-[11px] text-ink-2">
            {speedKmh} / 160 km/h
          </span>
          <span className="cd-chip">
            Cd = <span className="num">{liveCd.toFixed(4)}</span>
          </span>
        </div>
        <div className="flex w-full flex-wrap justify-between gap-x-4 gap-y-1">
          <span>{hud}</span>
          <span>
            Sample F_S_WWC_WM_520 · move cursor to probe · schematic visualization, not
            CFD data
          </span>
        </div>
      </div>
    </div>
  );
}
