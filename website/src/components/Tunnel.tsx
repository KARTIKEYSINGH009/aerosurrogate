import { useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_DESIGN_PARAMS,
  DESIGN_SLIDERS,
  OPTIMIZED_DESIGN_PARAMS,
  designParamsToGeometry,
  predictAero,
  type DesignParamKey,
  type DesignParams,
} from "@/neon/data/constants";
import { cruisingRangeKm, HIGHWAY_SPEED_KMH } from "@/lib/physics";
import { runInverseOptimization, type OptimizationResult } from "@/lib/optimize";
import { SLIDERS } from "@/lib/data";
import { usePrefersReducedMotion } from "@/lib/hooks";
import Tunnel3D, { type TunnelMode } from "@/components/Tunnel3D";
import Triplane from "@/components/Triplane";

/* ---------------------------------------------------------------- section */

const WHY: Record<string, string> = Object.fromEntries(
  SLIDERS.map((s) => [s.key, s.why]),
);

const SLIDER_KEY_TO_GEOMETRY: Record<DesignParamKey, string> = {
  diffuserAngle: "b_diffusor_angle",
  rearWindowAngle: "d_rear_window_inclination",
  windscreenAngle: "d_winscreen_inclination",
  roofHeight: "a_car_roof_height",
  carLength: "a_car_length",
  rampAngle: "b_ramp_angle",
};

const fmtSlider = (key: DesignParamKey, v: number) => {
  const unit = DESIGN_SLIDERS.find((s) => s.key === key)?.unit;
  if (unit === "mm") return `${Math.round(v)} mm`;
  return `${v.toFixed(2)}°`;
};

const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export default function Tunnel() {
  const [params, setParams] = useState<DesignParams>(DEFAULT_DESIGN_PARAMS);
  const [mode, setMode] = useState<TunnelMode>("hero");
  const [phase, setPhase] = useState<"idle" | "running" | "done">("idle");
  const [optResult, setOptResult] = useState<OptimizationResult | null>(null);
  const rafRef = useRef(0);
  const reduced = usePrefersReducedMotion();

  // Live prediction from the in-browser hybrid model: the 6 sliders set
  // their parameters, the other 17 stay pinned to sample design
  // F_S_WWC_WM_520. At the defaults this is exactly Cd 0.2557 / Cl 0.0365 /
  // frontal area 2.1966 m².
  const base = useMemo(() => predictAero(DEFAULT_DESIGN_PARAMS), []);
  const pred = useMemo(() => predictAero(params), [params]);
  const baseRange = useMemo(
    () => cruisingRangeKm(base.cd, base.frontalArea, HIGHWAY_SPEED_KMH),
    [base],
  );

  // After the optimizer converges, the readouts show the live 23-parameter
  // optimum; the 3D car shows the 6-slider morph, the closest visible shape.
  const effCd = phase === "done" && optResult ? optResult.bestCd : pred.cd;
  const effCl = phase === "done" && optResult ? optResult.bestCl : pred.cl;
  const effArea =
    phase === "done" && optResult ? optResult.bestFrontalAreaM2 : pred.frontalArea;
  const effRange = cruisingRangeKm(effCd, effArea, HIGHWAY_SPEED_KMH);
  const dCd = effCd - base.cd;
  const dRange = ((effRange - baseRange) / baseRange) * 100;

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const set = (k: DesignParamKey, v: number) => {
    cancelAnimationFrame(rafRef.current);
    setPhase("idle");
    setOptResult(null);
    setMode("design");
    setParams((prev) => ({ ...prev, [k]: v }));
  };

  const reset = () => {
    cancelAnimationFrame(rafRef.current);
    setPhase("idle");
    setOptResult(null);
    setMode("hero");
    setParams(DEFAULT_DESIGN_PARAMS);
  };

  const run = () => {
    cancelAnimationFrame(rafRef.current);
    // Real inverse design: seeded random search + coordinate descent over
    // all 23 parameters, judged by the hybrid model. Deterministic: the
    // same start always returns the same optimum.
    const result = runInverseOptimization(designParamsToGeometry(params));
    setOptResult(result);
    if (reduced) {
      setParams(OPTIMIZED_DESIGN_PARAMS);
      setMode("design");
      setPhase("done");
      return;
    }
    setPhase("running");
    setMode("design");
    const from = { ...params };
    const t0 = performance.now();
    const dur = 1800;
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / dur);
      const e = easeInOut(t);
      const next: DesignParams = {
        diffuserAngle:
          from.diffuserAngle + (OPTIMIZED_DESIGN_PARAMS.diffuserAngle - from.diffuserAngle) * e,
        rearWindowAngle:
          from.rearWindowAngle + (OPTIMIZED_DESIGN_PARAMS.rearWindowAngle - from.rearWindowAngle) * e,
        windscreenAngle:
          from.windscreenAngle + (OPTIMIZED_DESIGN_PARAMS.windscreenAngle - from.windscreenAngle) * e,
        roofHeight:
          from.roofHeight + (OPTIMIZED_DESIGN_PARAMS.roofHeight - from.roofHeight) * e,
        carLength:
          from.carLength + (OPTIMIZED_DESIGN_PARAMS.carLength - from.carLength) * e,
        rampAngle:
          from.rampAngle + (OPTIMIZED_DESIGN_PARAMS.rampAngle - from.rampAngle) * e,
      };
      setParams(next);
      if (t < 1) rafRef.current = requestAnimationFrame(tick);
      else setPhase("done");
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const delta = (v: number, unit = "", digits = 3) =>
    `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v).toFixed(digits)}${unit}`;

  return (
    <section id="tunnel" className="relative bg-tunnel text-bone">
      <div className="grain grain-dark relative">
        <div className="mx-auto max-w-[1440px] px-5 pb-16 pt-20 sm:px-8 lg:px-14">
          <header className="mb-8 border-b border-white/15 pb-6">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div>
                <p className="label text-rosso">03 — Virtual wind tunnel</p>
                <h2 className="display mt-3 text-[clamp(1.95rem,6vw,5.2rem)]">
                  Morph the car.
                  <br />
                  Watch the air.
                </h2>
              </div>
              <p className="max-w-sm text-[15px] leading-relaxed text-bone/60">
                The real forward model runs on every frame you drag — no server, no
                queue. Sliders edit the geometry; the surrogate answers with C<sub>d</sub>,
                C<sub>l</sub>, frontal area and highway range before the smoke settles.
              </p>
            </div>
          </header>

          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <span className="label text-white/55">
              {mode === "hero"
                ? "Sports Coupe · hero"
                : "Sports Coupe · live morph"}
            </span>
            <span className="label text-white/40">
              One car — the coupe morphs with the sliders
            </span>
          </div>

          <Tunnel3D
            designParams={params}
            cd={effCd}
            windSpeedKmh={110}
            mode={mode}
            motionPaused={reduced}
          />

          <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
            {/* dials */}
            <div className="border border-white/15 bg-panel/70 p-5">
              <div className="label mb-4 flex items-center justify-between text-white/55">
                <span>Geometry dials · 6 of 23 parameters</span>
                <button
                  onClick={reset}
                  className="label text-white/45 transition-colors hover:text-rosso-light focus:outline-none focus-visible:text-rosso-light"
                >
                  Reset ↺
                </button>
              </div>

              <div className="space-y-4">
                {DESIGN_SLIDERS.map((s) => (
                  <div key={s.key}>
                    <div className="mb-1 flex items-baseline justify-between gap-3">
                      <label
                        htmlFor={`dial-${s.key}`}
                        className="text-[13px] font-medium tracking-tight text-bone/85"
                      >
                        {s.label}
                        <span className="label ml-2 hidden text-white/45 xl:inline">
                          {SLIDER_KEY_TO_GEOMETRY[s.key]}
                        </span>
                      </label>
                      <span className="num text-[13px] font-medium text-rosso-light">
                        {fmtSlider(s.key, params[s.key])}
                      </span>
                    </div>
                    <input
                      id={`dial-${s.key}`}
                      className="dial"
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={s.step}
                      value={params[s.key]}
                      onChange={(e) => set(s.key, Number(e.target.value))}
                    />
                    <p className="label mt-1 leading-[1.6] text-white/40">
                      {WHY[SLIDER_KEY_TO_GEOMETRY[s.key]] ?? ""}
                    </p>
                  </div>
                ))}
              </div>
              <p className="label mt-4 leading-[1.7] text-white/50">
                The other 17 parameters stay pinned to sample design F_S_WWC_WM_520.
                Ranges are the real dataset min/max for each parameter.
              </p>

              <button
                onClick={run}
                disabled={phase === "running"}
                className={`label mt-6 w-full border px-4 py-4 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-laser ${
                  phase === "done"
                    ? "border-laser bg-laser/10 text-laser"
                    : "border-rosso bg-rosso text-bone hover:bg-rosso-dark"
                } ${phase === "running" ? "cursor-wait opacity-80" : ""}`}
              >
                {phase === "running"
                  ? "Optimizing…"
                  : phase === "done"
                    ? `Converged · ΔCd ${delta(dCd)}`
                    : "Run optimizer →"}
              </button>
              <p className="label mt-3 leading-[1.7] text-white/50">
                {phase === "done" && optResult
                  ? `${optResult.trials} trials · ${Math.round(optResult.elapsedMs)} ms · 23-parameter search · the 3D car shows the 6-slider morph`
                  : "Seeded random search + coordinate descent · all 23 parameters · judged by the hybrid model"}
              </p>
            </div>

            {/* readouts */}
            <div className="grid grid-cols-2 gap-px bg-white/15">
              <Readout
                label="Drag coefficient"
                value={effCd.toFixed(3)}
                sub={phase === "done" ? "Cd · 23-parameter optimum" : `Cd · sample ${base.cd.toFixed(3)}`}
                foot={delta(dCd)}
                good={dCd < -0.0005}
              />
              <Readout
                label="Lift coefficient"
                value={effCl.toFixed(3)}
                sub="Cl · rear-axle balance"
                foot={effCl < 0 ? "downforce" : "lift"}
                good={effCl < 0}
              />
              <Readout
                label="Frontal area"
                value={effArea.toFixed(2)}
                unit="m²"
                sub={`${(1440 + params.roofHeight).toFixed(0)} mm roof · ${(4610 + params.carLength).toFixed(0)} mm long`}
                foot={delta(effArea - base.frontalArea, "", 2)}
                good={effArea < base.frontalArea}
              />
              <Readout
                label="EV highway range"
                value={Math.round(effRange).toString()}
                unit="km"
                sub="75 kWh · 110 km/h"
                foot={`${dRange > 0 ? "+" : "−"}${Math.abs(dRange).toFixed(1)}%`}
                good={dRange > 0.05}
              />
            </div>
          </div>
        </div>
      </div>

      {/* ---- paper strip: the triplane figure pasted into the report ----- */}
      <div
        id="triplane"
        className="grain relative scroll-mt-16 border-t border-ink/15 bg-bone text-ink"
      >
        <div className="mx-auto max-w-[1440px] px-5 py-14 sm:px-8 lg:px-14">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] lg:gap-14">
            <div>
              <p className="label text-rosso">04 — Triplane phase</p>
              <h3 className="display mt-3 text-[clamp(1.6rem,3.4vw,3rem)]">
                Three views,
                <br />
                one feature volume
              </h3>
              <p className="mt-4 text-[15px] leading-relaxed text-ink/75">
                Phase 02, planned, rebuilds the encoder around an orthographic
                triplane: the geometry is projected into side, plan and front
                planes, the feature grids are fused, then regressed to C<sub>d</sub>.
                Stage 0 is a proof of concept on ~500 designs with a hard kill
                gate — it must beat the tabular model on the same subset, or we
                stop. Training runs on a free Kaggle GPU. Target: C<sub>d</sub> R² ≥
                0.95 on the val split.
              </p>
              <div className="mt-6 border-t border-ink/20 pt-4">
                <div className="flex items-baseline justify-between">
                  <span className="label text-ash">Cd R² · live model</span>
                  <span className="num text-[13px] font-medium">0.95 target</span>
                </div>
                <div className="mt-3 h-2 w-full bg-ink/10">
                  <div
                    className="h-full bg-rosso transition-[width] duration-700 ease-out"
                    style={{ width: `${Math.round((0.79 / 0.95) * 100)}%` }}
                  />
                </div>
                <div className="label mt-2 flex justify-between text-ash">
                  <span>0.79 live</span>
                  <span>1.00</span>
                </div>
                <p className="label mt-3 leading-[1.7] text-ash">
                  Per-body route shipped 1 Dec 2026 — Cd MAE 0.0077, R² 0.79 on the test split.
                </p>
              </div>
            </div>

            <div>
              <Triplane params={params} />
              <p className="mt-4 border-t border-ink/20 pt-3 font-mono text-[12px] leading-relaxed text-ink/60">
                <span className="text-rosso">Fig. 03 — schematic</span> — triplane
                voxel sketch re-projected from the live geometry above, not a real
                triplane extraction. The encoder reads 128×128 depth maps per plane.
                Red cells mark the surface shell the encoder reads; the interior is
                the occupancy mass it has to infer. Voxel resolution 56 × 25 × 14.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* --------------------------------------------------------------- readout */

function Readout({
  label,
  value,
  unit,
  sub,
  foot,
  good,
}: {
  label: string;
  value: string;
  unit?: string;
  sub?: string;
  foot?: string;
  good?: boolean;
}) {
  return (
    <div className="bg-tunnel p-5 sm:p-6">
      <p className="label text-white/60">{label}</p>
      <p className="num mt-3 flex items-baseline gap-1 text-[clamp(2rem,4.4vw,3.2rem)] font-medium leading-none tracking-tight">
        {value}
        {unit && (
          <span className="text-[0.4em] font-normal text-white/45">{unit}</span>
        )}
      </p>
      <div className="mt-3 flex items-baseline justify-between gap-2 border-t border-white/10 pt-2">
        <span className="label text-white/55">{sub}</span>
        {foot && (
          <span
            className={`num text-[12px] font-medium ${
              good ? "text-laser" : foot.startsWith("±") ? "text-white/40" : "text-rosso-light"
            }`}
          >
            {foot}
          </span>
        )}
      </div>
    </div>
  );
}
