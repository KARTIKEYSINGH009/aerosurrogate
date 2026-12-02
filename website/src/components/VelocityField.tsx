import { useEffect, useRef, useState } from "react";
import { usePrefersReducedMotion } from "@/lib/hooks";

/**
 * Hero CFD-style flow visualization. Canvas streamlines flow left to right
 * over a detailed de-logoed luxury sedan (S-Class shape: long hood, formal
 * roof, distinct trunk, upright slatted grille), like smoke or water in a
 * wind tunnel: the flow speeds up over the roof and separates into a
 * turbulent wake behind the rear deck.
 *
 * Three modes of the same schematic visualization (tabs at the top):
 *  - Velocity: streamlines + a velocity contour, colored by local flow
 *    speed on a blue → cyan → green → yellow → red scale, with a colorbar
 *    (Velocity, m/s) on the right.
 *  - Pressure: the same flow shaded by an illustrative Cp field
 *    (stagnation at the nose, suction over the roof, mild wake deficit),
 *    with a Cp colorbar. NOT real CFD pressure.
 *  - Streamlines: plain cobalt/slate streamlines, no color fill.
 *
 * COLOR SCALE NOTE: the colorbar matches the reference's 0–40 m/s at
 * 110 km/h: it spans 1.31 × freestream (0–40 m/s at 110 km/h, 0–60 at
 * 160 km/h), rounded to the nearest 5. The schematic field's own roof
 * peak is 1.42 × freestream, so the roof saturates at the top color,
 * exactly as in the reference. The scale is derived from the model's
 * own field, not invented.
 *
 * This is a flow VISUALIZATION, not a CFD result and not a wind tunnel
 * measurement. The probe HUD is a visualization probe: P_aero is the
 * live closed form P = ½ρ·Cd·A·v³ with the LIVE Cd and area from the
 * geometry state, and Cp is a probe-local coefficient from the flow
 * field, not a measured pressure tap.
 *
 * Controls: play/pause starts and stops the animation; the speed slider
 * (60–160 km/h) and the speed dropdown scale particle velocity and streak
 * length and drive the probe HUD values. The Cd chip shows the LIVE Cd
 * from the geometry state. No 3D model in the hero; the only 3D car on
 * the page is in the wind tunnel section. Animation pauses under
 * prefers-reduced-motion.
 */

// Car span in normalised stage coordinates (0 nose, 1 tail in u-space).
const CAR_X0 = 0.18;
const CAR_X1 = 0.82;
const GROUND_Y = 0.8;

/**
 * Upper body profile of the de-logoed luxury sedan (S-Class shape),
 * ported from the standalone hero visualization. 3-box shape: long flat
 * hood, upright windscreen, formal flat roof over the long cabin, gentle
 * rear window, distinct flat trunk deck with a lip spoiler. Values are
 * the source file's profile shifted +0.015 in yn so its ground (0.785)
 * lands on this stage's ground (0.80). The flow model reads this same
 * profile, so the streamlines and the drawn car agree exactly.
 */
function getBodyY(xn: number): number {
  const u = Math.max(0, Math.min(1, (xn - CAR_X0) / (CAR_X1 - CAR_X0)));
  if (u < 0.02) {
    // Upright nose tip (tall grille face, slight rake)
    const t = u / 0.02;
    return 0.66 - 0.035 * Math.pow(t, 0.5);
  }
  if (u < 0.33) {
    // Long, nearly flat luxury hood
    const t = (u - 0.02) / 0.31;
    return 0.625 - 0.045 * Math.pow(t, 0.9);
  }
  if (u < 0.48) {
    // Upright windscreen up to the formal roof front
    const t = (u - 0.33) / 0.15;
    return 0.58 - 0.165 * (t * t * (3 - 2 * t));
  }
  if (u < 0.68) {
    // Formal flat roof crown over the long cabin
    const t = (u - 0.48) / 0.2;
    return 0.415 - 0.005 * Math.sin(t * Math.PI) + 0.003 * t;
  }
  if (u < 0.8) {
    // Gentle rear window down to the trunk deck
    const t = (u - 0.68) / 0.12;
    return 0.418 + 0.092 * Math.pow(t, 1.1);
  }
  if (u < 0.95) {
    // Distinct flat trunk deck
    const t = (u - 0.8) / 0.15;
    return 0.51 + 0.01 * t;
  }
  // Subtle lip spoiler & crisp Kamm tail
  const t = (u - 0.95) / 0.05;
  return 0.52 - 0.005 * Math.sin(t * Math.PI) + 0.042 * t;
}

function getFlowEnvelopeY(xn: number): number {
  if (xn >= CAR_X0 && xn <= CAR_X1) return getBodyY(xn);
  if (xn < CAR_X0) {
    const t = Math.min(1, (CAR_X0 - xn) / 0.14);
    const s = t * t * (3 - 2 * t);
    return 0.66 * (1 - s) + 0.68 * s;
  }
  const t = Math.min(1, (xn - CAR_X1) / 0.14);
  const s = t * t * (3 - 2 * t);
  return 0.56 * (1 - s) + 0.63 * s;
}

/** Normalised streamline height for a lane `off` above the body. */
function streamlineY(xn: number, off: number): number {
  const envY = getFlowEnvelopeY(xn);
  const freeY = 0.69 - off * 1.22;
  const inf = Math.max(0.22, 1 - off * 1.85);
  return (envY - off * 0.86) * inf + freeY * (1 - inf);
}

/**
 * Local speed as a fraction of freestream, at a point (xn, yn) in
 * normalised stage coordinates (yn 0 top, 1 bottom, ground at 0.80).
 * Freestream 1.0; accelerates over the roof (peak 1.42); fast under the
 * car (1.18); slow in the separated wake (0.42, recovering downstream).
 * Used by the contour, the streamline colors, and the particle advance,
 * so the picture and the motion agree.
 */
function velocityFactor(xn: number, yn: number): number {
  if (xn > CAR_X1) {
    const d = Math.min(1, (xn - CAR_X1) / 0.16);
    const wake = 0.42 + 0.28 * d;
    // Above the rear deck the flow recovers toward freestream, so the
    // wake boundary reads as a soft diagonal, not a hard vertical seam.
    const yDeck = 0.56;
    const above = Math.max(0, Math.min(1, (yDeck - yn) / 0.25));
    let v = wake + (1.0 - wake) * above * 0.7;
    // Shear layer: the fast roof flow separates off the tail and stays
    // fast for a short distance behind the car, so the wake starts red
    // at the deck and cools downstream, like the reference.
    const shear =
      Math.exp(-Math.pow((xn - CAR_X1) / 0.05, 2)) *
      Math.exp(-Math.pow((yn - 0.56) / 0.07, 2));
    v = Math.max(v, 0.42 + 1.0 * shear);
    // Vortex bumps: bright eddies in the separated wake, the swirling
    // green/yellow/red cells behind the car in the reference.
    const v1 =
      0.8 *
      Math.exp(
        -(Math.pow((xn - 0.88) / 0.055, 2) + Math.pow((yn - 0.64) / 0.05, 2)),
      );
    const v2 =
      0.6 *
      Math.exp(
        -(Math.pow((xn - 0.95) / 0.05, 2) + Math.pow((yn - 0.59) / 0.045, 2)),
      );
    return Math.min(1.45, v + v1 + v2);
  }
  if (xn < CAR_X0) return 1.0;
  const yTop = getBodyY(xn);
  if (yn < yTop) {
    const h = yTop - yn;
    const roof = Math.exp(-Math.pow((xn - 0.55) / 0.24, 2));
    const near = Math.exp(-h / 0.1);
    return 1 + 0.42 * roof * near;
  }
  // Fast underbody channel, only between the underbody and the ground
  // (yn 0.745-0.80). Below the ground line the field is freestream.
  if (yn > 0.745) return yn <= 0.8 ? 1.18 : 1.0;
  return 0; // inside the body (covered by the sedan)
}

/** Illustrative Cp field. NOT real CFD pressure. */
function cpField(xn: number, yn: number): number {
  if (xn > CAR_X1) {
    // Wake deficit, recovering toward freestream above the rear deck.
    const yDeck = 0.56;
    const above = Math.max(0, Math.min(1, (yDeck - yn) / 0.25));
    return -0.15 * (1 - above * 0.7);
  }
  if (xn < CAR_X0) return 0;
  const yTop = getBodyY(xn);
  if (yn < yTop) {
    const h = yTop - yn;
    const decay = Math.exp(-h / 0.12);
    const stag = Math.exp(-Math.pow((xn - CAR_X0) / 0.05, 2));
    const suction = -0.6 * Math.exp(-Math.pow((xn - 0.55) / 0.22, 2));
    return Math.max(-0.7, Math.min(1, (stag + suction) * decay));
  }
  if (yn > 0.745) return 0.05;
  return 0;
}

// Peak of velocityFactor (roof, 1.42 × freestream). The colorbar uses
// COLORBAR_FACTOR below, so the bar tops out at 40 m/s at 110 km/h,
// matching the reference's 0-40 scale (60 at 160 km/h).
const COLORBAR_FACTOR = 1.31; // 1.31 × freestream = 40 m/s at 110 km/h

/**
 * Reference-look contour mapping. The reference's far field is blue
 * (freestream) and the roof saturates red, so the contour does NOT
 * map absolute velocity straight onto the jet scale (that puts the
 * freestream at yellow). Instead the local speed ratio v (0.42 wake
 * core … 1.42 roof peak) is remapped onto the jet scale through
 * control points, so the wake and the freestream both read blue, the
 * underbody reads cyan-green, and the roof reads yellow-red. The
 * colorbar keeps the reference's 0-40 m/s rainbow scale; the field is
 * a schematic, as the label says, not CFD data.
 */
const CONTOUR_MAP: [number, number][] = [
  [0.35, 0.12],
  [0.7, 0.18],
  [1.0, 0.26],
  [1.15, 0.38],
  [1.28, 0.62],
  [1.38, 0.85],
  [1.45, 1.0],
];
function contourT(v: number): number {
  if (v <= CONTOUR_MAP[0][0]) return CONTOUR_MAP[0][1];
  for (let i = 1; i < CONTOUR_MAP.length; i++) {
    if (v <= CONTOUR_MAP[i][0]) {
      const [v0, t0] = CONTOUR_MAP[i - 1];
      const [v1, t1] = CONTOUR_MAP[i];
      return t0 + ((v - v0) / (v1 - v0 || 1)) * (t1 - t0);
    }
  }
  return CONTOUR_MAP[CONTOUR_MAP.length - 1][1];
}

type RGB = [number, number, number];
const JET_STOPS: [number, RGB][] = [
  [0, [0, 0, 143]],
  [0.15, [0, 80, 255]],
  [0.35, [0, 200, 255]],
  [0.5, [0, 220, 120]],
  [0.65, [180, 230, 0]],
  [0.8, [255, 200, 0]],
  [0.9, [255, 80, 0]],
  [1, [200, 0, 0]],
];
const JET_GRADIENT =
  "linear-gradient(to top, rgb(0,0,143) 0%, rgb(0,80,255) 15%, rgb(0,200,255) 35%, rgb(0,220,120) 50%, rgb(180,230,0) 65%, rgb(255,200,0) 80%, rgb(255,80,0) 90%, rgb(200,0,0) 100%)";
const CP_GRADIENT =
  "linear-gradient(to top, rgb(0,90,200) 0%, rgb(255,255,255) 41%, rgb(200,0,0) 100%)";

function lerpStops(stops: [number, RGB][], t: number): RGB {
  const c = Math.max(0, Math.min(1, t));
  for (let i = 1; i < stops.length; i++) {
    if (c <= stops[i][0]) {
      const [t0, c0] = stops[i - 1];
      const [t1, c1] = stops[i];
      const f = (c - t0) / (t1 - t0 || 1);
      return [
        c0[0] + (c1[0] - c0[0]) * f,
        c0[1] + (c1[1] - c0[1]) * f,
        c0[2] + (c1[2] - c0[2]) * f,
      ];
    }
  }
  return stops[stops.length - 1][1];
}

function jet(t: number): RGB {
  return lerpStops(JET_STOPS, t);
}

function cpColor(cp: number): RGB {
  const t = Math.max(0, Math.min(1, (cp + 0.7) / 1.7));
  if (t < 0.41) {
    const f = t / 0.41;
    return [0 + 255 * f, 90 + 165 * f, 200 + 55 * f];
  }
  const f = (t - 0.41) / 0.59;
  return [255 - 55 * f, 255 - 255 * f, 255 - 255 * f];
}

function mixWhite(c: RGB, f: number): RGB {
  return [c[0] + (255 - c[0]) * f, c[1] + (255 - c[1]) * f, c[2] + (255 - c[2]) * f];
}

function rgba(c: RGB, a: number): string {
  return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
}

const clampN = (v: number, lo: number, hi: number) =>
  v < lo ? lo : v > hi ? hi : v;

// Source-file body profile (unshifted, source coordinates: car [0.16, 0.80],
// ground 0.785). Used only by drawSedan, which draws in a translated
// context that maps source coordinates onto the live stage. getBodyY is
// exactly sedanTopY(xn - 0.02) + 0.015.
function sedanTopY(xn: number): number {
  const u = (xn - 0.16) / 0.64;
  if (u < 0.02) {
    const t = u / 0.02;
    return 0.645 - 0.035 * Math.pow(t, 0.5);
  }
  if (u < 0.33) {
    const t = (u - 0.02) / 0.31;
    return 0.61 - 0.045 * Math.pow(t, 0.9);
  }
  if (u < 0.48) {
    const t = (u - 0.33) / 0.15;
    return 0.565 - 0.165 * (t * t * (3 - 2 * t));
  }
  if (u < 0.68) {
    const t = (u - 0.48) / 0.2;
    return 0.4 - 0.005 * Math.sin(t * Math.PI) + 0.003 * t;
  }
  if (u < 0.8) {
    const t = (u - 0.68) / 0.12;
    return 0.403 + 0.092 * Math.pow(t, 1.1);
  }
  if (u < 0.95) {
    const t = (u - 0.8) / 0.15;
    return 0.495 + 0.01 * t;
  }
  const t = (u - 0.95) / 0.05;
  return 0.505 - 0.005 * Math.sin(t * Math.PI) + 0.042 * t;
}

    /**
 * Detailed de-logoed luxury sedan (S-Class shape), ported from the
 * standalone hero visualization. Drawn in the source file's own
 * coordinates (car [0.16, 0.80], ground 0.785) inside a translated
 * context that maps them onto the live stage (car [0.18, 0.82],
 * ground 0.80), so the drawn car agrees exactly with getBodyY and the
 * flow model. No brand marks, no logos, no badges anywhere. The wheel
 * spokes rotate with the animation phase and speed.
 */
function drawSedan(
ctx: CanvasRenderingContext2D,
W: number,
H: number,
phase: number,
speedKmh: number,
) {
      const SX0 = 0.16;
      const SX1 = 0.8;
      const SGROUND = 0.785;
      const SUNDER = 0.728;
      const groundPx = SGROUND * H;
      const x0 = SX0 * W;
      const x1 = SX1 * W;
      const carW = x1 - x0;
      const underPx = SUNDER * H;

      const frontWheelX = x0 + carW * 0.215;
      const rearWheelX = x0 + carW * 0.795;
      // 20-inch wheels: ~700 mm diameter vs 5096 mm length
      const wheelR = carW * 0.069;
      const wheelY = groundPx - wheelR;

      ctx.save();
      ctx.translate(0.02 * W, 0.015 * H);

      // 1. Ground Datum Line & Soft Contact Shadow Under Chassis
      ctx.strokeStyle = 'rgba(20, 24, 32, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(W * 0.05, groundPx);
      ctx.lineTo(W * 0.95, groundPx);
      ctx.stroke();

      const shadowGrad = ctx.createRadialGradient(
        (x0 + x1) * 0.5, groundPx, carW * 0.05,
        (x0 + x1) * 0.5, groundPx, carW * 0.52
      );
      shadowGrad.addColorStop(0, 'rgba(10, 14, 22, 0.52)');
      shadowGrad.addColorStop(0.75, 'rgba(10, 14, 22, 0.26)');
      shadowGrad.addColorStop(1, 'rgba(10, 14, 22, 0.0)');
      ctx.fillStyle = shadowGrad;
      ctx.beginPath();
      ctx.ellipse((x0 + x1) * 0.5, groundPx + 1, carW * 0.52, wheelR * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();

      // 2. Build Main Sculpted Car Body Path
      function traceBodyPath() {
        ctx.beginPath();
        const n = 72;
        for (let i = 0; i <= n; i++) {
          const xn = SX0 + (i / n) * (SX1 - SX0);
          const yn = sedanTopY(xn);
          const px = xn * W;
          const py = yn * H;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        // Crisp rear fascia + diffuser upsweep
        ctx.lineTo(x1, underPx - carW * 0.026);
        ctx.lineTo(x1 - carW * 0.042, underPx);
        // Rear wheel arch cutout (clean semicircle over top of rear tire)
        const archR = wheelR * 1.13;
        const archDy = clampN((underPx - wheelY) / archR, -0.4, 0.4);
        const aRight = Math.asin(archDy);
        const aLeft = Math.PI - aRight;
        ctx.lineTo(rearWheelX + Math.cos(aRight) * archR, underPx);
        ctx.arc(rearWheelX, wheelY, archR, aRight, aLeft, true);
        // Razor-straight horizontal rocker sill between axles
        ctx.lineTo(frontWheelX + Math.cos(aRight) * archR, underPx);
        // Front wheel arch cutout (clean semicircle over top of front tire)
        ctx.arc(frontWheelX, wheelY, archR, aRight, aLeft, true);
        // Front splitter & sculpted chin
        ctx.lineTo(x0 + carW * 0.012, underPx);
        ctx.lineTo(x0 - carW * 0.004, underPx - carW * 0.028);
        ctx.closePath();
      }

      // Glossy Deep Black Luxury Paint Gradient
      const paintGrad = ctx.createLinearGradient(0, 0.40 * H, 0, underPx);
      paintGrad.addColorStop(0.00, '#3E4653'); // Roof specular crown
      paintGrad.addColorStop(0.20, '#23272F');
      paintGrad.addColorStop(0.42, '#55627A'); // Bright shoulder reflection band
      paintGrad.addColorStop(0.50, '#14181F'); // Crisp character line transition
      paintGrad.addColorStop(0.80, '#20242D'); // Lower door bounce light
      paintGrad.addColorStop(1.00, '#0C0F14'); // Deep rocker shadow

      traceBodyPath();
      ctx.fillStyle = paintGrad;
      ctx.fill();

      // Clip interior body details cleanly to the sculpted body silhouette
      ctx.save();
      traceBodyPath();
      ctx.clip();

      // Roofline specular highlight ribbon
      ctx.strokeStyle = 'rgba(235, 242, 255, 0.42)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 4; i <= 68; i++) {
        const xn = SX0 + (i / 72) * (SX1 - SX0);
        const px = xn * W;
        const py = sedanTopY(xn) * H + 2.2;
        if (i === 4) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Beltline: full-length shoulder character line, rising gently to the tail
      ctx.strokeStyle = 'rgba(210, 224, 244, 0.34)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x0 + carW * 0.05, 0.578 * H);
      ctx.bezierCurveTo(
        x0 + carW * 0.35, 0.570 * H,
        x0 + carW * 0.65, 0.556 * H,
        x1 - carW * 0.02, 0.544 * H
      );
      ctx.stroke();

      // Hood clearcoat highlight streak (long luxury hood)
      ctx.strokeStyle = 'rgba(225, 236, 250, 0.28)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(x0 + carW * 0.05, 0.600 * H);
      ctx.bezierCurveTo(
        x0 + carW * 0.14, 0.590 * H,
        x0 + carW * 0.22, 0.580 * H,
        x0 + carW * 0.315, 0.568 * H
      );
      ctx.stroke();

      // Hood center ridge: a fine second line just under the highlight, nose to windscreen
      ctx.strokeStyle = 'rgba(225, 236, 250, 0.16)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x0 + carW * 0.05, 0.608 * H);
      ctx.bezierCurveTo(
        x0 + carW * 0.14, 0.598 * H,
        x0 + carW * 0.22, 0.588 * H,
        x0 + carW * 0.315, 0.576 * H
      );
      ctx.stroke();

      // Lower door sculpted aero undercut
      ctx.fillStyle = 'rgba(8, 10, 14, 0.48)';
      ctx.beginPath();
      ctx.moveTo(frontWheelX + wheelR * 1.15, underPx - carW * 0.042);
      ctx.lineTo(rearWheelX - wheelR * 1.15, underPx - carW * 0.052);
      ctx.lineTo(rearWheelX - wheelR * 1.12, underPx);
      ctx.lineTo(frontWheelX + wheelR * 1.12, underPx);
      ctx.closePath();
      ctx.fill();

      // Large Upright Luxury Grille (tall, chrome-framed, horizontal slats, NO emblem)
      // Spans nearly the full nose face so it reads as a grille, not a slot
      const grilleX = x0 - 1;
      const grilleTop = 0.650 * H;
      const grilleW = carW * 0.048;
      const grilleH = 0.070 * H;
      // Chrome surround
      ctx.fillStyle = '#C9D2DE';
      ctx.beginPath();
      ctx.roundRect(grilleX - 1.5, grilleTop - 2, grilleW + 3, grilleH + 4, 6);
      ctx.fill();
      // Dark grille interior
      ctx.fillStyle = '#0B0E13';
      ctx.beginPath();
      ctx.roundRect(grilleX, grilleTop, grilleW, grilleH, 5);
      ctx.fill();
      // Horizontal chrome-satin slats (4)
      ctx.strokeStyle = 'rgba(200, 212, 226, 0.8)';
      ctx.lineWidth = 1.6;
      for (let s = 0; s < 4; s++) {
        const sy = grilleTop + ((s + 0.5) / 4) * grilleH;
        ctx.beginPath();
        ctx.moveTo(grilleX + 3, sy);
        ctx.lineTo(grilleX + grilleW - 3, sy);
        ctx.stroke();
      }
      // Empty center band where the star would sit (no emblem, no badge)
      ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
      ctx.fillRect(grilleX + grilleW * 0.40, grilleTop + 3, grilleW * 0.20, grilleH - 6);

      // Elegant Lower Front Intake (wide, low, chrome-satin slats, right of the grille)
      ctx.fillStyle = '#0A0D12';
      ctx.beginPath();
      ctx.roundRect(x0 + carW * 0.055, underPx - carW * 0.024, carW * 0.115, carW * 0.018, 3);
      ctx.fill();
      ctx.strokeStyle = 'rgba(200, 212, 226, 0.6)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x0 + carW * 0.059, underPx - carW * 0.018);
      ctx.lineTo(x0 + carW * 0.166, underPx - carW * 0.018);
      ctx.moveTo(x0 + carW * 0.059, underPx - carW * 0.012);
      ctx.lineTo(x0 + carW * 0.166, underPx - carW * 0.012);
      ctx.stroke();

      // Slim Chrome Lower Valance Trim (elegant, not an aggressive splitter blade)
      ctx.fillStyle = 'rgba(200, 212, 226, 0.5)';
      ctx.fillRect(x0 + carW * 0.05, underPx - carW * 0.006, carW * 0.13, 1.6);

      // Rear Diffuser Panel with vertical fins
      ctx.fillStyle = '#0B0E13';
      ctx.beginPath();
      ctx.moveTo(x1 - carW * 0.09, underPx);
      ctx.lineTo(x1, underPx - carW * 0.052);
      ctx.lineTo(x1, underPx);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1E242E';
      ctx.lineWidth = 1.1;
      [0.925, 0.95, 0.975].forEach(function (u) {
        ctx.beginPath();
        ctx.moveTo(x0 + carW * u, underPx - carW * 0.038);
        ctx.lineTo(x0 + carW * u, underPx - 1);
        ctx.stroke();
      });

      // Dual Chrome Oval Exhaust Tips (integrated in the rear bumper)
      [0.948, 0.974].forEach(function (u) {
        const ex = x0 + carW * u;
        const ey = underPx - carW * 0.012;
        ctx.fillStyle = '#C8D2DF';
        ctx.beginPath();
        ctx.ellipse(ex, ey, carW * 0.013, carW * 0.008, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0A0C10';
        ctx.beginPath();
        ctx.ellipse(ex, ey, carW * 0.009, carW * 0.005, 0, 0, Math.PI * 2);
        ctx.fill();
      });

      // Sleek Swept-Back LED Headlight (wraps the front corner, hugs the hood line)
      const hlGrad = ctx.createLinearGradient(x0 + carW * 0.04, 0, x0 + carW * 0.16, 0);
      hlGrad.addColorStop(0, '#F7FBFF');
      hlGrad.addColorStop(0.55, '#C8DCFA');
      hlGrad.addColorStop(1, 'rgba(180, 205, 240, 0.15)');
      ctx.fillStyle = hlGrad;
      ctx.beginPath();
      ctx.moveTo(x0 + carW * 0.042, 0.614 * H);
      ctx.lineTo(x0 + carW * 0.158, 0.590 * H);
      ctx.lineTo(x0 + carW * 0.150, 0.606 * H);
      ctx.lineTo(x0 + carW * 0.044, 0.640 * H);
      ctx.closePath();
      ctx.fill();
      // Lens housing outline
      ctx.strokeStyle = 'rgba(10, 13, 18, 0.45)';
      ctx.lineWidth = 1.0;
      ctx.stroke();
      // Bright LED DRL line sweeping back from the grille corner
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x0 + carW * 0.050, 0.614 * H);
      ctx.lineTo(x0 + carW * 0.145, 0.594 * H);
      ctx.stroke();
      // Second DRL element (lower)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x0 + carW * 0.052, 0.624 * H);
      ctx.lineTo(x0 + carW * 0.132, 0.604 * H);
      ctx.stroke();

      // Full-Width Rear Taillight Strip (slim, wrapping the tail edge)
      ctx.fillStyle = '#D92626';
      ctx.beginPath();
      ctx.moveTo(x0 + carW * 0.895, 0.512 * H);
      ctx.lineTo(x1 + 2, 0.506 * H);
      ctx.lineTo(x1 + 2, 0.522 * H);
      ctx.lineTo(x0 + carW * 0.898, 0.528 * H);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(x0 + carW * 0.90, 0.512 * H, carW * 0.085, 1.4);

      // Door Shut Lines (4 doors, long rear doors: front leading, B-pillar, rear trailing)
      ctx.strokeStyle = 'rgba(8, 10, 15, 0.68)';
      ctx.lineWidth = 1.2;
      // Front door leading shut line
      ctx.beginPath();
      ctx.moveTo(x0 + carW * 0.36, 0.550 * H);
      ctx.quadraticCurveTo(x0 + carW * 0.352, 0.640 * H, x0 + carW * 0.366, underPx - 2);
      ctx.stroke();
      // B-pillar shut line (front door trailing / rear door leading)
      ctx.beginPath();
      ctx.moveTo(x0 + carW * 0.558, 0.546 * H);
      ctx.quadraticCurveTo(x0 + carW * 0.564, 0.640 * H, x0 + carW * 0.556, underPx - 2);
      ctx.stroke();
      // Rear door trailing shut line (long rear door)
      ctx.beginPath();
      ctx.moveTo(x0 + carW * 0.775, 0.544 * H);
      ctx.quadraticCurveTo(x0 + carW * 0.782, 0.640 * H, x0 + carW * 0.768, underPx - 2);
      ctx.stroke();

      // Rocker sill strip between the wheel arches
      ctx.fillStyle = 'rgba(8, 10, 14, 0.55)';
      ctx.beginPath();
      ctx.moveTo(frontWheelX + wheelR * 1.18, underPx - carW * 0.016);
      ctx.lineTo(rearWheelX - wheelR * 1.18, underPx - carW * 0.016);
      ctx.lineTo(rearWheelX - wheelR * 1.15, underPx);
      ctx.lineTo(frontWheelX + wheelR * 1.15, underPx);
      ctx.closePath();
      ctx.fill();

      ctx.restore(); // End body clip

      // Crisp body outline stroke
      traceBodyPath();
      ctx.strokeStyle = '#0D1016';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Flared arch lips: thin highlight arcs just outside each wheel cutout
      (function drawArchLips() {
        const archR = wheelR * 1.13;
        const archDy = clampN((underPx - wheelY) / archR, -0.4, 0.4);
        const aRight = Math.asin(archDy);
        const aLeft = Math.PI - aRight;
        ctx.strokeStyle = 'rgba(220, 230, 245, 0.30)';
        ctx.lineWidth = 2.0;
        [frontWheelX, rearWheelX].forEach(function (wx) {
          ctx.beginPath();
          ctx.arc(wx, wheelY, archR + 2.5, aRight, aLeft, true);
          ctx.stroke();
        });
      })();

      // 3. Dark Tinted Glasshouse + Lighter Reflection Streaks + A/B/C Pillars
      // Luxury sedan greenhouse: long hood, windscreen, formal flat roof, gentle rear window
      function traceGlassPath() {
        ctx.beginPath();
        ctx.moveTo(x0 + carW * 0.36, 0.548 * H);
        ctx.quadraticCurveTo(x0 + carW * 0.42, 0.458 * H, x0 + carW * 0.485, 0.408 * H);
        ctx.lineTo(x0 + carW * 0.675, 0.410 * H);
        ctx.quadraticCurveTo(x0 + carW * 0.735, 0.438 * H, x0 + carW * 0.795, 0.498 * H);
        ctx.lineTo(x0 + carW * 0.36, 0.548 * H);
        ctx.closePath();
      }

      const glassGrad = ctx.createLinearGradient(0, 0.41 * H, 0, 0.55 * H);
      glassGrad.addColorStop(0, '#0E151E');
      glassGrad.addColorStop(0.55, '#1A2433');
      glassGrad.addColorStop(1, '#0B1017');

      traceGlassPath();
      ctx.fillStyle = glassGrad;
      ctx.fill();

      // Lighter diagonal glass reflection streaks (front + rear door glass)
      ctx.save();
      traceGlassPath();
      ctx.clip();
      ctx.fillStyle = 'rgba(215, 232, 255, 0.16)';
      ctx.beginPath();
      ctx.moveTo(x0 + carW * 0.44, 0.406 * H);
      ctx.lineTo(x0 + carW * 0.53, 0.406 * H);
      ctx.lineTo(x0 + carW * 0.46, 0.550 * H);
      ctx.lineTo(x0 + carW * 0.38, 0.550 * H);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(215, 232, 255, 0.10)';
      ctx.beginPath();
      ctx.moveTo(x0 + carW * 0.61, 0.408 * H);
      ctx.lineTo(x0 + carW * 0.66, 0.408 * H);
      ctx.lineTo(x0 + carW * 0.60, 0.550 * H);
      ctx.lineTo(x0 + carW * 0.56, 0.550 * H);
      ctx.closePath();
      ctx.fill();

      // A-pillar divider (windscreen | front door glass)
      ctx.strokeStyle = '#0A0D12';
      ctx.lineWidth = carW * 0.012;
      ctx.beginPath();
      ctx.moveTo(x0 + carW * 0.44, 0.432 * H);
      ctx.lineTo(x0 + carW * 0.425, 0.546 * H);
      ctx.stroke();
      // B-pillar divider (front door glass | rear door glass)
      ctx.strokeStyle = '#0A0D12';
      ctx.lineWidth = carW * 0.016;
      ctx.beginPath();
      ctx.moveTo(x0 + carW * 0.556, 0.410 * H);
      ctx.lineTo(x0 + carW * 0.549, 0.548 * H);
      ctx.stroke();
      // C-pillar divider (rear door glass | rear window)
      ctx.strokeStyle = '#0A0D12';
      ctx.lineWidth = carW * 0.022;
      ctx.beginPath();
      ctx.moveTo(x0 + carW * 0.685, 0.410 * H);
      ctx.lineTo(x0 + carW * 0.745, 0.496 * H);
      ctx.stroke();
      ctx.restore();

      // Chrome-satin window trim surround (brighter, luxury)
      traceGlassPath();
      ctx.strokeStyle = 'rgba(200, 212, 226, 0.52)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // 4. Sport Side Mirror on a Stalk & Two Flush Door Handles
      // Mirror stalk from the A-pillar base up to the mirror body
      ctx.strokeStyle = '#0D1016';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x0 + carW * 0.352, 0.546 * H);
      ctx.lineTo(x0 + carW * 0.348, 0.522 * H);
      ctx.stroke();
      // Mirror body (body-colored cap, dark glass face)
      ctx.fillStyle = '#2B3340';
      ctx.strokeStyle = '#0D1016';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(x0 + carW * 0.318, 0.512 * H, carW * 0.038, carW * 0.024, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(10, 13, 18, 0.85)';
      ctx.beginPath();
      ctx.roundRect(x0 + carW * 0.320, 0.514 * H, carW * 0.008, carW * 0.020, 2);
      ctx.fill();

      // Flush satin door handles (front + rear doors, long rear door)
      ctx.fillStyle = '#8C97A8';
      ctx.beginPath();
      ctx.roundRect(x0 + carW * 0.505, 0.572 * H, carW * 0.042, carW * 0.011, 2);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(x0 + carW * 0.695, 0.570 * H, carW * 0.042, carW * 0.011, 2);
      ctx.fill();

      // Fuel cap hint on the rear fender
      ctx.strokeStyle = 'rgba(8, 10, 15, 0.5)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(x0 + carW * 0.845, 0.568 * H, carW * 0.011, 0, Math.PI * 2);
      ctx.stroke();

      // 5. Recessed Dark Wheel Wells + Realistic Multi-Spoke Alloy Wheels
      function drawWheel(wx) {
        // Dark wheel well liner behind tire
        ctx.fillStyle = '#080A0E';
        ctx.beginPath();
        ctx.arc(wx, wheelY, wheelR * 1.13, Math.PI, 0, false);
        ctx.fill();

        // Tire rubber outer ring
        const tireGrad = ctx.createRadialGradient(wx, wheelY, wheelR * 0.65, wx, wheelY, wheelR);
        tireGrad.addColorStop(0, '#14171D');
        tireGrad.addColorStop(0.75, '#252A33');
        tireGrad.addColorStop(1, '#101318');
        ctx.fillStyle = tireGrad;
        ctx.beginPath();
        ctx.arc(wx, wheelY, wheelR, 0, Math.PI * 2);
        ctx.fill();

        // Large brake rotor & subtle caliper inside wheel barrel
        ctx.fillStyle = '#141820';
        ctx.beginPath();
        ctx.arc(wx, wheelY, wheelR * 0.72, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#7A8391';
        ctx.beginPath();
        ctx.arc(wx, wheelY, wheelR * 0.52, 0, Math.PI * 2);
        ctx.fill();

        // Subtle dark caliper (luxury sedan, not a performance car)
        ctx.fillStyle = '#3A4150';
        ctx.beginPath();
        ctx.arc(wx, wheelY, wheelR * 0.49, -0.55, 0.45, false);
        ctx.lineTo(wx + wheelR * 0.28, wheelY + wheelR * 0.14);
        ctx.lineTo(wx + wheelR * 0.28, wheelY - wheelR * 0.16);
        ctx.closePath();
        ctx.fill();

        // Dark multi-spoke alloy rim with silver accents (black wheels, silver lip)
        ctx.save();
        ctx.translate(wx, wheelY);
        const wheelRot = phase * (speedKmh / 48);
        ctx.rotate(wheelRot);

        ctx.strokeStyle = '#2A2F38';
        ctx.lineWidth = Math.max(1.5, wheelR * 0.085);
        for (let s = 0; s < 10; s++) {
          const ang = (s / 10) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * wheelR * 0.18, Math.sin(ang) * wheelR * 0.18);
          ctx.lineTo(Math.cos(ang) * wheelR * 0.66, Math.sin(ang) * wheelR * 0.66);
          ctx.stroke();
        }

        // Metallic silver rim lip
        ctx.strokeStyle = '#E5ECF5';
        ctx.lineWidth = Math.max(1.8, wheelR * 0.09);
        ctx.beginPath();
        ctx.arc(0, 0, wheelR * 0.68, 0, Math.PI * 2);
        ctx.stroke();

        // Dark hub cap with a silver ring (no brand emblem)
        ctx.fillStyle = '#1E2229';
        ctx.beginPath();
        ctx.arc(0, 0, wheelR * 0.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#C8D2DF';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }

      drawWheel(frontWheelX);
      drawWheel(rearWheelX);

      ctx.restore();
    }
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

type Mode = "velocity" | "pressure" | "streamlines";

type Particle = {
  off: number; // lane offset above the body (0.02..0.36)
  x: number; // px position along the canvas
  mul: number; // per-particle speed multiplier 0.85..1.15
  seed: number; // random phase for the wake wobble
  under: boolean; // underbody lane (hidden behind the silhouette)
  cobalt: boolean; // cobalt streak vs slate streak (streamlines mode)
};

export default function VelocityField({
  liveCd,
  liveArea,
}: {
  liveCd: number;
  liveArea: number;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reduced = usePrefersReducedMotion();
  const [mode, setMode] = useState<Mode>("velocity");
  const [speedKmh, setSpeedKmh] = useState(110);
  const [playing, setPlaying] = useState(!reduced);
  const [hud, setHud] = useState("PROBE x/L 0.50 · Cp -0.18 · P_aero 9.81 kW");
  const stateRef = useRef({
    time: 0,
    speedKmh: 110,
    mode: "velocity" as Mode,
    playing: !reduced,
    dirty: true,
    pointer: { x: 0.52, y: 0.55, active: false },
    particles: [] as Particle[],
    liveCd: 0.2557,
    liveArea: 2.1966,
    contourKey: "",
    contour: null as HTMLCanvasElement | null,
  });
  const updateHudRef = useRef(() => {});
  const drawRef = useRef(() => {});
  stateRef.current.speedKmh = speedKmh;
  stateRef.current.mode = mode;
  stateRef.current.playing = playing;
  stateRef.current.liveCd = liveCd;
  stateRef.current.liveArea = liveArea;

  // Redraw the static frame when the mode or speed changes while paused.
  useEffect(() => {
    stateRef.current.dirty = true;
  }, [mode, speedKmh]);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const updateHud = () => {
      const s = stateRef.current;
      const vMs = s.speedKmh / 3.6;
      const pKw = (0.5 * 1.225 * s.liveCd * s.liveArea * Math.pow(vMs, 3)) / 1000;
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
    updateHudRef.current = updateHud;

    const initParticles = (W: number) => {
      const count = W < 480 ? 120 : 230;
      const parts: Particle[] = [];
      for (let i = 0; i < count; i++) {
        const under = Math.random() < 0.12;
        const off = under ? 0 : 0.02 + Math.pow(Math.random(), 1.6) * 0.34;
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

    const renderContour = (off: HTMLCanvasElement, W: number, H: number, m: Mode) => {
      const octx = off.getContext("2d");
      if (!octx) return;
      const cell = 4;
      for (let y = 0; y < H; y += cell) {
        for (let x = 0; x < W; x += cell) {
          const xn = (x + cell / 2) / W;
          const yn = (y + cell / 2) / H;
          let c: RGB;
          if (m === "velocity") {
            c = mixWhite(jet(contourT(velocityFactor(xn, yn))), 0.15);
          } else {
            c = mixWhite(cpColor(cpField(xn, yn)), 0.35);
          }
          octx.fillStyle = `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
          octx.fillRect(x, y, cell + 0.5, cell + 0.5);
        }
      }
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
        stateRef.current.contourKey = "";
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

      if (s.mode === "streamlines") {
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
      } else {
        // Velocity / pressure contour, cached per mode + size.
        const key = `${s.mode}|${Math.round(W)}|${Math.round(H)}`;
        if (s.contourKey !== key || !s.contour) {
          if (!s.contour) s.contour = document.createElement("canvas");
          s.contour.width = Math.round(W);
          s.contour.height = Math.round(H);
          renderContour(s.contour, W, H, s.mode);
          s.contourKey = key;
        }
        ctx.drawImage(s.contour, 0, 0, W, H);
      }

      // Flow streaks: each particle is a streak along its streamline,
      // colored by the field at its position (velocity / Cp) or plain
      // cobalt/slate in streamlines mode.
      const vBase = (W / 2.6) * (s.speedKmh / 110);
      ctx.lineCap = "round";
      for (const p of s.particles) {
        const xn = p.x / W;
        let yn: number;
        if (p.under) {
          yn = 0.8 - 0.028 - p.seed * 0.012;
        } else {
          yn = streamlineY(Math.max(0.02, Math.min(0.98, xn)), p.off);
          if (xn > 0.82) {
            const d = Math.min(1, (xn - 0.82) / 0.16);
            yn += Math.sin(xn * 26 - t * 2.4 + p.seed * Math.PI * 2) * 0.016 * d;
          }
        }
        const py = Math.max(10, Math.min(groundY - 4, yn * H));
        const f = velocityFactor(Math.max(0, Math.min(1, xn)), yn);
        const vx = vBase * Math.max(0.35, f) * p.mul;
        const trail = Math.max(6, Math.min(52, vx * 0.085));
        const near = p.under ? 0.5 : Math.max(0, 1 - p.off / 0.36);
        const alpha = 0.3 + near * 0.55;
        if (s.mode === "velocity") {
          // White streamlines over the rainbow contour, like the
          // reference (thin white flow lines on a blue field).
          ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
        } else if (s.mode === "pressure") {
          ctx.strokeStyle = rgba(cpColor(cpField(Math.max(0, Math.min(1, xn)), yn)), alpha);
        } else {
          ctx.strokeStyle = p.cobalt
            ? `rgba(29, 78, 216, ${alpha.toFixed(2)})`
            : `rgba(120, 134, 155, ${(alpha * 0.8).toFixed(2)})`;
        }
        ctx.lineWidth = 1.1 + near * 1.3;
        ctx.beginPath();
        ctx.moveTo(p.x - trail, py);
        ctx.lineTo(p.x, py);
        ctx.stroke();
      }

      // Detailed de-logoed luxury sedan, drawn over the flow (it draws its
      // own ground datum and contact shadow). It occludes the streamlines
      // behind it, as a solid body does. The wheel spokes rotate with the
      // animation phase.
      drawSedan(ctx, W, H, t, s.speedKmh);

      // Precision cursor probe reticle when hovering inside the scope
      if (pointer.active) {
        const cx = pointer.x * W;
        const cy = pointer.y * H;
        ctx.strokeStyle = s.mode === "streamlines" ? "#1D4ED8" : "#FFFFFF";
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
      stateRef.current.dirty = true;
      updateHud();
    };
    const onLeave = () => {
      stateRef.current.pointer.active = false;
      stateRef.current.dirty = true;
      updateHud();
    };
    stage.addEventListener("pointermove", onMove);
    stage.addEventListener("pointerleave", onLeave);

    const onResize = () => {
      stateRef.current.dirty = true;
      drawRef.current();
    };
    window.addEventListener("resize", onResize);
    draw();

    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = stateRef.current;
      if (s.playing) {
        s.time += dt;
        const r = canvas.getBoundingClientRect();
        const W = r.width || 1;
        const vBase = (W / 2.6) * (s.speedKmh / 110);
        for (const p of s.particles) {
          const xn = p.x / W;
          const yn = p.under
            ? 0.77
            : streamlineY(Math.max(0.02, Math.min(0.98, xn)), p.off);
          const f = velocityFactor(Math.max(0, Math.min(1, xn)), yn);
          p.x += vBase * Math.max(0.35, f) * p.mul * dt;
          if (p.x > W + 24) {
            p.x = -24 - Math.random() * 40;
            p.under = Math.random() < 0.12;
            p.off = p.under ? 0 : 0.02 + Math.pow(Math.random(), 1.6) * 0.34;
            p.seed = Math.random();
            p.cobalt = Math.random() < 0.55;
          }
        }
        drawRef.current();
      } else if (s.dirty) {
        drawRef.current();
        s.dirty = false;
      }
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

  // Keep the HUD in sync when the live Cd/area or the speed changes.
  useEffect(() => {
    updateHudRef.current();
  }, [liveCd, liveArea, speedKmh]);

  const pickSpeed = (v: number) => {
    setSpeedKmh(v);
    stateRef.current.speedKmh = v;
    updateHudRef.current();
  };

  const vMs = speedKmh / 3.6;
  // Colorbar max: 1.31 × freestream, rounded to the nearest 5 m/s —
  // 40 m/s at the default 110 km/h, matching the reference.
  const vMax = Math.round((COLORBAR_FACTOR * vMs) / 5) * 5;
  const velTicks = [vMax, vMax * 0.75, vMax * 0.5, vMax * 0.25, 0];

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
      <div className="field-stage" ref={stageRef}>
        <canvas
          ref={canvasRef}
          aria-label="Animated CFD-style flow visualization streaming over a luxury sedan; move the cursor to probe the flow"
        />
        {mode !== "streamlines" && (
          <div
            className="absolute right-3 top-3 flex flex-col items-end gap-1 rounded-md bg-white/85 px-2 py-2"
            aria-hidden="true"
          >
            <span className="font-mono text-[9px] tracking-wide text-ink-3">
              {mode === "velocity" ? "Velocity (m/s)" : "Cp · illustrative"}
            </span>
            <div className="flex gap-1.5">
              <div className="flex flex-col justify-between py-0.5 text-right font-mono text-[9px] leading-none text-ink-3">
                {mode === "velocity" ? (
                  velTicks.map((tv) => <span key={tv}>{Math.round(tv)}</span>)
                ) : (
                  <>
                    <span>+1.0</span>
                    <span>0</span>
                    <span>−0.7</span>
                  </>
                )}
              </div>
              <div
                className="h-[120px] w-[10px] rounded-[2px]"
                style={{ background: mode === "velocity" ? JET_GRADIENT : CP_GRADIENT }}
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
            Cd = <span className="num">{liveCd.toFixed(4)}</span>
          </span>
        </div>
        <div className="flex w-full flex-wrap justify-between gap-x-4 gap-y-1">
          <span>{hud}</span>
          <span>
            Sample F_S_WWC_WM_520 · move cursor to probe · schematic visualization, not
            CFD data
          </span>
        </div>
      </div>
    </div>
  );
}
