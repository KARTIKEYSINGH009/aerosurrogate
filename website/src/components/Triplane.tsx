import { useEffect, useRef } from "react";
import {
  evaluateProceduralProfile,
  type DesignParams,
} from "@/neon/scene/CarModels";

/**
 * Fig. 03 — the same morphed geometry re-projected into three orthographic
 * voxel planes: XY side elevation, XZ plan, YZ front elevation.
 * Cell size is derived from the car's true proportions so voxels stay cubic.
 *
 * Schematic only: the masks are built from the live procedural car's
 * height profile (the same loft the 3D tunnel morphs), not from a real
 * triplane extraction. The real triplane phase reads 128×128 depth maps
 * per plane from the mesh; this figure is a 56 × 25 × 14 voxel sketch of
 * the same shape.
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

    const NX = 56; // cells along car length
    const NZ = 25; // cells across car width
    const NY = 14; // cells up car height
    const GAP = 3;
    const Y_MAX = 1.5; // metres; fixed so the car grows/shrinks with roof height
    const Z_MAX = 1.0; // metres; max plan half-width

    const draw = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = parent.clientWidth;
      if (!w) return;
      const h = w / 2; // canvas aspect 2:1 — 84 × 42 cells
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const cell = w / (NX + GAP + NZ); // 84 columns
      const ox = 0;
      const oy = 0;

      const p = paramsRef.current;

      // Live profile of the procedural car at each length station.
      const profAt = (i: number) =>
        evaluateProceduralProfile((i + 0.5) / NX, p);

      // ---- build masks -----------------------------------------------------
      const side: boolean[][] = [];
      for (let i = 0; i < NX; i++) {
        side[i] = [];
        const prof = profAt(i);
        for (let j = 0; j < NY; j++) {
          const y = ((j + 0.5) / NY) * Y_MAX;
          side[i][j] = y >= prof.yBottom && y <= prof.yTop;
        }
      }

      const plan: boolean[][] = [];
      for (let i = 0; i < NX; i++) {
        plan[i] = [];
        const half = profAt(i).halfWidth;
        for (let j = 0; j < NZ; j++) {
          const z = ((j - (NZ - 1) / 2) / ((NZ - 1) / 2)) * Z_MAX;
          plan[i][j] = Math.abs(z) <= half;
        }
      }

      const front: boolean[][] = [];
      for (let i = 0; i < NZ; i++) front[i] = [];
      for (let j = 0; j < NY; j++) {
        const y = ((j + 0.5) / NY) * Y_MAX;
        let half = 0;
        for (let s = 0; s < NX; s++) {
          const prof = profAt(s);
          if (y >= prof.yBottom && y <= prof.yTop) {
            half = Math.max(half, prof.halfWidth);
          }
        }
        for (let i = 0; i < NZ; i++) {
          const z = ((i - (NZ - 1) / 2) / ((NZ - 1) / 2)) * Z_MAX;
          front[i][j] = Math.abs(z) <= half;
        }
      }

      // ---- paint -----------------------------------------------------------
      const paint = (
        mask: boolean[][],
        cols: number,
        rows: number,
        gx: number,
        gy: number,
      ) => {
        for (let i = 0; i < cols; i++) {
          for (let j = 0; j < rows; j++) {
            if (!mask[i]?.[j]) continue;
            const up = j > 0 ? mask[i][j - 1] : false;
            const down = j < rows - 1 ? mask[i][j + 1] : false;
            const left = i > 0 ? mask[i - 1][j] : false;
            const right = i < cols - 1 ? mask[i + 1][j] : false;
            const edge = !up || !down || !left || !right;
            ctx.fillStyle = edge ? "#1d4ed8" : "rgba(17,19,24,0.84)";
            ctx.fillRect(
              ox + (gx + i) * cell,
              oy + (gy + j) * cell,
              Math.max(1, cell - 1),
              Math.max(1, cell - 1),
            );
          }
        }
      };

      // side view: j = height index, flip so roof reads at the top
      const sideFlipped: boolean[][] = [];
      for (let i = 0; i < NX; i++) {
        sideFlipped[i] = [];
        for (let j = 0; j < NY; j++) sideFlipped[i][j] = side[i][NY - 1 - j];
      }
      // plan view is stored j = z index; flip so +z reads upward
      const planFlipped: boolean[][] = [];
      for (let i = 0; i < NX; i++) {
        planFlipped[i] = [];
        for (let j = 0; j < NZ; j++) planFlipped[i][j] = plan[i][NZ - 1 - j];
      }
      // front view: j = height index, flip so roof reads at the top
      const frontFlipped: boolean[][] = [];
      for (let i = 0; i < NZ; i++) {
        frontFlipped[i] = [];
        for (let j = 0; j < NY; j++) frontFlipped[i][j] = front[i][NY - 1 - j];
      }

      paint(sideFlipped, NX, NY, 0, 0);
      paint(planFlipped, NX, NZ, 0, NY + GAP);
      // Front view is shorter than the plan band (NY < NZ), so centre it
      // vertically in the band instead of pinning it to the top, which left
      // a dead strip underneath it.
      const FY = Math.floor((NZ - NY) / 2);
      paint(frontFlipped, NZ, NY, NX + GAP, NY + GAP + FY);

      // ---- frames + axis ticks -------------------------------------------
      ctx.strokeStyle = "rgba(17,19,24,0.35)";
      ctx.lineWidth = 1;
      const frame = (c: number, r: number, gx: number, gy: number) => {
        ctx.strokeRect(
          Math.round(ox + gx * cell) + 0.5,
          Math.round(oy + gy * cell) + 0.5,
          Math.round(c * cell) - 1,
          Math.round(r * cell) - 1,
        );
      };
      frame(NX, NY, 0, 0);
      frame(NX, NZ, 0, NY + GAP);
      frame(NZ, NY, NX + GAP, NY + GAP + FY);

      // ground datum under the front elevation
      ctx.strokeStyle = "rgba(17,19,24,0.55)";
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(ox + (NX + GAP) * cell, oy + (NY + GAP + FY + NY) * cell + 5);
      ctx.lineTo(ox + (NX + GAP + NZ) * cell, oy + (NY + GAP + FY + NY) * cell + 5);
      ctx.stroke();
      ctx.setLineDash([]);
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
        <span>XY · side elevation · 56 × 14</span>
        <span>XZ · plan · 56 × 25</span>
        <span>YZ · front · 25 × 14</span>
        <span className="text-accent">■ surface voxel</span>
        <span>■ interior voxel</span>
      </div>
    </div>
  );
}
