import { honestReadImg } from "@/assets/images";

interface Row {
  metric: string;
  note: string;
  target: string;
  measured: string;
  status: "PASS" | "MISS";
  bar?: { max: number; m: number; t: number; better: "low" | "high"; fmt?: string };
}

const ROWS: Row[] = [
  {
    metric: "Cd MAE — per-body LightGBM (shipped)",
    note: "test split, 559 designs",
    target: "< 0.005",
    measured: "0.0077",
    status: "MISS",
    bar: { max: 0.015, m: 0.0077, t: 0.005, better: "low" },
  },
  {
    metric: "Cd R² — per-body LightGBM (shipped)",
    note: "test split",
    target: "> 0.96",
    measured: "0.79",
    status: "MISS",
    bar: { max: 1, m: 0.79, t: 0.96, better: "high" },
  },
  {
    metric: "Cd MAE — CatBoost",
    note: "validation split",
    target: "< 0.005",
    measured: "0.0110",
    status: "MISS",
    bar: { max: 0.015, m: 0.011, t: 0.005, better: "low" },
  },
  {
    metric: "Cd MAE — Residual MLP",
    note: "validation split",
    target: "< 0.005",
    measured: "0.0126",
    status: "MISS",
    bar: { max: 0.015, m: 0.0126, t: 0.005, better: "low" },
  },
  {
    metric: "Cl R² — best baseline",
    note: "lift is the hard target",
    target: "> 0.96",
    measured: "0.38",
    status: "MISS",
    bar: { max: 1, m: 0.38, t: 0.96, better: "high" },
  },
  {
    metric: "Frontal area R²",
    note: "best baseline",
    target: "> 0.96",
    measured: "0.999",
    status: "PASS",
    bar: { max: 1, m: 0.999, t: 0.96, better: "high" },
  },
  {
    metric: "Inference latency",
    note: "hybrid · 1 prediction",
    target: "< 2 ms",
    measured: "0.21 ms",
    status: "PASS",
    bar: { max: 2, m: 0.21, t: 2, better: "low" },
  },
  {
    metric: "Conformal coverage",
    note: "90 % nominal · Cd",
    target: "90 %",
    measured: "90.16 %",
    status: "PASS",
    bar: { max: 100, m: 90.16, t: 90, better: "high" },
  },
  {
    metric: "Conformal coverage",
    note: "95 % nominal · Cd",
    target: "95 %",
    measured: "95.17 %",
    status: "PASS",
    bar: { max: 100, m: 95.17, t: 95, better: "high" },
  },
];

function Bar({ b }: { b: NonNullable<Row["bar"]> }) {
  const w = Math.min(100, (b.m / b.max) * 100);
  const t = Math.min(100, (b.t / b.max) * 100);
  const good = b.better === "low" ? b.m <= b.t : b.m >= b.t;
  return (
    <div className="relative h-[9px] w-full min-w-[90px] bg-ink/10">
      <div
        className={`h-full transition-[width] duration-500 ${good ? "bg-laser" : "bg-rosso"}`}
        style={{ width: `${w}%` }}
      />
      <div
        className="absolute inset-y-[-3px] w-[2px] bg-ink"
        style={{ left: `${t}%` }}
        title={`target ${b.t}`}
      />
    </div>
  );
}

const SUBGROUPS = [
  ["Fastback", "0.40", "hardest split on test"],
  ["Notchback", "0.75", "separation sensitive"],
  ["Estateback", "0.81", "fixed by its own model"],
];

const STATUS_DONE = [
  "Ingest + merge/validate · 6 lightweight files, ~2 MB",
  "12 engineered features + 4 estateback interactions · 39 Cd inputs",
  "LightGBM / CatBoost / Residual MLP baselines",
  "Split-conformal intervals · ONNX export",
  "EV range bridge (Cd·A → km)",
  "Seeded random search + coordinate descent inverse design · 493 trials in 122 ms",
  "Per-body LightGBM shipped · Cd MAE 0.0077, R² 0.79 on test",
];

const STATUS_NEXT = [
  "FastAPI /predict + /optimize service",
  "Streamlit dashboard behind the endpoints",
  "Accuracy tuning toward the Cd targets",
  "Triplane Stage 0 proof of concept (Kaggle GPU)",
];

export function Validation() {
  return (
    <section id="validation" className="grain relative bg-paper">
      <div className="relative z-10 px-5 py-16 sm:px-8 lg:px-14 lg:py-24">
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 border-b border-ink/20 pb-4">
          <span className="label text-rosso">06 — Validation</span>
          <span className="label text-ash-dk">Measured 1 Dec 2026 · test split · CPU only</span>
        </div>

        <div className="grid gap-8 pt-10 lg:grid-cols-12 lg:gap-14">
          <div className="min-w-0 lg:col-span-4">
            <h2 className="display text-[clamp(1.95rem,3.2vw,3rem)]">
              Every number,
              <br />
              as measured.
            </h2>
            <p className="mt-6 text-[16px] leading-[1.7] text-ink/75">
              Five of nine targets are missed. The latency and calibration goals are cleared with
              room to spare; the accuracy goals are not, and no amount of rounding changes that.
              The shipped Cd numbers are measured on the test split (559 designs, 1 Dec 2026);
              the other heads stay on the validation split, and nothing was tuned against test.
            </p>
            <div className="mt-6 flex gap-6">
              <div>
                <div className="num text-[34px] font-medium leading-none text-laser">4</div>
                <div className="label mt-2 text-ash-dk">targets met</div>
              </div>
              <div>
                <div className="num text-[34px] font-medium leading-none text-rosso">5</div>
                <div className="label mt-2 text-ash-dk">targets missed</div>
              </div>
            </div>
          </div>

          <div className="min-w-0 lg:col-span-8">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left">
                <caption className="label mb-3 text-left text-ash-dk">
                  Table 6.1 — target versus measured; shipped Cd rows on the test split (559), the rest on validation (555)
                </caption>
                <thead>
                  <tr className="border-y border-ink">
                    <th className="label py-2.5 pr-3 font-medium">Metric</th>
                    <th className="label py-2.5 pr-3 text-right font-medium">Target</th>
                    <th className="label py-2.5 pr-3 text-right font-medium">Measured</th>
                    <th className="label w-[132px] py-2.5 pr-3 font-medium">
                      <span className="sr-only">Bar</span>
                    </th>
                    <th className="label py-2.5 text-right font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {ROWS.map((r, i) => (
                    <tr
                      key={i}
                      className="border-b border-ink/15 transition-colors hover:bg-ink/[0.04]"
                    >
                      <td className="py-3 pr-3">
                        <div className="flex items-baseline gap-2.5">
                          <span className="num text-[10px] text-ash">
                            {String(i + 1).padStart(2, "0")}
                          </span>
                          <div>
                            <div className="text-[14.5px] leading-tight">{r.metric}</div>
                            <div className="label mt-1 text-ash">{r.note}</div>
                          </div>
                        </div>
                      </td>
                      <td className="num py-3 pr-3 text-right text-[13px] text-ink/70">
                        {r.target}
                      </td>
                      <td
                        className={`num py-3 pr-3 text-right text-[14px] font-medium ${
                          r.status === "PASS" ? "text-ink" : "text-rosso"
                        }`}
                      >
                        {r.measured}
                      </td>
                      <td className="py-3 pr-3">{r.bar && <Bar b={r.bar} />}</td>
                      <td className="py-3 text-right">
                        <span
                          className={`label inline-block border px-2 py-1 ${
                            r.status === "PASS"
                              ? "border-ink/70 bg-ink text-paper"
                              : "border-rosso text-rosso"
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-3">
              {SUBGROUPS.map(([k, v, s]) => (
                <div key={k} className="border border-ink/20 p-4">
                  <div className="label text-ash-dk">{k}</div>
                  <div className="num mt-2 text-[20px] font-medium leading-none text-ink">
                    R² {v}
                  </div>
                  <div className="label mt-2 leading-[1.5] text-ash">{s}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ---- honest read ---- */}
        <div className="mt-16 grid gap-8 border-t border-ink pt-10 lg:grid-cols-12 lg:gap-14 lg:mt-24">
          <figure className="flex min-w-0 flex-col lg:col-span-5">
            <div className="relative min-h-[420px] flex-1 sm:min-h-[520px]">
              <img
                src={honestReadImg}
                alt="Sports coupe in a wind tunnel, smoke streamlines separating into a turbulent wake behind the rear deck"
                className="absolute inset-0 h-full w-full object-cover"
              />
            </div>
            <figcaption className="label mt-3 leading-[1.7] text-ash">
              Fig. 06 — the wake, where the remaining error lives. AI-generated illustration,
              not a wind tunnel test photo.
            </figcaption>
          </figure>
          <div className="min-w-0 lg:col-span-7 lg:col-start-6">
            <span className="label text-rosso">6.3 — Honest read</span>
            <p className="serif-voice mt-4 text-[clamp(1.45rem,3vw,2.35rem)] text-ink">
              The latency target is met and the uncertainty calibration is sound — but the accuracy
              targets are not. Closing that gap is the remaining work.
            </p>
            <div className="mt-6 grid gap-6 sm:grid-cols-2">
              <p className="text-[15.5px] leading-[1.7] text-ink/75">
                The shipped per-body route sits at a Cd MAE of 0.0077 and an R² of 0.79 on test
                (the old single-model baselines were 0.0103 and 0.64 on validation). Lift is genuinely hard to
                read off geometry alone — a coefficient of determination between 0.30 and 0.38
                across the heads — because the pressure distribution depends on details the twenty-three
                parameters do not encode.
              </p>
              <p className="text-[15.5px] leading-[1.7] text-ink/75">
                Estateback was the weakest subgroup, with within-group R² of 0.01–0.18 under the
                old global model; its own model lifts it to 0.81 on test, and fastback is now the
                hardest split at 0.40. Frontal area, by contrast, is essentially solved at R² 0.999.
              </p>
            </div>
            <div className="mt-7 border-l-2 border-rosso pl-5">
              <p className="label leading-[1.8] text-ash-dk">
                Reported from <span className="num">benchmarks/baselines_day3-4.md</span>. Targets
                were set before training began; none were revised afterwards. Full breakdown in the
                repository.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */

const FACTS: [string, string, string][] = [
  ["Source", "DrivAerNet++ · MIT · NeurIPS 2024", "shape-lab dataset"],
  ["Designs in file", "8,150", "fastback / notchback / estateback"],
  ["Parametric CSV", "4,165", "23 geometric parameters"],
  ["Full join used here", "4,051", "params + Cd + Cl + area + split"],
  ["Mean Cd", "0.2541", "range 0.200 – 0.320"],
  ["Mean Cd by body", "0.244 / 0.246 / 0.272", "fastback / notchback / estateback"],
  ["Body underbodies", "ICE and EV", "both represented"],
  ["Split · validation", "555 designs", "MIT official split"],
  ["Split · test", "559 designs", "evaluated 1 Dec 2026"],
  ["Download size", "≈ 2 MB", "6 lightweight files"],
];

export function Dataset() {
  return (
    <section id="dataset" className="grain relative bg-abyss text-paper">
      <div className="relative z-10 px-5 py-16 sm:px-8 lg:px-14 lg:py-24">
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 border-b border-paper/25 pb-4">
          <span className="label text-rosso">07 — Dataset</span>
          <span className="label text-paper/65">What the surrogate actually learned from</span>
        </div>

        <div className="grid gap-10 pt-10 lg:grid-cols-12 lg:gap-14">
          <div className="lg:col-span-5">
            <h2 className="display text-[clamp(1.95rem,4vw,3.6rem)]">
              Four thousand
              <br />
              cars, <span className="text-rosso">none</span>
              <br />
              of them real.
            </h2>
            <p className="mt-6 max-w-lg text-[16px] leading-[1.7] text-paper/70">
              DrivAerNet++ is a parametric vehicle geometry corpus with high-fidelity CFD — the
              right shape of data for this problem, because every design carries its own solver
              answer. Only the lightweight tabular files are used: no meshes, no volumetric fields.
            </p>

            <div className="mt-7 border border-paper/25 p-5">
              <div className="label mb-3 text-paper/65">Scope note · verified on the real files</div>
              <p className="text-[14.5px] leading-[1.65] text-paper/70">
                The parametric CSV covers <span className="num text-laser">4,165</span> designs; the
                full join with Cd, Cl, frontal area and the official split is{" "}
                <span className="num text-laser">4,051</span>. Roughly four thousand further designs
                exist in the Cd file and splits but carry no lightweight parametric row — they are
                not silently imputed.
              </p>
            </div>

            <div className="mt-7 flex flex-wrap gap-2">
              <span className="label border border-paper/25 px-3 py-2 text-paper/75">MIT</span>
              <span className="label border border-paper/25 px-3 py-2 text-paper/75">
                NeurIPS 2024
              </span>
              <span className="label border border-rosso/70 bg-rosso/15 px-3 py-2 text-rosso">
                CC BY-NC 4.0 · non-commercial
              </span>
            </div>
          </div>

          <div className="lg:col-span-7">
            <dl className="border-t border-paper/25">
              {FACTS.map(([k, v, s]) => (
                <div
                  key={k}
                  className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-paper/12 py-3 transition-colors hover:bg-paper/[0.05]"
                >
                  <dt className="label w-[136px] shrink-0 text-paper/65">{k}</dt>
                  <dd className="num text-[15px] text-paper">{v}</dd>
                  <dd className="label ml-auto text-right text-paper/58">{s}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        {/* status ledger */}
        <div className="mt-14 grid gap-8 border-t border-paper/25 pt-10 lg:grid-cols-2 lg:gap-14">
          <div>
            <div className="label mb-4 flex items-center gap-2 text-laser">
              <span className="h-[7px] w-[7px] bg-laser" /> Shipped · days 1–7
            </div>
            <ul className="space-y-2.5">
              {STATUS_DONE.map((s) => (
                <li key={s} className="flex gap-3 border-b border-paper/12 pb-2.5 text-[14.5px] text-paper/75">
                  <span className="num shrink-0 text-[11px] text-laser">✓</span>
                  {s}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <div className="label mb-4 flex items-center gap-2 text-rosso">
              <span className="blink h-[7px] w-[7px] bg-rosso" /> Remaining · to 5 Dec 2026
            </div>
            <ul className="space-y-2.5">
              {STATUS_NEXT.map((s) => (
                <li key={s} className="flex gap-3 border-b border-paper/12 pb-2.5 text-[14.5px] text-paper/75">
                  <span className="num shrink-0 text-[11px] text-rosso">→</span>
                  {s}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
