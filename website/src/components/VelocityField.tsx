import { useEffect, useRef, useState } from "react";
import { usePrefersReducedMotion } from "@/lib/hooks";

/**
 * Interactive 2D laminar velocity-field scope, ported from the Concept A
 * design. Streamlines flow over a minimal fastback silhouette; the cursor
 * probes the field (x/L, Cp) and the speed buttons set the freestream.
 * Probe aero power is the sample design's closed form:
 * P = ½ρ·Cd·A·v³ with Cd 0.2557, A 2.1966 m² (F_S_WWC_WM_520).
 * No 3D model in the hero; the only 3D car on the page is in the tunnel.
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

export default function VelocityField() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reduced = usePrefersReducedMotion();
  const [speedKmh, setSpeedKmh] = useState(110);
  const [hud, setHud] = useState("PROBE x/L 0.50 · Cp -0.18 · P_aero 9.81 kW");
  const stateRef = useRef({
    phase: 0,
    speedKmh: 110,
    pointer: { x: 0.52, y: 0.55, active: false },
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

    const draw = () => {
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(r.width * dpr);
      const h = Math.round(r.height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      const W = r.width;
      const H = r.height;
      const groundY = H * 0.8;
      const s = stateRef.current;
      const vPhase = s.phase;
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

      // Laminar streamlines + 7-tap C1 smoothing + cursor perturbation
      const offsets = [0.032, 0.076, 0.128, 0.19, 0.26, 0.34];
      offsets.forEach((off, idx) => {
        const isPrimary = idx < 2;
        ctx.strokeStyle = isPrimary ? "#1D4ED8" : "#9AA6B8";
        ctx.lineWidth = isPrimary ? 1.6 : 1.0;

        const steps = 104;
        const xs = new Float32Array(steps + 1);
        const rawY = new Float32Array(steps + 1);
        const freeY = 0.69 - off * 1.22;
        const inf = Math.max(0.22, 1 - off * 1.85);

        for (let i = 0; i <= steps; i++) {
          const xn = 0.04 + (i / steps) * 0.92;
          xs[i] = xn;
          const envY = getFlowEnvelopeY(xn);
          let yn = (envY - off * 0.86) * inf + freeY * (1 - inf);

          if (xn > 0.8) {
            const d = Math.min(1, (xn - 0.8) / 0.16);
            yn += Math.sin(d * 6.8 - vPhase * 2.2 + idx * 0.7) * 0.014 * inf * d;
          }

          if (pointer.active) {
            const dx = xn - pointer.x;
            const dy = yn - pointer.y;
            const dist2 = dx * dx + dy * dy;
            if (dist2 < 0.035) {
              const push = (1 - dist2 / 0.035) * 0.036;
              yn += dy >= 0 ? push : -push;
            }
          }
          rawY[i] = yn;
        }

        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          let sum = 0;
          let cnt = 0;
          for (let k = -3; k <= 3; k++) {
            sum += rawY[Math.max(0, Math.min(steps, i + k))];
            cnt++;
          }
          const px = xs[i] * W;
          const py = Math.max(12, Math.min(groundY - 4, (sum / cnt) * H));
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }

        if (isPrimary) {
          ctx.setLineDash([18, 10]);
          ctx.lineDashOffset = -vPhase * 32;
        } else {
          ctx.setLineDash([]);
        }
        ctx.stroke();
      });
      ctx.setLineDash([]);

      // Minimal engineering fastback profile
      ctx.fillStyle = "#F8F9FA";
      ctx.strokeStyle = "#111318";
      ctx.lineWidth = 2;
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
      ctx.stroke();

      [0.3 * W, 0.7 * W].forEach((wx) => {
        const wy = groundY - H * 0.075;
        const wr = H * 0.075;
        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(wx, wy, wr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });

      // Subtle PIV laser scanline sweep across the test section
      if (!reduced) {
        const scanX = ((vPhase * 0.14) % 1) * W;
        ctx.strokeStyle = "rgba(29, 78, 216, 0.22)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(scanX, 0);
        ctx.lineTo(scanX, groundY);
        ctx.stroke();
      }

      // Precision cursor probe reticle when hovering inside scope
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
      stateRef.current.phase += dt * (stateRef.current.speedKmh / 78);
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
        <span>PIV VELOCITY-FIELD SCOPE · MOVE CURSOR TO PROBE</span>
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
          aria-label="Interactive 2D laminar velocity field flowing over an aerodynamic silhouette"
        />
      </div>
      <div className="field-foot">
        <span>{hud}</span>
        <span>Sample F_S_WWC_WM_520 · Cd 0.2557</span>
      </div>
    </div>
  );
}
