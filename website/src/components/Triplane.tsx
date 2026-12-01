import { useEffect, useRef } from "react";
import {
  evaluateProceduralProfile,
  type DesignParams,
} from "@/neon/scene/CarModels";

/**
 * Fig. 02 — the same morphed geometry re-projected as a smooth isometric
 * triplane: the three orthogonal planes (XY side, XZ plan, YZ front) drawn
 * as translucent panels meeting at one corner, each carrying its smooth
 * silhouette traced from the live procedural profile. The side face adds
 * the two wheels (axles from the 4,610 mm length / 2,785 mm wheelbase,
 * 0.68 m diameter) so the profile reads as a car.
 *
 * Schematic only: the silhouettes come from the live procedural car's
 * height/width profile (the same loft the 3D tunnel morphs), not from a
 * real triplane extraction. The real triplane phase reads 128×128 depth
 * maps per plane from the mesh; this figure is a smooth sketch of the
 * same shape. No voxel cells: the pixelated grid is gone by design — at
 * most a very fine hairline grid inside each panel.
 *
 * Fix vs the Gemini original: the side elevation is flipped so the roof
 * reads at the top. The original painted it ground-up, upside down.
 */
export default function Triplane({ params }: { params: DesignParams }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const drawRef = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const NX = 56; // cells along car length (stated resolution)
    const Y_MAX = 1.5; // metres; fixed so the car grows/shrinks with roof height
    const Z_MAX = 1.0; // metres; max plan half-width
    // Wheel axles from the stated DrivAer baseline: 4,610 mm length,
    // 2,785 mm wheelbase, symmetric overhangs.
    const WHEEL_U = [0.2, 0.8];
    const WHEEL_R = 0.34; // metres (~0.68 m diameter)
    const WHEEL_CY = 0.34;
    const COS30 = Math.cos(Math.PI / 6);
    const SIN30 = 0.5;

    const draw = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = parent.clientWidth;
      if (!w) return;

      const p = paramsRef.current;
      const halfLen = 2.24 + (p.carLength / 1000) * 0.5;
      const profAt = (u: number) => evaluateProceduralProfile(u, p);

      // Unit-space bounding box of the isometric projection.
      // screenX = (x - z) * cos30, screenY = (x + z) * sin30 - y.
      const minX = (-halfLen - Z_MAX) * COS30;
      const maxX = (halfLen + Z_MAX) * COS30;
      const minY = (-halfLen - Z_MAX) * SIN30 - Y_MAX;
      const maxY = (halfLen + Z_MAX) * SIN30;
      const widthU = maxX - minX;
      const heightU = maxY - minY;
      const padX = 18;
      const topPad = 20; // room for the plan label
      const botPad = 20; // room for the side / front labels
      const s = (w - padX * 2) / widthU;
      const h = topPad + heightU * s + botPad;
      const ox = padX - minX * s;
      const oy = topPad - minY * s;

      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      type V3 = [number, number, number];
      const P = (x: number, y: number, z: number): [number, number] => [
        ox + (x - z) * COS30 * s,
        oy + ((x + z) * SIN30 - y) * s,
      ];
      const path3 = (pts: V3[]) => {
        ctx.beginPath();
        pts.forEach(([x, y, z], i) => {
          const [sx, sy] = P(x, y, z);
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.closePath();
      };
      const line3 = (a: V3, b: V3) => {
        const [ax, ay] = P(...a);
        const [bx, by] = P(...b);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
      };

      // ---- the three panels meeting at the corner
      // (x = +halfLen, y = Y_MAX, z = +Z_MAX) ----
      const sideFace: V3[] = [
        [-halfLen, 0, Z_MAX],
        [halfLen, 0, Z_MAX],
        [halfLen, Y_MAX, Z_MAX],
        [-halfLen, Y_MAX, Z_MAX],
      ];
      const planFace: V3[] = [
        [-halfLen, Y_MAX, -Z_MAX],
        [halfLen, Y_MAX, -Z_MAX],
        [halfLen, Y_MAX, Z_MAX],
        [-halfLen, Y_MAX, Z_MAX],
      ];
      const frontFace: V3[] = [
        [halfLen, 0, -Z_MAX],
        [halfLen, 0, Z_MAX],
        [halfLen, Y_MAX, Z_MAX],
        [halfLen, Y_MAX, -Z_MAX],
      ];

      // ---- smooth silhouettes traced from the live profile ----
      const STEPS = 112;
      const sideSil: V3[] = [];
      for (let i = 0; i <= STEPS; i++) {
        const u = i / STEPS;
        const pr = profAt(u);
        sideSil.push([-halfLen + u * 2 * halfLen, pr.yTop, Z_MAX]);
      }
      for (let i = STEPS; i >= 0; i--) {
        const u = i / STEPS;
        sideSil.push([-halfLen + u * 2 * halfLen, profAt(u).yBottom, Z_MAX]);
      }
      const planSil: V3[] = [];
      for (let i = 0; i <= STEPS; i++) {
        const u = i / STEPS;
        planSil.push([-halfLen + u * 2 * halfLen, Y_MAX, profAt(u).halfWidth]);
      }
      for (let i = STEPS; i >= 0; i--) {
        const u = i / STEPS;
        planSil.push([-halfLen + u * 2 * halfLen, Y_MAX, -profAt(u).halfWidth]);
      }
      const halfAtY = (y: number) => {
        let half = 0;
        for (let k = 0; k < NX; k++) {
          const pr = profAt((k + 0.5) / NX);
          if (y >= pr.yBottom && y <= pr.yTop) half = Math.max(half, pr.halfWidth);
        }
        return half;
      };
      let yMin = Y_MAX;
      for (let k = 0; k < NX; k++) yMin = Math.min(yMin, profAt((k + 0.5) / NX).yBottom);
      const frontSil: V3[] = [];
      const YS = 56;
      for (let i = 0; i <= YS; i++) {
        const y = yMin + (i / YS) * (Y_MAX - yMin);
        frontSil.push([halfLen, y, halfAtY(y)]);
      }
      for (let i = YS; i >= 0; i--) {
        const y = yMin + (i / YS) * (Y_MAX - yMin);
        frontSil.push([halfLen, y, -halfAtY(y)]);
      }

      // ---- fine hairline grids, clipped to each face ----
      const sideGrid: [V3, V3][] = [];
      for (let x = -halfLen; x <= halfLen + 0.01; x += 0.5)
        sideGrid.push([[x, 0, Z_MAX], [x, Y_MAX, Z_MAX]]);
      for (let y = 0; y <= Y_MAX + 0.01; y += 0.25)
        sideGrid.push([[-halfLen, y, Z_MAX], [halfLen, y, Z_MAX]]);
      const planGrid: [V3, V3][] = [];
      for (let x = -halfLen; x <= halfLen + 0.01; x += 0.5)
        planGrid.push([[x, Y_MAX, -Z_MAX], [x, Y_MAX, Z_MAX]]);
      for (let z = -Z_MAX; z <= Z_MAX + 0.01; z += 0.5)
        planGrid.push([[-halfLen, Y_MAX, z], [halfLen, Y_MAX, z]]);
      const frontGrid: [V3, V3][] = [];
      for (let z = -Z_MAX; z <= Z_MAX + 0.01; z += 0.5)
        frontGrid.push([[halfLen, 0, z], [halfLen, Y_MAX, z]]);
      for (let y = 0; y <= Y_MAX + 0.01; y += 0.25)
        frontGrid.push([[halfLen, y, -Z_MAX], [halfLen, y, Z_MAX]]);

      const PANEL = "rgba(29,78,216,0.045)";
      const drawFace = (face: V3[], grid: [V3, V3][], sil: V3[]) => {
        path3(face);
        ctx.fillStyle = PANEL;
        ctx.fill();
        ctx.strokeStyle = "rgba(17,19,24,0.35)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.save();
        path3(face);
        ctx.clip();
        ctx.strokeStyle = "rgba(17,19,24,0.06)";
        ctx.lineWidth = 0.5;
        for (const [a, b] of grid) line3(a, b);
        ctx.restore();
        path3(sil);
        ctx.fillStyle = "rgba(29,78,216,0.10)";
        ctx.fill();
        ctx.strokeStyle = "#1d4ed8";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      };

      // Paint plan, then front, then side (side last = on top).
      drawFace(planFace, planGrid, planSil);
      drawFace(frontFace, frontGrid, frontSil);
      drawFace(sideFace, sideGrid, sideSil);

      // ---- plan centerline (z = 0) ----
      ctx.save();
      path3(planFace);
      ctx.clip();
      ctx.strokeStyle = "rgba(17,19,24,0.35)";
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      line3([-halfLen, Y_MAX, 0], [halfLen, Y_MAX, 0]);
      ctx.restore();
      ctx.setLineDash([]);

      // ---- wheels on the side face (projected circles = ellipses) ----
      for (const u of WHEEL_U) {
        const cx = -halfLen + u * 2 * halfLen;
        const ring: V3[] = [];
        for (let i = 0; i <= 28; i++) {
          const a = (i / 28) * Math.PI * 2;
          ring.push([cx + Math.cos(a) * WHEEL_R, WHEEL_CY + Math.sin(a) * WHEEL_R, Z_MAX]);
        }
        path3(ring);
        ctx.strokeStyle = "#111318";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        const hub: V3[] = [];
        for (let i = 0; i <= 20; i++) {
          const a = (i / 20) * Math.PI * 2;
          hub.push([
            cx + Math.cos(a) * WHEEL_R * 0.36,
            WHEEL_CY + Math.sin(a) * WHEEL_R * 0.36,
            Z_MAX,
          ]);
        }
        path3(hub);
        ctx.fillStyle = "#111318";
        ctx.fill();
      }

      // ---- face labels ----
      ctx.font = "10px 'IBM Plex Mono', ui-monospace, monospace";
      ctx.fillStyle = "rgba(17,19,24,0.55)";
      ctx.textBaseline = "alphabetic";
      ctx.fillText("XZ · PLAN — 56 × 25", padX, 13);
      ctx.fillText("XY · SIDE — 56 × 14", padX, h - 6);
      const frontLabel = "YZ · FRONT — 25 × 14";
      ctx.fillText(frontLabel, w - padX - ctx.measureText(frontLabel).width, h - 6);
    };

    drawRef.current = draw;
    draw();
    const ro = new ResizeObserver(() => drawRef.current());
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    drawRef.current();
  });

  return (
    <div className="w-full">
      <canvas ref={canvasRef} className="block w-full" aria-hidden="true" />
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
