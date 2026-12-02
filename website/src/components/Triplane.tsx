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
const C30 = Math.cos(Math.PI / 6);
const S30 = 0.5;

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
/* isometric helpers                                                   */
/* ------------------------------------------------------------------ */

type Pt3 = [number, number, number];

/** Fit an isometric projection of the given 3D points into W×H. */
function isoFit(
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
    const sx = (x - z) * C30;
    const sy = (x + z) * S30 - y;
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
      ox + (x - z) * C30 * s,
      oy + ((x + z) * S30 - y) * s,
    ],
    s,
  };
}

/* ------------------------------------------------------------------ */
/* 3D isometric car                                                    */
/* ------------------------------------------------------------------ */

/**
 * 3D isometric car, drawn as an extruded side view.
 *
 * The earlier version projected the loft with a strict 30-degree
 * isometric transform, which put the nose higher on screen than the
 * roof (the length axis drops 2.2 m across the car, more than the
 * 1.34 m roof height), so the car read as a sail, not a car. This
 * version draws the side silhouette itself as the near face (the
 * silhouette already reads as a car in the side view), extrudes it
 * back by the car's width for depth, and rotates the whole car about
 * -13 degrees so the nose dips down-left and the tail rises up-right,
 * like the reference. The top face, nose face, glasshouse inset, and
 * wheels are all drawn from the same live procedural profile, so the
 * car still morphs with the sliders.
 */
function drawIsoCar(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  params: DesignParams,
) {
  const { halfLen, profAt, maxHalf } = sampleProfile(params);
  drawFineGrid(ctx, W, H, 16);

  // Depth offset (local metres, y up): the far side sits up-right of
  // the near side. Kept deliberately small: a large offset turns the
  // top face into a sail that dwarfs the side face. The top face is a
  // thin 3D cue along the roofline, not a second body.
  const DX = 0.55 * maxHalf;
  const DY = 0.2 * maxHalf;
  const ANG = -0.22; // radians, about -13 degrees
  const CA = Math.cos(ANG);
  const SA = Math.sin(ANG);
  // Local (x, y up) -> screen, before centering, at scale 1:
  //   X = x*CA + y*SA,  Y = x*SA - y*CA   (canvas y is down)
  const map = (x: number, y: number): [number, number] => [
    x * CA + y * SA,
    x * SA - y * CA,
  ];
  // Fit the near rectangle plus the far offset into the canvas.
  const corners: [number, number][] = [];
  for (const [x, y] of [
    [-halfLen, 0],
    [halfLen, 0],
    [-halfLen, Y_MAX],
    [halfLen, Y_MAX],
    [-halfLen + DX, DY],
    [halfLen + DX, DY],
    [-halfLen + DX, Y_MAX + DY],
    [halfLen + DX, Y_MAX + DY],
  ] as [number, number][]) {
    corners.push(map(x, y));
  }
  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  for (const [x, y] of corners) {
    xMin = Math.min(xMin, x);
    xMax = Math.max(xMax, x);
    yMin = Math.min(yMin, y);
    yMax = Math.max(yMax, y);
  }
  const pad = 14;
  const s = Math.min((W - 2 * pad) / (xMax - xMin), (H - 2 * pad) / (yMax - yMin));
  const cx = W / 2 - ((xMin + xMax) / 2) * s;
  const cy = H / 2 - ((yMin + yMax) / 2) * s;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(ANG);
  ctx.scale(s, -s); // local metres, y up
  const LW = 1.2 / s; // stroke width back in screen px

  const N = 64;
  const topAt = (u: number) => {
    const x = -halfLen + u * 2 * halfLen;
    return { x, y: profAt(u).yTop };
  };
  const botAt = (u: number) => {
    const x = -halfLen + u * 2 * halfLen;
    return { x, y: profAt(u).yBottom };
  };

  // Soft ground shadow under the car
  ctx.fillStyle = "rgba(17,19,24,0.07)";
  ctx.beginPath();
  ctx.ellipse(0.1, -0.05, halfLen * 1.05, 0.13, 0, 0, Math.PI * 2);
  ctx.fill();

  // Back silhouette (far side), offset up-right: the 3D cue. Only a
  // thin crescent peeks out above the front silhouette's roofline, so
  // the car reads as one solid, not as a sail. (An earlier version
  // drew the roof as a separate ribbon following the roofline; the
  // roofline's 1 m height range made that ribbon a big sail.)
  ctx.beginPath();
  for (let i = 0; i <= N; i++) {
    const p = topAt(i / N);
    if (i === 0) ctx.moveTo(p.x + DX, p.y + DY);
    else ctx.lineTo(p.x + DX, p.y + DY);
  }
  for (let i = N; i >= 0; i--) {
    const p = botAt(i / N);
    ctx.lineTo(p.x + DX, p.y + DY);
  }
  ctx.closePath();
  ctx.fillStyle = "rgba(29,78,216,0.14)";
  ctx.fill();
  ctx.strokeStyle = COBALT;
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = LW * 0.8;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Near side face: the full side silhouette (this is what reads as a car)
  ctx.beginPath();
  for (let i = 0; i <= N; i++) {
    const p = topAt(i / N);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  for (let i = N; i >= 0; i--) {
    const p = botAt(i / N);
    ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.fillStyle = "rgba(29,78,216,0.30)";
  ctx.fill();
  ctx.strokeStyle = COBALT;
  ctx.lineWidth = LW;
  ctx.stroke();

  // Glasshouse inset on the near side: the cabin glass under the
  // roofline, where the profile is near its max height. This is the
  // detail that turns the silhouette into a car side.
  let g0 = -1;
  let g1 = -1;
  let yPeak = 0;
  for (let i = 0; i <= N; i++) {
    yPeak = Math.max(yPeak, profAt(i / N).yTop);
  }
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
      const y = p.y - 0.07;
      if (i === 0) ctx.moveTo(p.x, y);
      else ctx.lineTo(p.x, y);
    }
    for (let i = M; i >= 0; i--) {
      const u = g0 + ((g1 - g0) * i) / M;
      const p = topAt(u);
      const y = Math.max(p.y - 0.34, 0.55);
      ctx.lineTo(p.x, y);
    }
    ctx.closePath();
    ctx.fillStyle = "rgba(29,78,216,0.22)";
    ctx.fill();
    ctx.strokeStyle = COBALT;
    ctx.lineWidth = LW * 0.8;
    ctx.stroke();
  }

  // Wheels on the near side (circles stay circles under the rotation)
  for (const u of WHEEL_U) {
    const x = -halfLen + u * 2 * halfLen;
    ctx.beginPath();
    ctx.arc(x, WHEEL_CY, WHEEL_R, 0, Math.PI * 2);
    ctx.fillStyle = "#DCE6F7";
    ctx.fill();
    ctx.strokeStyle = COBALT;
    ctx.lineWidth = LW;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, WHEEL_CY, WHEEL_R * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = "#111318";
    ctx.fill();
  }

  ctx.restore();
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
  const { halfLen, profAt, maxHalf, yMin } = sampleProfile(params);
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
  } else {
    // front: z horizontal [-maxHalf, maxHalf], y vertical [0, Y_MAX].
    const halfAtY = (y: number) => {
      let half = 0;
      for (let k = 0; k < 56; k++) {
        const pr = profAt((k + 0.5) / 56);
        if (y >= pr.yBottom && y <= pr.yTop)
          half = Math.max(half, pr.halfWidth);
      }
      return half;
    };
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
    carT = Y(Y_MAX);
    carB = Y(0);
    ctx.strokeStyle = "rgba(17,19,24,0.35)";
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

  // Dimension lines, measured off the car's own extent.
  dimLineH(ctx, carL, carR, areaH + 12, dimHLabel);
  dimLineV(ctx, areaW + 12, carT, carB, dimVLabel);
}

/* ------------------------------------------------------------------ */
/* triplane feature volume (three iso planes with occupancy grids)     */
/* ------------------------------------------------------------------ */

function drawFeatureVolume(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  params: DesignParams,
) {
  const { halfLen, profAt, maxHalf, yMin } = sampleProfile(params);
  const corners: Pt3[] = [];
  for (const x of [-halfLen, halfLen])
    for (const z of [-maxHalf, maxHalf])
      for (const y of [0, Y_MAX]) corners.push([x, y, z]);
  const { P } = isoFit(W, H, corners, 26);

  const sideOcc = (x: number, y: number) => {
    const u = Math.max(0, Math.min(1, (x + halfLen) / (2 * halfLen)));
    const pr = profAt(u);
    return y >= pr.yBottom && y <= pr.yTop;
  };
  const planOcc = (x: number, z: number) => {
    const u = Math.max(0, Math.min(1, (x + halfLen) / (2 * halfLen)));
    return Math.abs(z) <= profAt(u).halfWidth;
  };
  const halfAtY = (y: number) => {
    let half = 0;
    for (let k = 0; k < 56; k++) {
      const pr = profAt((k + 0.5) / 56);
      if (y >= pr.yBottom && y <= pr.yTop) half = Math.max(half, pr.halfWidth);
    }
    return half;
  };
  const frontOcc = (z: number, y: number) => Math.abs(z) <= halfAtY(y);

  // Draw one plane: node(i, j) gives the 3D point of grid node (i, j),
  // occ(i, j) says whether cell (i, j) is occupied. Cells adjacent to an
  // occupied cell read as low occupancy, the rest as empty space.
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
    // Plane background quad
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
    ctx.fillStyle = "rgba(29,78,216,0.05)";
    ctx.fill();
    // Occupancy cells
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        let a = 0.07;
        if (grid[j][i]) {
          a = 0.55;
        } else if (
          (i > 0 && grid[j][i - 1]) ||
          (i < cols - 1 && grid[j][i + 1]) ||
          (j > 0 && grid[j - 1][i]) ||
          (j < rows - 1 && grid[j + 1][i])
        ) {
          a = 0.25;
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

  // XZ (plan) floor first, then XY (side), then YZ (front).
  drawPlane(
    14,
    7,
    (i, j) => [
      -halfLen + (i / 14) * 2 * halfLen,
      0,
      -maxHalf + (j / 7) * 2 * maxHalf,
    ],
    (i, j) =>
      planOcc(
        -halfLen + ((i + 0.5) / 14) * 2 * halfLen,
        -maxHalf + ((j + 0.5) / 7) * 2 * maxHalf,
      ),
  );
  drawPlane(
    14,
    7,
    (i, j) => [
      -halfLen + (i / 14) * 2 * halfLen,
      (j / 7) * Y_MAX,
      -maxHalf,
    ],
    (i, j) =>
      sideOcc(
        -halfLen + ((i + 0.5) / 14) * 2 * halfLen,
        ((j + 0.5) / 7) * Y_MAX,
      ),
  );
  drawPlane(
    7,
    7,
    (i, j) => [
      halfLen,
      (j / 7) * Y_MAX,
      -maxHalf + (i / 7) * 2 * maxHalf,
    ],
    (i, j) =>
      frontOcc(
        -maxHalf + ((i + 0.5) / 7) * 2 * maxHalf,
        ((j + 0.5) / 7) * Y_MAX,
      ),
  );

  // Plane labels
  ctx.font = "9px 'IBM Plex Mono', monospace";
  ctx.fillStyle = "#6b7280";
  ctx.textBaseline = "middle";
  const xy = P(-halfLen, Y_MAX * 0.55, -maxHalf);
  ctx.textAlign = "right";
  ctx.fillText("XY (side)", xy[0] - 8, xy[1]);
  const yz = P(halfLen, Y_MAX, 0);
  ctx.textAlign = "center";
  ctx.fillText("YZ (front)", yz[0], yz[1] - 10);
  const xz = P(halfLen, 0, maxHalf);
  ctx.textAlign = "left";
  ctx.fillText("XZ (plan)", xz[0] + 8, xz[1] + 4);
}

/* ------------------------------------------------------------------ */
/* fused 3D feature volume voxel cube (56 × 25 × 14)                   */
/* ------------------------------------------------------------------ */

function drawFusedCube(ctx: CanvasRenderingContext2D, W: number, H: number) {
  // Box: x in [0, 56], y in [0, 14], z in [0, 25].
  const corners: Pt3[] = [];
  for (const x of [0, 56])
    for (const y of [0, 14])
      for (const z of [0, 25]) corners.push([x, y, z]);
  const { P } = isoFit(W, H, corners, 14);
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

  // Front face (z = 25): denser toward the bottom (occupancy mass).
  drawFace(
    8,
    3,
    (i, j) => [(i / 8) * 56, (j / 3) * 14, 25],
    (i, j) => 0.2 + 0.5 * (1 - j / 3) * (0.6 + 0.4 * hash(i, j, 1)),
  );
  // Right face (x = 56): same shading.
  drawFace(
    4,
    3,
    (i, j) => [56, (j / 3) * 14, (i / 4) * 25],
    (i, j) => 0.2 + 0.5 * (1 - j / 3) * (0.6 + 0.4 * hash(i, j, 2)),
  );
  // Top face (y = 14): lighter.
  drawFace(
    8,
    4,
    (i, j) => [(i / 8) * 56, 14, (j / 4) * 25],
    (i, j) => 0.12 + 0.3 * hash(i, j, 3),
  );

  // Dashed bounding hexagon, slightly expanded around the cube.
  const cx = 28;
  const cy = 7;
  const cz = 12.5;
  const ex = (x: number) => cx + (x - cx) * 1.18;
  const ey = (y: number) => cy + (y - cy) * 1.18;
  const ez = (z: number) => cz + (z - cz) * 1.18;
  const hex: Pt3[] = [
    [ex(0), ey(14), ez(0)],
    [ex(56), ey(14), ez(0)],
    [ex(56), ey(0), ez(0)],
    [ex(56), ey(0), ez(25)],
    [ex(0), ey(0), ez(25)],
    [ex(0), ey(14), ez(25)],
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
