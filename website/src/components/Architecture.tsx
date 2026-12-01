import { useEffect, useRef, useState } from "react";
import { heroImg } from "@/assets/images";
import { usePrefersReducedMotion } from "@/lib/hooks";

const STEP_DATA = [
  {
    tag: "INPUT VECTOR · 39 FEATURES",
    text: "23 continuous morphing deltas from the DrivAer baseline (4,610 mm × 1,800 mm × 1,440 mm, fixed 2,785 mm wheelbase) expanded with 16 engineered features including diffuser-window and diffuser-trunklid interactions.",
    stat: "DrivAerNet++ · 4,051 designs",
  },
  {
    tag: "PER-BODY HYBRID SURROGATE",
    text: "Estateback designs route to a dedicated estateback-only 39f LightGBM model (0.8052 test R²); fastbacks and notchbacks use the global 39f LightGBM ported to plain TypeScript tree-walkers, paired with the 71,811-param ONNX joint MLP.",
    stat: "0.21 ms hybrid · 0.051 ms MLP",
  },
  {
    tag: "PREDICTIONS & IN-BROWSER OPTIMIZER",
    text: "Outputs Cd, Cl, frontal area, 75 kWh EV highway range (455.8 km on F_S_WWC_WM_520), and test-calibrated conformal bounds (±0.0158 at 90%, ±0.0205 at 95%). Seeded random search + coordinate descent converges to Cd 0.2207 (+20.1 km) in 122 ms.",
    stat: "493 trials · 122 ms in browser",
  },
];

export function Architecture() {
  const reduced = usePrefersReducedMotion();
  const cfdRef = useRef<HTMLDivElement | null>(null);
  const surRef = useRef<HTMLDivElement | null>(null);
  const raceRef = useRef<HTMLDivElement | null>(null);
  const [step, setStep] = useState(0);
  const autoRef = useRef<number | null>(null);

  const playBars = () => {
    const cfd = cfdRef.current;
    const sur = surRef.current;
    if (!cfd || !sur) return;
    cfd.style.transition = "none";
    sur.style.transition = "none";
    cfd.style.width = "0%";
    sur.style.width = "0%";
    void cfd.offsetWidth;
    cfd.style.transition = reduced
      ? "none"
      : "width 1400ms cubic-bezier(0.22, 1, 0.36, 1)";
    sur.style.transition = reduced ? "none" : "width 260ms ease-out";
    sur.style.width = "3.5%";
    requestAnimationFrame(() => {
      cfd.style.width = "100%";
    });
  };

  useEffect(() => {
    const box = raceRef.current;
    if (!box) return;
    if (!("IntersectionObserver" in window)) {
      playBars();
      return;
    }
    let done = false;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !done) {
          done = true;
          playBars();
        }
      },
      { threshold: 0.3 },
    );
    obs.observe(box);
    return () => obs.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  useEffect(() => {
    if (reduced) return;
    autoRef.current = window.setInterval(() => {
      setStep((s) => (s + 1) % STEP_DATA.length);
    }, 3800);
    return () => {
      if (autoRef.current) window.clearInterval(autoRef.current);
    };
  }, [reduced]);

  const pickStep = (i: number) => {
    if (autoRef.current) {
      window.clearInterval(autoRef.current);
      autoRef.current = null;
    }
    setStep(i);
  };

  const d = STEP_DATA[step];

  return (
    <section id="architecture" className="sec-white">
      <div className="wrap">
        <div className="split-top">
          <div className="min-w-0">
            <p className="eyebrow">01 · The Bottleneck &amp; Pipeline</p>
            <h2 className="sec-h2">
              Hours of RANS CFD collapsed into sub-millisecond inference.
            </h2>
            <div style={{ height: 1, background: "var(--border-light)", margin: "20px 0 14px" }} />
            <p style={{ margin: 0, fontSize: 15, color: "var(--text-secondary)", lineHeight: 1.65 }}>
              Instead of queuing an overnight mesh-and-solve cycle for every styling tweak,
              AeroSurrogate runs browser-native TypeScript LightGBM tree-walkers for Cd
              alongside a 71,811-parameter joint MLP for Cl, frontal area, and 75 kWh EV
              range.
            </p>
          </div>

          <div className="min-w-0">
            <div className="race-box" ref={raceRef}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  marginBottom: 18,
                }}
              >
                <span
                  className="mono"
                  style={{
                    fontSize: 11,
                    color: "var(--text-muted)",
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                  }}
                >
                  Single-Design Turnaround
                </span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={playBars}
                  style={{ minHeight: 30, padding: "0 12px", fontSize: 11 }}
                >
                  Replay
                </button>
              </div>

              <div style={{ marginBottom: 16 }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 13,
                    marginBottom: 6,
                  }}
                >
                  <span style={{ fontWeight: 600 }}>Steady-State RANS CFD</span>
                  <span className="mono" style={{ color: "var(--text-muted)" }}>
                    6 h 00 m
                  </span>
                </div>
                <div className="bar-track">
                  <div className="bar-cfd" ref={cfdRef} />
                </div>
              </div>

              <div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 13,
                    marginBottom: 6,
                  }}
                >
                  <span style={{ fontWeight: 600, color: "var(--accent)" }}>
                    AeroSurrogate Hybrid Predictor
                  </span>
                  <span className="mono" style={{ fontWeight: 600, color: "var(--accent)" }}>
                    0.21 ms
                  </span>
                </div>
                <div className="bar-track">
                  <div className="bar-surrogate" ref={surRef} />
                </div>
              </div>
            </div>

            <figure style={{ margin: "16px 0 0" }}>
              <img
                src={heroImg}
                alt="A sports coupe in a wind tunnel test section with smoke ribbons flowing over the bodywork"
                className="block w-full rounded-lg border"
                style={{ borderColor: "var(--border-light)", aspectRatio: "16 / 9", objectFit: "cover" }}
                loading="lazy"
              />
              <figcaption
                className="mono"
                style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 8 }}
              >
                Fig. 01 — Sports Coupe in the test section
              </figcaption>
            </figure>
          </div>
        </div>

        {/* Clickable 3-Stage Architecture Stepper */}
        <div className="stepper-wrap">
          <div className="pipe-bus" aria-hidden="true">
            <div
              className="pipe-pulse"
              style={{ transform: `translateX(${step * 100}%)` }}
            />
          </div>
          <div className="stepper-tabs" role="tablist" aria-label="Surrogate pipeline stages">
            {STEP_DATA.map((s, i) => (
              <button
                key={s.tag}
                type="button"
                className={`step-btn${step === i ? " active" : ""}`}
                role="tab"
                aria-selected={step === i}
                onClick={() => pickStep(i)}
              >
                <span className="step-num">STAGE 0{i + 1}</span>
                <span className="step-title">
                  {i === 0
                    ? "23 Geometry Deltas + 16 Features"
                    : i === 1
                      ? "Per-Body LightGBM + Joint MLP"
                      : "Aero Outputs + In-Browser Optimizer"}
                </span>
              </button>
            ))}
          </div>

          <div className="step-detail" aria-live="polite">
            <div style={{ maxWidth: "72ch" }}>
              <div
                className="mono"
                style={{ fontSize: 11, color: "var(--accent)", marginBottom: 4 }}
              >
                {d.tag}
              </div>
              <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>
                {d.text}
              </p>
            </div>
            <span
              className="mono"
              style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)" }}
            >
              {d.stat}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
