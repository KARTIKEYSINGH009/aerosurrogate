import { useEffect, useState } from "react";
import { heroImg, smokeImg, fleetImg, shadovaneImg, logoImg, gapCfdImg, triplaneVoxelImg } from "@/assets/images";
import { useCountUp, useInView } from "@/lib/hooks";

export const SECTIONS = [
  { id: "top", n: "01", short: "Top" },
  { id: "gap", n: "02", short: "The gap" },
  { id: "tunnel", n: "03", short: "Tunnel" },
  { id: "triplane", n: "04", short: "Triplane" },
  { id: "model", n: "05", short: "Model card" },
  { id: "roadmap", n: "06", short: "Roadmap" },
  { id: "shadovane", n: "07", short: "Shadovane" },
];

/* ------------------------------------------------------------------ mark */

export function Mark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" fill="none">
      <path
        d="M3 20C9 12 16 10 29 14"
        stroke="currentColor"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <path
        d="M4 24C12 24 16 12 28 10"
        stroke="#d9300f"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/* --------------------------------------------------------------- chrome */

export function Masthead() {
  const links = [
    ["gap", "The gap"],
    ["tunnel", "Tunnel"],
    ["model", "Model card"],
    ["roadmap", "Roadmap"],
    ["shadovane", "Shadovane"],
  ];
  return (
    <header className="fixed inset-x-0 top-0 z-50 h-12 border-b border-ink/20 bg-bone/95 backdrop-blur-sm">
      <div className="flex h-full items-center justify-between gap-4 pl-4 pr-4 sm:pl-6 sm:pr-6">
        <a href="#top" className="group flex items-center gap-2.5 focus:outline-none">
          <Mark className="h-[18px] w-[18px] text-ink transition-transform group-hover:translate-x-0.5" />
          <span className="label text-ink">AeroSurrogate</span>
        </a>
        <nav className="hidden items-center gap-6 md:flex">
          {links.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="label text-ash transition-colors hover:text-rosso focus:outline-none focus-visible:text-rosso"
            >
              {label}
            </a>
          ))}
        </nav>
        <a
          href="#roadmap"
          className="label flex items-center gap-2 border border-ink/25 px-2.5 py-1.5 text-ink transition-colors hover:border-rosso hover:text-rosso focus:outline-none focus-visible:border-rosso"
        >
          <span className="inline-block h-1.5 w-1.5 bg-rosso" />
          R² 0.64 → 0.95
        </a>
      </div>
    </header>
  );
}

export function Rail({ active }: { active: string }) {
  return (
    <aside className="fixed bottom-0 left-0 top-12 z-40 hidden w-[92px] flex-col justify-between border-r border-ink/20 bg-bone lg:flex">
      <div className="flex justify-center pt-6">
        <span
          className="label text-ash"
          style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
        >
          Virtual wind tunnel · in-browser
        </span>
      </div>

      <nav className="flex flex-col gap-3 px-4">
        {SECTIONS.map((s) => {
          const on = active === s.id;
          return (
            <a
              key={s.id}
              href={`#${s.id}`}
              title={s.short}
              className="group flex items-center gap-2 focus:outline-none"
            >
              <span
                className={`h-px transition-all ${
                  on ? "w-5 bg-rosso" : "w-2.5 bg-ink/35 group-hover:w-4 group-hover:bg-ink"
                }`}
              />
              <span
                className={`num text-[11px] transition-colors ${
                  on ? "text-rosso" : "text-ash group-hover:text-ink"
                }`}
              >
                {s.n}
              </span>
            </a>
          );
        })}
      </nav>

      <div className="flex flex-col items-center gap-2 pb-5">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping bg-rosso opacity-60" />
          <span className="relative inline-flex h-2 w-2 bg-rosso" />
        </span>
        <span
          className="label text-ash"
          style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
        >
          Live · R² 0.64
        </span>
      </div>
    </aside>
  );
}

/* ----------------------------------------------------------------- hero */

function Num({
  value,
  decimals = 0,
  suffix = "",
  comma = false,
}: {
  value: number;
  decimals?: number;
  suffix?: string;
  comma?: boolean;
}) {
  const { ref, seen } = useInView<HTMLSpanElement>(0.4);
  const v = useCountUp(value, seen, 1100);
  const shown = comma ? Math.round(v).toLocaleString("en-US") : v.toFixed(decimals);
  return (
    <span ref={ref} className="num tabular-nums">
      {shown}
      {suffix}
    </span>
  );
}

export function Hero() {
  return (
    <section
      id="top"
      className="relative flex min-h-[94vh] scroll-mt-12 flex-col overflow-hidden bg-tunnel"
    >
      <img
        src={heroImg}
        alt="A sports coupe in a wind tunnel test section with smoke ribbons flowing over the bodywork"
        className="absolute inset-0 h-full w-full object-cover object-[72%_58%]"
      />
      <div className="absolute inset-0 bg-[linear-gradient(102deg,rgba(12,13,16,0.95)_0%,rgba(12,13,16,0.82)_34%,rgba(12,13,16,0.3)_64%,rgba(12,13,16,0.6)_100%)]" />
      <div className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-tunnel via-tunnel/80 to-transparent" />

      <div className="relative mx-auto flex w-full max-w-[1440px] flex-1 flex-col px-5 pb-0 pt-20 sm:px-8 lg:px-14">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/20 pb-4">
          <span className="label text-white/60">Fig. 01 — Wind tunnel test section, smoke rake</span>
          <span className="label text-rosso-light">AeroSurrogate · DrivAerNet++</span>
        </div>

        <div className="max-w-[54rem] pt-10 sm:pt-14">
          <h1 className="display text-[clamp(2.7rem,8.6vw,7.6rem)] text-bone">
            Drag,
            <br />
            predicted
            <br />
            in <span className="text-rosso-light">0.051 ms</span>
          </h1>
          <p className="mt-7 max-w-xl text-[15px] leading-relaxed text-bone/75 sm:text-[17px]">
            Normally you run CFD to find a car's drag — hours for one design.
            AeroSurrogate is a neural shortcut: give it the shape of a car and it
            returns drag, lift, frontal area and EV highway range in{" "}
            <em className="not-italic text-bone">0.051 ms on a laptop CPU</em>, trained on
            4,051 DrivAerNet++ designs.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a
              href="#tunnel"
              className="label border border-rosso bg-rosso px-5 py-3.5 text-bone transition-colors hover:bg-rosso-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-laser"
            >
              Enter the tunnel ↓
            </a>
            <a
              href="#model"
              className="label border border-white/35 px-5 py-3.5 text-bone/85 transition-colors hover:border-bone hover:text-bone focus:outline-none focus-visible:ring-2 focus-visible:ring-laser"
            >
              Read the model card
            </a>
          </div>
        </div>

        <div className="mt-auto grid grid-cols-2 gap-px border-t border-white/25 bg-white/10 md:grid-cols-4">
          {[
            {
              v: <Num value={4051} comma />,
              l: "DrivAerNet++ designs",
              s: "train 2,937 · val 555 · test 559",
            },
            {
              v: <Num value={0.051} decimals={3} suffix=" ms" />,
              l: "Inference",
              s: "joint MLP · laptop CPU",
            },
            { v: <Num value={0.64} decimals={2} />, l: "Live R²", s: "Cd · deployed" },
            { v: <Num value={4} />, l: "Outputs", s: "Cd · Cl · A · range" },
          ].map((s, i) => (
            <div key={i} className="bg-tunnel/85 px-4 py-5 backdrop-blur-[2px]">
              <p className="num text-[clamp(1.5rem,3vw,2.3rem)] font-medium leading-none text-bone">
                {s.v}
              </p>
              <p className="label mt-2.5 text-bone/85">{s.l}</p>
              <p className="label mt-1 text-white/55">{s.s}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------- the gap */

export function Gap() {
  const { ref, seen } = useInView<HTMLDivElement>(0.12);
  const lo = Math.log10(1e-5);
  const hi = Math.log10(21600);
  const pos = (t: number) => ((Math.log10(t) - lo) / (hi - lo)) * 100;

  const ticks: [number, string][] = [
    [1e-5, "0.01 ms"],
    [1e-3, "1 ms"],
    [1e-1, "100 ms"],
    [10, "10 s"],
    [600, "10 min"],
    [21600, "6 h"],
  ];

  const bodies = [
    ["Fastback", "1,262", "0.244"],
    ["Notchback", "1,403", "0.246"],
    ["Estateback", "1,386", "0.272"],
  ];

  return (
    <section id="gap" className="grain relative scroll-mt-16 bg-bone">
      <div className="mx-auto max-w-[1440px] px-5 py-20 sm:px-8 lg:px-14">
        <div
          ref={ref}
          className={`grid gap-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.5fr)] lg:gap-16 ${
            seen ? "is-in" : ""
          }`}
        >
          <div>
            <p className="label text-rosso">02 — The gap</p>
            <h2 className="display mt-4 text-[clamp(1.9rem,4.4vw,3.9rem)]">
              One solve
              <br />
              takes six
              <br />
              hours.
            </h2>
            <div className="mt-6 h-px w-full origin-left bg-ink/25 rule-draw" />
            <p className="label mt-4 leading-[1.9] text-ash">
              4,051 usable designs · DrivAerNet++
              <br />
              train 2,937 · validation 555 · test 559
              <br />
              MIT · NeurIPS 2024 · CC BY-NC 4.0
            </p>
          </div>

          <div className={`reveal ${seen ? "is-in" : ""}`}>
            <p className="max-w-2xl text-[17px] leading-[1.65] text-ink/85 sm:text-[19px]">
              A single high-fidelity CFD solve is the price of knowing one answer.
              Multiply it by a design space and the arithmetic stops working: you
              cannot iterate on a shape you cannot afford to evaluate.
            </p>
            <p className="mt-5 max-w-2xl text-[15px] leading-[1.7] text-ink/65">
              AeroSurrogate collapses that solve into a forward pass: 71,811
              parameters, 35 inputs — 23 geometry deltas plus 12 engineered
              features — and four outputs, answered in 0.051 ms.
            </p>

            {/* log-scale figure */}
            <figure className="mt-10 border-t border-ink/25 pt-6">
              <figcaption className="label mb-6 flex flex-wrap justify-between gap-2 text-ash">
                <span>Fig. 02 — time to one answer, log scale</span>
                <span className="text-rosso">×424 million</span>
              </figcaption>

              <div className="space-y-5">
                <div>
                  <div className="mb-1.5 flex items-baseline justify-between">
                    <span className="label text-ink">RANS CFD solve</span>
                    <span className="num text-[13px] text-ink/70">6 h 00 m</span>
                  </div>
                  <div className="h-6 w-full bg-ink/10">
                    <div
                      className="h-full bg-ink transition-[width] duration-1000 ease-out"
                      style={{ width: seen ? "100%" : "0%" }}
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-baseline justify-between">
                    <span className="label text-rosso">AeroSurrogate</span>
                    <span className="num text-[13px] font-medium text-rosso">0.051 ms</span>
                  </div>
                  <div className="h-6 w-full bg-ink/10">
                    <div
                      className="h-full bg-rosso transition-[width] duration-1000 delay-200 ease-out"
                      style={{ width: seen ? `${pos(0.000051)}%` : "0%" }}
                    />
                  </div>
                </div>
              </div>

              <div className="relative mt-3 h-8 border-t border-ink/25">
                {ticks.map(([t, l]) => (
                  <span
                    key={l}
                    className="absolute top-0 pt-1.5"
                    style={{
                      left: `${pos(t)}%`,
                      transform:
                        t === 1e-5
                          ? "translateX(0)"
                          : t === 21600
                            ? "translateX(-100%)"
                            : "translateX(-50%)",
                    }}
                  >
                    <span className="block h-1.5 w-px bg-ink/40" />
                    <span className="label mt-1 block whitespace-nowrap text-ash">{l}</span>
                  </span>
                ))}
              </div>
            </figure>
          </div>
        </div>

        {/* CFD figure */}
        <figure className="mt-16 border-t border-ink/25 pt-6">
          <figcaption className="label mb-6 flex flex-wrap justify-between gap-2 text-ash">
            <span>Fig. 02a — CFD in a wind tunnel, hours per design</span>
            <span className="text-rosso">One solve · 6 h</span>
          </figcaption>
          <img
            src={gapCfdImg}
            alt="A dark sports car in a wind tunnel with glowing orange CFD streamlines flowing over the body"
            className="h-auto w-full object-cover"
          />
        </figure>

        {/* dataset */}
        <div className="mt-16 border-t border-ink/25 pt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <p className="label text-rosso">Dataset — DrivAerNet++</p>
            <p className="label text-ash">Mean C_d 0.2541 · range 0.200 – 0.320</p>
          </div>
          <table className="mt-5 w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-ink">
                <th className="label pb-2.5 pr-4 font-medium text-ash">Body type</th>
                <th className="label pb-2.5 pr-4 text-right font-medium text-ash">Designs</th>
                <th className="label pb-2.5 text-right font-medium text-ash">Mean C_d</th>
              </tr>
            </thead>
            <tbody>
              {bodies.map(([name, n, cd]) => (
                <tr
                  key={name}
                  className="border-b border-ink/20 transition-colors hover:bg-ink/5"
                >
                  <td className="py-3 pr-4 text-[15px] font-medium tracking-tight">{name}</td>
                  <td className="num py-3 pr-4 text-right text-[15px]">{n}</td>
                  <td className="num py-3 text-right text-[15px]">{cd}</td>
                </tr>
              ))}
              <tr className="border-b-2 border-ink">
                <td className="label py-3 pr-4 text-ink">All usable</td>
                <td className="num py-3 pr-4 text-right text-[15px] font-medium">4,051</td>
                <td className="num py-3 text-right text-[15px] font-medium">0.2541</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* full-bleed detail plate */}
      <figure className="relative">
        <img
          src={smokeImg}
          alt="White smoke ribbons flowing over a glossy deep red car body, extreme close-up"
          className="h-[42vh] min-h-[260px] w-full object-cover sm:h-[54vh]"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-tunnel/85 via-tunnel/20 to-tunnel/60" />
        <div className="absolute inset-0 bg-gradient-to-t from-tunnel/90 via-transparent to-transparent" />
        <figcaption className="label absolute bottom-4 left-5 right-5 flex flex-wrap justify-between gap-3 text-bone/80 sm:left-8 sm:right-8 lg:left-14 lg:right-14">
          <span>Fig. 02b — wake separation, rear haunch</span>
          <span className="text-laser">What the surrogate has to infer</span>
        </figcaption>
      </figure>
    </section>
  );
}

/* ----------------------------------------------------------- model card */

type Row = { metric: string; value: string; target: string; status: "met" | "miss" | "" };

const RESULTS: Row[] = [
  { metric: "C_d MAE · LightGBM", value: "0.0103", target: "< 0.005", status: "miss" },
  { metric: "C_d R² · LightGBM", value: "0.64", target: "> 0.96", status: "miss" },
  { metric: "C_d MAE · CatBoost", value: "0.0110", target: "< 0.005", status: "miss" },
  { metric: "C_d MAE · Residual MLP", value: "0.0126", target: "< 0.005", status: "miss" },
  { metric: "C_l R² · best baseline", value: "0.38", target: "—", status: "" },
  { metric: "Frontal area R²", value: "0.999", target: "—", status: "" },
  { metric: "Inference · joint MLP", value: "0.051 ms", target: "< 2 ms", status: "met" },
  {
    metric: "Conformal coverage 90%",
    value: "93.15% · ±0.0245",
    target: "90%",
    status: "",
  },
  {
    metric: "Conformal coverage 95%",
    value: "96.76% · ±0.0301",
    target: "95%",
    status: "",
  },
];

export function ModelCard() {
  const { ref, seen } = useInView<HTMLDivElement>(0.18);
  return (
    <section id="model" className="grain relative scroll-mt-16 bg-stock">
      <div className="mx-auto max-w-[1440px] px-5 py-20 sm:px-8 lg:px-14">
        <div className="flex flex-wrap items-end justify-between gap-6 border-b border-ink/25 pb-5">
          <div>
            <p className="label text-rosso">05 — Model card</p>
            <h2 className="display mt-3 text-[clamp(1.8rem,4.4vw,3.9rem)]">
              What is actually
              <br />
              under the hood
            </h2>
          </div>
          <p className="label max-w-xs leading-[1.9] text-ash">
            Official validation split · 555 designs
            <br />
            Measured on laptop CPU
          </p>
        </div>

        <div className="grid gap-10 pt-8 lg:grid-cols-[minmax(0,0.7fr)_minmax(0,1.6fr)] lg:gap-14">
          {/* score */}
          <div ref={ref} className={`reveal ${seen ? "is-in" : ""}`}>
            <p className="label text-ash">Live R² · C_d</p>
            <p className="num mt-2 text-[clamp(4.5rem,11vw,8.5rem)] font-medium leading-[0.82] tracking-tighter text-rosso">
              {seen ? "0.64" : "0.00"}
            </p>
            <div className="mt-6 h-3 w-full bg-ink/10">
              <div
                className="h-full bg-rosso transition-[width] duration-[1200ms] ease-out"
                style={{ width: seen ? "64%" : "0%" }}
              />
            </div>
            <div className="label mt-2 flex justify-between text-ash">
              <span>0.00</span>
              <span className="text-ink">0.95 target</span>
              <span>1.00</span>
            </div>

            <dl className="mt-7 border-t border-ink/25">
              {[
                ["Live deployed", "0.64", "text-rosso"],
                ["Measured per-body", "0.81", "text-ink"],
                ["Next-phase target", "0.95", "text-ash"],
              ].map(([k, v, c]) => (
                <div
                  key={k}
                  className="flex items-baseline justify-between border-b border-ink/20 py-2.5"
                >
                  <dt className="label text-ink/70">{k}</dt>
                  <dd className={`num text-[15px] font-medium ${c}`}>{v}</dd>
                </div>
              ))}
            </dl>
            <p className="label mt-2 leading-[1.7] text-rosso">
              0.81 is measured per body but not deployed
            </p>

            <p className="mt-6 text-[15px] leading-relaxed text-ink/70">
              The miss is the point. Every C<sub>d</sub> error target on this sheet is
              unmet; only latency clears its bar. The shortfall lives in shape
              sensitivity — the model reads the general silhouette and loses the
              details that move C<sub>d</sub> in the last decimal.
            </p>
          </div>

          {/* measured results */}
          <div>
            <table className="w-full border-collapse text-left">
              <caption className="label mb-4 text-left text-ash">
                Measured results — validation split (555), laptop CPU
              </caption>
              <thead>
                <tr className="border-b border-ink">
                  <th className="label pb-2.5 pr-4 font-medium text-ash">Metric</th>
                  <th className="label pb-2.5 pr-4 font-medium text-ash">Measured</th>
                  <th className="label hidden pb-2.5 pr-4 font-medium text-ash sm:table-cell">
                    Target
                  </th>
                  <th className="label pb-2.5 text-right font-medium text-ash">Status</th>
                </tr>
              </thead>
              <tbody>
                {RESULTS.map((r) => (
                  <tr
                    key={r.metric}
                    className="border-b border-ink/20 transition-colors hover:bg-ink/5"
                  >
                    <td className="label py-3.5 pr-4 align-middle text-ink/70">{r.metric}</td>
                    <td className="num py-3.5 pr-4 align-middle text-[15px] font-medium">
                      {r.value}
                    </td>
                    <td className="num hidden py-3.5 pr-4 align-middle text-[13px] text-ink/70 sm:table-cell">
                      {r.target}
                    </td>
                    <td className="label py-3.5 text-right align-middle">
                      {r.status === "miss" && <span className="text-rosso">Not met</span>}
                      {r.status === "met" && (
                        <span className="text-ink">
                          <span className="mr-1.5 inline-block h-1.5 w-1.5 bg-ink align-middle" />
                          Met
                        </span>
                      )}
                      {r.status === "" && <span className="text-ash">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-6 border border-ink/25 p-4">
              <p className="label text-rosso">Architecture</p>
              <p className="mt-2 text-[15px] leading-relaxed tracking-tight">
                Joint MLP · <span className="num">71,811</span> parameters ·{" "}
                <span className="num">35</span> inputs (23 geometry deltas + 12 engineered
                features) · <span className="num">4</span> outputs ·{" "}
                <span className="num">0.051 ms</span> per prediction.
              </p>
            </div>
          </div>
        </div>

        <figure className="mt-14">
          <img
            src={fleetImg}
            alt="Overhead grid of unpainted scale car models on bone paper"
            className="h-[34vh] min-h-[220px] w-full object-cover sm:h-[46vh]"
          />
          <figcaption className="label mt-3 flex flex-wrap justify-between gap-3 border-t border-ink/25 pt-3 text-ash">
            <span>
              Fig. 04 — design space coverage: fastback, notchback, estateback
            </span>
            <span className="text-rosso">4,051 geometries trained on</span>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------- roadmap */

const PHASES = [
  {
    n: "Phase 01",
    title: "Baseline",
    body: "Tabular and point-cloud baselines over 4,051 DrivAerNet++ designs. Live deployed C_d R² is 0.64. A per-body R² of 0.81 was measured but is not deployed.",
    meta: "Live · R² 0.64",
    state: "done",
  },
  {
    n: "Phase 02 · Stage 0",
    title: "Proof of concept",
    body: "3D triplane CNN (TripNet-style) on about 500 designs. Hard kill gate: it must beat the tabular model on the same designs, or the phase stops. Trained on Kaggle, free GPU.",
    meta: "Active · kill gate",
    state: "active",
  },
  {
    n: "Phase 02 · Stage 1–2",
    title: "0.95",
    body: "Stage 1 is the full build once Stage 0 clears the gate; Stage 2 is shipping it. Target: C_d R² ≥ 0.95.",
    meta: "Planned · target R² 0.95",
    state: "next",
  },
];

export function Roadmap() {
  return (
    <section id="roadmap" className="grain relative scroll-mt-16 bg-bone">
      <div className="mx-auto max-w-[1440px] px-5 py-20 sm:px-8 lg:px-14">
        <div className="flex flex-wrap items-end justify-between gap-6 border-b border-ink/25 pb-5">
          <div>
            <p className="label text-rosso">06 — Roadmap</p>
            <h2 className="display mt-3 text-[clamp(1.8rem,4.4vw,3.9rem)]">
              From 0.64 to 0.95
            </h2>
          </div>
          <p className="label max-w-[19rem] leading-[1.9] text-ash">
            <span className="text-ink">0.64</span> live ·{" "}
            <span className="text-ink">0.81</span> measured per body, not deployed ·{" "}
            <span className="text-rosso">0.95</span> target
          </p>
        </div>

        <ol className="mt-10 grid gap-px bg-ink/20 md:grid-cols-3">
          {PHASES.map((p) => {
            const active = p.state === "active";
            return (
              <li
                key={p.n}
                className={`flex min-h-[280px] flex-col p-6 transition-colors ${
                  active ? "bg-rosso text-bone" : "bg-bone hover:bg-stock"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className={`label ${active ? "text-bone/80" : "text-ash"}`}>
                    {p.n}
                  </span>
                  <span
                    className={`label flex items-center gap-1.5 ${
                      active ? "text-bone" : p.state === "done" ? "text-ink/60" : "text-ash"
                    }`}
                  >
                    <span
                      className={`inline-block h-1.5 w-1.5 ${
                        active
                          ? "bg-bone"
                          : p.state === "done"
                            ? "bg-ink"
                            : "border border-ash"
                      }`}
                    />
                    {p.state === "done" ? "Complete" : active ? "Active" : "Planned"}
                  </span>
                </div>
                <h3
                  className={`display mt-8 text-[clamp(1.5rem,2.4vw,2.1rem)] ${
                    active ? "text-bone" : "text-ink"
                  }`}
                >
                  {p.title}
                </h3>
                <p
                  className={`mt-3 text-[14px] leading-relaxed ${
                    active ? "text-bone/85" : "text-ink/65"
                  }`}
                >
                  {p.body}
                </p>
                <span
                  className={`label mt-auto pt-6 ${active ? "text-bone" : "text-rosso"}`}
                >
                  {p.meta}
                </span>
              </li>
            );
          })}
        </ol>

        <figure className="mt-10 border-t border-ink/25 pt-6">
          <figcaption className="label mb-6 flex flex-wrap justify-between gap-2 text-ash">
            <span>Fig. 05 — triplane voxel grids: side, plan, front</span>
            <span className="text-rosso">Three views, one feature volume</span>
          </figcaption>
          <img
            src={triplaneVoxelImg}
            alt="A car shown as three orthogonal voxel grids, side, top and front, in white and red cubes on a dark background"
            className="h-auto w-full object-cover"
          />
        </figure>

        <p className="label mt-6 leading-[1.9] text-ash">
          Optimiser reference — C_d 0.1975 · +62.5 km range. That optimum sits below the
          training C_d range of 0.200 – 0.320, so it is an extrapolation, not a measured
          design.
        </p>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------- shadovane */

export function Shadovane() {
  return (
    <section
      id="shadovane"
      className="relative scroll-mt-16 overflow-hidden bg-tunnel text-bone"
    >
      <img
        src={shadovaneImg}
        alt="A solid red sports car with translucent ghosted car shapes morphing around it"
        className="absolute inset-0 h-full w-full object-cover object-[60%_65%] opacity-70"
      />
      <div className="absolute inset-0 bg-[linear-gradient(95deg,rgba(12,13,16,0.96)_0%,rgba(12,13,16,0.8)_45%,rgba(12,13,16,0.35)_100%)]" />
      <div className="relative mx-auto max-w-[1440px] px-5 py-24 sm:px-8 lg:px-14">
        <div className="max-w-3xl">
          <p className="label text-rosso-light">07 — What it becomes</p>
          <h2 className="display mt-4 text-[clamp(2.6rem,7vw,6rem)]">Shadovane</h2>
          <p className="mt-6 max-w-xl text-[17px] leading-[1.6] text-bone/80 sm:text-[20px]">
            Give it a drag target. It hands back the car.
          </p>
          <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-bone/60">
            AeroSurrogate is the forward model — shape in, coefficients out. Shadovane
            is the inverse designer built on top of it: a conditional VAE that generates
            a car body shape for a target drag, using the frozen AeroSurrogate model as
            its loss, with CFD verification.
          </p>

          <div className="mt-9 grid gap-px bg-white/15 sm:grid-cols-2">
            <div className="bg-tunnel p-5">
              <p className="label text-rosso-light">Limit 01 · KL ≈ 0.0000</p>
              <p className="mt-2.5 text-[14px] leading-relaxed text-bone/70">
                The generator's KL term collapsed — posterior collapse — so the latent
                space is not yet carrying the shape distribution it was meant to learn.
              </p>
            </div>
            <div className="bg-tunnel p-5">
              <p className="label text-rosso-light">Limit 02 · error floor</p>
              <p className="mt-2.5 text-[14px] leading-relaxed text-bone/70">
                The surrogate's own error caps what Shadovane can promise. Nothing here
                has been verified by CFD yet.
              </p>
            </div>
          </div>

          <div className="mt-9 flex flex-wrap items-center gap-3">
            <span className="label border border-white/35 px-4 py-3 text-bone/85">
              Phase 1 built · not CFD-verified
            </span>
            <a
              href="https://aerosurrogate.vercel.app"
              className="label border border-rosso bg-rosso px-4 py-3 text-bone transition-colors hover:bg-rosso-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-laser"
            >
              aerosurrogate.vercel.app ↗
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------- footer */

export function Footer() {
  return (
    <footer className="bg-ink text-bone">
      <div className="mx-auto max-w-[1440px] px-5 py-14 sm:px-8 lg:px-14">
        <div className="flex flex-wrap items-start justify-between gap-8 border-b border-bone/20 pb-8">
          <div className="flex items-center gap-3">
            <img
              src={logoImg}
              alt="AeroSurrogate logo"
              className="h-auto w-[200px]"
            />
            <span className="label">AeroSurrogate</span>
          </div>
          <nav className="flex flex-wrap gap-x-6 gap-y-2">
            {[
              ["gap", "The gap"],
              ["tunnel", "Tunnel"],
              ["triplane", "Triplane"],
              ["model", "Model card"],
              ["roadmap", "Roadmap"],
              ["shadovane", "Shadovane"],
            ].map(([id, text]) => (
              <a
                key={id}
                href={`#${id}`}
                className="label text-bone/55 transition-colors hover:text-rosso-light focus:outline-none focus-visible:text-rosso-light"
              >
                {text}
              </a>
            ))}
          </nav>
          <div className="flex flex-col gap-2">
            <a
              href="https://aerosurrogate.vercel.app"
              className="label text-bone/85 underline decoration-rosso decoration-2 underline-offset-4 transition-colors hover:text-rosso-light"
            >
              aerosurrogate.vercel.app
            </a>
            <a
              href="https://github.com/KARTIKEYSINGH009/aerosurrogate"
              className="label text-bone/85 underline decoration-rosso decoration-2 underline-offset-4 transition-colors hover:text-rosso-light"
            >
              github.com/KARTIKEYSINGH009/aerosurrogate
            </a>
          </div>
        </div>

        <p className="display mt-10 select-none text-[clamp(2.2rem,10vw,8.5rem)] leading-[0.82] text-bone/95">
          AeroSurrogate
        </p>

        <div className="label mt-8 flex flex-wrap justify-between gap-4 text-bone/60">
          <span>
            Built by Kartikey Singh · DrivAerNet++ (MIT, NeurIPS 2024), CC BY-NC 4.0
          </span>
        </div>
      </div>
    </footer>
  );
}

/* ------------------------------------------------------------ scrollspy */

export function useScrollSpy() {
  const [active, setActive] = useState("top");
  useEffect(() => {
    const els = SECTIONS.map((s) => document.getElementById(s.id)).filter(
      Boolean,
    ) as HTMLElement[];
    if (!els.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (vis) setActive(vis.target.id);
      },
      { rootMargin: "-25% 0px -55% 0px", threshold: [0, 0.2, 0.5] },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return active;
}
