import VelocityField from "./VelocityField";

const KPIS = [
  { v: "0.7921", k: "Test Cd R²" },
  { v: "0.0077", k: "Test Cd MAE" },
  { v: "0.051 ms", k: "Joint MLP" },
  { v: "4,051", k: "Designs" },
];

export function Hero({ liveCd, liveArea }: { liveCd: number; liveArea: number }) {
  return (
    <section id="top" className="hero">
      <div className="wrap hero-grid">
        <div className="min-w-0">
          <p className="eyebrow">DrivAerNet++ Surrogate · Shipped Per-Body Hybrid</p>
          <h1 className="hero-title">
            Vehicle drag in 0.21 ms, before meshing a single CFD cell.
          </h1>
          <p className="hero-lead">
            AeroSurrogate maps 23 parametric vehicle geometry deltas to drag coefficient
            (Cd), lift (Cl), frontal area, and EV highway range — trained on 4,051
            DrivAerNet++ CFD designs and evaluated on an untouched 559-design test split.
          </p>

          <div className="hero-actions">
            <a href="#wind-tunnel" className="btn btn-primary">
              Go to 3D Wind Tunnel
            </a>
            <a href="#benchmarks" className="btn btn-secondary">
              Inspect Test Report
            </a>
          </div>

          <div className="kpi-grid">
            {KPIS.map((s) => (
              <div key={s.k} className="kpi-card reticle-card">
                <span className="kpi-val">{s.v}</span>
                <span className="kpi-lbl">{s.k}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="min-w-0">
          <VelocityField liveCd={liveCd} liveArea={liveArea} />
        </div>
      </div>
    </section>
  );
}

const TICKER_ITEMS = [
  "DrivAerNet++ 4,051 designs",
  "Test split Cd R² 0.7921",
  "Test split Cd MAE 0.0077",
  "Hybrid latency 0.21 ms",
  "Joint MLP 0.051 ms (71,811 params)",
  "Estateback R² 0.8052",
  "Conformal 95% coverage 95.17% (±0.0205)",
  "Optimizer Cd 0.2207 (+20.1 km)",
];

export function Ticker() {
  const items = [...TICKER_ITEMS, ...TICKER_ITEMS];
  return (
    <div className="telemetry-ticker" aria-label="Key measured AeroSurrogate specifications">
      <div className="ticker-track">
        {items.map((t, i) => (
          <span key={i}>
            {t}
            <span className="ticker-sep"> / </span>
          </span>
        ))}
      </div>
    </div>
  );
}
