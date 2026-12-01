import { useEffect, useRef, useState } from "react";
import { usePrefersReducedMotion } from "@/lib/hooks";

/**
 * Hero liquid-flow visualization. Canvas particles stream left to right
 * over a simple dark car silhouette, like smoke or water in a wind tunnel:
 * the flow speeds up over the roof and separates into a turbulent wake
 * behind the rear deck. Particles render as continuous streaks/ribbons
 * (line trails), never as dots or puffs.
 *
 * This is a flow VISUALIZATION, not a CFD result and not a wind tunnel
 * measurement. The probe HUD is a visualization probe: P_aero is the
 * sample design's closed form P = ½ρ·Cd·A·v³ with Cd 0.2557, A 2.1966 m²
 * (F_S_WWC_WM_520), and Cp is a probe-local coefficient from the flow
 * field, not a measured pressure tap.
 *
 * Speed buttons (80 / 110 / 160 km/h) scale particle velocity and streak
 * length. No 3D model in the hero; the only 3D car on the page is in the
 * wind tunnel section. Animation pauses under prefers-reduced-motion.
 */
const SAMPLE_CD = 0.2557;
const SAMPLE_A = 2.1966;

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
 * Local speed multiplier. Flow accelerates over the roof (strongest for
 * lanes hugging the body), runs fast under the car, and slows to a crawl
 * in the separated wake behind the rear deck.
 */
function speedFactor(xn: number, off: number, under: boolean): number {
  if (under) return 1.18;
  if (xn > 0.82) return 0.42;
  const roof = Math.exp(-Math.pow((xn - 0.5) / 0.24, 2));
  const near = Math.max(0, 1 - off * 2.4);
  return 1 + 0.42 * roof * near;
}

type Particle = {
  off: number; // lane offset above the body (0.02..0.36)
  x: number; // px position along the canvas
  mul: number; // per-particle speed multiplier 0.85..1.15
  seed: number; // random phase for the wake wobble
  under: boolean; // underbody lane (hidden behind the silhouette)
  cobalt: boolean; // cobalt streak vs slate streak
};

export default function VelocityField() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reduced = usePrefersReducedMotion();
  const [speedKmh, setSpeedKmh] = useState(110);
  const [hud, setHud] = useState("PROBE x/L 0.50 · Cp -0.18 · P_aero 9.81 kW");
  const stateRef = useRef({
    time: 0,
    speedKmh: 110,
    pointer: { x: 0.52, y: 0.55, active: false },
    particles: [] as Particle[],
  });
  const updateHudRef = useRef(() => {});
  const drawRef = useRef(() => {});
  stateRef.current.speedKmh = speedKmh;

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const updateHud = () => {
      const s = stateRef.current;
      const vMs = s.speedKmh / 3.6;
      const pKw =
        (0.5 * 1.225 * SAMPLE_CD * SAMPLE_A * Math.pow(vMs, 3)) / 1000;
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
    // Keep the HUD in sync when the speed buttons change it.
    updateHudRef.current = updateHud;

    const initParticles = (W: number) => {
      const count = W < 480 ? 120 : 230;
      const parts: Particle[] = [];
      for (let i = 0; i < count; i++) {
        const under = Math.random() < 0.12;
        // Lanes weighted toward the body so the near-field reads dense.
        const off = under
          ? 0
          : 0.02 + Math.pow(Math.random(), 1.6) * 0.34;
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

      // Ground datum
      ctx.strokeStyle = "#B6BFC9";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(W * 0.05, groundY);
      ctx.lineTo(W * 0.95, groundY);
      ctx.stroke();

      // Liquid flow: each particle is a streak along its streamline.
      const vBase = (W / 2.6) * (s.speedKmh / 110);
      ctx.lineCap = "round";
      for (const p of s.particles) {
        const xn = p.x / W;
        let yn: number;
        if (p.under) {
          // Underbody lane: straight, just above the ground datum.
          yn = 0.8 - 0.028 - p.seed * 0.012;
        } else {
          yn = streamlineY(Math.max(0.02, Math.min(0.98, xn)), p.off);
          if (xn > 0.82) {
            // Separated wake: the streak wobbles and spreads downstream.
            const d = Math.min(1, (xn - 0.82) / 0.16);
            yn +=
              Math.sin(xn * 26 - t * 2.4 + p.seed * Math.PI * 2) * 0.016 * d;
          }
        }
        const py = Math.max(10, Math.min(groundY - 4, yn * H));
        const vx = vBase * speedFactor(xn, p.off, p.under) * p.mul;
        const trail = Math.max(6, Math.min(52, vx * 0.085));
        const near = p.under ? 0.5 : Math.max(0, 1 - p.off / 0.36);
        const alpha = 0.28 + near * 0.5;
        ctx.strokeStyle = p.cobalt
          ? `rgba(29, 78, 216, ${alpha.toFixed(2)})`
          : `rgba(120, 134, 155, ${(alpha * 0.8).toFixed(2)})`;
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
        ctx.strokeStyle = "#1D4ED8";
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
      updateHud();
    };
    const onLeave = () => {
      stateRef.current.pointer.active = false;
      updateHud();
    };
    stage.addEventListener("pointermove", onMove);
    stage.addEventListener("pointerleave", onLeave);

    const onResize = () => drawRef.current();
    window.addEventListener("resize", onResize);
    draw();

    if (reduced) {
      // Static flow state: one frame, no animation loop.
      return () => {
        stage.removeEventListener("pointermove", onMove);
        stage.removeEventListener("pointerleave", onLeave);
        window.removeEventListener("resize", onResize);
      };
    }

    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = stateRef.current;
      s.time += dt;
      const r = canvas.getBoundingClientRect();
      const W = r.width || 1;
      const vBase = (W / 2.6) * (s.speedKmh / 110);
      for (const p of s.particles) {
        const xn = p.x / W;
        p.x += vBase * speedFactor(xn, p.off, p.under) * p.mul * dt;
        if (p.x > W + 24) {
          // Recycle at the inlet with a fresh lane.
          p.x = -24 - Math.random() * 40;
          p.under = Math.random() < 0.12;
          p.off = p.under ? 0 : 0.02 + Math.pow(Math.random(), 1.6) * 0.34;
          p.seed = Math.random();
          p.cobalt = Math.random() < 0.55;
        }
      }
      drawRef.current();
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

  const pickSpeed = (v: number) => {
    setSpeedKmh(v);
    stateRef.current.speedKmh = v;
    updateHudRef.current();
  };

  return (
    <div className="field-frame">
      <div className="field-bar">
        <span>LIQUID FLOW VISUALIZATION · MOVE CURSOR TO PROBE</span>
        <div className="vel-group" role="group" aria-label="Freestream wind speed">
          {[80, 110, 160].map((v) => (
            <button
              key={v}
              type="button"
              className={`vel-btn${speedKmh === v ? " active" : ""}`}
              onClick={() => pickSpeed(v)}
            >
              {v} km/h
            </button>
          ))}
        </div>
      </div>
      <div className="field-stage" ref={stageRef}>
        <canvas
          ref={canvasRef}
          aria-label="Animated liquid flow visualization streaming over a car silhouette; move the cursor to probe the flow"
        />
      </div>
      <div className="field-foot">
        <span>{hud}</span>
        <span>Sample F_S_WWC_WM_520 · Cd 0.2557</span>
      </div>
    </div>
  );
}
