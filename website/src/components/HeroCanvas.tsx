import { useEffect, useRef } from "react";
import { usePrefersReducedMotion } from "@/lib/hooks";

/**
 * Lightweight 2D motion for the hero: thin white smoke streamlines drifting
 * left to right, plus fast light streaks sweeping past like the road at
 * speed. Plain canvas, no WebGL, no Three.js, no video. Paused for reduced
 * motion and when the hero is off-screen.
 */
export default function HeroCanvas() {
  const reduced = usePrefersReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap || reduced) return;
    let inView = true;
    const io = new IntersectionObserver(
      (entries) => {
        inView = entries[0]?.isIntersecting ?? false;
        if (inView) start();
        else stop();
      },
      { threshold: 0.02 },
    );
    io.observe(wrap);

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let running = false;
    let w = 0;
    let h = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      w = wrap.clientWidth;
      h = wrap.clientHeight;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    type Line = {
      baseY: number;
      amp: number;
      len: number;
      phase: number;
      speed: number;
      width: number;
      alpha: number;
    };
    const lines: Line[] = Array.from({ length: 16 }, (_, i) => ({
      baseY: (i + 0.5) / 16 + (Math.random() - 0.5) * 0.04,
      amp: 14 + Math.random() * 26,
      len: 180 + Math.random() * 260,
      phase: Math.random() * Math.PI * 2,
      speed: 24 + Math.random() * 30,
      width: 0.8 + Math.random() * 1.1,
      alpha: 0.1 + Math.random() * 0.16,
    }));

    type Streak = {
      y: number;
      x: number;
      len: number;
      speed: number;
      width: number;
      alpha: number;
      color: string;
    };
    let streaks: Streak[] = [];
    let lastSpawn = 0;
    const spawnStreak = () => {
      streaks.push({
        y: 0.45 + Math.random() * 0.45,
        x: -220 - Math.random() * 320,
        len: 120 + Math.random() * 220,
        speed: 650 + Math.random() * 850,
        width: 1 + Math.random() * 1.2,
        alpha: 0.12 + Math.random() * 0.22,
        color: Math.random() < 0.25 ? "242,96,63" : "255,255,255",
      });
    };

    const t0 = performance.now();
    let lastNow = t0;
    const draw = (now: number) => {
      if (!running) return;
      const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;
      const t = (now - t0) / 1000;
      ctx.clearRect(0, 0, w, h);
      for (const L of lines) {
        const y0 = L.baseY * h;
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, "rgba(255,255,255,0)");
        grad.addColorStop(0.25, `rgba(255,255,255,${L.alpha})`);
        grad.addColorStop(0.75, `rgba(255,255,255,${L.alpha})`);
        grad.addColorStop(1, "rgba(255,255,255,0)");
        ctx.strokeStyle = grad;
        ctx.lineWidth = L.width;
        ctx.beginPath();
        for (let x = -40; x <= w + 40; x += 18) {
          const y =
            y0 +
            Math.sin(((x - t * L.speed) / L.len) * Math.PI * 2 + L.phase) * L.amp;
          if (x === -40) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      if (now - lastSpawn > 180 + Math.random() * 280 && streaks.length < 9) {
        spawnStreak();
        lastSpawn = now;
      }
      streaks = streaks.filter((s) => s.x - s.len < w + 60);
      for (const s of streaks) {
        s.x += s.speed * dt;
        const y = s.y * h;
        const grad = ctx.createLinearGradient(s.x - s.len, 0, s.x, 0);
        grad.addColorStop(0, `rgba(${s.color},0)`);
        grad.addColorStop(0.7, `rgba(${s.color},${(s.alpha * 0.6).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${s.color},${s.alpha.toFixed(3)})`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = s.width;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(s.x - s.len, y);
        ctx.lineTo(s.x, y);
        ctx.stroke();
      }
      raf = requestAnimationFrame(draw);
    };
    const start = () => {
      if (running) return;
      running = true;
      lastNow = performance.now();
      raf = requestAnimationFrame(draw);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };
    start();

    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
    };
  }, [reduced]);

  return (
    <div ref={wrapRef} className="pointer-events-none absolute inset-0" aria-hidden="true">
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
