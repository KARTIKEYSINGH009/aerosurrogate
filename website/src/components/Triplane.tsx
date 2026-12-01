import { useEffect, useRef } from "react";
import {
  evaluateProceduralProfile,
  type DesignParams,
} from "@/neon/scene/CarModels";

/**
 * Fig. 02 — the same morphed geometry re-projected into three orthographic
 * voxel planes: XY side elevation, XZ plan, YZ front elevation.
 * Cell size is derived from the car's true proportions so voxels stay cubic.
 *
 * Schematic only: the masks are built from the live procedural car's
 * height profile (the same loft the 3D tunnel morphs), not from a real
 * triplane extraction. The real triplane phase reads 128×128 depth maps
 * per plane from the mesh; this figure is a 56 × 25 × 14 voxel sketch of
 * the same shape.
 *
 * Each view is drawn as a smooth silhouette traced from the live profile
 * (side: coupe roofline, plan: tapered outline, front: body face), with
 * the voxel grid painted inside it — surface cells cobalt, interior muted
 * dark. The side view adds the two wheels (axles from the 4,610 mm length
 * / 2,785 mm wheelbase, 0.68 m diameter) so the profile reads as a car.
 * The plan and front views share one visual height and one baseline, so
 * the three views read as a single figure.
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
    const Y_MAX = 1.5; // metres; fixed so the car grows/shrinks with roof height
    const Z_MAX = 1.0; // metres; max plan half-width
    // Wheel axles from the stated DrivAer baseline: 4,610 mm length,
    // 2,785 mm wheelbase, symmetric overhangs.
    const WHEEL_U = [0.2, 0.8];
    const WHEEL_R = 0.34; // metres (~0.68 m diameter)
    const WHEEL_CY = 0.34;

    const draw = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = parent.clientWidth;
      if (!w) return;

      // ---- layout: side full-width on top; plan + front share one
      // visual height and one baseline on the bottom row. The front
      // view's cells are larger (14 rows vs the plan's 25) so it is
      // the same height as the plan, not a small box pushed right.
      const G = Math.max(14, Math.round(w * 0.02));
      const labelH = 16;
      const cs = w / NX; // side cell
      const sideH = NY * cs;
      const cp = (w - G) / (NX + (NZ * NZ) / NY); // plan cell
      const cf = (cp * NZ) / NY; // front cell (25/14 × plan cell)
      const H2 = NZ * cp; // bottom-row height
      const planOy = labelH + sideH + G + labelH;
      const frontOx = NX * cp + G;
      const padB = 8;
      const h = planOy + H2 + padB;

      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const p = paramsRef.current;
      const halfLen = 2.24 + (p.carLength / 1000) * 0.5;
      const profAt = (u: number) => evaluateProceduralProfile(u, p);

      // ---- build masks -----------------------------------------------------
      const side: boolean[][] = [];
      for (let i = 0; i < NX; i++) {
        side[i] = [];
        const prof = profAt((i + 0.5) / NX);
        for (let j = 0; j < NY; j++) {
          const y = ((j + 0.5) / NY) * Y_MAX;
          side[i][j] = y >= prof.yBottom && y <= prof.yTop;
        }
      }
      // Wheel disks in the side mask so the wheels read as voxel-filled too.
      for (let i = 0; i < NX; i++) {
        const u = (i + 0.5) / NX;
        const x = -halfLen + u * (halfLen * 2);
        for (let j = 0; j < NY; j++) {
          const y = ((j + 0.5) / NY) * Y_MAX;
          for (const wu of WHEEL_U) {
            const wx = -halfLen + wu * (halfLen * 2);
            const dx = x - wx;
            const dy = y - WHEEL_CY;
            if (dx * dx + dy * dy < 0.31 * 0.31) side[i][j] = true;
          }
        }
      }

      const plan: boolean[][] = [];
      for (let i = 0; i < NX; i++) {
        plan[i] = [];
        const half = profAt((i + 0.5) / NX).halfWidth;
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
          const prof = profAt((s + 0.5) / NX);
          if (y >= prof.yBottom && y <= prof.yTop) {
            half = Math.max(half, prof.halfWidth);
          }
        }
        for (let i = 0; i < NZ; i++) {
          const z = ((i - (NZ - 1) / 2) / ((NZ - 1) / 2)) * Z_MAX;
          // half > 0 guard: at |z| = 0 the test |z| <= half is true even
          // when no station covers this height, which painted a lone
          // center cell above and below the front face.
          front[i][j] = half > 0 && Math.abs(z) <= half;
        }
      }

      // ---- smooth silhouettes traced from the live profile -----------------
      const INK = "#111318";
      const SIL_FILL = "rgba(17,19,24,0.07)";
      const sideY = (y: number) => labelH + (1 - y / Y_MAX) * sideH;
      const sideX = (u: number) => u * w;
      const STEPS = 112;

      // Side: coupe profile — roofline on top, underbody below.
      ctx.beginPath();
      for (let s = 0; s <= STEPS; s++) {
        const u = s / STEPS;
        const pr = profAt(u);
        if (s === 0) ctx.moveTo(sideX(u), sideY(pr.yTop));
        else ctx.lineTo(sideX(u), sideY(pr.yTop));
      }
      for (let s = STEPS; s >= 0; s--) {
        const u = s / STEPS;
        ctx.lineTo(sideX(u), sideY(profAt(u).yBottom));
      }
      ctx.closePath();
      ctx.fillStyle = SIL_FILL;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Plan: tapered outline from the half-width profile (+z reads up).
      const planX = (u: number) => u * (NX * cp);
      const planZ = (z: number) => planOy + (1 - (z + Z_MAX) / (2 * Z_MAX)) * H2;
      ctx.beginPath();
      for (let s = 0; s <= STEPS; s++) {
        const u = s / STEPS;
        const half = profAt(u).halfWidth;
        if (s === 0) ctx.moveTo(planX(u), planZ(half));
        else ctx.lineTo(planX(u), planZ(half));
      }
      for (let s = STEPS; s >= 0; s--) {
        const u = s / STEPS;
        ctx.lineTo(planX(u), planZ(-profAt(u).halfWidth));
      }
      ctx.closePath();
      ctx.fillStyle = SIL_FILL;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Front: body face — widest half-width at each height, from the
      // lowest body point (ground clearance) up to the roof.
      const frontX = (z: number) =>
        frontOx + ((z + Z_MAX) / (2 * Z_MAX)) * (NZ * cf);
      const frontY = (y: number) => planOy + (1 - y / Y_MAX) * H2;
      const halfAtY = (y: number) => {
        let half = 0;
        for (let s = 0; s < NX; s++) {
          const pr = profAt((s + 0.5) / NX);
          if (y >= pr.yBottom && y <= pr.yTop) half = Math.max(half, pr.halfWidth);
        }
        return half;
      };
      let yMin = Y_MAX;
      for (let s = 0; s < NX; s++) {
        yMin = Math.min(yMin, profAt((s + 0.5) / NX).yBottom);
      }
      const YSTEPS = 56;
      ctx.beginPath();
      for (let s = 0; s <= YSTEPS; s++) {
        const y = yMin + (s / YSTEPS) * (Y_MAX - yMin);
        const x = frontX(halfAtY(y));
        if (s === 0) ctx.moveTo(x, frontY(y));
        else ctx.lineTo(x, frontY(y));
      }
      for (let s = YSTEPS; s >= 0; s--) {
        const y = yMin + (s / YSTEPS) * (Y_MAX - yMin);
        ctx.lineTo(frontX(-halfAtY(y)), frontY(y));
      }
      ctx.closePath();
      ctx.fillStyle = SIL_FILL;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // ---- paint voxels inside the silhouettes ----------------------------
      const paint = (
        mask: boolean[][],
        cols: number,
        rows: number,
        cell: number,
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
            ctx.fillStyle = edge ? "#1d4ed8" : "rgba(17,19,24,0.72)";
            ctx.fillRect(
              gx + i * cell,
              gy + j * cell,
              Math.max(1, cell - 1),
              Math.max(1, cell - 1),
            );
          }
        }
      };

      // Views are stored bottom-up; flip so the roof reads at the top.
      const flip = (mask: boolean[][], cols: number, rows: number) => {
        const out: boolean[][] = [];
        for (let i = 0; i < cols; i++) {
          out[i] = [];
          for (let j = 0; j < rows; j++) out[i][j] = mask[i][rows - 1 - j];
        }
        return out;
      };
      paint(flip(side, NX, NY), NX, NY, cs, 0, labelH);
      paint(flip(plan, NX, NZ), NX, NZ, cp, 0, planOy);
      paint(flip(front, NZ, NY), NZ, NY, cf, frontOx, planOy);

      // ---- wheels on top of the side voxels --------------------------------
      for (const u of WHEEL_U) {
        const cx = sideX(u);
        const cy = sideY(WHEEL_CY);
        const r = (WHEEL_R / Y_MAX) * sideH;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.36, 0, Math.PI * 2);
        ctx.fillStyle = INK;
        ctx.fill();
      }

      // ---- datum lines -------------------------------------------------------
      ctx.strokeStyle = "rgba(17,19,24,0.45)";
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      // Plan centerline (z = 0) through the middle of the plan view.
      ctx.beginPath();
      ctx.moveTo(0, planOy + H2 / 2);
      ctx.lineTo(NX * cp, planOy + H2 / 2);
      ctx.stroke();
      // Ground datum under the front face.
      ctx.beginPath();
      ctx.moveTo(frontOx, planOy + H2 + 5);
      ctx.lineTo(frontOx + NZ * cf, planOy + H2 + 5);
      ctx.stroke();
      ctx.setLineDash([]);

      // ---- view labels -------------------------------------------------------
      ctx.font = "10px 'IBM Plex Mono', ui-monospace, monospace";
      ctx.fillStyle = "rgba(17,19,24,0.55)";
      ctx.textBaseline = "alphabetic";
      ctx.fillText("XY · SIDE — 56 × 14", 0, 10);
      ctx.fillText("XZ · PLAN — 56 × 25", 0, labelH + sideH + G + 10);
      ctx.fillText("YZ · FRONT — 25 × 14", frontOx, labelH + sideH + G + 10);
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
