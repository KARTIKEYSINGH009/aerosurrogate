import { useEffect, useRef, useState } from "react";
import { usePrefersReducedMotion } from "@/lib/hooks";
import {
  EQUUS_IMG_URI,
  EQUUS_WHEELS,
  EQUUS_RIM_R,
  EQUUS_ASPECT,
} from "@/lib/equusCarImage";
import {
  SEDAN_IMG_URI,
  SEDAN_WHEELS,
  SEDAN_RIM_R,
  SEDAN_ASPECT,
} from "@/lib/sedanCarImage";
import {
  WAGON_IMG_URI,
  WAGON_WHEELS,
  WAGON_RIM_R,
  WAGON_ASPECT,
} from "@/lib/wagonCarImage";

/**
 * Hero real-time 2D Lattice-Boltzmann (D2Q9) flow visualization, ported
 * from the standalone real-time LBM solver file.
 *
 * A genuine fluid simulation runs live in the browser: a 280x140 D2Q9
 * lattice with BGK collision, bounce-back on the car silhouette, a
 * uniform inlet, an open outlet, an open-sky top boundary, and a moving
 * road belt at the floor. Three cars are available from the car selector
 * pills, exactly as in the standalone file: the 2015 Equus Bass 770
 * fastback (Ddiaz Design, CC-BY-NC-SA-4.0), the Generic Sedan Car
 * notchback (Márcio Meireles, CC-BY-4.0), and the Subaru Legacy Wagon
 * estateback (dmas, CC-BY-4.0). Each car's silhouette is rasterized
 * into the LBM barrier mask, and the render is drawn over the live field
 * with wheels that spin with speed.
 *
 * Four modes of the same solver output (tabs at the top):
 *  - Velocity: speed magnitude on the rainbow scale, with a colorbar
 *    (Velocity, m/s). The bar max scales with the speed control
 *    (45 m/s at 110 km/h), and the field normalizes by the same max,
 *    so the bar and the field always agree.
 *  - Pressure: Cp from the local density, with a Cp colorbar.
 *    NOT real CFD pressure.
 *  - Vorticity: curl of the velocity field, with a Vorticity colorbar.
 *  - Streamlines: streamlines traced live from the LBM velocity field
 *    (RK2 integration), cobalt on a light grid, no color fill.
 *
 * This is a flow VISUALIZATION, not a CFD result and not a wind tunnel
 * measurement. The probe HUD samples the live LBM field: P_aero is the
 * closed form P = 1/2 rho Cd A v^3 with the SELECTED car's Cd and area
 * from the standalone file, and Cp is a probe-local coefficient from
 * the solver density, not a measured pressure tap. The Cd chip shows
 * the selected car's Cd (0.2557 fastback, 0.2460 notchback, 0.2720
 * estateback), exactly as the standalone file does.
 *
 * Controls: play/pause starts and stops the animation; the speed slider
 * (60-160 km/h) and the speed dropdown drive the solver itself (more
 * LBM substeps per frame at higher speed, so the flow visibly responds)
 * and the probe HUD values; the car pills switch the car, which rebuilds
 * the LBM barrier for the new body and updates the Cd chip, the car-bar
 * note, and the footer disclaimer. Animation pauses under
 * prefers-reduced-motion.
 */

// ---------------------------------------------------------------------------
// LBM core (D2Q9, BGK). Ported from the standalone solver file.
// ---------------------------------------------------------------------------
const NX = 280;
const NY = 140;
const N = NX * NY;
const GROUND_ROW = Math.round(NY * 0.84);
const GROUND_Y = GROUND_ROW / NY;
const U0 = 0.092;
const VISC = 0.0072;
const OMEGA = 1.0 / (3.0 * VISC + 0.5);
const AIR_RHO = 1.225;

const EX = new Int8Array([0, 1, 0, -1, 0, 1, -1, -1, 1]);
const EY = new Int8Array([0, 0, 1, 0, -1, 1, 1, -1, -1]);
const WT = new Float32Array([4 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 36, 1 / 36, 1 / 36, 1 / 36]);
const OPP = new Uint8Array([0, 3, 4, 1, 2, 7, 8, 5, 6]);

// The three cars from the standalone LBM file, exactly as it defines them.
// Each car has its own Cd, area, note, disclaimer, body profile, and image.
// The Cd chip and the probe P_aero use the SELECTED car's Cd and area,
// exactly as the standalone file does (not the live geometry model).
type CarKey = "fastback" | "notchback" | "estateback";

type CarDef = {
  label: string;
  cd: number;
  area: number;
  subLabel: string;
  note: string;
  disclaimer: string;
  x0: number;
  x1: number;
  frontAxle: number;
  rearAxle: number;
  wheelFrac: number;
  doors: number;
  imgUri: string;
  wheels: { cx: number; cy: number }[];
  rimR: number;
  aspect: number;
};

const CARS: Record<CarKey, CarDef> = {
  fastback: {
    label: "Equus Bass 770 (Fastback)",
    cd: 0.2557,
    area: 2.1966,
    subLabel: "Sample: F_S_WWC_WM_520",
    note: "Fastback · Sample F_S_WWC_WM_520 · A 2.1966 m² · Range 455.8 km",
    disclaimer:
      "3D model: 2015 Equus Bass 770 (Ddiaz Design, CC-BY-NC-SA-4.0) · 2D LBM · schematic visualization, not CFD data",
    x0: 0.16,
    x1: 0.7,
    frontAxle: 0.215,
    rearAxle: 0.795,
    wheelFrac: 0.078,
    doors: 2,
    imgUri: EQUUS_IMG_URI,
    wheels: EQUUS_WHEELS,
    rimR: EQUUS_RIM_R,
    aspect: EQUUS_ASPECT,
  },
  notchback: {
    label: "Notchback Sedan",
    cd: 0.246,
    area: 2.31,
    subLabel: "DrivAerNet++ Notchback mean",
    note: "Notchback · DrivAerNet++ mean Cd 0.246 (1,403 designs) · Test R² 0.7459",
    disclaimer:
      "3D model: Generic Sedan Car (Márcio Meireles, CC-BY-4.0) · 2D LBM · schematic visualization, not CFD data",
    x0: 0.15,
    x1: 0.71,
    frontAxle: 0.205,
    rearAxle: 0.8,
    wheelFrac: 0.074,
    doors: 4,
    imgUri: SEDAN_IMG_URI,
    wheels: SEDAN_WHEELS,
    rimR: SEDAN_RIM_R,
    aspect: SEDAN_ASPECT,
  },
  estateback: {
    label: "Estateback Wagon",
    cd: 0.272,
    area: 2.31,
    subLabel: "DrivAerNet++ Estateback mean",
    note: "Estateback · DrivAerNet++ mean Cd 0.272 (1,386 designs) · Test R² 0.8052",
    disclaimer:
      "3D model: Subaru Legacy Wagon (dmas, CC-BY-4.0) · 2D LBM · schematic visualization, not CFD data",
    x0: 0.15,
    x1: 0.71,
    frontAxle: 0.205,
    rearAxle: 0.8,
    wheelFrac: 0.075,
    doors: 4,
    imgUri: WAGON_IMG_URI,
    wheels: WAGON_WHEELS,
    rimR: WAGON_RIM_R,
    aspect: WAGON_ASPECT,
  },
};

const CAR_KEYS: CarKey[] = ["fastback", "notchback", "estateback"];

const clampN = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function feq(k: number, r: number, vx: number, vy: number): number {
  const eu = EX[k] * vx + EY[k] * vy;
  const u2 = vx * vx + vy * vy;
  return WT[k] * r * (1.0 + 3.0 * eu + 4.5 * eu * eu - 1.5 * u2);
}

/** Upper body profile (u 0 nose to 1 tail, returns yn). One profile per car, from the standalone file. */
function evalUpperBodyY(u: number, key: CarKey): number {
  if (key === "fastback") {
    // Low-slung sports fastback coupe proportions
    if (u < 0.045) {
      const t = u / 0.045;
      return 0.728 - 0.088 * Math.pow(t, 0.56);
    }
    if (u < 0.295) {
      const t = (u - 0.045) / 0.25;
      const fenderLift = 0.008 * Math.sin(Math.pow(t, 0.85) * Math.PI);
      return 0.64 - 0.058 * Math.pow(t, 0.82) - fenderLift;
    }
    if (u < 0.52) {
      const t = (u - 0.295) / 0.225;
      return 0.582 - 0.14 * (t * t * (3 - 2 * t));
    }
    if (u < 0.64) {
      const t = (u - 0.52) / 0.12;
      return 0.442 - 0.008 * Math.sin(t * Math.PI) + 0.008 * t;
    }
    if (u < 0.94) {
      const t = (u - 0.64) / 0.3;
      return 0.45 + 0.132 * Math.pow(t, 1.18);
    }
    const t = (u - 0.94) / 0.06;
    return 0.582 - 0.008 * Math.sin(t * Math.PI) + 0.024 * t;
  }

  if (key === "notchback") {
    // Executive 4-door 3-box sedan proportions
    if (u < 0.04) {
      const t = u / 0.04;
      return 0.726 - 0.1 * Math.pow(t, 0.54);
    }
    if (u < 0.285) {
      const t = (u - 0.04) / 0.245;
      const fenderLift = 0.006 * Math.sin(Math.pow(t, 0.85) * Math.PI);
      return 0.626 - 0.044 * Math.pow(t, 0.85) - fenderLift;
    }
    if (u < 0.48) {
      const t = (u - 0.285) / 0.195;
      return 0.582 - 0.142 * (t * t * (3 - 2 * t));
    }
    if (u < 0.68) {
      const t = (u - 0.48) / 0.2;
      return 0.44 - 0.006 * Math.sin(t * Math.PI) + 0.01 * t;
    }
    if (u < 0.84) {
      const t = (u - 0.68) / 0.16;
      return 0.45 + 0.122 * (t * t * (3 - 2 * t));
    }
    const t = (u - 0.84) / 0.16;
    return 0.572 + 0.022 * Math.pow(t, 1.25);
  }

  // Estateback (long-roof touring wagon proportions)
  if (u < 0.04) {
    const t = u / 0.04;
    return 0.726 - 0.101 * Math.pow(t, 0.54);
  }
  if (u < 0.285) {
    const t = (u - 0.04) / 0.245;
    const fenderLift = 0.006 * Math.sin(Math.pow(t, 0.85) * Math.PI);
    return 0.625 - 0.043 * Math.pow(t, 0.85) - fenderLift;
  }
  if (u < 0.47) {
    const t = (u - 0.285) / 0.185;
    return 0.582 - 0.144 * (t * t * (3 - 2 * t));
  }
  if (u < 0.84) {
    const t = (u - 0.47) / 0.37;
    return 0.438 - 0.005 * Math.sin(t * Math.PI) + 0.018 * t;
  }
  const t = (u - 0.84) / 0.16;
  return 0.456 + 0.146 * Math.pow(t, 1.42);
}

type CarMetrics = {
  x0: number;
  x1: number;
  carW: number;
  groundPx: number;
  wheelR: number;
  wheelY: number;
  underPx: number;
  fx: number;
  rx: number;
  archR: number;
};

function getCarMetrics(W: number, H: number, key: CarKey): CarMetrics {
  const car = CARS[key];
  const x0 = car.x0 * W;
  const x1 = car.x1 * W;
  const carW = x1 - x0;
  const groundPx = GROUND_Y * H;
  const wheelR = Math.min(carW * car.wheelFrac, H * 0.091);
  const wheelY = groundPx - wheelR;
  const underPx = groundPx - wheelR * 0.42;
  const fx = x0 + carW * car.frontAxle;
  const rx = x0 + carW * car.rearAxle;
  const archR = wheelR * 1.13;
  return { x0, x1, carW, groundPx, wheelR, wheelY, underPx, fx, rx, archR };
}

function traceCarBodyPath(
  targetCtx: CanvasRenderingContext2D,
  W: number,
  H: number,
  key: CarKey,
  includeWheelsInSilhouette: boolean,
): void {
  const m = getCarMetrics(W, H, key);
  const { x0, x1, carW, wheelR, wheelY, underPx, fx, rx, archR } = m;
  const noseY = evalUpperBodyY(0, key) * H;

  targetCtx.beginPath();
  const steps = 88;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const px = x0 + u * carW;
    const py = evalUpperBodyY(u, key) * H;
    if (i === 0) targetCtx.moveTo(px, py);
    else targetCtx.lineTo(px, py);
  }

  // Rear bumper & diffuser upsweep
  targetCtx.lineTo(x1, underPx - wheelR * 0.28);
  targetCtx.lineTo(x1 - carW * 0.04, underPx);

  if (includeWheelsInSilhouette) {
    // Solid outer silhouette mask for the LBM obstacle & wheel-well clipping
    targetCtx.lineTo(x0 + carW * 0.022, underPx);
    targetCtx.quadraticCurveTo(
      x0 - carW * 0.006,
      underPx - wheelR * 0.06,
      x0 - carW * 0.005,
      underPx - wheelR * 0.24,
    );
    targetCtx.quadraticCurveTo(x0 - carW * 0.008, (noseY + underPx) * 0.5, x0, noseY);
    targetCtx.closePath();
    return;
  }

  // Clean semicircular wheel arches sitting strictly inside painted fenders
  const dy = clampN((underPx - wheelY) / archR, -0.58, 0.58);
  const aR = Math.asin(dy);
  const aL = Math.PI - aR;

  targetCtx.lineTo(rx + Math.cos(aR) * archR, underPx);
  targetCtx.arc(rx, wheelY, archR, aR, aL, true);
  targetCtx.lineTo(fx + Math.cos(aR) * archR, underPx);
  targetCtx.arc(fx, wheelY, archR, aR, aL, true);
  // Sculpted front chin splitter & aerodynamic bumper nose
  targetCtx.lineTo(x0 + carW * 0.022, underPx);
  targetCtx.quadraticCurveTo(
    x0 - carW * 0.006,
    underPx - wheelR * 0.06,
    x0 - carW * 0.005,
    underPx - wheelR * 0.24,
  );
  targetCtx.quadraticCurveTo(x0 - carW * 0.008, (noseY + underPx) * 0.5, x0, noseY);
  targetCtx.closePath();
}

// ---------------------------------------------------------------------------
// Colormaps. These are the standalone file's exact stops and gradients, so
// the rendered field and the colorbar always agree with each other.
// ---------------------------------------------------------------------------
type RGB = [number, number, number];

function sampleStopRGB(t: number, stops: [number, number, number, number][]): RGB {
  const c = clampN(t, 0, 1);
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (c >= a[0] && c <= b[0]) {
      const f = (c - a[0]) / (b[0] - a[0]);
      return [
        Math.round(a[1] + (b[1] - a[1]) * f),
        Math.round(a[2] + (b[2] - a[2]) * f),
        Math.round(a[3] + (b[3] - a[3]) * f),
      ];
    }
  }
  const last = stops[stops.length - 1];
  return [last[1], last[2], last[3]];
}

const VEL_STOPS: [number, number, number, number][] = [
  [0.0, 11, 27, 125],
  [0.22, 21, 98, 212],
  [0.46, 25, 194, 198],
  [0.68, 94, 216, 98],
  [0.85, 244, 210, 52],
  [1.0, 220, 44, 26],
];
const PRES_STOPS: [number, number, number, number][] = [
  [0.0, 18, 54, 181],
  [0.3, 58, 152, 230],
  [0.55, 232, 238, 246],
  [0.78, 242, 155, 63],
  [1.0, 209, 36, 27],
];
const VORT_STOPS: [number, number, number, number][] = [
  [0.0, 18, 72, 200],
  [0.28, 91, 166, 240],
  [0.5, 21, 26, 36],
  [0.72, 242, 139, 60],
  [1.0, 220, 38, 38],
];

const VEL_GRADIENT =
  "linear-gradient(to top, #0B1B7D 0%, #1562D4 22%, #19C2C6 46%, #5ED862 68%, #F4D234 85%, #DC2C1A 100%)";
const PRES_GRADIENT =
  "linear-gradient(to top, #1236B5 0%, #3A98E6 30%, #E8EEF6 55%, #F29B3F 78%, #D1241B 100%)";
const VORT_GRADIENT =
  "linear-gradient(to top, #1248C8 0%, #5BA6F0 28%, #151A24 50%, #F28B3C 72%, #DC2626 100%)";

/** Colorbar max in m/s. The field normalizes by this same value. */
function getMaxDisplayV(speedKmh: number): number {
  return Math.round((speedKmh / 110) * 45);
}

type Mode = "velocity" | "pressure" | "vorticity" | "streamlines";

type Sim = {
  f: Float32Array;
  fNext: Float32Array;
  ux: Float32Array;
  uy: Float32Array;
  rho: Float32Array;
  barrier: Uint8Array;
  maskCanvas: HTMLCanvasElement;
  maskCtx: CanvasRenderingContext2D;
  fieldCanvas: HTMLCanvasElement;
  fieldCtx: CanvasRenderingContext2D;
  fieldImg: ImageData;
  carKey: CarKey;
  carImgs: Record<CarKey, { img: HTMLImageElement; ready: boolean }>;
  mode: Mode;
  speedKmh: number;
  playing: boolean;
  phase: number;
  wheelAngle: number;
  probe: { active: boolean; xn: number; yn: number; px: number; py: number };
  dirty: boolean;
};

function createSim(): Sim {
  const maskCanvas = document.createElement("canvas");
  maskCanvas.width = NX;
  maskCanvas.height = NY;
  const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true })!;
  const fieldCanvas = document.createElement("canvas");
  fieldCanvas.width = NX;
  fieldCanvas.height = NY;
  const fieldCtx = fieldCanvas.getContext("2d")!;
  const fieldImg = fieldCtx.createImageData(NX, NY);
  const carImgs = {} as Record<CarKey, { img: HTMLImageElement; ready: boolean }>;
  for (const k of CAR_KEYS) {
    carImgs[k] = { img: new Image(), ready: false };
  }
  return {
    f: new Float32Array(9 * N),
    fNext: new Float32Array(9 * N),
    ux: new Float32Array(N),
    uy: new Float32Array(N),
    rho: new Float32Array(N),
    barrier: new Uint8Array(N),
    maskCanvas,
    maskCtx,
    fieldCanvas,
    fieldCtx,
    fieldImg,
    carKey: "fastback",
    carImgs,
    mode: "velocity",
    speedKmh: 110,
    playing: true,
    phase: 0,
    wheelAngle: 0,
    probe: { active: false, xn: 0.5, yn: 0.45, px: 0, py: 0 },
    dirty: true,
  };
}

function initFluid(sim: Sim): void {
  for (let i = 0; i < N; i++) {
    sim.rho[i] = 1.0;
    sim.ux[i] = sim.barrier[i] ? 0.0 : U0;
    sim.uy[i] = 0.0;
    for (let k = 0; k < 9; k++) sim.f[k * N + i] = feq(k, 1.0, sim.ux[i], 0.0);
  }
}

function stepLBM(sim: Sim): void {
  const { f, fNext, ux, uy, rho, barrier } = sim;
  // Collision
  for (let y = 0; y < NY; y++) {
    const row = y * NX;
    for (let x = 0; x < NX; x++) {
      const i = row + x;
      if (barrier[i]) {
        ux[i] = 0.0;
        uy[i] = 0.0;
        continue;
      }
      const f0 = f[i];
      const f1 = f[N + i];
      const f2 = f[2 * N + i];
      const f3 = f[3 * N + i];
      const f4 = f[4 * N + i];
      const f5 = f[5 * N + i];
      const f6 = f[6 * N + i];
      const f7 = f[7 * N + i];
      const f8 = f[8 * N + i];

      let r = f0 + f1 + f2 + f3 + f4 + f5 + f6 + f7 + f8;
      if (r < 0.5 || r > 1.8) r = 1.0;
      let vx = (f1 + f5 + f8 - (f3 + f6 + f7)) / r;
      let vy = (f2 + f5 + f6 - (f4 + f7 + f8)) / r;

      const sp2 = vx * vx + vy * vy;
      if (sp2 > 0.09) {
        const s = 0.3 / Math.sqrt(sp2);
        vx *= s;
        vy *= s;
      }

      rho[i] = r;
      ux[i] = vx;
      uy[i] = vy;

      const u2 = vx * vx + vy * vy;
      const c1 = 1.0 - 1.5 * u2;
      const r49 = (4.0 / 9.0) * r;
      const r19 = (1.0 / 9.0) * r;
      const r136 = (1.0 / 36.0) * r;

      f[i] = f0 + OMEGA * (r49 * c1 - f0);
      f[N + i] = f1 + OMEGA * (r19 * (c1 + 3.0 * vx + 4.5 * vx * vx) - f1);
      f[2 * N + i] = f2 + OMEGA * (r19 * (c1 + 3.0 * vy + 4.5 * vy * vy) - f2);
      f[3 * N + i] = f3 + OMEGA * (r19 * (c1 - 3.0 * vx + 4.5 * vx * vx) - f3);
      f[4 * N + i] = f4 + OMEGA * (r19 * (c1 - 3.0 * vy + 4.5 * vy * vy) - f4);

      const v5 = vx + vy;
      const v6 = -vx + vy;
      f[5 * N + i] = f5 + OMEGA * (r136 * (c1 + 3.0 * v5 + 4.5 * v5 * v5) - f5);
      f[6 * N + i] = f6 + OMEGA * (r136 * (c1 + 3.0 * v6 + 4.5 * v6 * v6) - f6);
      f[7 * N + i] = f7 + OMEGA * (r136 * (c1 - 3.0 * v5 + 4.5 * v5 * v5) - f7);
      f[8 * N + i] = f8 + OMEGA * (r136 * (c1 - 3.0 * v6 + 4.5 * v6 * v6) - f8);
    }
  }

  // Streaming (with bounce-back on the barrier)
  for (let y = 0; y < NY; y++) {
    const row = y * NX;
    for (let x = 0; x < NX; x++) {
      const i = row + x;
      if (barrier[i]) continue;
      for (let k = 0; k < 9; k++) {
        const nx = x + EX[k];
        const ny = y + EY[k];
        if (nx >= 0 && nx < NX && ny >= 0 && ny < NY) {
          const ni = ny * NX + nx;
          if (barrier[ni]) fNext[OPP[k] * N + i] = f[k * N + i];
          else fNext[k * N + ni] = f[k * N + i];
        }
      }
    }
  }

  const tmp = sim.f;
  sim.f = sim.fNext;
  sim.fNext = tmp;

  // Inlet (uniform freestream) & open zero-gradient outlet
  for (let y = 0; y < GROUND_ROW; y++) {
    const iLeft = y * NX;
    const iRight = y * NX + (NX - 1);
    for (let k = 0; k < 9; k++) {
      sim.f[k * N + iLeft] = feq(k, 1.0, U0, 0.0);
      sim.f[k * N + iRight] = sim.f[k * N + (iRight - 1)];
    }
  }
  // Open-sky far-field top boundary (prevents artificial 2D ceiling blockage)
  for (let x = 0; x < NX; x++) {
    for (let k = 0; k < 9; k++) {
      sim.f[k * N + x] = feq(k, 1.0, U0, 0.0);
    }
  }
  // Moving wind-tunnel road belt at the floor
  const beltRow = (GROUND_ROW - 1) * NX;
  for (let x = 1; x < NX - 1; x++) {
    const iBelt = beltRow + x;
    if (!sim.barrier[iBelt]) {
      for (let k = 0; k < 9; k++) {
        sim.f[k * N + iBelt] = feq(k, 1.0, U0, 0.0);
      }
    }
  }
}

function getCarImageRect(
  W: number,
  H: number,
  key: CarKey,
): { x: number; y: number; w: number; h: number; groundPx: number } {
  const car = CARS[key];
  const x0 = car.x0 * W;
  const x1 = car.x1 * W;
  const carW = x1 - x0;
  const carH = carW / car.aspect;
  const groundPx = GROUND_Y * H;
  return { x: x0, y: groundPx - carH + 1, w: carW, h: carH, groundPx };
}

function rebuildCarBarrierAndWarmup(sim: Sim): void {
  sim.barrier.fill(0);
  for (let y = GROUND_ROW; y < NY; y++) {
    const row = y * NX;
    for (let x = 0; x < NX; x++) sim.barrier[row + x] = 1;
  }

  const m = getCarMetrics(NX, NY, sim.carKey);
  sim.maskCtx.clearRect(0, 0, NX, NY);
  const entry = sim.carImgs[sim.carKey];
  if (entry.ready) {
    const er = getCarImageRect(NX, NY, sim.carKey);
    sim.maskCtx.drawImage(entry.img, er.x, er.y, er.w, er.h);
  } else {
    sim.maskCtx.fillStyle = "#FFFFFF";
    traceCarBodyPath(sim.maskCtx, NX, NY, sim.carKey, true);
    sim.maskCtx.fill();
    [m.fx, m.rx].forEach(function (wx) {
      sim.maskCtx.beginPath();
      sim.maskCtx.arc(wx, m.wheelY, m.wheelR, 0, Math.PI * 2);
      sim.maskCtx.fill();
    });
  }

  const mData = sim.maskCtx.getImageData(0, 0, NX, NY).data;
  for (let y = 0; y < GROUND_ROW; y++) {
    for (let x = 0; x < NX; x++) {
      const i = y * NX + x;
      if (mData[i * 4 + 3] > 110) sim.barrier[i] = 1;
    }
  }

  initFluid(sim);
  for (let s = 0; s < 320; s++) stepLBM(sim);
}

function sampleLBMVelocity(
  sim: Sim,
  gx: number,
  gy: number,
): { vx: number; vy: number; r: number } {
  const x = clampN(gx, 0, NX - 2);
  const y = clampN(gy, 0, GROUND_ROW - 2);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const i00 = y0 * NX + x0;
  const i10 = i00 + 1;
  const i01 = i00 + NX;
  const i11 = i01 + 1;
  const { ux, uy, rho } = sim;
  return {
    vx: (ux[i00] * (1 - fx) + ux[i10] * fx) * (1 - fy) + (ux[i01] * (1 - fx) + ux[i11] * fx) * fy,
    vy: (uy[i00] * (1 - fx) + uy[i10] * fx) * (1 - fy) + (uy[i01] * (1 - fx) + uy[i11] * fx) * fy,
    r: (rho[i00] * (1 - fx) + rho[i10] * fx) * (1 - fy) + (rho[i01] * (1 - fx) + rho[i11] * fx) * fy,
  };
}

function renderField(sim: Sim, ctx: CanvasRenderingContext2D, W: number, H: number): void {
  if (sim.mode === "streamlines") {
    ctx.fillStyle = "#F6F8FB";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#E5EBF3";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = 36; gx < W; gx += 36) {
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, H);
    }
    for (let gy = 36; gy < H; gy += 36) {
      ctx.moveTo(0, gy);
      ctx.lineTo(W, gy);
    }
    ctx.stroke();
    return;
  }

  const data = sim.fieldImg.data;
  const vInfMs = sim.speedKmh / 3.6;
  const maxDispV = getMaxDisplayV(sim.speedKmh);

  for (let y = 0; y < NY; y++) {
    const row = y * NX;
    for (let x = 0; x < NX; x++) {
      const i = row + x;
      const pIdx = i * 4;
      if (y >= GROUND_ROW) {
        data[pIdx] = 236;
        data[pIdx + 1] = 240;
        data[pIdx + 2] = 246;
        data[pIdx + 3] = 255;
        continue;
      }
      let rgb: RGB;
      if (sim.mode === "velocity") {
        const spd = Math.sqrt(sim.ux[i] * sim.ux[i] + sim.uy[i] * sim.uy[i]);
        rgb = sampleStopRGB(((spd / U0) * vInfMs) / maxDispV, VEL_STOPS);
      } else if (sim.mode === "pressure") {
        const cp = (2.0 * (sim.rho[i] - 1.0)) / (3.0 * U0 * U0);
        rgb = sampleStopRGB((cp + 1.0) / 2.0, PRES_STOPS);
      } else {
        const xm = x > 0 ? x - 1 : x;
        const xp = x < NX - 1 ? x + 1 : x;
        const ym = y > 0 ? y - 1 : y;
        const yp = y < GROUND_ROW - 1 ? y + 1 : y;
        const curl =
          (sim.uy[row + xp] - sim.uy[row + xm]) -
          (sim.ux[yp * NX + x] - sim.ux[ym * NX + x]);
        rgb = sampleStopRGB(0.5 + curl * 11.5, VORT_STOPS);
      }
      const soften = sim.mode === "vorticity" ? 0.0 : 0.12;
      data[pIdx] = Math.round(rgb[0] * (1 - soften) + 255 * soften);
      data[pIdx + 1] = Math.round(rgb[1] * (1 - soften) + 255 * soften);
      data[pIdx + 2] = Math.round(rgb[2] * (1 - soften) + 255 * soften);
      data[pIdx + 3] = 255;
    }
  }
  sim.fieldCtx.putImageData(sim.fieldImg, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(sim.fieldCanvas, 0, 0, W, H);
  ctx.restore();
}

function renderLiveStreamlines(sim: Sim, ctx: CanvasRenderingContext2D, W: number, H: number): void {
  const speedScale = sim.speedKmh / 110;
  const dashLen = Math.round(30 + speedScale * 22);
  const gapLen = 24;

  // Non-uniform inlet seed heights: denser around hood, windshield, roof & underbody
  const seedFracs = [0.08, 0.17, 0.26, 0.34, 0.42, 0.49, 0.55, 0.61, 0.66, 0.71, 0.76, 0.81, 0.86, 0.91, 0.96];

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  for (let s = 0; s < seedFracs.length; s++) {
    let gx = 2.0;
    let gy = 4.0 + seedFracs[s] * (GROUND_ROW - 8.0);
    const pts: [number, number][] = [];

    for (let step = 0; step < 260; step++) {
      pts.push([(gx / (NX - 1)) * W, (gy / (NY - 1)) * H]);
      const v1 = sampleLBMVelocity(sim, gx, gy);
      const sp1 = Math.sqrt(v1.vx * v1.vx + v1.vy * v1.vy);
      if (sp1 < 0.0018) break;
      const ds = 1.35 / Math.max(0.024, sp1);
      const v2 = sampleLBMVelocity(sim, gx + 0.5 * v1.vx * ds, gy + 0.5 * v1.vy * ds);
      gx += v2.vx * ds;
      gy += v2.vy * ds;
      if (gx >= NX - 1.5 || gx < 0 || gy <= 1 || gy >= GROUND_ROW - 1) break;
      if (sim.barrier[Math.floor(gy) * NX + Math.floor(gx)]) break;
    }

    if (pts.length < 4) continue;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
      else ctx.lineTo(pts[i][0], pts[i][1]);
    }

    if (sim.mode === "streamlines") {
      ctx.strokeStyle = "rgba(36, 84, 216, 0.72)";
      ctx.lineWidth = 1.65;
      ctx.setLineDash([]);
      ctx.stroke();

      ctx.strokeStyle = "#123194";
      ctx.lineWidth = 2.1;
      ctx.setLineDash([dashLen, gapLen * 2.2]);
      ctx.lineDashOffset = -(sim.phase * 58 + s * 17);
      ctx.stroke();
    } else {
      ctx.strokeStyle = sim.mode === "vorticity" ? "rgba(255, 255, 255, 0.34)" : "rgba(20, 24, 32, 0.28)";
      ctx.lineWidth = 1.25;
      ctx.setLineDash([]);
      ctx.stroke();

      ctx.strokeStyle = "rgba(255, 255, 255, 0.62)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([dashLen, gapLen * 3.0]);
      ctx.lineDashOffset = -(sim.phase * 64 + s * 19);
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);
  ctx.restore();
}

/**
 * Draw the selected car render over the live field. The wheels spin
 * with speed (the image is re-drawn rotated inside each wheel clip).
 * If the image has not loaded yet, a simple dark silhouette from the
 * same body profile is drawn instead, so the hero never shows an empty
 * field; the image is a data URI and loads essentially immediately.
 */
function renderCar(
  sim: Sim,
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
): void {
  const car = CARS[sim.carKey];
  const entry = sim.carImgs[sim.carKey];
  const er = getCarImageRect(W, H, sim.carKey);

  ctx.save();

  // Ground datum line & deep soft underbody contact shadow
  ctx.strokeStyle = "rgba(20, 24, 32, 0.36)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(W * 0.03, er.groundPx);
  ctx.lineTo(W * 0.97, er.groundPx);
  ctx.stroke();

  const sg = ctx.createRadialGradient(
    er.x + er.w * 0.5,
    er.groundPx,
    er.w * 0.08,
    er.x + er.w * 0.5,
    er.groundPx,
    er.w * 0.5,
  );
  sg.addColorStop(0, "rgba(6, 10, 16, 0.62)");
  sg.addColorStop(0.72, "rgba(6, 10, 16, 0.26)");
  sg.addColorStop(1, "rgba(6, 10, 16, 0.0)");
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.ellipse(er.x + er.w * 0.5, er.groundPx + 1, er.w * 0.5, er.h * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();

  if (entry.ready) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(entry.img, er.x, er.y, er.w, er.h);

    // Spin the alloy wheels counter-clockwise proportional to live speed
    const blurAlpha = sim.playing ? clampN((sim.speedKmh - 75) / 260, 0, 0.24) : 0;
    car.wheels.forEach(function (wh) {
      const wx = er.x + wh.cx * er.w;
      const wy = er.y + wh.cy * er.h;
      const r = car.rimR * er.w;

      ctx.save();
      ctx.beginPath();
      ctx.arc(wx, wy, r, 0, Math.PI * 2);
      ctx.clip();

      ctx.translate(wx, wy);
      ctx.rotate(-sim.wheelAngle);
      ctx.drawImage(entry.img, er.x - wx, er.y - wy, er.w, er.h);

      if (blurAlpha > 0.01) {
        ctx.strokeStyle = "rgba(220, 232, 248, " + blurAlpha.toFixed(3) + ")";
        ctx.lineWidth = Math.max(1.5, r * 0.16);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.68, 0.2, 1.35);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.68, Math.PI + 0.2, Math.PI + 1.35);
        ctx.stroke();
      }
      ctx.restore();
    });
  } else {
    // Image not ready yet: simple dark silhouette from the same profile.
    const m = getCarMetrics(W, H, sim.carKey);
    ctx.fillStyle = "#23272F";
    traceCarBodyPath(ctx, W, H, sim.carKey, true);
    ctx.fill();
    [m.fx, m.rx].forEach(function (wx) {
      ctx.fillStyle = "#101318";
      ctx.beginPath();
      ctx.arc(wx, m.wheelY, m.wheelR, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Probe crosshair
  if (sim.probe.active) {
    const cx = sim.probe.xn * W;
    const cy = sim.probe.yn * H;
    ctx.strokeStyle = sim.mode === "vorticity" ? "#FFFFFF" : "#141820";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(cx, cy, 6, 0, Math.PI * 2);
    ctx.moveTo(cx - 12, cy);
    ctx.lineTo(cx - 3, cy);
    ctx.moveTo(cx + 3, cy);
    ctx.lineTo(cx + 12, cy);
    ctx.moveTo(cx, cy - 12);
    ctx.lineTo(cx, cy - 3);
    ctx.moveTo(cx, cy + 3);
    ctx.lineTo(cx, cy + 12);
    ctx.stroke();
  }

  ctx.restore();
}

export default function VelocityField() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hudRef = useRef<HTMLSpanElement | null>(null);
  const reduced = usePrefersReducedMotion();
  const [mode, setMode] = useState<Mode>("velocity");
  const [speedKmh, setSpeedKmh] = useState(110);
  const [playing, setPlaying] = useState(!reduced);
  const [carKey, setCarKey] = useState<CarKey>("fastback");
  const simRef = useRef<Sim | null>(null);
  const drawRef = useRef(() => {});
  const updateHudRef = useRef(() => {});

  // The Cd chip and probe P_aero use the SELECTED car's Cd and area,
  // exactly as the standalone file does. The live geometry model Cd is
  // not used by the hero.

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const sim = createSim();
    sim.mode = mode;
    sim.speedKmh = speedKmh;
    sim.playing = !reduced;
    simRef.current = sim;

    const updateHud = () => {
      const el = hudRef.current;
      if (!el) return;
      // The probe P_aero uses the SELECTED car's Cd and area, exactly as
      // the standalone file does (not the live geometry model).
      const car = CARS[sim.carKey];
      const vInfMs = sim.speedKmh / 3.6;
      const pKw = (0.5 * AIR_RHO * car.cd * car.area * Math.pow(vInfMs, 3)) / 1000;
      const xn = sim.probe.active ? sim.probe.xn : 0.45;
      const yn = sim.probe.active ? sim.probe.yn : 0.47;
      const xOverL = clampN((xn - car.x0) / (car.x1 - car.x0), 0, 1);

      const s = sampleLBMVelocity(sim, xn * (NX - 1), yn * (NY - 1));
      const spdMs = (Math.sqrt(s.vx * s.vx + s.vy * s.vy) / U0) * vInfMs;
      const cp = clampN((2.0 * (s.r - 1.0)) / (3.0 * U0 * U0), -1.2, 1.05);
      const cpStr = (cp >= 0 ? "+" : "") + cp.toFixed(2);

      el.textContent =
        "PROBE x/L " +
        xOverL.toFixed(2) +
        " · V " +
        spdMs.toFixed(1) +
        " m/s · Cp " +
        cpStr +
        " · P_aero " +
        pKw.toFixed(2) +
        " kW";
    };
    updateHudRef.current = updateHud;

    const draw = () => {
      const r = stage.getBoundingClientRect();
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
      renderField(sim, ctx, r.width, r.height);
      renderLiveStreamlines(sim, ctx, r.width, r.height);
      renderCar(sim, ctx, r.width, r.height);
      ctx.restore();
    };
    drawRef.current = draw;

    // Car images: load all three, rebuild the barrier (and redraw) as
    // soon as the current car's image loads. Switching a pill swaps the
    // sim's carKey and rebuilds the barrier for the new car.
    for (const k of CAR_KEYS) {
      const entry = sim.carImgs[k];
      entry.img.onload = () => {
        entry.ready = true;
        if (sim.carKey === k) {
          rebuildCarBarrierAndWarmup(sim);
          updateHud();
          draw();
        }
      };
      entry.img.src = CARS[k].imgUri;
    }

    rebuildCarBarrierAndWarmup(sim);
    updateHud();
    draw();

    const onMove = (e: PointerEvent) => {
      const r = stage.getBoundingClientRect();
      sim.probe.active = true;
      sim.probe.px = e.clientX - r.left;
      sim.probe.py = e.clientY - r.top;
      sim.probe.xn = clampN(sim.probe.px / r.width, 0, 1);
      sim.probe.yn = clampN(sim.probe.py / r.height, 0, 1);
      updateHud();
      if (!sim.playing) draw();
    };
    const onLeave = () => {
      sim.probe.active = false;
      updateHud();
      if (!sim.playing) draw();
    };
    stage.addEventListener("pointermove", onMove);
    stage.addEventListener("pointerleave", onLeave);

    const onResize = () => {
      draw();
    };
    window.addEventListener("resize", onResize);

    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (sim.playing) {
        // The solver itself responds to speed: more LBM substeps per
        // frame at higher km/h, so the flow visibly speeds up.
        const substeps = Math.max(3, Math.round((sim.speedKmh / 110) * 5));
        for (let s = 0; s < substeps; s++) stepLBM(sim);
        sim.phase += dt * (sim.speedKmh / 62);
        sim.wheelAngle = (sim.wheelAngle + dt * (sim.speedKmh / 110) * 14.5) % (Math.PI * 2);
        draw();
        if (sim.probe.active) updateHud();
      } else if (sim.dirty) {
        draw();
        sim.dirty = false;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      stage.removeEventListener("pointermove", onMove);
      stage.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("resize", onResize);
      simRef.current = null;
    };
    // Mount once: the loop reads mode/speed/playing from the sim object,
    // which the component body keeps in sync below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  // Keep the sim in sync with React state (mode, speed, playing, car).
  const sim = simRef.current;
  if (sim) {
    if (sim.mode !== mode) {
      sim.mode = mode;
      sim.dirty = true;
    }
    if (sim.speedKmh !== speedKmh) {
      sim.speedKmh = speedKmh;
      sim.dirty = true;
    }
    if (sim.playing !== playing) {
      sim.playing = playing;
      sim.dirty = true;
    }
    if (sim.carKey !== carKey) {
      sim.carKey = carKey;
      sim.dirty = true;
    }
  }

  // Redraw a static frame when paused and the mode or speed changes.
  useEffect(() => {
    const s = simRef.current;
    if (s) {
      s.dirty = true;
      if (!s.playing) drawRef.current();
    }
    updateHudRef.current();
  }, [mode, speedKmh]);

  const pickSpeed = (v: number) => {
    setSpeedKmh(v);
    updateHudRef.current();
  };

  const pickCar = (key: CarKey) => {
    setCarKey(key);
    const s = simRef.current;
    if (s) {
      s.carKey = key;
      rebuildCarBarrierAndWarmup(s);
      updateHudRef.current();
      drawRef.current();
    }
  };

  const maxV = getMaxDisplayV(speedKmh);
  const velTicks = [maxV, Math.round(maxV * 0.75), Math.round(maxV * 0.5), Math.round(maxV * 0.25), 0];
  const colorbar =
    mode === "velocity"
      ? { title: "Velocity (m/s)", gradient: VEL_GRADIENT, ticks: velTicks.map(String) }
      : mode === "pressure"
        ? { title: "Cp · illustrative", gradient: PRES_GRADIENT, ticks: ["+1.0", "+0.5", "0.0", "-0.5", "-1.0"] }
        : mode === "vorticity"
          ? { title: "Vorticity (1/s)", gradient: VORT_GRADIENT, ticks: ["+CW", "+", "0", "-", "-CCW"] }
          : null;

  return (
    <div className="field-frame">
      <div className="field-bar">
        <span>LIQUID FLOW VISUALIZATION</span>
        <div className="flex items-center gap-2">
          <div className="vel-group" role="tablist" aria-label="Flow visualization mode">
            {(
              [
                ["velocity", "Velocity"],
                ["pressure", "Pressure"],
                ["vorticity", "Vorticity"],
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
          <select
            value={speedKmh}
            onChange={(e) => pickSpeed(Number(e.target.value))}
            aria-label="Freestream wind speed"
            className="speed-select"
          >
            {[60, 80, 110, 140, 160].map((v) => (
              <option key={v} value={v}>
                {v} km/h
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="car-bar">
        <div className="car-pills" role="group" aria-label="Original AeroSurrogate body topology">
          {CAR_KEYS.map((k) => (
            <button
              key={k}
              type="button"
              className={`car-pill${carKey === k ? " active" : ""}`}
              aria-pressed={carKey === k}
              onClick={() => pickCar(k)}
            >
              {CARS[k].label}
            </button>
          ))}
        </div>
        <span className="car-bar-note">{CARS[carKey].note}</span>
      </div>
      <div className="field-stage" ref={stageRef}>
        <canvas
          ref={canvasRef}
          aria-label="Real-time 2D Lattice-Boltzmann flow over a car; move the cursor to probe the flow"
        />
        {colorbar && (
          <div
            className="absolute right-3 top-3 flex flex-col items-end gap-1 rounded-md bg-white/85 px-2 py-2"
            aria-hidden="true"
          >
            <span className="font-mono text-[9px] tracking-wide text-ink-3">
              {colorbar.title}
            </span>
            <div className="flex gap-1.5">
              <div className="flex flex-col justify-between py-0.5 text-right font-mono text-[9px] leading-none text-ink-3">
                {colorbar.ticks.map((t) => (
                  <span key={t}>{t}</span>
                ))}
              </div>
              <div
                className="h-[120px] w-[10px] rounded-[2px]"
                style={{ background: colorbar.gradient }}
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
            <span className="cd-chip-val">
              Cd = <span className="num">{CARS[carKey].cd.toFixed(4)}</span>
            </span>
            <span className="cd-chip-sub">{CARS[carKey].subLabel}</span>
          </span>
        </div>
        <div className="flex w-full flex-wrap justify-between gap-x-4 gap-y-1">
          <span ref={hudRef}>PROBE x/L 0.45 · V 30.6 m/s · Cp -0.18 · P_aero 9.81 kW</span>
          <span>move cursor to probe · {CARS[carKey].disclaimer}</span>
        </div>
      </div>
    </div>
  );
}
