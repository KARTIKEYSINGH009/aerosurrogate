import { useEffect, useRef } from "react";
import {
  evaluateProceduralProfile,
  type DesignParams,
} from "@/neon/scene/CarModels";

/**
 * Fig. 02 — the triplane as a layered exploded diagram, in the style of
 * the user's dissection poster: three stacked horizontal layers, numbered
 * 1/2/3, each labeled, with thin connector lines between the layers.
 *
 * The poster's layers are body / interior / drivetrain — NOT what a
 * triplane is. Our three layers are the three orthogonal planes:
 *   1 SIDE  — XY plane, 56 × 14 — the coupe side silhouette, two wheels
 *   2 PLAN  — XZ plane, 56 × 25 — the tapered outline from above
 *   3 FRONT — YZ plane, 25 × 14 — the body face
 * Each is a smooth silhouette traced from the live procedural profile
 * (cobalt outline + subtle fill). No voxel cells, no photo, no AI image.
 *
 * Schematic only: the silhouettes come from the live procedural car's
 * height/width profile (the same loft the 3D tunnel morphs), not from a
 * real triplane extraction. The real triplane phase reads 128×128 depth
 * maps per plane from the mesh; this figure is a smooth sketch of the
 * same shape.
 */
type Kind = "side" | "plan" | "front";

const Y_MAX = 1.5; // metres; fixed so the car grows/shrinks with roof height
const WHEEL_U = [0.2, 0.8]; // axles from 4,610 mm length / 2,785 mm wheelbase
const WHEEL_R = 0.34; // metres (~0.68 m diameter)
const WHEEL_CY = 0.34;
const COBALT = "#1d4ed8";
const FILL = "rgba(29,78,216,0.08)";
const HAIRLINE = "rgba(17,19,24,0.35)";

function LayerCanvas({ kind, params }: { kind: Kind; params: DesignParams }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const drawRef = useRef(() => {});

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const draw = () => {
      const W = wrap.clientWidth;
      const H = wrap.clientHeight;
      if (!W || !H) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const p = paramsRef.current;
      const halfLen = 2.24 + (p.carLength / 1000) * 0.5;
      const profAt = (u: number) => evaluateProceduralProfile(u, p);
      const NX = 56;
      let maxHalf = 0;
      let yMin = Y_MAX;
      for (let k = 0; k < NX; k++) {
        const pr = profAt((k + 0.5) / NX);
        maxHalf = Math.max(maxHalf, pr.halfWidth);
        yMin = Math.min(yMin, pr.yBottom);
      }
      const pad = 8;

      if (kind === "side") {
        // x: [-halfLen, halfLen], y: [0, Y_MAX] (y up), ground at y = 0.
        const s = Math.min((W - pad * 2) / (2 * halfLen), (H - pad * 2) / Y_MAX);
        const ox = (W - 2 * halfLen * s) / 2;
        const oy = (H - Y_MAX * s) / 2;
        const X = (x: number) => ox + (x + halfLen) * s;
        const Y = (y: number) => oy + (Y_MAX - y) * s;
        ctx.strokeStyle = HAIRLINE;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(X(-halfLen), Y(0));
        ctx.lineTo(X(halfLen), Y(0));
        ctx.stroke();
        const STEPS = 112;
        ctx.beginPath();
        for (let i = 0; i <= STEPS; i++) {
          const u = i / STEPS;
          const x = -halfLen + u * 2 * halfLen;
          if (i === 0) ctx.moveTo(X(x), Y(profAt(u).yTop));
          else ctx.lineTo(X(x), Y(profAt(u).yTop));
        }
        for (let i = STEPS; i >= 0; i--) {
          const u = i / STEPS;
          ctx.lineTo(X(-halfLen + u * 2 * halfLen), Y(profAt(u).yBottom));
        }
        ctx.closePath();
        ctx.fillStyle = FILL;
        ctx.fill();
        ctx.strokeStyle = COBALT;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        for (const u of WHEEL_U) {
          const cx = X(-halfLen + u * 2 * halfLen);
          const cy = Y(WHEEL_CY);
          const r = WHEEL_R * s;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.strokeStyle = "#111318";
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(cx, cy, r * 0.36, 0, Math.PI * 2);
          ctx.fillStyle = "#111318";
          ctx.fill();
        }
      } else if (kind === "plan") {
        // x: [-halfLen, halfLen], z: [-maxHalf, maxHalf].
        const s = Math.min(
          (W - pad * 2) / (2 * halfLen),
          (H - pad * 2) / (2 * maxHalf),
        );
        const ox = (W - 2 * halfLen * s) / 2;
        const oy = (H - 2 * maxHalf * s) / 2;
        const X = (x: number) => ox + (x + halfLen) * s;
        const Z = (z: number) => oy + (maxHalf - z) * s;
        ctx.strokeStyle = HAIRLINE;
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(X(-halfLen), Z(0));
        ctx.lineTo(X(halfLen), Z(0));
        ctx.stroke();
        ctx.setLineDash([]);
        const STEPS = 112;
        ctx.beginPath();
        for (let i = 0; i <= STEPS; i++) {
          const u = i / STEPS;
          const x = -halfLen + u * 2 * halfLen;
          if (i === 0) ctx.moveTo(X(x), Z(profAt(u).halfWidth));
          else ctx.lineTo(X(x), Z(profAt(u).halfWidth));
        }
        for (let i = STEPS; i >= 0; i--) {
          const u = i / STEPS;
          ctx.lineTo(X(-halfLen + u * 2 * halfLen), Z(-profAt(u).halfWidth));
        }
        ctx.closePath();
        ctx.fillStyle = FILL;
        ctx.fill();
        ctx.strokeStyle = COBALT;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else {
        // front: z horizontal [-maxHalf, maxHalf], y vertical [0, Y_MAX].
        const halfAtY = (y: number) => {
          let half = 0;
          for (let k = 0; k < NX; k++) {
            const pr = profAt((k + 0.5) / NX);
            if (y >= pr.yBottom && y <= pr.yTop) half = Math.max(half, pr.halfWidth);
          }
          return half;
        };
        const s = Math.min((W - pad * 2) / (2 * maxHalf), (H - pad * 2) / Y_MAX);
        const ox = (W - 2 * maxHalf * s) / 2;
        const oy = (H - Y_MAX * s) / 2;
        const Z = (z: number) => ox + (z + maxHalf) * s;
        const Y = (y: number) => oy + (Y_MAX - y) * s;
        ctx.strokeStyle = HAIRLINE;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(Z(-maxHalf), Y(0));
        ctx.lineTo(Z(maxHalf), Y(0));
        ctx.stroke();
        const YS = 56;
        ctx.beginPath();
        for (let i = 0; i <= YS; i++) {
          const y = yMin + (i / YS) * (Y_MAX - yMin);
          if (i === 0) ctx.moveTo(Z(halfAtY(y)), Y(y));
          else ctx.lineTo(Z(halfAtY(y)), Y(y));
        }
        for (let i = YS; i >= 0; i--) {
          const y = yMin + (i / YS) * (Y_MAX - yMin);
          ctx.lineTo(Z(-halfAtY(y)), Y(y));
        }
        ctx.closePath();
        ctx.fillStyle = FILL;
        ctx.fill();
        ctx.strokeStyle = COBALT;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    };

    drawRef.current = draw;
    draw();
    const ro = new ResizeObserver(() => drawRef.current());
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [kind]);

  useEffect(() => {
    drawRef.current();
  });

  return (
    <div ref={wrapRef} className="h-[132px] w-full min-w-0">
      <canvas ref={canvasRef} className="block" aria-hidden="true" />
    </div>
  );
}

const LAYERS: {
  n: string;
  name: string;
  plane: string;
  dims: string;
  desc: string;
  kind: Kind;
}[] = [
  {
    n: "1",
    name: "SIDE VIEW",
    plane: "XY PLANE",
    dims: "56 × 14",
    desc: "Side elevation — length × height",
    kind: "side",
  },
  {
    n: "2",
    name: "PLAN VIEW",
    plane: "XZ PLANE",
    dims: "56 × 25",
    desc: "Plan outline — length × width",
    kind: "plan",
  },
  {
    n: "3",
    name: "FRONT VIEW",
    plane: "YZ PLANE",
    dims: "25 × 14",
    desc: "Front face — width × height",
    kind: "front",
  },
];

// number | meta | art — shared by layer rows and connector strips.
const GRID_COLS =
  "grid-cols-[38px_116px_minmax(0,1fr)] sm:grid-cols-[48px_158px_minmax(0,1fr)]";

export default function Triplane({ params }: { params: DesignParams }) {
  return (
    <div className="w-full">
      {LAYERS.map((layer, i) => (
        <div key={layer.kind}>
          <div className={`grid items-center gap-3 ${GRID_COLS}`}>
            <span
              style={{ fontFamily: "var(--font-display)" }}
              className="text-[30px] leading-none text-ink-3"
            >
              {layer.n}
            </span>
            <span className="min-w-0">
              <span className="block font-mono text-[11px] font-medium tracking-[0.08em] text-ink">
                {layer.name}
              </span>
              <span className="mt-1 block font-mono text-[10px] tracking-[0.06em] text-ink-3">
                {layer.plane} · {layer.dims}
              </span>
              <span className="mt-1 hidden text-[12px] leading-snug text-ink-2 sm:block">
                {layer.desc}
              </span>
            </span>
            <LayerCanvas kind={layer.kind} params={params} />
          </div>
          {i < LAYERS.length - 1 && (
            <div className={`grid ${GRID_COLS}`} aria-hidden="true">
              <span />
              <span />
              <div className="relative h-[18px]">
                <i className="absolute left-1/4 top-0 h-full w-px bg-ink-3/40" />
                <i className="absolute left-1/2 top-0 h-full w-px bg-ink-3/40" />
                <i className="absolute left-3/4 top-0 h-full w-px bg-ink-3/40" />
              </div>
            </div>
          )}
        </div>
      ))}
      <div className="label mt-3 flex flex-wrap gap-x-8 gap-y-1 text-ink-3">
        <span>XY · side · 56 × 14</span>
        <span>XZ · plan · 56 × 25</span>
        <span>YZ · front · 25 × 14</span>
        <span className="text-accent">— cobalt outline · surface shell</span>
        <span>light fill · interior</span>
      </div>
    </div>
  );
}
