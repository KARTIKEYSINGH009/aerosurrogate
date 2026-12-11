import { useState } from "react";
import { AIR_DENSITY } from "@/lib/physics";

/* BENCH_DATA — verbatim from the Concept A design (test + val rows). */
const BENCH_DATA = {
  test: {
    tag: "SHIPPED TEST SPLIT · 559 DESIGNS",
    r2: "0.9168",
    note: "The pooled 3-model ensemble (Spline/Poly2 Ridge + RBF SVR + pooled LightGBM) cut test Cd MAE to 0.0052 and raised test R² to 0.9168, from the per-body route's 0.0077 / 0.7921. Accuracy targets remain unmet, but the gap is now small.",
    pb: { est: ["0.8716", "87.2%"], not: ["0.8678", "86.8%"], fas: ["0.8517", "85.2%"] },
    rows: [
      ["Cd MAE · Pooled Ensemble (Test)", "0.0052", "< 0.005", "miss", "Not met"],
      ["Cd R² · Pooled Ensemble (Test)", "0.9168", "> 0.96", "miss", "Not met"],
      ["Estateback Cd R² / MAE (Test)", "0.8716 / 0.00503", "—", "info", "Pooled"],
      ["Notchback Cd R² / MAE (Test)", "0.8678 / 0.00541", "—", "info", "Pooled"],
      ["Fastback Cd R² / MAE (Test)", "0.8517 / 0.00527", "—", "info", "Pooled"],
      ["Ensemble Latency (Joint MLP 0.051 ms)", "0.6 ms", "< 2.0 ms", "met", "Met"],
      ["Conformal 90% Coverage (Test)", "90.16% · ±0.0107", "≥ 90%", "met", "Met"],
      ["Conformal 95% Coverage (Test)", "95.17% · ±0.0136", "≥ 95%", "met", "Met"],
    ],
  },
  val: {
    tag: "VALIDATION SPLIT · 555 DESIGNS",
    r2: "0.9042",
    note: "On the 555-design validation split, the pooled ensemble reaches Cd MAE 0.0054 and R² 0.9042 — up from the per-body route's 0.0076 / 0.8074 (and the single-model baseline's 0.0103 / 0.6398).",
    pb: { est: ["0.8442", "84.4%"], not: ["0.8584", "85.8%"], fas: ["0.8551", "85.5%"] },
    rows: [
      ["Cd MAE · Pooled Ensemble (Val)", "0.0054", "< 0.005", "miss", "Not met"],
      ["Cd R² · Pooled Ensemble (Val)", "0.9042", "> 0.96", "miss", "Not met"],
      ["Per-Body Route Cd MAE / R² (Val)", "0.0076 / 0.8074", "< 0.005 / > 0.96", "miss", "Not met"],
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
  // (Cd 0.2569, A 2.1966 m²) and 110 km/h this is C 0.3456 N/(m/s)²,
  // 322.7 N, 9.86 kW.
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
          className="mt-16 border-t pt-10 lg:mt-24"
          style={{ borderColor: "var(--border-light)" }}
        >
          <div className="mx-auto max-w-[860px]">
            <span className="label text-accent">6.3 — Honest read</span>
            <p
              style={{
                fontFamily: "var(--font-display)",
                letterSpacing: "0.01em",
                lineHeight: 1.3,
                marginTop: 16,
                fontSize: "clamp(1.25rem,2.4vw,1.8rem)",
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
                The shipped pooled ensemble sits at a Cd MAE of 0.0052 and an R² of 0.92 on test
                (the old per-body route was 0.0077 and 0.79; the single-model baselines were
                0.0103 and 0.64 on validation). Lift is genuinely hard to read off geometry
                alone — a coefficient of determination between 0.30 and 0.38 across the
                heads — because the pressure distribution depends on details the
                twenty-three parameters do not encode.
              </p>
              <p className="text-[15.5px] leading-[1.7] text-ink-2">
                Estateback was the weakest subgroup, with within-group R² of 0.01–0.18 under
                the old global model; the per-body route lifted it to 0.81, and the pooled
                ensemble now puts all three bodies at 0.85–0.87 on test, with fastback the
                hardest split at 0.85. Frontal area, by contrast, is essentially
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
