import { useEffect, useRef } from "react";
import {
  evaluateProceduralProfile,
  type DesignParams,
} from "@/neon/scene/CarModels";

/**
 * Fig. 02 — the triplane section, rebuilt to the user's reference layout:
 *
 *   Top:    a light-blue 3D isometric car on a fine grid ("3D GEOMETRY
 *           (ISOMETRIC VIEW)") + the "SAME GEOMETRY, THREE VIEWS" note.
 *   Middle: three orthographic views side by side (side / plan / front),
 *           each a smooth silhouette from the live procedural profile on
 *           a fine grid, with dimension lines (LENGTH / HEIGHT / WIDTH).
 *   Bottom: the triplane feature volume (three translucent iso planes
 *           with occupancy grids) → the fused 3D feature volume voxel
 *           cube (56 × 25 × 14) → "FROM VIEWS TO Cd".
 *
 * All visuals are clean vector/canvas illustrations drawn from the live
 * procedural profile. No pixel cells in the three views, no photo, no AI
 * image. Schematic only: the silhouettes come from the live procedural
 * car's height/width profile (the same loft the 3D tunnel morphs), not
 * from a real triplane extraction. The real triplane phase reads 128×128
 * depth maps per plane from the mesh.
 */

type Kind = "side" | "plan" | "front";

const Y_MAX = 1.5; // metres; fixed so the car grows/shrinks with roof height
const WHEEL_U = [0.2, 0.8]; // axles from 4,610 mm length / 2,785 mm wheelbase
const WHEEL_R = 0.34; // metres (~0.68 m diameter)
const WHEEL_CY = 0.34;
const COBALT = "#1d4ed8";
const FILL = "rgba(29,78,216,0.14)";
const GRID = "rgba(29,78,216,0.10)";
const DIM = "#6b7280";

/** Classic 30° isometric projection, used only for the fused voxel
 * cube: a cube needs equal 30° axes to read as a cube. The shallow
 * dimetric used for the car would flatten it into a slab. */
function isoFit(
  W: number,
  H: number,
  pts: Pt3[],
  pad = 10,
): { P: (x: number, y: number, z: number) => [number, number]; s: number } {
  const c30 = Math.cos(Math.PI / 6);
  const s30 = 0.5;
  let sxMin = Infinity;
  let sxMax = -Infinity;
  let syMin = Infinity;
  let syMax = -Infinity;
  for (const [x, y, z] of pts) {
    const sx = (x - z) * c30;
    const sy = (x + z) * s30 - y;
    sxMin = Math.min(sxMin, sx);
    sxMax = Math.max(sxMax, sx);
    syMin = Math.min(syMin, sy);
    syMax = Math.max(syMax, sy);
  }
  const s = Math.min(
    (W - 2 * pad) / (sxMax - sxMin),
    (H - 2 * pad) / (syMax - syMin),
  );
  const ox = pad + (W - 2 * pad - (sxMax - sxMin) * s) / 2 - sxMin * s;
  const oy = pad + (H - 2 * pad - (syMax - syMin) * s) / 2 - syMin * s;
  return {
    P: (x: number, y: number, z: number): [number, number] => [
      ox + (x - z) * c30 * s,
      oy + ((x + z) * s30 - y) * s,
    ],
    s,
  };
}

/* ------------------------------------------------------------------ */
/* shared helpers                                                      */
/* ------------------------------------------------------------------ */

function sampleProfile(params: DesignParams) {
  const halfLen = 2.24 + (params.carLength / 1000) * 0.5;
  const profAt = (u: number) => evaluateProceduralProfile(u, params);
  const NX = 56;
  let maxHalf = 0;
  let yMin = Y_MAX;
  for (let k = 0; k < NX; k++) {
    const pr = profAt((k + 0.5) / NX);
    maxHalf = Math.max(maxHalf, pr.halfWidth);
    yMin = Math.min(yMin, pr.yBottom);
  }
  return { halfLen, profAt, maxHalf, yMin };
}

function drawFineGrid(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  step = 14,
) {
  ctx.strokeStyle = GRID;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = step; x < W; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
  }
  for (let y = step; y < H; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
  }
  ctx.stroke();
}

type DrawFn = (
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
) => void;

function FigureCanvas({
  draw,
  className = "",
  label,
}: {
  draw: DrawFn;
  className?: string;
  label?: string;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const renderRef = useRef(() => {});

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const render = () => {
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
      drawRef.current(ctx, W, H);
    };
    renderRef.current = render;
    render();
    const ro = new ResizeObserver(render);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  // Redraw after every render (params change -> new profile).
  useEffect(() => {
    renderRef.current();
  });

  return (
    <div ref={wrapRef} className={`w-full min-w-0 ${className}`}>
      <canvas ref={canvasRef} className="block" aria-label={label} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* dimetric projection (shared by iso car, feature volume, fused cube) */
/* ------------------------------------------------------------------ */

type Pt3 = [number, number, number];

// Dimetric projection: length axis (x, nose -x -> tail +x) runs right and
// only barely up (~3 deg), width axis (z, near -z -> far +z) runs right
// and up (~16 deg), height straight up. The nearly level length axis
// keeps the car flat and readable; a steeper length slope tilts the
// whole car and turns it into a wedge/sail. The width axis is modest
// so the top face is a band, not a slab that dwarfs the side face.
const DIM_AX = 0.99;
const DIM_AY = -0.03;
const DIM_BX = 0.4;
const DIM_BY = -0.22;

/** Fit a dimetric projection of the given 3D points into W×H. */
function dimFit(
  W: number,
  H: number,
  pts: Pt3[],
  pad = 10,
): { P: (x: number, y: number, z: number) => [number, number]; s: number } {
  let sxMin = Infinity;
  let sxMax = -Infinity;
  let syMin = Infinity;
  let syMax = -Infinity;
  for (const [x, y, z] of pts) {
    const sx = DIM_AX * x + DIM_BX * z;
    const sy = DIM_AY * x + DIM_BY * z - y;
    sxMin = Math.min(sxMin, sx);
    sxMax = Math.max(sxMax, sx);
    syMin = Math.min(syMin, sy);
    syMax = Math.max(syMax, sy);
  }
  const s = Math.min(
    (W - 2 * pad) / (sxMax - sxMin),
    (H - 2 * pad) / (syMax - syMin),
  );
  const ox = pad + (W - 2 * pad - (sxMax - sxMin) * s) / 2 - sxMin * s;
  const oy = pad + (H - 2 * pad - (syMax - syMin) * s) / 2 - syMin * s;
  return {
    P: (x: number, y: number, z: number): [number, number] => [
      ox + (DIM_AX * x + DIM_BX * z) * s,
      oy + (DIM_AY * x + DIM_BY * z - y) * s,
    ],
    s,
  };
}

/* ------------------------------------------------------------------ */
/* 3D isometric car                                                    */
/* ------------------------------------------------------------------ */

/**
 * 3D isometric car: a proper solid car built from the live loft profile
 * and projected with the shared dimetric projection (shallow length
 * slope, so the car stays level and reads as a car, not a sail).
 *
 * Faces, back to front: ground grid + shadow, top face (roof/hood/trunk
 * strip between the near and far top edges), front face (nose
 * cross-section), near side face (the full side silhouette), glasshouse
 * inset, and the two near-side wheels as ellipses. All faces come from
 * the same live procedural profile, so the car still morphs with the
 * sliders. x is length (nose -halfLen, tail +halfLen), y is height,
 * z is width (near -maxHalf, far +maxHalf).
 */
function drawIsoCar(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  params: DesignParams,
) {
  const { halfLen, profAt, maxHalf } = sampleProfile(params);

  // Fit the bounding box (plus ground margin) into the canvas.
  const corners: Pt3[] = [];
  for (const x of [-halfLen, halfLen])
    for (const z of [-maxHalf, maxHalf])
      for (const y of [0, Y_MAX]) corners.push([x, y, z]);
  const { P, s } = dimFit(W, H, corners, 16);
  const LW = 1.2 / s;

  const N = 64;
  const topAt = (u: number) => {
    const x = -halfLen + u * 2 * halfLen;
    return { x, y: profAt(u).yTop, hw: profAt(u).halfWidth };
  };
  const botAt = (u: number) => {
    const x = -halfLen + u * 2 * halfLen;
    return { x, y: profAt(u).yBottom, hw: profAt(u).halfWidth };
  };

  // Ground grid (y = 0 plane) + soft shadow under the car.
  ctx.strokeStyle = "rgba(29,78,216,0.08)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = -halfLen - 0.6; gx <= halfLen + 0.6; gx += 0.56) {
    const a = P(gx, 0, -maxHalf - 0.35);
    const b = P(gx, 0, maxHalf + 0.35);
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
  }
  for (let gz = -maxHalf - 0.35; gz <= maxHalf + 0.35; gz += 0.28) {
    const a = P(-halfLen - 0.6, 0, gz);
    const b = P(halfLen + 0.6, 0, gz);
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
  }
  ctx.stroke();
  const shC = P(0, 0, 0);
  ctx.fillStyle = "rgba(17,19,24,0.08)";
  ctx.beginPath();
  ctx.ellipse(shC[0], shC[1] + 4, halfLen * s * 1.02, 0.16 * s, -0.18, 0, Math.PI * 2);
  ctx.fill();

  // Top face: the roof panel, drawn as a THIN band along the roofline
  // (a narrow strip, not the full body width). A full-width top face
  // is a big flat parallelogram that reads as a separate slab/wing on
  // top of the car (the old bug, three rounds running). At 0.15 the
  // top face is just the roof's edge, so the car reads as a car and
  // the top surface is a hint, not a wing.
  const TOP_HALF = 0.15; // roof panel half-width as a fraction of body half-width
  ctx.beginPath();
  for (let i = 0; i <= N; i++) {
    const p = topAt(i / N);
    const q = P(p.x, p.y, -p.hw * TOP_HALF);
    if (i === 0) ctx.moveTo(q[0], q[1]);
    else ctx.lineTo(q[0], q[1]);
  }
  for (let i = N; i >= 0; i--) {
    const p = topAt(i / N);
    const q = P(p.x, p.y, p.hw * TOP_HALF);
    ctx.lineTo(q[0], q[1]);
  }
  ctx.closePath();
  // Same fill as the side face and NO outline: the top face blends
  // into the side face as one solid, so the car reads as a single
  // 3D solid, not a side silhouette with a separate slab/wing on top
  // (a lighter fill with its own outline is what made the wing).
  ctx.fillStyle = "rgba(29,78,216,0.30)";
  ctx.fill();

  // Front face (nose cross-section at x = -halfLen): the nose is low
  // and narrow, a small face on the left end of the car.
  {
    const u = 0;
    const pr = profAt(u);
    const yT = pr.yTop;
    const yB = pr.yBottom;
    const hw = pr.halfWidth;
    const M = 12;
    ctx.beginPath();
    for (let i = 0; i <= M; i++) {
      const z = -hw + (i / M) * 2 * hw;
      const q = P(-halfLen, yT, z);
      if (i === 0) ctx.moveTo(q[0], q[1]);
      else ctx.lineTo(q[0], q[1]);
    }
    for (let i = M; i >= 0; i--) {
      const z = -hw + (i / M) * 2 * hw;
      const q = P(-halfLen, yB, z);
      ctx.lineTo(q[0], q[1]);
    }
    ctx.closePath();
    ctx.fillStyle = "rgba(29,78,216,0.22)";
    ctx.fill();
    ctx.strokeStyle = COBALT;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = LW * 0.8;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Near side face: the full side silhouette at z = -hw(u). This is
  // the dominant face, the one that reads as a car.
  ctx.beginPath();
  for (let i = 0; i <= N; i++) {
    const p = topAt(i / N);
    const q = P(p.x, p.y, -p.hw);
    if (i === 0) ctx.moveTo(q[0], q[1]);
    else ctx.lineTo(q[0], q[1]);
  }
  for (let i = N; i >= 0; i--) {
    const p = botAt(i / N);
    const q = P(p.x, p.y, -p.hw);
    ctx.lineTo(q[0], q[1]);
  }
  ctx.closePath();
  ctx.fillStyle = "rgba(29,78,216,0.30)";
  ctx.fill();
  ctx.strokeStyle = COBALT;
  ctx.lineWidth = LW;
  ctx.stroke();

  // Glasshouse inset on the near side: the cabin glass under the
  // roofline, where the profile is near its max height. A B-pillar
  // split keeps it reading as a car, not a blank slab.
  let g0 = -1;
  let g1 = -1;
  let yPeak = 0;
  for (let i = 0; i <= N; i++) yPeak = Math.max(yPeak, profAt(i / N).yTop);
  for (let i = 0; i <= N; i++) {
    if (profAt(i / N).yTop > yPeak - 0.34) {
      if (g0 < 0) g0 = i / N;
      g1 = i / N;
    }
  }
  if (g0 >= 0 && g1 > g0) {
    const M = 24;
    ctx.beginPath();
    for (let i = 0; i <= M; i++) {
      const u = g0 + ((g1 - g0) * i) / M;
      const p = topAt(u);
      const q = P(p.x, p.y - 0.07, -p.hw);
      if (i === 0) ctx.moveTo(q[0], q[1]);
      else ctx.lineTo(q[0], q[1]);
    }
    for (let i = M; i >= 0; i--) {
      const u = g0 + ((g1 - g0) * i) / M;
      const p = topAt(u);
      const q = P(p.x, Math.max(p.y - 0.34, 0.55), -p.hw);
      ctx.lineTo(q[0], q[1]);
    }
    ctx.closePath();
    ctx.fillStyle = "rgba(29,78,216,0.22)";
    ctx.fill();
    ctx.strokeStyle = COBALT;
    ctx.lineWidth = LW * 0.8;
    ctx.stroke();
    // B-pillar split down the middle of the glass.
    const um = (g0 + g1) / 2;
    const pm = topAt(um);
    const t1 = P(pm.x, pm.y - 0.07, -pm.hw);
    const t2 = P(pm.x, Math.max(pm.y - 0.34, 0.55), -pm.hw);
    ctx.beginPath();
    ctx.moveTo(t1[0], t1[1]);
    ctx.lineTo(t2[0], t2[1]);
    ctx.strokeStyle = COBALT;
    ctx.lineWidth = LW * 0.8;
    ctx.stroke();
  }

  // Roof glass panel on the top face (same u range as the side glass),
  // drawn within the thin roof band so it sits on the top face.
  if (g0 >= 0 && g1 > g0) {
    const M = 24;
    ctx.beginPath();
    for (let i = 0; i <= M; i++) {
      const u = g0 + ((g1 - g0) * i) / M;
      const p = topAt(u);
      const q = P(p.x, p.y - 0.07, -p.hw * TOP_HALF * 0.82);
      if (i === 0) ctx.moveTo(q[0], q[1]);
      else ctx.lineTo(q[0], q[1]);
    }
    for (let i = M; i >= 0; i--) {
      const u = g0 + ((g1 - g0) * i) / M;
      const p = topAt(u);
      const q = P(p.x, p.y - 0.07, p.hw * TOP_HALF * 0.82);
      ctx.lineTo(q[0], q[1]);
    }
    ctx.closePath();
    ctx.fillStyle = "rgba(29,78,216,0.20)";
    ctx.fill();
  }

  // Wheels on the near side. A wheel is a circle in the (x, y) plane;
  // under the dimetric projection it is an ellipse tilted by the length
  // axis angle (~-10 deg). Drawn as ellipses so they sit flat on the
  // ground and read as wheels, not floating discs.
  const tilt = Math.atan2(DIM_AY, DIM_AX);
  for (const u of WHEEL_U) {
    const x = -halfLen + u * 2 * halfLen;
    const c = P(x, WHEEL_CY, -maxHalf);
    const rx = WHEEL_R * s;
    const ry = WHEEL_R * s;
    ctx.beginPath();
    ctx.ellipse(c[0], c[1], rx, ry, tilt, 0, Math.PI * 2);
    ctx.fillStyle = "#DCE6F7";
    ctx.fill();
    ctx.strokeStyle = COBALT;
    ctx.lineWidth = LW;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(c[0], c[1], rx * 0.34, ry * 0.34, tilt, 0, Math.PI * 2);
    ctx.fillStyle = "#111318";
    ctx.fill();
  }
}

/* ------------------------------------------------------------------ */
/* orthographic views with dimension lines                             */
/* ------------------------------------------------------------------ */

function arrowH(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dir: 1 | -1,
) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - dir * 6, y - 2.5);
  ctx.lineTo(x - dir * 6, y + 2.5);
  ctx.closePath();
  ctx.fill();
}

function arrowV(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dir: 1 | -1,
) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - 2.5, y - dir * 6);
  ctx.lineTo(x + 2.5, y - dir * 6);
  ctx.closePath();
  ctx.fill();
}

function dimLineH(
  ctx: CanvasRenderingContext2D,
  x0: number,
  x1: number,
  y: number,
  label: string,
) {
  ctx.strokeStyle = DIM;
  ctx.fillStyle = DIM;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.lineTo(x1, y);
  ctx.moveTo(x0, y - 3);
  ctx.lineTo(x0, y + 3);
  ctx.moveTo(x1, y - 3);
  ctx.lineTo(x1, y + 3);
  ctx.stroke();
  arrowH(ctx, x0, y, 1);
  arrowH(ctx, x1, y, -1);
  ctx.font = "9px 'IBM Plex Mono', monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(label, (x0 + x1) / 2, y + 5);
}

function dimLineV(
  ctx: CanvasRenderingContext2D,
  x: number,
  y0: number,
  y1: number,
  label: string,
) {
  ctx.strokeStyle = DIM;
  ctx.fillStyle = DIM;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y0);
  ctx.lineTo(x, y1);
  ctx.moveTo(x - 3, y0);
  ctx.lineTo(x + 3, y0);
  ctx.moveTo(x - 3, y1);
  ctx.lineTo(x + 3, y1);
  ctx.stroke();
  arrowV(ctx, x, y0, 1);
  arrowV(ctx, x, y1, -1);
  ctx.save();
  ctx.translate(x + 13, (y0 + y1) / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.font = "9px 'IBM Plex Mono', monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 0, 0);
  ctx.restore();
}

function drawView(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  params: DesignParams,
  kind: Kind,
  dimHLabel: string,
  dimVLabel: string,
) {
  const { halfLen, profAt, maxHalf } = sampleProfile(params);
  drawFineGrid(ctx, W, H, 14);
  const pad = 6;
  const dimB = 30; // bottom strip for the horizontal dimension
  const dimR = 48; // right strip for the vertical dimension
  const areaW = W - dimR;
  const areaH = H - dimB;
  let carL = 0;
  let carR = 0;
  let carT = 0;
  let carB = 0;

  if (kind === "side") {
    // x: [-halfLen, halfLen], y: [0, Y_MAX] (y up), ground at y = 0.
    const s = Math.min(
      (areaW - pad * 2) / (2 * halfLen),
      (areaH - pad * 2) / Y_MAX,
    );
    const ox = (areaW - 2 * halfLen * s) / 2;
    const oy = (areaH - Y_MAX * s) / 2;
    const X = (x: number) => ox + (x + halfLen) * s;
    const Y = (y: number) => oy + (Y_MAX - y) * s;
    carL = X(-halfLen);
    carR = X(halfLen);
    carT = Y(Y_MAX);
    carB = Y(0);
    ctx.strokeStyle = "rgba(17,19,24,0.35)";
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
      ctx.fillStyle = "#DCE6F7";
      ctx.fill();
      ctx.strokeStyle = COBALT;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.36, 0, Math.PI * 2);
      ctx.fillStyle = COBALT;
      ctx.fill();
    }
  } else if (kind === "plan") {
    // x: [-halfLen, halfLen], z: [-maxHalf, maxHalf].
    const s = Math.min(
      (areaW - pad * 2) / (2 * halfLen),
      (areaH - pad * 2) / (2 * maxHalf),
    );
    const ox = (areaW - 2 * halfLen * s) / 2;
    const oy = (areaH - 2 * maxHalf * s) / 2;
    const X = (x: number) => ox + (x + halfLen) * s;
    const Z = (z: number) => oy + (maxHalf - z) * s;
    carL = X(-halfLen);
    carR = X(halfLen);
    carT = Z(maxHalf);
    carB = Z(-maxHalf);
    ctx.strokeStyle = "rgba(17,19,24,0.35)";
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

    // Glasshouse: the cabin glass in the middle, shaped as a long lens
    // that tapers at the windscreen and the rear window (narrower at
    // both ends, widest over the roof). A plain rectangle here reads as
    // a box, not glass. The range covers the windscreen slope and the
    // rear window slope, not just the flat roof.
    let g0 = -1;
    let g1 = -1;
    let yPeak = 0;
    for (let i = 0; i <= STEPS; i++) yPeak = Math.max(yPeak, profAt(i / STEPS).yTop);
    for (let i = 0; i <= STEPS; i++) {
      if (profAt(i / STEPS).yTop > yPeak - 0.55) {
        if (g0 < 0) g0 = i / STEPS;
        g1 = i / STEPS;
      }
    }
    if (g0 >= 0 && g1 > g0) {
      const M = 24;
      // Glass half-width factor: 0.55 at the ends (windscreen / rear
      // window), 0.82 over the roof, so the glass tapers like a lens.
      const gf = (u: number) =>
        0.55 + 0.27 * Math.sin(Math.PI * ((u - g0) / (g1 - g0)));
      ctx.beginPath();
      for (let i = 0; i <= M; i++) {
        const u = g0 + ((g1 - g0) * i) / M;
        const x = -halfLen + u * 2 * halfLen;
        if (i === 0) ctx.moveTo(X(x), Z(profAt(u).halfWidth * gf(u)));
        else ctx.lineTo(X(x), Z(profAt(u).halfWidth * gf(u)));
      }
      for (let i = M; i >= 0; i--) {
        const u = g0 + ((g1 - g0) * i) / M;
        const x = -halfLen + u * 2 * halfLen;
        ctx.lineTo(X(x), Z(-profAt(u).halfWidth * gf(u)));
      }
      ctx.closePath();
      ctx.fillStyle = "rgba(29,78,216,0.25)";
      ctx.fill();
      ctx.strokeStyle = COBALT;
      ctx.lineWidth = 1;
      ctx.stroke();
      // Shut lines at the glass edges: windscreen base and rear window
      // end, marking hood / glass / trunk.
      for (const u of [g0, g1]) {
        const x = X(-halfLen + u * 2 * halfLen);
        ctx.beginPath();
        ctx.moveTo(x, Z(-profAt(u).halfWidth) + 2);
        ctx.lineTo(x, Z(profAt(u).halfWidth) - 2);
        ctx.strokeStyle = "rgba(29,78,216,0.45)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  } else {
    // front: a proper car face, not the max-width rectangle. The old
    // version took the max half-width over every station at each height,
    // which is the full body width from the ground to the roof, so it
    // drew a plain rectangle. A real car's face is full width up to the
    // beltline, then the greenhouse tapers to ~72% of body width up to
    // the roof (the loft does not model the narrower glasshouse, so it
    // is drawn here). Grille, headlights, and wheels finish the face.
    const yRoof = 1.34 + params.roofHeight / 1000;
    const beltY = 0.72;
    const ghF = 0.72; // greenhouse half-width as a fraction of body width
    const s = Math.min(
      (areaW - pad * 2) / (2 * maxHalf),
      (areaH - pad * 2) / Y_MAX,
    );
    const ox = (areaW - 2 * maxHalf * s) / 2;
    const oy = (areaH - Y_MAX * s) / 2;
    const Z = (z: number) => ox + (z + maxHalf) * s;
    const Y = (y: number) => oy + (Y_MAX - y) * s;
    carL = Z(-maxHalf);
    carR = Z(maxHalf);
    carT = Y(yRoof);
    carB = Y(0);
    // Ground line
    ctx.strokeStyle = "rgba(17,19,24,0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Z(-maxHalf), Y(0));
    ctx.lineTo(Z(maxHalf), Y(0));
    ctx.stroke();
    // Body outline: full width to the beltline, tapered greenhouse,
    // rounded roof cap.
    const halfAt = (y: number) => {
      if (y <= beltY) return maxHalf;
      const t = (y - beltY) / Math.max(0.05, yRoof - beltY);
      const sm = t * t * (3 - 2 * t);
      return maxHalf * (1 - (1 - ghF) * sm);
    };
    const YS = 48;
    ctx.beginPath();
    for (let i = 0; i <= YS; i++) {
      const y = (i / YS) * yRoof;
      if (i === 0) ctx.moveTo(Z(halfAt(y)), Y(y));
      else ctx.lineTo(Z(halfAt(y)), Y(y));
    }
    for (let i = 1; i <= 12; i++) {
      const a = (i / 12) * Math.PI;
      const z = Math.cos(a) * halfAt(yRoof);
      const y = yRoof + Math.sin(a) * 0.05;
      ctx.lineTo(Z(z), Y(y));
    }
    for (let i = YS; i >= 0; i--) {
      const y = (i / YS) * yRoof;
      ctx.lineTo(Z(-halfAt(y)), Y(y));
    }
    ctx.closePath();
    ctx.fillStyle = FILL;
    ctx.fill();
    ctx.strokeStyle = COBALT;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Glass: the windscreen inside the greenhouse, a darker inset.
    const ghHalf = maxHalf * ghF;
    ctx.beginPath();
    ctx.moveTo(Z(-ghHalf * 0.86), Y(beltY + 0.06));
    ctx.lineTo(Z(-ghHalf * 0.78), Y(yRoof - 0.1));
    ctx.lineTo(Z(ghHalf * 0.78), Y(yRoof - 0.1));
    ctx.lineTo(Z(ghHalf * 0.86), Y(beltY + 0.06));
    ctx.closePath();
    ctx.fillStyle = "rgba(29,78,216,0.25)";
    ctx.fill();
    ctx.strokeStyle = COBALT;
    ctx.lineWidth = 1;
    ctx.stroke();
    // Grille: a slim dark slot in the lower centre. It must read as
    // a slot, not a big black box swallowing the face (the old bug:
    // 62% wide and solid black). Narrower, shorter, dark slate with a
    // cobalt outline so it sits on the face instead of dominating it.
    const gW = maxHalf * 0.45;
    const gY0 = 0.3;
    const gY1 = 0.4;
    ctx.beginPath();
    ctx.roundRect(Z(-gW), Y(gY1), gW * 2 * s, (gY1 - gY0) * s, 3);
    ctx.fillStyle = "#1E293B";
    ctx.fill();
    ctx.strokeStyle = COBALT;
    ctx.lineWidth = 1;
    ctx.stroke();
    // Headlights: sleek angular shapes at the sides, at beltline height.
    for (const dir of [-1, 1] as const) {
      const hx0 = dir * maxHalf * 0.98;
      const hx1 = dir * maxHalf * 0.52;
      ctx.beginPath();
      ctx.moveTo(Z(hx0), Y(0.66));
      ctx.lineTo(Z(hx1), Y(0.72));
      ctx.lineTo(Z(hx1), Y(0.6));
      ctx.lineTo(Z(hx0), Y(0.56));
      ctx.closePath();
      ctx.fillStyle = "#DCE6F7";
      ctx.fill();
      ctx.strokeStyle = COBALT;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    // Wheels at the bottom corners, sitting on the ground line. Drawn
    // at about half true scale: a real wheel is 0.68 m across, nearly
    // half the car's height, and at true scale the wheels dominate the
    // whole face (that was the old bug). Small wheels read as wheels
    // without swallowing the grille and headlights.
    const wr = WHEEL_R * s * 0.55;
    for (const dir of [-1, 1] as const) {
      const cx = Z(dir * (maxHalf - wr * 0.9));
      const cy = Y(wr / s);
      ctx.beginPath();
      ctx.arc(cx, cy, wr, 0, Math.PI * 2);
      ctx.fillStyle = "#111318";
      ctx.fill();
      ctx.strokeStyle = COBALT;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, wr * 0.4, 0, Math.PI * 2);
      ctx.fillStyle = "#DCE6F7";
      ctx.fill();
    }
  }

  // Dimension lines, measured off the car's own extent.
  dimLineH(ctx, carL, carR, areaH + 12, dimHLabel);
  dimLineV(ctx, areaW + 12, carT, carB, dimVLabel);
}

/* ------------------------------------------------------------------ */
/* triplane feature volume (three iso planes with occupancy grids)     */
/* ------------------------------------------------------------------ */

/**
 * Triplane feature volume: three clearly orthogonal translucent planes
 * meeting at one corner, each with a visible voxel grid and the car
 * occupancy on it.
 *
 * The old version drew the planes at the car's TRUE proportions
 * (side 4.48 m long x 1.5 m tall, plan 4.48 x 1.82 m), so the side
 * plane was one long horizontal slab that swallowed the other two and
 * the whole thing read as a single muddled blue wedge. The fix is a
 * NORMALIZED box corner: the three planes are quads of comparable
 * visual size (length 1.7, width 1.05, height 1.0 in normalized
 * units), arranged like the corner of a box, so each plane is clearly
 * its own face. The occupancy on each face is still sampled from the
 * real live profile (mapped from normalized coords back to car
 * coords), so the car shapes on the planes are honest.
 *
 * Planes share the front-bottom-near corner (nose, ground, near
 * side) and extend from it: XY (side) vertical on the near side, XZ
 * (plan) horizontal on the ground, YZ (front) vertical at the nose.
 * Each plane has grid lines between its cells so the voxel grid is
 * readable, and the occupancy pattern is the real car shape.
 */
function drawFeatureVolume(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  params: DesignParams,
) {
  const { halfLen, profAt, maxHalf } = sampleProfile(params);
  // Normalized box-corner dimensions (not the car's true metres): the
  // three faces are comparable in visual size, so each reads as its
  // own plane. L along the length axis, W along the width axis, H up.
  const BL = 1.7;
  const BW = 1.05;
  const BH = 1.0;
  const corners: Pt3[] = [];
  for (const x of [0, BL])
    for (const z of [0, BW])
      for (const y of [0, BH]) corners.push([x, y, z]);
  const { P } = dimFit(W, H, corners, 34);

  // Occupancy samplers, mapped from normalized (u, v) on each face
  // back to the car's own coords.
  const sideOcc = (u: number, v: number) => {
    const x = -halfLen + u * 2 * halfLen;
    const y = v * Y_MAX;
    const pr = profAt(Math.max(0, Math.min(1, u)));
    return y >= pr.yBottom && y <= pr.yTop;
  };
  const planOcc = (u: number, w: number) => {
    const x = -halfLen + u * 2 * halfLen;
    const z = -maxHalf + w * 2 * maxHalf;
    const pr = profAt(Math.max(0, Math.min(1, u)));
    return Math.abs(z) <= pr.halfWidth;
  };
  const halfAtY = (y: number) => {
    let half = 0;
    for (let k = 0; k < 56; k++) {
      const pr = profAt((k + 0.5) / 56);
      if (y >= pr.yBottom && y <= pr.yTop) half = Math.max(half, pr.halfWidth);
    }
    return half;
  };
  const frontOcc = (w: number, v: number) => {
    const z = -maxHalf + w * 2 * maxHalf;
    const y = v * Y_MAX;
    return Math.abs(z) <= halfAtY(y);
  };

  // Draw one plane: node(i, j) gives the 3D point of grid node (i, j),
  // occ(i, j) says whether cell (i, j) is occupied. Cells adjacent to
  // an occupied cell read as low occupancy, the rest as empty space.
  // Every cell gets a thin grid stroke so the voxel grid is visible.
  const drawPlane = (
    cols: number,
    rows: number,
    node: (i: number, j: number) => Pt3,
    occ: (i: number, j: number) => boolean,
  ) => {
    const grid: boolean[][] = [];
    for (let j = 0; j < rows; j++) {
      grid.push([]);
      for (let i = 0; i < cols; i++) grid[j].push(occ(i, j));
    }
    const c00 = P(...node(0, 0));
    const c10 = P(...node(cols, 0));
    const c11 = P(...node(cols, rows));
    const c01 = P(...node(0, rows));
    // Plane background quad
    ctx.beginPath();
    ctx.moveTo(c00[0], c00[1]);
    ctx.lineTo(c10[0], c10[1]);
    ctx.lineTo(c11[0], c11[1]);
    ctx.lineTo(c01[0], c01[1]);
    ctx.closePath();
    ctx.fillStyle = "rgba(29,78,216,0.05)";
    ctx.fill();
    // Occupancy cells, each with a visible grid stroke. The alphas are
    // deliberately light (high 0.45, low 0.15, empty 0.04) so the car
    // silhouette stands out against a pale plane; darker values turn
    // the whole plane into one muddy blue mass (that was the old bug).
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        let a = 0.04;
        if (grid[j][i]) {
          a = 0.45;
        } else if (
          (i > 0 && grid[j][i - 1]) ||
          (i < cols - 1 && grid[j][i + 1]) ||
          (j > 0 && grid[j - 1][i]) ||
          (j < rows - 1 && grid[j + 1][i])
        ) {
          a = 0.15;
        }
        const a00 = P(...node(i, j));
        const a10 = P(...node(i + 1, j));
        const a11 = P(...node(i + 1, j + 1));
        const a01 = P(...node(i, j + 1));
        ctx.beginPath();
        ctx.moveTo(a00[0], a00[1]);
        ctx.lineTo(a10[0], a10[1]);
        ctx.lineTo(a11[0], a11[1]);
        ctx.lineTo(a01[0], a01[1]);
        ctx.closePath();
        ctx.fillStyle = `rgba(29,78,216,${a.toFixed(2)})`;
        ctx.fill();
        ctx.strokeStyle = "rgba(29,78,216,0.28)";
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
    }
    // Plane border
    ctx.beginPath();
    ctx.moveTo(c00[0], c00[1]);
    ctx.lineTo(c10[0], c10[1]);
    ctx.lineTo(c11[0], c11[1]);
    ctx.lineTo(c01[0], c01[1]);
    ctx.closePath();
    ctx.strokeStyle = COBALT;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  };

  // Draw back to front: plan (ground) first, then front (nose), then
  // side (near) last, so the corner reads cleanly and the labels do
  // not sit on top of the planes.
  // XZ (plan) floor at y = 0, spanning the box length and width.
  drawPlane(
    18,
    10,
    (i, j) => [(i / 18) * BL, 0, (j / 10) * BW],
    (i, j) => planOcc((i + 0.5) / 18, (j + 0.5) / 10),
  );
  // YZ (front) at the nose (x = 0), spanning width and height.
  drawPlane(
    10,
    9,
    (i, j) => [0, (j / 9) * BH, (i / 10) * BW],
    (i, j) => frontOcc((i + 0.5) / 10, (j + 0.5) / 9),
  );
  // XY (side) on the near side (z = 0), spanning length and height.
  drawPlane(
    18,
    9,
    (i, j) => [(i / 18) * BL, (j / 9) * BH, 0],
    (i, j) => sideOcc((i + 0.5) / 18, (j + 0.5) / 9),
  );

  // Plane labels, placed outside the planes so they never overlap
  // them. The fit pad (34) leaves room for them.
  ctx.font = "9px 'IBM Plex Mono', monospace";
  ctx.fillStyle = "#6b7280";
  ctx.textBaseline = "middle";
  // XY (side): left of the corner, clear of the planes (the old
  // placement at the side plane's centre sat on top of the front
  // plane).
  const xy = P(0, BH * 0.5, 0);
  ctx.textAlign = "right";
  ctx.fillText("XY (side)", xy[0] - 8, xy[1]);
  // YZ (front): above the front plane.
  const yz = P(0, BH, BW * 0.5);
  ctx.textAlign = "center";
  ctx.fillText("YZ (front)", yz[0], yz[1] - 12);
  // XZ (plan): BELOW the plan plane's centre, not to the right of its
  // far corner (the far corner sits at the canvas edge, so a label
  // there gets cut off; that was the old bug).
  const xz = P(BL * 0.5, 0, BW * 0.5);
  ctx.textAlign = "center";
  ctx.fillText("XZ (plan)", xz[0], xz[1] + 12);
}

/* ------------------------------------------------------------------ */
/* fused 3D feature volume voxel cube (56 × 25 × 14)                   */
/* ------------------------------------------------------------------ */

/**
 * Fused 3D feature volume voxel cube (56 × 25 × 14).
 *
 * Drawn as a proper isometric cube (equal visual edges), not a
 * 56:25:14 slab — the reference draws it as a cube, and a long slab
 * reads as a plain blue box. Each visible face carries a voxel grid
 * with individual cells stroked so the voxels are visible, shaded by
 * occupancy: dark blue = high, mid blue = low, pale = empty, denser
 * and darker toward the bottom and centre, lighter toward the top.
 * A dashed bounding hexagon sits around the cube, as in the reference.
 */
function drawFusedCube(ctx: CanvasRenderingContext2D, W: number, H: number) {
  // Unit cube in (x, y, z) in [0, 1]^3; the 56 × 25 × 14 is the voxel
  // resolution, shown as text, not the drawn proportions.
  const corners: Pt3[] = [];
  for (const x of [0, 1])
    for (const y of [0, 1])
      for (const z of [0, 1]) corners.push([x, y, z]);
  const { P } = isoFit(W, H, corners, 22);
  const hash = (a: number, b: number, c: number) => {
    const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };

  const drawFace = (
    cols: number,
    rows: number,
    node: (i: number, j: number) => Pt3,
    shade: (i: number, j: number) => number,
  ) => {
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const a00 = P(...node(i, j));
        const a10 = P(...node(i + 1, j));
        const a11 = P(...node(i + 1, j + 1));
        const a01 = P(...node(i, j + 1));
        ctx.beginPath();
        ctx.moveTo(a00[0], a00[1]);
        ctx.lineTo(a10[0], a10[1]);
        ctx.lineTo(a11[0], a11[1]);
        ctx.lineTo(a01[0], a01[1]);
        ctx.closePath();
        ctx.fillStyle = `rgba(29,78,216,${shade(i, j).toFixed(2)})`;
        ctx.fill();
        // Grid stroke between cells: this is what makes the individual
        // voxels visible instead of one flat blue box.
        ctx.strokeStyle = "rgba(29,78,216,0.35)";
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
    }
    const c00 = P(...node(0, 0));
    const c10 = P(...node(cols, 0));
    const c11 = P(...node(cols, rows));
    const c01 = P(...node(0, rows));
    ctx.beginPath();
    ctx.moveTo(c00[0], c00[1]);
    ctx.lineTo(c10[0], c10[1]);
    ctx.lineTo(c11[0], c11[1]);
    ctx.lineTo(c01[0], c01[1]);
    ctx.closePath();
    ctx.strokeStyle = COBALT;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  };

  // Front face (z = 1): denser and darker toward the bottom.
  drawFace(
    7,
    4,
    (i, j) => [i / 7, j / 4, 1],
    (i, j) => 0.18 + 0.55 * (1 - j / 4) * (0.55 + 0.45 * hash(i, j, 1)),
  );
  // Right face (x = 1): same shading, slightly lighter.
  drawFace(
    5,
    4,
    (i, j) => [1, j / 4, i / 5],
    (i, j) => 0.16 + 0.45 * (1 - j / 4) * (0.55 + 0.45 * hash(i, j, 2)),
  );
  // Top face (y = 1): lightest, with a darker centre band.
  drawFace(
    7,
    5,
    (i, j) => [i / 7, 1, j / 5],
    (i, j) => {
      const cx = Math.abs(i / 7 - 0.5) * 2;
      const cz = Math.abs(j / 5 - 0.5) * 2;
      const d = Math.max(cx, cz);
      return 0.1 + 0.35 * (1 - d) * (0.6 + 0.4 * hash(i, j, 3));
    },
  );

  // Dashed bounding hexagon, slightly expanded around the cube.
  const ex = (v: number) => 0.5 + (v - 0.5) * 1.22;
  const hex: Pt3[] = [
    [ex(0), ex(1), ex(0)],
    [ex(1), ex(1), ex(0)],
    [ex(1), ex(0), ex(0)],
    [ex(1), ex(0), ex(1)],
    [ex(0), ex(0), ex(1)],
    [ex(0), ex(1), ex(1)],
  ];
  ctx.beginPath();
  hex.forEach(([x, y, z], i) => {
    const [px, py] = P(x, y, z);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = COBALT;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.setLineDash([]);
}

/* ------------------------------------------------------------------ */
/* layout                                                              */
/* ------------------------------------------------------------------ */

const VIEWS: {
  n: string;
  name: string;
  plane: string;
  dims: string;
  desc: string;
  kind: Kind;
  dimH: string;
  dimV: string;
}[] = [
  {
    n: "1",
    name: "SIDE VIEW",
    plane: "XY PLANE",
    dims: "56 × 14",
    desc: "Side elevation — length × height",
    kind: "side",
    dimH: "LENGTH (56)",
    dimV: "HEIGHT (14)",
  },
  {
    n: "2",
    name: "PLAN VIEW",
    plane: "XZ PLANE",
    dims: "56 × 25",
    desc: "Plan outline — length × width",
    kind: "plan",
    dimH: "LENGTH (56)",
    dimV: "WIDTH (25)",
  },
  {
    n: "3",
    name: "FRONT VIEW",
    plane: "YZ PLANE",
    dims: "25 × 14",
    desc: "Front face — width × height",
    kind: "front",
    dimH: "WIDTH (25)",
    dimV: "HEIGHT (14)",
  },
];

export default function Triplane({ params }: { params: DesignParams }) {
  return (
    <div className="w-full">
      {/* 3D isometric car */}
      <div className="flex flex-wrap gap-4">
        <div className="min-w-0 flex-1 basis-[420px]">
          <div className="label text-accent">3D GEOMETRY (ISOMETRIC VIEW)</div>
          <FigureCanvas
            draw={(ctx, W, H) => drawIsoCar(ctx, W, H, params)}
            className="mt-2 h-[240px]"
            label="Isometric 3D view of the car"
          />
        </div>
        <div
          className="w-[150px] shrink-0 border-l pl-4"
          style={{ borderColor: "var(--border-light)" }}
        >
          <div className="label text-ink">SAME GEOMETRY, THREE VIEWS</div>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-2">
            Project the 3D shape into orthographic planes so the model sees
            consistent structure from every angle.
          </p>
        </div>
      </div>

      {/* Three orthographic views */}
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {VIEWS.map((v) => (
          <div key={v.kind} className="min-w-0">
            <div className="flex items-start gap-2">
              <span
                className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-medium"
                style={{ background: "rgba(29,78,216,0.10)", color: "#1d4ed8" }}
              >
                {v.n}
              </span>
              <span className="min-w-0">
                <span className="block font-mono text-[11px] font-medium tracking-[0.08em] text-accent">
                  {v.name}
                </span>
                <span className="mt-0.5 block font-mono text-[10px] tracking-[0.06em] text-ink-3">
                  {v.plane} – {v.dims}
                </span>
                <span className="mt-0.5 block text-[12px] leading-snug text-ink-2">
                  {v.desc}
                </span>
              </span>
            </div>
            <FigureCanvas
              draw={(ctx, W, H) =>
                drawView(ctx, W, H, params, v.kind, v.dimH, v.dimV)
              }
              className="mt-2 h-[190px]"
              label={`${v.name} orthographic view`}
            />
          </div>
        ))}
      </div>

      {/* Feature volume -> fused cube -> From views to Cd */}
      <div className="mt-6 grid items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_20px_minmax(0,1fr)_minmax(0,0.85fr)]">
        <div className="min-w-0">
          <div className="label text-accent">TRIPLANE FEATURE VOLUME</div>
          <FigureCanvas
            draw={(ctx, W, H) => drawFeatureVolume(ctx, W, H, params)}
            className="mt-2 h-[230px]"
            label="Triplane feature volume: three orthogonal planes with occupancy grids"
          />
        </div>
        <div
          className="hidden items-center justify-center pt-[120px] lg:flex"
          aria-hidden="true"
        >
          <span className="text-[20px] text-accent">→</span>
        </div>
        <div className="min-w-0">
          <div className="label text-accent">FUSED 3D FEATURE VOLUME</div>
          <div className="mt-1 font-mono text-[11px] tracking-[0.06em] text-ink">
            56 × 25 × 14
          </div>
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">
            Cobalt outlines mark the surface shell the encoder reads; the
            interior is the occupancy mass it has to infer.
          </p>
          <FigureCanvas
            draw={(ctx, W, H) => drawFusedCube(ctx, W, H)}
            className="mt-2 h-[150px]"
            label="Fused 3D feature volume voxel cube"
          />
        </div>
        <div className="min-w-0">
          <div className="label text-accent">FROM VIEWS TO Cd</div>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-2">
            The encoder reads 128×128 depth maps per plane. Feature grids are
            fused into a 3D volume and regressed to Cd. Voxel resolution: 56 ×
            25 × 14.
          </p>
          <div className="mt-3 space-y-1.5">
            <div className="flex items-center gap-2 text-[12px] text-ink-2">
              <i
                className="h-3 w-3 rounded-[2px]"
                style={{ background: "#1d4ed8" }}
              />
              High occupancy
            </div>
            <div className="flex items-center gap-2 text-[12px] text-ink-2">
              <i
                className="h-3 w-3 rounded-[2px]"
                style={{ background: "rgba(29,78,216,0.45)" }}
              />
              Low occupancy
            </div>
            <div className="flex items-center gap-2 text-[12px] text-ink-2">
              <i
                className="h-3 w-3 rounded-[2px]"
                style={{ background: "rgba(29,78,216,0.12)" }}
              />
              Empty space
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
