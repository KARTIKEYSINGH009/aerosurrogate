import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
  SAMPLE_DESIGN_BODY,
} from "@/lib/data";
import { RAW_GEOMETRY_COLUMNS } from "@/lib/features";
import type { WheelType } from "@/lib/pooledEnsemble";
import { cruisingRangeKm, HIGHWAY_SPEED_KMH } from "@/lib/physics";
import { runInverseOptimization, type OptimizationResult } from "@/lib/optimize";
import { usePrefersReducedMotion } from "@/lib/hooks";
import Tunnel3D, { type TunnelMode } from "@/components/Tunnel3D";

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
  d_rear_window_inclination: "Sets the rear glass slope; drives the wake on fastbacks.",
  d_winscreen_inclination: "Sets the front glass slope feeding the roofline.",
  a_car_roof_height: "Roof height above the 1,440 mm baseline; changes frontal area directly.",
  a_car_length: "Length above the 4,610 mm baseline; sets slenderness.",
  b_ramp_angle: "Underbody ramp into the diffuser; pairs with diffuser angle.",
};

/**
 * One slider as a full-width row, matching the reference layout:
 * label + geometry key on the left, value centered above the slider
 * track (min / max underneath), short description on the far right.
 * Below xl the row stacks: label + key, then value + slider, then
 * description — so the key never collides with the value at any width.
 * The geometry key stays on its own line below the label (the dial
 * fix): putting label + key + value in one flex row made the header's
 * min-content (~250px) wider than the old 221px 2-column cells, so the
 * key text painted across the value and into the next cell.
 */
function SliderRow({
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
    <div className="border-b border-chamber-line py-3 first:pt-0 last:border-b-0 last:pb-0">
      <div className="grid gap-x-4 gap-y-1.5 xl:grid-cols-[150px_minmax(0,1fr)_128px] xl:gap-y-0">
        <div className="min-w-0">
          <div className="truncate text-[13px] font-medium text-inverse">{spec.label}</div>
          <div className="num mt-1 truncate text-[8.5px] tracking-[0.08em] text-inverse/40">
            {SLIDER_KEY_TO_GEOMETRY[spec.key]}
          </div>
        </div>
        <div className="min-w-0">
          <div className="num text-center text-[13px] font-medium text-inverse">
            {fmt(value)}
          </div>
          <input
            type="range"
            className="dial dial-dark mt-1 w-full"
            min={spec.min}
            max={spec.max}
            step={spec.step}
            value={value}
            aria-label={`${spec.label} in ${spec.unit}`}
            onChange={(e) => onChange(parseFloat(e.target.value))}
          />
          <div className="num mt-0.5 flex justify-between text-[9px] text-inverse/55">
            <span>{spec.min}</span>
            <span>{spec.max}</span>
          </div>
        </div>
        <div className="min-w-0 text-[11px] leading-[1.55] text-inverse/55">
          {WHY[SLIDER_KEY_TO_GEOMETRY[spec.key]] ?? ""}
        </div>
      </div>
    </div>
  );
}

function MetricCard({
  k,
  tag,
  v,
  unit,
  sub,
  accent,
}: {
  k: string;
  tag: string;
  v: string;
  unit?: string;
  sub: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-md border border-chamber-line bg-[#0d1015] px-3.5 py-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 text-[13px] font-medium leading-[1.3] text-inverse/85">{k}</span>
        <span className="num shrink-0 rounded border border-chamber-line px-1.5 py-0.5 text-[9px] text-inverse/50">
          {tag}
        </span>
      </div>
      <div
        className={`num mt-2 flex flex-wrap items-baseline gap-x-1 text-[clamp(1.25rem,2.4vw,1.9rem)] font-medium leading-none ${
          accent ? "text-accent-light" : "text-inverse"
        }`}
      >
        <span>{v}</span>
        {unit && <span className="text-[0.5em] text-inverse/60">{unit}</span>}
      </div>
      <div className="label mt-2 leading-[1.5] text-inverse/55">{sub}</div>
    </div>
  );
}

function PanelTitle({ children }: { children: ReactNode }) {
  return (
    <h3
      style={{
        fontFamily: "var(--font-display)",
        fontSize: 15,
        fontWeight: 400,
        letterSpacing: "0.01em",
        color: "var(--text-inverse)",
        margin: 0,
      }}
    >
      {children}
    </h3>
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

export function Console({
  params,
  onParamsChange,
  wheel,
  onWheelChange,
}: {
  params: DesignParams;
  onParamsChange: (p: DesignParams) => void;
  wheel: WheelType;
  onWheelChange: (w: WheelType) => void;
}) {
  const [mode, setMode] = useState<TunnelMode>("hero");
  const [phase, setPhase] = useState<"idle" | "running" | "done">("idle");
  const [optResult, setOptResult] = useState<OptimizationResult | null>(null);
  const rafRef = useRef(0);
  const reduced = usePrefersReducedMotion();

  // Live prediction from the in-browser pooled ensemble: the 6 sliders set
  // their parameters, the other 17 stay pinned to sample design
  // F_S_WWC_WM_520. At the defaults this is exactly Cd 0.2569 / Cl 0.0365 /
  // frontal area 2.1966 m².
  const base = useMemo(() => predictAero(DEFAULT_DESIGN_PARAMS, wheel), [wheel]);
  const pred = useMemo(() => predictAero(params, wheel), [params, wheel]);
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
  const dRange = ((effRange - baseRange) / baseRange) * 100;
  const effCda = effCd * effArea;

  const sensitivities = useMemo(() => computeLiveSensitivities(params, wheel), [params, wheel]);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const set = (k: DesignParamKey, v: number) => {
    cancelAnimationFrame(rafRef.current);
    setPhase("idle");
    setOptResult(null);
    setMode("design");
    onParamsChange({ ...params, [k]: v });
  };

  const setWheel = (w: WheelType) => {
    cancelAnimationFrame(rafRef.current);
    setPhase("idle");
    setOptResult(null);
    setMode("design");
    onWheelChange(w);
  };

  const reset = () => {
    cancelAnimationFrame(rafRef.current);
    setPhase("idle");
    setOptResult(null);
    setMode("hero");
    onParamsChange(DEFAULT_DESIGN_PARAMS);
  };

  const run = () => {
    cancelAnimationFrame(rafRef.current);
    // Real inverse design: seeded random search + coordinate descent over
    // all 23 parameters, judged by the pooled ensemble. Deterministic: the
    // same start always returns the same optimum.
    const result = runInverseOptimization(
      designParamsToGeometry(params),
      400,
      RAW_GEOMETRY_COLUMNS,
      SAMPLE_DESIGN_BODY,
      wheel,
    );
    setOptResult(result);
    if (reduced) {
      onParamsChange(OPTIMIZED_DESIGN_PARAMS);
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
      onParamsChange(next);
      if (t < 1) rafRef.current = requestAnimationFrame(tick);
      else setPhase("done");
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const delta = (v: number, unit = "", digits = 3) =>
    `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v).toFixed(digits)}${unit}`;

  const belowRange = effCd < OPTIMIZER_RESULT.trainingMinCd;

  return (
    <section id="wind-tunnel" className="sec-chamber">
      <div className="wrap">
        <div className="chamber-head">
          <div>
            <p className="eyebrow" style={{ color: "#93B4FA" }}>
              02 · 3D Wind Tunnel
            </p>
            <h2 className="sec-h2" style={{ color: "var(--text-inverse)" }}>
              3D Wind Tunnel
            </h2>
          </div>
          <span className="mono" style={{ fontSize: 12, color: "var(--text-inverse-muted)" }}>
            Live surrogate · pooled 3-model ensemble + joint MLP
          </span>
        </div>

        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 border-b border-chamber-line pb-4">
          <span className="label text-accent-light">
            {phase === "running"
              ? "optimising…"
              : phase === "done"
                ? "converged"
                : "idle · awaiting geometry"}
          </span>
          <span className="label ml-auto text-inverse/50">
            6 sliders · 17 parameters pinned to F_S_WWC_WM_520
          </span>
        </div>

        <div className="grid gap-6 pt-8 lg:grid-cols-12">
          {/* ---- left: geometry + search result ---- */}
          <div className="flex min-w-0 flex-col gap-6 lg:col-span-5">
            <div className="flex flex-1 flex-col rounded-lg border border-chamber-line bg-chamber-panel p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <PanelTitle>Geometry &amp; Parameters</PanelTitle>
                <span className="label text-inverse/55">6 of 23 parameters</span>
              </div>

              <div className="mt-4 flex flex-1 flex-col justify-between">
                {DESIGN_SLIDERS.map((spec) => (
                  <SliderRow
                    key={spec.key}
                    spec={spec}
                    value={params[spec.key]}
                    onChange={(v) => set(spec.key, v)}
                  />
                ))}
              </div>

              <div className="mt-5 border-t border-chamber-line pt-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-[13px] font-medium text-inverse">Wheel type</span>
                  <span className="num text-[8.5px] tracking-[0.08em] text-inverse/40">
                    WHEEL_TYPE · MODEL INPUT
                  </span>
                </div>
                <div className="mt-3 flex gap-2">
                  {(['WW', 'WWC', 'WWS'] as WheelType[]).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setWheel(w)}
                      aria-pressed={wheel === w}
                      className={`flex-1 rounded-md border px-2 py-2.5 font-mono text-[11px] font-medium tracking-[0.12em] transition-colors ${
                        wheel === w
                          ? "border-accent bg-accent text-white"
                          : "border-chamber-line text-inverse/70 hover:border-inverse hover:text-inverse"
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
                <p className="label mt-2 leading-[1.7] text-inverse/50">
                  The pooled ensemble takes wheel type as an input. The sample design
                  runs WWC wheels; fastback data covers WWC and WWS.
                </p>
              </div>

              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  onClick={run}
                  disabled={phase === "running"}
                  className="flex-1 rounded-md bg-accent px-4 py-3.5 font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {phase === "running" ? "Optimizing…" : "▶ Run optimizer"}
                </button>
                <button
                  onClick={reset}
                  className="rounded-md border border-chamber-line px-4 py-3.5 font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-inverse/70 transition-colors hover:border-inverse hover:text-inverse"
                >
                  Reset
                </button>
              </div>

              <div className="mt-4 rounded-md border border-chamber-line bg-[#0d1015] p-4">
                <ul className="space-y-1.5">
                  {CONSTRAINTS.map((c) => (
                    <li key={c} className="label flex items-start gap-2 text-inverse/55">
                      <span className="mt-[3px] h-[5px] w-[5px] shrink-0 bg-accent-light/70" />
                      {c}
                    </li>
                  ))}
                </ul>
                <p className="label mt-3 leading-[1.7] text-inverse/50">
                  The other 17 parameters stay pinned to sample design {SAMPLE_DESIGN.id}.
                  Ranges are the real dataset min/max for each parameter.
                </p>
              </div>
            </div>

            {/* Search result: only filled once the optimizer has run. Before
                that it stays neutral — never a pre-filled result. Pinned to
                the bottom of the left column so the columns end together. */}
            <div className="mt-auto rounded-lg border border-chamber-line bg-chamber-panel p-5">
              <PanelTitle>Search Result — 23-Parameter Optimum</PanelTitle>
              {phase === "done" && optResult ? (
                <>
                  <div className="mt-4 grid grid-cols-3 gap-3">
                    <div>
                      <div className="num text-[17px] text-inverse">{optResult.bestCd.toFixed(4)}</div>
                      <div className="label mt-1 text-inverse/60">final Cd</div>
                    </div>
                    <div>
                      <div className="num text-[17px] text-accent-light">{delta(optResult.cdDelta, "", 4)}</div>
                      <div className="label mt-1 text-inverse/60">Δ Cd</div>
                    </div>
                    <div>
                      <div className="num text-[17px] text-accent-light">
                        +{Math.round(optResult.rangeGainKm)} km
                      </div>
                      <div className="label mt-1 text-inverse/60">range gain</div>
                    </div>
                  </div>
                  <div className="label mt-3 border-t border-chamber-line pt-3 text-inverse/70">
                    {optResult.trials} trials · {Math.round(optResult.elapsedMs)} ms · seeded random
                    search + coordinate descent
                  </div>
                  {belowRange && (
                    <p className="label mt-2 leading-[1.7]" style={{ color: "#F97066" }}>
                      Below the training Cd range of {OPTIMIZER_RESULT.trainingMinCd.toFixed(3)} –{" "}
                      {OPTIMIZER_RESULT.trainingMaxCd.toFixed(3)}: an extrapolation, not a measured
                      design.
                    </p>
                  )}
                </>
              ) : (
                <>
                  <p className="mt-3 text-[13px] leading-relaxed text-inverse/60">
                    No search run yet — run the optimizer to search all 23 parameters from the
                    current design (Cd {base.cd.toFixed(4)}, range {Math.round(baseRange)} km) and
                    find the optimum.
                  </p>
                  <div className="label mt-3 border-t border-chamber-line pt-3 text-inverse/70">
                    Seeded random search + coordinate descent · judged by the pooled ensemble
                  </div>
                </>
              )}
            </div>
          </div>

          {/* ---- right: viewport + metrics + conformal ---- */}
          <div className="flex min-w-0 flex-col gap-6 lg:col-span-7">
            <div className="rounded-lg border border-chamber-line bg-chamber-panel p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3 px-1">
                <span className="label text-inverse/55">
                  {mode === "hero" ? "Sports Coupe · hero" : "Sports Coupe · live morph"}
                </span>
                <span className="label text-inverse/40">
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
            </div>

            <div className="rounded-lg border border-chamber-line bg-chamber-panel p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <PanelTitle>Key Aero Metrics</PanelTitle>
                <span className="label text-inverse/55">
                  {phase === "done"
                    ? "Optimized · 23-parameter optimum"
                    : phase === "running"
                      ? "Optimizing…"
                      : `Sample design · ${SAMPLE_DESIGN.id}`}
                </span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <MetricCard
                  k="Drag Coefficient"
                  tag="CD"
                  v={effCd.toFixed(3)}
                  sub={`± ${CONFORMAL_HALF_WIDTH_95.toFixed(4)} · 95 % interval`}
                  accent
                />
                <MetricCard
                  k="Lift Coefficient"
                  tag="CL"
                  v={effCl.toFixed(3)}
                  sub="R² 0.38 · low confidence"
                />
                <MetricCard
                  k="Frontal Area"
                  tag="A"
                  v={effArea.toFixed(2)}
                  unit="m²"
                  sub="R² 0.999 · near-deterministic"
                />
                <MetricCard
                  k="Drag Area"
                  tag="CD A"
                  v={effCda.toFixed(3)}
                  unit="m²"
                  sub="Cd × A · range driver"
                />
                <MetricCard
                  k="EV Highway Range"
                  tag="EV"
                  v={String(Math.round(effRange))}
                  unit="km"
                  sub={`${dRange >= 0 ? "+" : "−"}${Math.abs(dRange).toFixed(1)}% vs. sample`}
                  accent
                />
                <MetricCard
                  k="Latency"
                  tag="t"
                  v="0.6"
                  unit="ms"
                  sub="Single prediction · CPU"
                />
              </div>
            </div>

            {/* ---- live sensitivity (from the real hybrid model) ---- */}
            <div className="rounded-lg border border-chamber-line bg-chamber-panel p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <PanelTitle>Live Sensitivity — d(CD)/dP (Span Normalized)</PanelTitle>
                <span className="label text-inverse/55">Recomputed from the pooled ensemble on every move</span>
              </div>

              <div className="mt-4 space-y-[3px]">
                {sensitivities.map((s) => (
                  <div key={s.key} className="group flex items-center gap-3">
                    <span className="label w-[38%] shrink-0 leading-[1.4] text-inverse/60 group-hover:text-inverse/80 sm:w-[30%]">
                      {s.label}
                    </span>
                    <div className="relative h-[15px] flex-1 bg-inverse/[0.06]">
                      <div
                        className="absolute inset-y-[2px] bg-accent transition-[width] duration-300"
                        style={{ left: "0%", width: `${Math.max(0.5, s.share * 100)}%` }}
                      />
                    </div>
                    <span className="num w-[64px] shrink-0 text-right text-[11px] text-inverse/80">
                      {s.impact.toFixed(4)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap justify-between gap-3 border-t border-chamber-line pt-3">
                <span className="label text-inverse/60">
                  baseline = sample design {SAMPLE_DESIGN.id} · Cd {base.cd.toFixed(4)}
                </span>
                <span className="num text-[13px] text-inverse">
                  live Cd = <span className="text-accent-light">{pred.cd.toFixed(4)}</span>
                </span>
              </div>
            </div>

            {/* conformal interval strip — pooled-ensemble Cd intervals */}
            <div className="mt-auto rounded-lg border border-chamber-line bg-chamber-panel p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <PanelTitle>Split-Conformal Interval — CD</PanelTitle>
                <span className="num text-[11px] text-inverse/60">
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
                    <div className="relative mt-4 h-9 border-x border-inverse/20">
                      <div
                        className="absolute top-3 h-[18px] bg-accent/25"
                        style={{ left: `${pos(CONFORMAL_HALF_WIDTH_95)}%`, width: `${wid(CONFORMAL_HALF_WIDTH_95)}%` }}
                      />
                      <div
                        className="absolute top-3 h-[18px] bg-accent/55"
                        style={{ left: `${pos(CONFORMAL_HALF_WIDTH_90)}%`, width: `${wid(CONFORMAL_HALF_WIDTH_90)}%` }}
                      />
                      <div className="absolute left-1/2 top-1 h-[34px] w-[2px] -translate-x-1/2 bg-inverse" />
                      <div
                        className="absolute top-1 h-[34px] w-px bg-accent-light"
                        style={{ left: `${pos(CONFORMAL_HALF_WIDTH_90)}%` }}
                      />
                      <div
                        className="absolute top-1 h-[34px] w-px bg-accent-light"
                        style={{ left: `${pos(CONFORMAL_HALF_WIDTH_90) + wid(CONFORMAL_HALF_WIDTH_90)}%` }}
                      />
                    </div>
                    <div className="flex justify-between">
                      <span className="num text-[10px] text-inverse/55">− 0.031</span>
                      <span className="label text-inverse/55">95 % band · 90 % band · mean</span>
                      <span className="num text-[10px] text-inverse/55">+ 0.031</span>
                    </div>
                  </>
                );
              })()}
              <p className="label mt-3 leading-relaxed text-inverse/55">
                Half-widths from the 559-design test-split residuals. Coverage measured at{" "}
                {CONFORMAL_COVERAGE_90.toFixed(2)}% against a 90% nominal and{" "}
                {CONFORMAL_COVERAGE_95.toFixed(2)}% against a 95% nominal. Half-widths ±
                {CONFORMAL_HALF_WIDTH_90.toFixed(4)} and ±
                {CONFORMAL_HALF_WIDTH_95.toFixed(4)}.
              </p>
            </div>
          </div>
        </div>

      </div>
    </section>
  );
}
