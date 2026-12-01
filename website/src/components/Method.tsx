import { useState } from "react";
import {
  aeroPowerKw,
  batteryPowerKw,
  consumptionWhPerKm,
  cruisingRangeKm,
  HIGHWAY_SPEED_KMH,
} from "@/lib/physics";

/** Drag area → (Cd, A) by holding frontal area at the sample design's 2.1966 m². */
const AREA = 2.1966;
const cdOf = (cda: number) => cda / AREA;

const STAGES = [
  {
    n: "S1",
    name: "Featureise",
    spec: "23 raw geometric parameters + 12 engineered + 4 estateback interactions = 39 inputs for Cd",
    detail: "Slenderness L/W, wheel-to-body, glass-to-body, roof taper index, underbody closure, arch offset, diffuser interactions. Output Float32[39] for the Cd heads; the joint MLP takes Float32[35].",
  },
  {
    n: "S2",
    name: "Head A · LightGBM",
    spec: "histogram boosting · CPU · strongest single head on Cd",
    detail: "Strongest single head on Cd; the reference baseline reported in the table. Cd MAE 0.0103, R² 0.64 on the validation split.",
  },
  {
    n: "S3",
    name: "Head B · CatBoost",
    spec: "ordered boosting · removes target leakage on the small set",
    detail: "Picks up the non-monotone arch and lip effects. Cd MAE 0.0110, R² 0.62 on the validation split.",
  },
  {
    n: "S4",
    name: "Head C · Residual MLP",
    spec: "PyTorch · MSE loss · Adam · early stop on validation",
    detail: "Residual skip carries the input forward. Cd MAE 0.0126, R² 0.53 on the validation split.",
  },
  {
    n: "S5",
    name: "Hybrid · deployed",
    spec: "Cd: per-body LightGBM (39f) · Cl, A: joint MLP 35 → 128 → 3 · 71,811 params",
    detail: "Cd comes from the per-body LightGBM — the estateback-only model for estateback designs, the global 39f model for the rest — and Cl and frontal area from the joint MLP. Both run in the browser in plain TypeScript, no WASM.",
  },
  {
    n: "S6",
    name: "Export",
    spec: "Trees + weights · float32/64 · plain TypeScript",
    detail: "MLP weights and both LightGBM tree sets extracted verbatim into plain TypeScript and run with no WASM and no network. MLP verified against ONNX Runtime to 1e-5; the LightGBM walker verified against the pickles to 1.5e-8 on val.",
  },
  {
    n: "S7",
    name: "Calibrate",
    spec: "split-conformal · absolute residuals · 559 designs",
    detail: "Half-widths ±0.0158 at 90% nominal (90.16% empirical) and ±0.0205 at 95% nominal (95.17% empirical) on the test split.",
  },
  {
    n: "S8",
    name: "Serve",
    spec: "in-browser · hybrid · p50 0.21 ms",
    detail: "The model runs in this browser on CPU. The inverse search is a seeded random search plus coordinate descent — 493 trials in 122 ms, reproducible on any laptop.",
  },
];

const BASELINES = [
  { name: "LightGBM", mae: 0.0103, r2: 0.64 },
  { name: "CatBoost", mae: 0.011, r2: 0.62 },
  { name: "Residual MLP", mae: 0.0126, r2: 0.53 },
];

export function Method() {
  return (
    <section id="method" className="grain relative bg-paper">
      <div className="relative z-10 px-5 py-16 sm:px-8 lg:px-14 lg:py-24">
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 border-b border-ink/20 pb-4">
          <span className="label text-rosso">04 — Method</span>
          <span className="label text-ash-dk">Shape → aerodynamics, eight stages</span>
        </div>

        <div className="grid gap-10 pt-10 lg:grid-cols-12 lg:gap-14">
          <div className="lg:col-span-4">
            <h2 className="display text-[clamp(1.95rem,3.4vw,3.2rem)]">
              Three heads,
              <br />
              one graph,
              <br />
              <span className="text-rosso">no GPU.</span>
            </h2>
            <p className="mt-6 text-[16px] leading-[1.7] text-ink/75">
              Three baselines were trained because no single learner owns this dataset. Gradient
              boosting wins on the sharp categorical splits the geometry gives it; the residual MLP
              smooths where the trees stair-step. The model that ships is a hybrid: per-body LightGBM for Cd,
              joint MLP for Cl and frontal area, both running in the browser.
            </p>
            <p className="mt-4 text-[16px] leading-[1.7] text-ink/75">
              Everything downstream of the model is bookkeeping: export, calibrate, serve. The
              interesting engineering is in the error bars, not the forward pass.
            </p>

            {/* baseline accuracy chart */}
            <div className="mt-8 border border-ink/20 p-5">
              <div className="label mb-4 text-ash-dk">Fig. 4.1 — Cd MAE, validation split</div>
              <div className="space-y-4">
                {BASELINES.map((b) => (
                  <div key={b.name}>
                    <div className="mb-1.5 flex items-baseline justify-between font-mono text-[11px]">
                      <span className="text-ink/75">{b.name}</span>
                      <span className="num text-ink">{b.mae.toFixed(4)}</span>
                    </div>
                    <div className="relative h-3 bg-ink/10">
                      <div className="h-full bg-ink/70" style={{ width: `${(b.mae / 0.015) * 100}%` }} />
                      <div
                        className="absolute inset-y-[-4px] w-[2px] bg-rosso"
                        style={{ left: `${(0.005 / 0.015) * 100}%` }}
                        title="target 0.005"
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="label mt-4 flex items-center gap-2 border-t border-ink/15 pt-3 text-ash">
                <span className="inline-block h-3 w-[2px] bg-rosso" />
                target &lt; 0.005 — not yet reached
              </div>
            </div>
          </div>

          {/* pipeline */}
          <div className="lg:col-span-8">
            <div className="label mb-3 text-ash-dk">Table 4.2 — inference pipeline</div>
            <ol className="border-t border-ink">
              {STAGES.map((s) => (
                <li
                  key={s.n}
                  className="group grid grid-cols-[46px_minmax(0,1fr)] gap-x-4 border-b border-ink/15 py-4 transition-colors hover:bg-ink/[0.04] sm:grid-cols-[46px_minmax(0,1fr)]"
                >
                  <span className="num pt-1 text-[12px] text-rosso">{s.n}</span>
                  <div>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <h3 className="display text-[clamp(1.05rem,1.7vw,1.4rem)]">{s.name}</h3>
                      <span className="num text-[11px] leading-snug text-ink/70 sm:text-right">
                        {s.spec}
                      </span>
                    </div>
                    <p className="mt-1.5 max-w-2xl text-[14px] leading-[1.6] text-ink/70">
                      {s.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="mt-6 grid gap-4 sm:grid-cols-3">
              {[
                ["Latency p50", "0.21 ms", "single prediction, CPU"],
                ["Params", "71,811", "joint MLP · 35 → 128 → 3 · Cd heads: 2 × 500 trees"],
                ["Weights", "1.7 MB", "float32/64 · plain TypeScript"],
              ].map(([k, v, s]) => (
                <div key={k} className="border border-ink/20 p-4">
                  <div className="label text-ash-dk">{k}</div>
                  <div className="num mt-2 text-[22px] font-medium leading-none text-ink">{v}</div>
                  <div className="label mt-2 leading-[1.5] text-ash">{s}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */

const CONST = [
  ["ρ · air density", "1.225", "kg/m³"],
  ["v · cruise speed", "30.556", "m/s (110 km/h)"],
  ["C_rr · rolling coeff.", "0.0085", "—"],
  ["m · sprung mass", "1,850", "kg"],
  ["P_aux · auxiliaries", "500", "W"],
  ["E · pack", "75.0", "kWh"],
  ["η · usable fraction", "0.90", "→ 67.5 kWh"],
  ["g", "9.80665", "m/s²"],
];

const TABLE_A = [0.45, 0.5, 0.55, 0.6, 0.65, 0.7];

export function Range() {
  // Default drag area is the live sample design F_S_WWC_WM_520:
  // Cd 0.2557 × A 2.1966 m² = 0.562 m², range 455.8 km.
  const [cda, setCda] = useState(0.5617);
  const range = (v: number) => cruisingRangeKm(cdOf(v), AREA, HIGHWAY_SPEED_KMH);
  const rr = range(cda);
  const base = range(0.5617);
  const pAero = aeroPowerKw(cdOf(cda), AREA, HIGHWAY_SPEED_KMH);
  const pTotal = batteryPowerKw(cdOf(cda), AREA, HIGHWAY_SPEED_KMH);
  const cons = consumptionWhPerKm(cdOf(cda), AREA, HIGHWAY_SPEED_KMH);

  return (
    <section id="range" className="grain relative bg-paper-hi">
      <div className="relative z-10 px-5 py-16 sm:px-8 lg:px-14 lg:py-24">
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 border-b border-ink/20 pb-4">
          <span className="label text-rosso">05 — Range bridge</span>
          <span className="label text-ash-dk">Cd·A → kilometres, in closed form</span>
        </div>

        <div className="grid gap-10 pt-10 lg:grid-cols-12 lg:gap-14">
          <div className="lg:col-span-5">
            <h2 className="display text-[clamp(1.95rem,4vw,3.6rem)]">
              Kilometres,
              <br />
              <span className="text-rosso">not</span>
              <br />
              coefficients.
            </h2>
            <p className="mt-6 max-w-lg text-[16px] leading-[1.7] text-ink/75">
              A designer cannot sell a coefficient of drag. They can sell sixty kilometres. The
              bridge is elementary physics — but only worth writing down once the surrogate hands
              you Cd·A in under a millisecond.
            </p>

            <div className="mt-7 border border-ink/25 bg-paper p-5">
              <div className="label mb-4 text-ash-dk">Governing equations</div>
              <div className="space-y-3 font-mono text-[13px] leading-relaxed text-ink">
                <div className="border-b border-ink/10 pb-3">
                  <span className="text-rosso">P_aero</span> = ½ · ρ · CdA · v³
                </div>
                <div className="border-b border-ink/10 pb-3">
                  <span className="text-rosso">F_total</span> = ½ · ρ · CdA · v² + C_rr·m·g + P_aux / v
                </div>
                <div>
                  <span className="text-rosso">R</span> = (E · η · v) / (F_total · v) × 3600
                </div>
              </div>
              <p className="label mt-4 leading-relaxed text-ash">
                Steady state at 110 km/h, no gradient, no HVAC transient, no regeneration credit.
              </p>
            </div>

            <div className="mt-7">
              <div className="label mb-3 text-ash-dk">Table 5.1 — constants</div>
              <dl className="border-t border-ink/20">
                {CONST.map(([k, v, u]) => (
                  <div key={k} className="flex items-baseline gap-3 border-b border-ink/12 py-2">
                    <dt className="text-[14px] text-ink/70">{k}</dt>
                    <dd className="num ml-auto text-[13px] text-ink">{v}</dd>
                    <dd className="label w-[104px] shrink-0 text-right text-ash">{u}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          <div className="lg:col-span-7">
            {/* live bridge */}
            <div className="border border-ink/25 bg-paper p-5 sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-ink/15 pb-3">
                <span className="label text-ash-dk">Fig. 5.2 — live bridge</span>
                <span className="num text-[11px] text-ash">sample design 0.562 m² · 455.8 km</span>
              </div>

              <div className="mt-5 flex items-baseline justify-between">
                <span className="label text-ink/70">Drag area Cd · A</span>
                <span className="num text-[26px] font-medium leading-none text-rosso">
                  {cda.toFixed(3)}
                  <span className="ml-1 text-[12px] text-ash">m²</span>
                </span>
              </div>
              <input
                type="range"
                className="dial dial-light mt-2"
                min={0.42}
                max={0.72}
                step={0.001}
                value={cda}
                aria-label="Drag area in square metres"
                onChange={(e) => setCda(parseFloat(e.target.value))}
              />
              <div className="flex justify-between">
                <span className="num text-[10px] text-ash">0.420</span>
                <span className="label text-ash">draggy ← → slippery</span>
                <span className="num text-[10px] text-ash">0.720</span>
              </div>

              <div className="mt-6 grid grid-cols-2 border border-ink/15 sm:grid-cols-4">
                {[
                  ["Aero power", `${pAero.toFixed(1)} kW`, "½ρCdAv³"],
                  ["Total draw", `${pTotal.toFixed(2)} kW`, "at 110 km/h"],
                  ["Consumption", `${cons.toFixed(1)}`, "Wh / km"],
                  ["Range", `${Math.round(rr)} km`, `${rr - base >= 0 ? "+" : ""}${Math.round(rr - base)} vs sample`],
                ].map(([k, v, s], i) => (
                  <div
                    key={k}
                    className={`p-3.5 ${i % 2 === 1 ? "border-l border-ink/15" : ""} ${
                      i < 2 ? "border-b border-ink/15 sm:border-b-0" : ""
                    } sm:border-l sm:first:border-l-0`}
                  >
                    <div className="label text-ash-dk">{k}</div>
                    <div
                      className={`num mt-2 text-[clamp(1.1rem,2vw,1.5rem)] font-medium leading-none ${
                        k === "Range" ? "text-rosso" : "text-ink"
                      }`}
                    >
                      {v}
                    </div>
                    <div className="label mt-2 text-ash">{s}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* sensitivity table */}
            <div className="mt-6">
              <div className="label mb-3 text-ash-dk">Table 5.3 — sensitivity of range to Cd·A</div>
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-y border-ink">
                    <th className="label py-2.5 pr-3 font-medium">Cd·A</th>
                    <th className="label py-2.5 pr-3 text-right font-medium">P_aero</th>
                    <th className="label py-2.5 pr-3 text-right font-medium">kW total</th>
                    <th className="label py-2.5 pr-3 text-right font-medium">Wh/km</th>
                    <th className="label py-2.5 text-right font-medium text-rosso">Range</th>
                  </tr>
                </thead>
                <tbody>
                  {TABLE_A.map((v) => {
                    const rkm = range(v);
                    const on = Math.abs(v - cda) < 0.026;
                    return (
                      <tr
                        key={v}
                        className={`border-b border-ink/15 ${on ? "bg-rosso/[0.07]" : "transition-colors hover:bg-ink/[0.04]"}`}
                      >
                        <td className="num py-3 pr-3 text-[14px]">{v.toFixed(2)}</td>
                        <td className="num py-3 pr-3 text-right text-[13px] text-ink/70">
                          {aeroPowerKw(cdOf(v), AREA, HIGHWAY_SPEED_KMH).toFixed(1)} kW
                        </td>
                        <td className="num py-3 pr-3 text-right text-[13px] text-ink/70">
                          {batteryPowerKw(cdOf(v), AREA, HIGHWAY_SPEED_KMH).toFixed(2)}
                        </td>
                        <td className="num py-3 pr-3 text-right text-[13px] text-ink/70">
                          {consumptionWhPerKm(cdOf(v), AREA, HIGHWAY_SPEED_KMH).toFixed(1)}
                        </td>
                        <td className="num py-3 text-right text-[14px] font-medium">
                          {Math.round(rkm)} km
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="label mt-3 leading-relaxed text-ash">
                Ten percent off drag area buys roughly forty kilometres at a constant 110 km/h —
                the whole argument for the surrogate, expressed in the units customers read.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
