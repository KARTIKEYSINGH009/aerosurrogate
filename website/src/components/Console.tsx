import { useEffect, useMemo, useRef, useState } from "react";
import {
  computeLiveSensitivities,
  DEFAULT_DESIGN_PARAMS,
  DESIGN_SLIDERS,
  designParamsToGeometry,
  OPTIMIZED_DESIGN_PARAMS,
  OPTIMIZER_RESULT,
  predictAero,
  SAMPLE_DESIGN,
  type DesignParamKey,
  type DesignParams,
} from "@/neon/data/constants";
import {
  CONFORMAL_COVERAGE_90,
  CONFORMAL_COVERAGE_95,
  CONFORMAL_HALF_WIDTH_90,
  CONFORMAL_HALF_WIDTH_95,
} from "@/lib/data";
import { cruisingRangeKm, HIGHWAY_SPEED_KMH } from "@/lib/physics";
import { runInverseOptimization, type OptimizationResult } from "@/lib/optimize";
import { usePrefersReducedMotion } from "@/lib/hooks";
import Tunnel3D, { type TunnelMode } from "@/components/Tunnel3D";
import Triplane from "@/components/Triplane";

/* ------------------------------------------------------------------ */
/*  Controls                                                           */
/* ------------------------------------------------------------------ */

const SLIDER_KEY_TO_GEOMETRY: Record<DesignParamKey, string> = {
  diffuserAngle: "b_diffusor_angle",
  rearWindowAngle: "d_rear_window_inclination",
  windscreenAngle: "d_winscreen_inclination",
  roofHeight: "a_car_roof_height",
  carLength: "a_car_length",
  rampAngle: "b_ramp_angle",
};

const WHY: Record<string, string> = {
  b_diffusor_angle: "Strongest single drag signal in the dataset (correlation 0.40 with Cd).",
  d_rear_window_inclination: "Sets the rear glass slope; drives wake separation on fastbacks.",
  d_winscreen_inclination: "Sets the front glass slope feeding the roofline.",
  a_car_roof_height: "Roof height above the 1,440 mm baseline; changes frontal area directly.",
  a_car_length: "Length above the 4,610 mm baseline; sets slenderness.",
  b_ramp_angle: "Underbody ramp into the diffuser; pairs with diffuser angle.",
};

function Dial({
  spec,
  value,
  onChange,
}: {
  spec: (typeof DESIGN_SLIDERS)[number];
  value: number;
  onChange: (v: number) => void;
}) {
  const fmt = (v: number) => (spec.unit === "mm" ? `${Math.round(v)} mm` : `${v.toFixed(2)}°`);
  return (
    <div className="border-b border-paper/10 pb-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="label min-w-0 text-paper/72">
          {spec.label}
          <span className="ml-2 hidden text-paper/45 xl:inline">
            {SLIDER_KEY_TO_GEOMETRY[spec.key]}
          </span>
        </span>
        <span className="num shrink-0 whitespace-nowrap text-[13px] font-medium text-paper">{fmt(value)}</span>
      </div>
      <input
        type="range"
        className="dial mt-1"
        min={spec.min}
        max={spec.max}
        step={spec.step}
        value={value}
        aria-label={`${spec.label} in ${spec.unit}`}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
      <div className="flex items-baseline justify-between gap-2">
        <span className="label min-w-0 text-[9px] tracking-[0.14em] text-paper/55">
          {WHY[SLIDER_KEY_TO_GEOMETRY[spec.key]] ?? ""}
        </span>
        <span className="num shrink-0 whitespace-nowrap text-[9px] text-paper/55">
          {spec.min}–{spec.max}
        </span>
      </div>
    </div>
  );
}

function Gauge({
  k,
  v,
  unit,
  sub,
  accent,
}: {
  k: string;
  v: string;
  unit?: string;
  sub: string;
  accent?: boolean;
}) {
  return (
    <div className="px-3 py-3.5 sm:px-4">
      <div className="label text-paper/62">{k}</div>
      <div
        className={`num mt-2 flex flex-wrap items-baseline gap-x-1 text-[clamp(1.25rem,2.4vw,1.9rem)] font-medium leading-none ${
          accent ? "text-rosso" : "text-paper"
        }`}
      >
        <span>{v}</span>
        {unit && <span className="text-[0.5em] text-paper/62">{unit}</span>}
      </div>
      <div className="label mt-2 leading-[1.5] text-paper/58">{sub}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

const CONSTRAINTS = [
  "17 parameters pinned to sample design F_S_WWC_WM_520",
  "ranges are the real dataset min / max",
  "seeded search · reproducible",
];

const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export function Console() {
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
  const effCda = effCd * effArea;

  const sensitivities = useMemo(() => computeLiveSensitivities(params), [params]);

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

  const belowRange = effCd < OPTIMIZER_RESULT.trainingMinCd;

  return (
    <section id="console" className="grain grain-dark relative bg-abyss text-paper">
      <div className="relative z-10 px-5 py-16 sm:px-8 lg:px-14 lg:py-24">
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 border-b border-paper/25 pb-4">
          <span className="label text-rosso">03 — Console</span>
          <span className="label text-paper/65">Live surrogate · per-body LightGBM + joint MLP</span>
          <span className="label ml-auto text-laser">
            {phase === "running"
              ? "optimising…"
              : phase === "done"
                ? "converged"
                : "idle · awaiting geometry"}
          </span>
        </div>

        <div className="grid gap-8 pt-8 lg:grid-cols-12 lg:gap-10">
          {/* ---- dials ---- */}
          <div className="min-w-0 lg:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
              <h2 className="display text-[clamp(1.5rem,2.4vw,2.1rem)]">Geometry</h2>
              <span className="label text-paper/55">6 of 23 parameters</span>
            </div>

            <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              {DESIGN_SLIDERS.map((spec) => (
                <Dial
                  key={spec.key}
                  spec={spec}
                  value={params[spec.key]}
                  onChange={(v) => set(spec.key, v)}
                />
              ))}
            </div>

            <p className="label mt-4 leading-[1.7] text-paper/50">
              The other 17 parameters stay pinned to sample design {SAMPLE_DESIGN.id}.
              Ranges are the real dataset min/max for each parameter.
            </p>

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                onClick={run}
                disabled={phase === "running"}
                className="flex-1 bg-rosso px-4 py-3.5 font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-paper transition-colors hover:bg-paper hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
              >
                {phase === "running" ? "Optimizing…" : "▶ Run optimizer"}
              </button>
              <button
                onClick={reset}
                className="border border-paper/30 px-4 py-3.5 font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-paper/70 transition-colors hover:border-paper hover:text-paper"
              >
                Reset
              </button>
            </div>

            <ul className="mt-4 space-y-1.5">
              {CONSTRAINTS.map((c) => (
                <li key={c} className="label flex items-start gap-2 text-paper/58">
                  <span className="mt-[3px] h-[5px] w-[5px] shrink-0 bg-laser/70" />
                  {c}
                </li>
              ))}
            </ul>

            {phase === "done" && optResult && (
              <div className="rise mt-4 border border-laser/40 bg-laser/[0.07] p-4">
                <div className="label text-laser">Search result · 23-parameter optimum</div>
                <div className="mt-2.5 grid grid-cols-3 gap-3">
                  <div>
                    <div className="num text-[17px] text-paper">{optResult.bestCd.toFixed(4)}</div>
                    <div className="label mt-1 text-paper/62">final Cd</div>
                  </div>
                  <div>
                    <div className="num text-[17px] text-laser">{delta(optResult.cdDelta, "", 4)}</div>
                    <div className="label mt-1 text-paper/62">Δ Cd</div>
                  </div>
                  <div>
                    <div className="num text-[17px] text-laser">
                      +{Math.round(optResult.rangeGainKm)} km
                    </div>
                    <div className="label mt-1 text-paper/62">range gain</div>
                  </div>
                </div>
                <div className="label mt-3 border-t border-laser/25 pt-3 text-paper/70">
                  {optResult.trials} trials · {Math.round(optResult.elapsedMs)} ms · seeded random
                  search + coordinate descent
                </div>
                {belowRange && (
                  <p className="label mt-2 leading-[1.7] text-rosso">
                    Below the training Cd range of {OPTIMIZER_RESULT.trainingMinCd.toFixed(3)} –{" "}
                    {OPTIMIZER_RESULT.trainingMaxCd.toFixed(3)}: an extrapolation, not a measured
                    design.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* ---- view + gauges ---- */}
          <div className="min-w-0 lg:col-span-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <span className="label text-paper/55">
                {mode === "hero" ? "Sports Coupe · hero" : "Sports Coupe · live morph"}
              </span>
              <span className="label text-paper/40">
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

            <div className="mt-5 grid grid-cols-2 border-t border-l border-paper/20 sm:grid-cols-3">
              {[
                {
                  k: "Cd",
                  v: effCd.toFixed(3),
                  sub: `± ${CONFORMAL_HALF_WIDTH_95.toFixed(4)} · 95 % interval`,
                  accent: true,
                },
                {
                  k: "Cl",
                  v: effCl.toFixed(3),
                  sub: "R² 0.38 · low confidence",
                  accent: false,
                },
                {
                  k: "Frontal area",
                  v: effArea.toFixed(2),
                  unit: "m²",
                  sub: "R² 0.999 · near-deterministic",
                  accent: false,
                },
                {
                  k: "Drag area",
                  v: effCda.toFixed(3),
                  unit: "m²",
                  sub: "Cd × A · range driver",
                  accent: false,
                },
                {
                  k: "EV highway range",
                  v: String(Math.round(effRange)),
                  unit: "km",
                  sub: `${dRange >= 0 ? "+" : "−"}${Math.abs(dRange).toFixed(1)}% vs. sample`,
                  accent: true,
                },
                {
                  k: "Latency",
                  v: "0.21",
                  unit: "ms",
                  sub: "single prediction · CPU",
                  accent: false,
                },
              ].map((c) => (
                <div key={c.k} className="border-r border-b border-paper/20">
                  <Gauge k={c.k} v={c.v} unit={c.unit} sub={c.sub} accent={c.accent} />
                </div>
              ))}
            </div>

            {/* conformal interval strip — real LightGBM Cd intervals */}
            <div className="mt-5 border border-paper/20 p-4 sm:p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-paper/15 pb-3">
                <span className="label text-paper/65">Split-conformal interval · Cd</span>
                <span className="num text-[11px] text-paper/65">
                  [{(effCd - CONFORMAL_HALF_WIDTH_95).toFixed(3)},{" "}
                  {(effCd + CONFORMAL_HALF_WIDTH_95).toFixed(3)}]
                </span>
              </div>
              {(() => {
                const dom = 0.031;
                const pos = (half: number) => ((dom - half) / (2 * dom)) * 100;
                const wid = (half: number) => (half / dom) * 100;
                return (
                  <>
                    <div className="relative mt-4 h-9 border-x border-paper/20">
                      <div
                        className="absolute top-3 h-[18px] bg-rosso/25"
                        style={{ left: `${pos(CONFORMAL_HALF_WIDTH_95)}%`, width: `${wid(CONFORMAL_HALF_WIDTH_95)}%` }}
                      />
                      <div
                        className="absolute top-3 h-[18px] bg-rosso/55"
                        style={{ left: `${pos(CONFORMAL_HALF_WIDTH_90)}%`, width: `${wid(CONFORMAL_HALF_WIDTH_90)}%` }}
                      />
                      <div className="absolute left-1/2 top-1 h-[34px] w-[2px] -translate-x-1/2 bg-paper" />
                      <div
                        className="absolute top-1 h-[34px] w-px bg-laser"
                        style={{ left: `${pos(CONFORMAL_HALF_WIDTH_90)}%` }}
                      />
                      <div
                        className="absolute top-1 h-[34px] w-px bg-laser"
                        style={{ left: `${pos(CONFORMAL_HALF_WIDTH_90) + wid(CONFORMAL_HALF_WIDTH_90)}%` }}
                      />
                    </div>
                    <div className="flex justify-between">
                      <span className="num text-[10px] text-paper/58">− 0.031</span>
                      <span className="label text-paper/58">95 % band · 90 % band · mean</span>
                      <span className="num text-[10px] text-paper/58">+ 0.031</span>
                    </div>
                  </>
                );
              })()}
              <p className="label mt-3 leading-relaxed text-paper/58">
                Half-widths from the 559-design test-split residuals. Coverage measured at{" "}
                {CONFORMAL_COVERAGE_90.toFixed(2)}% against a 90% nominal and{" "}
                {CONFORMAL_COVERAGE_95.toFixed(2)}% against a 95% nominal. Half-widths ±
                {CONFORMAL_HALF_WIDTH_90.toFixed(4)} and ±
                {CONFORMAL_HALF_WIDTH_95.toFixed(4)}.
              </p>
            </div>
          </div>
        </div>

        {/* ---- live sensitivity (from the real ONNX model) ---- */}
        <div className="mt-10 border border-paper/20 p-4 sm:p-6 lg:mt-14">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-paper/15 pb-3">
            <span className="label text-paper/65">Fig. 3.2 — live sensitivity, |dCd/dp| × span</span>
            <span className="label text-paper/58">recomputed from the hybrid model on every move</span>
          </div>

          <div className="mt-4 space-y-[3px]">
            {sensitivities.map((s) => (
              <div key={s.key} className="group flex items-center gap-3">
                <span className="label w-[38%] shrink-0 truncate text-paper/65 group-hover:text-paper/80 sm:w-[30%]">
                  {s.label}
                </span>
                <div className="relative h-[15px] flex-1 bg-paper/[0.06]">
                  <div
                    className="absolute inset-y-[2px] bg-rosso transition-[width] duration-300"
                    style={{ left: "0%", width: `${Math.max(0.5, s.share * 100)}%` }}
                  />
                </div>
                <span className="num w-[64px] shrink-0 text-right text-[11px] text-paper/80">
                  {s.impact.toFixed(4)}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap justify-between gap-3 border-t border-paper/15 pt-3">
            <span className="label text-paper/62">
              baseline = sample design {SAMPLE_DESIGN.id} · Cd {base.cd.toFixed(4)}
            </span>
            <span className="num text-[13px] text-paper">
              live Cd = <span className="text-rosso">{pred.cd.toFixed(4)}</span>
            </span>
          </div>
        </div>
      </div>

      {/* ---- triplane phase strip (paper, like the live site) ---- */}
      <div
        id="triplane"
        className="grain relative scroll-mt-16 border-t border-ink/15 bg-paper text-ink"
      >
        <div className="relative z-10 mx-auto max-w-[1440px] px-5 py-14 sm:px-8 lg:px-14">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] lg:gap-14">
            <div>
              <p className="label text-rosso">04 — Triplane phase</p>
              <h3 className="display mt-3 text-[clamp(1.6rem,3.4vw,3rem)]">
                Three views,
                <br />
                one feature volume
              </h3>
              <p className="mt-3 text-[15px] leading-relaxed text-ink/75">
                The plan to close the accuracy gap the Honest Read names: the tabular model tops
                out at R² 0.79, and only a model that reads the 3D shape itself can reach 0.95.
              </p>
              <p className="mt-4 text-[15px] leading-relaxed text-ink/75">
                Phase 02, planned, rebuilds the encoder around an orthographic
                triplane: the geometry is projected into side, plan and front
                planes, the feature grids are fused, then regressed to Cd.
                Stage 0 is a proof of concept on ~500 designs with a hard kill
                gate — it must beat the tabular model on the same subset, or we
                stop. Training runs on a free Kaggle GPU. Target: Cd R² ≥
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

              <div className="mt-6 border-t border-ink/20 pt-4">
                <div className="label text-ash">Planned stages — not built yet</div>
                <ol className="mt-4 space-y-4">
                  <li className="flex gap-3">
                    <span className="num shrink-0 text-[13px] font-medium leading-[1.5] text-rosso">0</span>
                    <div>
                      <div className="label text-ink">Stage 0 — proof of concept</div>
                      <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink/70">
                        ~500 designs on a free Kaggle GPU. Hard kill gate: it must beat the
                        tabular model on the same subset, or we stop.
                      </p>
                    </div>
                  </li>
                  <li className="flex gap-3">
                    <span className="num shrink-0 text-[13px] font-medium leading-[1.5] text-rosso">1</span>
                    <div>
                      <div className="label text-ink">Stage 1 — full build</div>
                      <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink/70">
                        All 4,051 triplanes, resolution sweep 128 vs 256, full val evaluation,
                        test split touched once.
                      </p>
                    </div>
                  </li>
                  <li className="flex gap-3">
                    <span className="num shrink-0 text-[13px] font-medium leading-[1.5] text-rosso">2</span>
                    <div>
                      <div className="label text-ink">Stage 2 — ship</div>
                      <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink/70">
                        ONNX export, latency check, then the website integration.
                      </p>
                    </div>
                  </li>
                </ol>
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
