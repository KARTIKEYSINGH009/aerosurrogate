import { useState } from "react";
import { honestReadImg } from "@/assets/images";
import { AIR_DENSITY } from "@/lib/physics";

/* BENCH_DATA — verbatim from the Concept A design (test + val rows). */
const BENCH_DATA = {
  test: {
    tag: "SHIPPED TEST SPLIT · 559 DESIGNS",
    r2: "0.7921",
    note: "Routing estatebacks to a dedicated 39-feature LightGBM cut test Cd MAE by 27% (0.0105 → 0.0077) and raised test R² from 0.6335 to 0.7921. Accuracy targets remain unmet on tabular features.",
    pb: { est: ["0.8052", "80.5%"], not: ["0.7459", "74.6%"], fas: ["0.3992", "39.9%"] },
    rows: [
      ["Cd MAE · Per-Body LightGBM (Test)", "0.0077", "< 0.005", "miss", "Not met"],
      ["Cd R² · Per-Body LightGBM (Test)", "0.7921", "> 0.96", "miss", "Not met"],
      ["Estateback Cd R² / MAE (Test)", "0.8052 / 0.0062", "—", "info", "Per-body 39f"],
      ["Notchback Cd R² / MAE (Test)", "0.7459 / 0.0074", "—", "info", "Global 39f"],
      ["Fastback Cd R² / MAE (Test)", "0.3992 / 0.0098", "—", "info", "Global 39f"],
      ["Hybrid Latency (Joint MLP 0.051 ms)", "0.21 ms", "< 2.0 ms", "met", "Met"],
      ["Conformal 90% Coverage (Test)", "90.16% · ±0.0158", "≥ 90%", "met", "Met"],
      ["Conformal 95% Coverage (Test)", "95.17% · ±0.0205", "≥ 95%", "met", "Met"],
    ],
  },
  val: {
    tag: "VALIDATION SPLIT · 555 DESIGNS",
    r2: "0.8074",
    note: "On the 555-design validation split, per-body routing improved overall Cd MAE from 0.0103 to 0.0076 and R² from 0.6398 to 0.8074 (Estateback jumped from 0.1687 to 0.7963).",
    pb: { est: ["0.7963", "79.6%"], not: ["0.5991 (base)", "59.9%"], fas: ["0.6664 (base)", "66.6%"] },
    rows: [
      ["Cd MAE · Per-Body LightGBM (Val)", "0.0076", "< 0.005", "miss", "Not met"],
      ["Cd R² · Per-Body LightGBM (Val)", "0.8074", "> 0.96", "miss", "Not met"],
      ["Baseline LightGBM Cd MAE / R²", "0.0103 / 0.6398", "< 0.005 / > 0.96", "miss", "Not met"],
      ["Baseline Cl R² (LightGBM)", "0.3822", "—", "info", "Weak"],
      ["Frontal Area R²", "0.999", "—", "met", "Met"],
      ["Joint MLP Latency (ONNX CPU)", "0.051 ms", "< 2.0 ms", "met", "Met"],
      ["Baseline Conformal 90% / 95%", "93.15% / 96.76%", "90% / 95%", "met", "Met"],
    ],
  },
} as const;

type SplitKey = keyof typeof BENCH_DATA;

export function Benchmarks({
  liveCd,
  liveFrontalArea,
}: {
  liveCd: number;
  liveFrontalArea: number;
}) {
  const [split, setSplit] = useState<SplitKey>("test");
  const [speedKmh, setSpeedKmh] = useState(110);
  const d = BENCH_DATA[split];

  // SAE J2263 bridge — computed from the LIVE Cd and frontal area from the
  // predictor, never from the sample's static numbers. At the defaults
  // (Cd 0.2557, A 2.1966 m²) and 110 km/h this is C 0.3440 N/(m/s)²,
  // 321.2 N, 9.81 kW.
  const vMs = speedKmh / 3.6;
  const cTerm = 0.5 * AIR_DENSITY * liveCd * liveFrontalArea;
  const forceN = cTerm * vMs * vMs;
  const powerKw = (forceN * vMs) / 1000;

  return (
    <section id="benchmarks" className="sec-white">
      <div className="wrap">
        <div className="bench-head">
          <div className="min-w-0">
            <p className="eyebrow">03 · Measured Validation Report</p>
            <h2 className="sec-h2">Test-Split Performance, Misses Visible</h2>
          </div>

          <div className="split-switch" role="tablist" aria-label="Evaluation split selector">
            <button
              type="button"
              className={`switch-btn${split === "test" ? " active" : ""}`}
              role="tab"
              aria-selected={split === "test"}
              onClick={() => setSplit("test")}
            >
              Test Split (559)
            </button>
            <button
              type="button"
              className={`switch-btn${split === "val" ? " active" : ""}`}
              role="tab"
              aria-selected={split === "val"}
              onClick={() => setSplit("val")}
            >
              Val Split (555)
            </button>
          </div>
        </div>

        <div className="bench-grid">
          <div className="summary-card min-w-0">
            <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
              {d.tag}
            </div>
            <div className="big-r2">{d.r2}</div>
            <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)", lineHeight: 1.6 }}>
              {d.note}
            </p>

            <div className="per-body-bars">
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                  <span>Estateback (1,386)</span>
                  <span className="mono">{d.pb.est[0]}</span>
                </div>
                <div className="mini-track">
                  <div className="mini-fill" style={{ width: d.pb.est[1] }} />
                </div>
              </div>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                  <span>Notchback (1,403)</span>
                  <span className="mono">{d.pb.not[0]}</span>
                </div>
                <div className="mini-track">
                  <div className="mini-fill" style={{ width: d.pb.not[1] }} />
                </div>
              </div>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                  <span>Fastback (1,262)</span>
                  <span className="mono">{d.pb.fas[0]}</span>
                </div>
                <div className="mini-track">
                  <div className="mini-fill" style={{ width: d.pb.fas[1] }} />
                </div>
              </div>
            </div>
          </div>

          <div className="min-w-0" style={{ overflowX: "auto" }}>
            <table className="bench-table">
              <thead>
                <tr>
                  <th>Metric</th>
                  <th>Measured</th>
                  <th>Target</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r[0]}>
                    <td>{r[0]}</td>
                    <td className="mono">
                      <strong>{r[1]}</strong>
                    </td>
                    <td className="mono">{r[2]}</td>
                    <td>
                      <span className={`pill pill-${r[3]}`}>{r[4]}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Interactive SAE J2263 Coast-Down & Road-Load Bridge — live Cd/A */}
        <div className="sae-interactive">
          <div className="min-w-0">
            <div className="mono" style={{ fontSize: 11, color: "var(--accent)", marginBottom: 4 }}>
              INTERACTIVE SAE J2263 COAST-DOWN BRIDGE
            </div>
            <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>
              AeroSurrogate predicts the aerodynamic quadratic term{" "}
              <span className="mono" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                C = ½ρ·Cd·A
              </span>{" "}
              in <span className="mono">F = A + Bv + Cv²</span>. Drag speed below to inspect
              how aerodynamic force scales with <span className="mono">v²</span> (tire rolling{" "}
              <span className="mono">A</span> and drivetrain <span className="mono">B</span>{" "}
              remain external). C updates live with the wind-tunnel geometry sliders above.
            </p>
            <div className="sae-slider-row">
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                <label htmlFor="saeSpeedSlider" style={{ fontWeight: 600 }}>
                  Highway Test Velocity (v)
                </label>
                <span className="mono" style={{ color: "var(--accent)", fontWeight: 600 }}>
                  {speedKmh} km/h ({vMs.toFixed(1)} m/s)
                </span>
              </div>
              <input
                type="range"
                id="saeSpeedSlider"
                className="sae-range"
                min={60}
                max={160}
                step={2}
                value={speedKmh}
                onChange={(e) => setSpeedKmh(Number(e.target.value))}
              />
              <div
                className="mono"
                style={{ fontSize: 11, color: "var(--text-muted)" }}
              >
                Live Cd {liveCd.toFixed(4)} · A {liveFrontalArea.toFixed(4)} m²
              </div>
            </div>
          </div>

          <div className="sae-metrics" aria-live="polite">
            <div className="sae-cell">
              <span
                className="mono"
                style={{ fontSize: 10, color: "var(--text-muted)", display: "block" }}
              >
                C TERM (½ρCdA)
              </span>
              <span
                className="mono"
                style={{ fontSize: 17, fontWeight: 600, color: "var(--text-primary)" }}
              >
                {cTerm.toFixed(4)}
              </span>
              <span
                className="mono"
                style={{ fontSize: 10, color: "var(--text-muted)", display: "block" }}
              >
                N/(m/s)²
              </span>
            </div>
            <div className="sae-cell">
              <span
                className="mono"
                style={{ fontSize: 10, color: "var(--text-muted)", display: "block" }}
              >
                AERO FORCE (Cv²)
              </span>
              <span
                className="mono"
                style={{ fontSize: 17, fontWeight: 600, color: "var(--accent)" }}
              >
                {forceN.toFixed(1)} N
              </span>
              <span
                className="mono"
                style={{ fontSize: 10, color: "var(--text-muted)", display: "block" }}
              >
                Live geometry
              </span>
            </div>
            <div className="sae-cell">
              <span
                className="mono"
                style={{ fontSize: 10, color: "var(--text-muted)", display: "block" }}
              >
                AERO POWER (Cv³)
              </span>
              <span
                className="mono"
                style={{ fontSize: 17, fontWeight: 600, color: "var(--text-primary)" }}
              >
                {powerKw.toFixed(2)} kW
              </span>
              <span
                className="mono"
                style={{ fontSize: 10, color: "var(--text-muted)", display: "block" }}
              >
                @ selected v
              </span>
            </div>
          </div>
        </div>

        {/* ---- honest read ---- */}
        <div
          className="mt-16 grid gap-8 border-t pt-10 lg:grid-cols-12 lg:gap-14 lg:mt-24"
          style={{ borderColor: "var(--border-light)" }}
        >
          <figure className="flex min-w-0 flex-col lg:col-span-5">
            <div className="relative min-h-[420px] flex-1 sm:min-h-[520px]">
              <img
                src={honestReadImg}
                alt="Sports coupe in a wind tunnel, smoke streamlines separating into a turbulent wake behind the rear deck"
                className="absolute inset-0 h-full w-full rounded-lg object-cover"
              />
            </div>
            <figcaption className="label mt-3 leading-[1.7] text-ink-3">
              Fig. 06 — the wake, where the remaining error lives. AI-generated illustration,
              not a wind tunnel test photo.
            </figcaption>
          </figure>
          <div className="min-w-0 lg:col-span-7 lg:col-start-6">
            <span className="label text-accent">6.3 — Honest read</span>
            <p
              style={{
                fontFamily: "var(--font-display)",
                fontStyle: "italic",
                letterSpacing: "-0.01em",
                lineHeight: 1.24,
                marginTop: 16,
                fontSize: "clamp(1.45rem,3vw,2.35rem)",
                color: "var(--text-primary)",
              }}
            >
              The latency target is met and the uncertainty calibration is sound — but the
              accuracy targets are not. Closing that gap is the remaining work.
            </p>
            <div className="mt-6 flex gap-6">
              <div>
                <div className="num text-[34px] font-medium leading-none text-met">4</div>
                <div className="label mt-2 text-ink-2">targets met</div>
              </div>
              <div>
                <div className="num text-[34px] font-medium leading-none text-miss">5</div>
                <div className="label mt-2 text-ink-2">targets missed</div>
              </div>
            </div>
            <div className="mt-6 grid gap-6 sm:grid-cols-2">
              <p className="text-[15.5px] leading-[1.7] text-ink-2">
                The shipped per-body route sits at a Cd MAE of 0.0077 and an R² of 0.79 on test
                (the old single-model baselines were 0.0103 and 0.64 on validation). Lift is
                genuinely hard to read off geometry alone — a coefficient of determination
                between 0.30 and 0.38 across the heads — because the pressure distribution
                depends on details the twenty-three parameters do not encode.
              </p>
              <p className="text-[15.5px] leading-[1.7] text-ink-2">
                Estateback was the weakest subgroup, with within-group R² of 0.01–0.18 under
                the old global model; its own model lifts it to 0.81 on test, and fastback is
                now the hardest split at 0.40. Frontal area, by contrast, is essentially
                solved at R² 0.999.
              </p>
            </div>
            <div className="mt-7 border-l-2 border-accent pl-5">
              <p className="label leading-[1.8] text-ink-2">
                Reported from <span className="num">benchmarks/baselines_day3-4.md</span>.
                Targets were set before training began; none were revised afterwards. Full
                breakdown in the repository.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
