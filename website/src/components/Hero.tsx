import { heroImg } from "@/assets/images";
import { SECTIONS } from "./Chrome";
import HeroCanvas from "./HeroCanvas";

const HERO_STATS = [
  { v: "0.21", u: "ms", k: "single inference · hybrid, CPU" },
  { v: "4,051", u: "designs", k: "joined params + Cd + Cl + area + split" },
  { v: "95.17", u: "%", k: "conformal coverage at 95% nominal" },
  { v: "122", u: "ms", k: "inverse design · 493 trials · seeded search" },
];

export function Hero() {
  return (
    <section id="overview" className="relative isolate overflow-hidden bg-abyss text-paper">
      {/* photographic ground: the live hero photo, slowly zooming, with an
          animated 2D smoke + speed-streak canvas over it. No 3D model and
          no video in the hero; the only 3D car on the page is in the Console. */}
      <img
        src={heroImg}
        alt="A sports coupe in a wind tunnel test section with smoke ribbons flowing over the bodywork"
        className="hero-kenburns absolute inset-0 h-full w-full object-cover object-[72%_58%]"
        loading="eager"
      />
      <HeroCanvas />
      <div className="absolute inset-0 bg-[linear-gradient(100deg,#0c0d10_14%,rgba(12,13,16,.9)_46%,rgba(12,13,16,.48)_78%,rgba(12,13,16,.78)_100%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_10%_0%,rgba(217,48,15,.16),transparent_55%)]" />
      <div className="grain grain-dark absolute inset-0" />

      <div className="relative z-10 px-5 pb-8 pt-16 sm:px-8 sm:pt-20 lg:px-14 lg:pt-24">
        {/* running head */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-paper/20 pb-4">
          <span className="label text-rosso">01 — Overview</span>
          <span className="label text-paper/65">DrivAerNet++ · MIT · NeurIPS 2024</span>
          <span className="label text-paper/65">Split 555 val / 559 test</span>
          <span className="label ml-auto hidden text-paper/65 sm:inline">
            Run 04 · sheet 1 of 8
          </span>
        </div>

        <div className="grid gap-8 pt-8 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-8">
            <h1 className="display text-[clamp(2.6rem,7.4vw,6.6rem)]">
              <span className="block">Drag,</span>
              <span className="block">predicted in</span>
              <span className="block text-rosso">0.21 ms</span>
            </h1>

            <div className="mt-7 max-w-2xl border-l-2 border-rosso pl-5">
              <p className="text-[17px] leading-[1.65] text-paper/80 sm:text-[19px]">
                AeroSurrogate learns the map from <em className="not-italic text-paper">shape → aerodynamics</em>{" "}
                off high-fidelity CFD, so an engineer iterates in milliseconds instead of
                queuing overnight solves — then asks the inverse question:{" "}
                <span className="text-laser">what shape gives the lowest drag under my constraints?</span>
              </p>
              <p className="mt-3 font-mono text-[12px] leading-relaxed text-paper/65">
                Per-body LightGBM for Cd · PyTorch residual MLP for Cl and area — baselines,
                run in the browser on CPU with split-conformal error bars.
              </p>
            </div>

            <div className="mt-8 flex flex-wrap gap-3">
              <a
                href="#console"
                className="group inline-flex items-center gap-3 bg-rosso px-6 py-3.5 font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-paper transition-colors hover:bg-paper hover:text-ink"
              >
                Open the live console
                <span className="transition-transform group-hover:translate-x-1">→</span>
              </a>
              <a
                href="#validation"
                className="inline-flex items-center gap-3 border border-paper/35 px-6 py-3.5 font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-paper transition-colors hover:border-laser hover:text-laser"
              >
                Measured results
              </a>
            </div>
          </div>

          {/* instrument stamp */}
          <div className="lg:col-span-4 lg:pt-3">
            <div className="border border-paper/25 bg-abyss/55 p-5 backdrop-blur-[2px]">
              <div className="flex items-center justify-between border-b border-paper/20 pb-3">
                <span className="label text-paper/65">Instrument status</span>
                <span className="label flex items-center gap-1.5 text-laser">
                  <span className="blink inline-block h-[6px] w-[6px] bg-laser" />
                  live
                </span>
              </div>
              <dl className="mt-4 space-y-3">
                {[
                  ["Model", "Per-body LightGBM + joint MLP"],
                  ["Runtime", "in-browser · CPU"],
                  ["Latency p50", "0.21 ms"],
                  ["Calibration", "559 designs"],
                  ["Test split", "evaluated 1 Dec 2026"],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-baseline justify-between gap-3">
                    <dt className="label text-paper/62">{k}</dt>
                    <dd className="num text-[13px] text-paper">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 border-t border-paper/20 pt-3 font-mono text-[11px] leading-relaxed text-paper/65">
                Targets for Cd accuracy are not yet met. Section 06 states every number as
                measured — no interpolation.
              </p>
            </div>
          </div>
        </div>

        {/* stat band */}
        <div className="mt-12 grid grid-cols-2 border-t border-paper/20 lg:mt-16 lg:grid-cols-4">
          {HERO_STATS.map((s, i) => (
            <div
              key={s.k}
              className={`px-0 py-5 sm:px-5 ${i > 0 ? "lg:border-l lg:border-paper/20" : ""} ${
                i % 2 === 1 ? "border-l border-paper/20 pl-4 sm:pl-5" : "pr-4 lg:pr-5"
              } ${i < 2 ? "border-b border-paper/20 lg:border-b-0" : ""}`}
            >
              <div className="flex items-baseline gap-1.5">
                <span className="num text-[clamp(1.6rem,3.4vw,2.5rem)] font-medium leading-none text-paper">
                  {s.v}
                </span>
                <span className="font-mono text-[12px] text-rosso">{s.u}</span>
              </div>
              <div className="label mt-2.5 leading-[1.6] text-paper/65">{s.k}</div>
            </div>
          ))}
        </div>

        <a
          href="#bottleneck"
          className="label mt-6 inline-flex items-center gap-2 text-paper/62 transition-colors hover:text-laser"
        >
          ↓ scroll · {SECTIONS[1].n} The bottleneck
        </a>
      </div>
    </section>
  );
}

const LEDGER = [
  ["Wall clock, one design", "6 – 14 h", "0.21 ms"],
  ["Mesh per run", "40 – 120 M cells", "none"],
  ["Hardware", "128-core cluster", "laptop CPU"],
  ["Designs per working week", "3 – 5", "4,762 / s"],
  ["Cost of a second iteration", "another night", "free"],
  ["Uncertainty on the answer", "not reported", "90 / 95 % interval"],
];

export function Bottleneck() {
  return (
    <section id="bottleneck" className="grain relative bg-paper">
      <div className="relative z-10 px-5 py-16 sm:px-8 lg:px-14 lg:py-24">
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 border-b border-ink/20 pb-4">
          <span className="label text-rosso">02 — Bottleneck</span>
          <span className="label text-ash-dk">Why a surrogate, at all</span>
        </div>

        <div className="grid gap-10 pt-10 lg:grid-cols-12 lg:gap-14">
          <div className="lg:col-span-5">
            <h2 className="display text-[clamp(1.95rem,4vw,3.6rem)]">
              The tunnel
              <br />
              is not the
              <br />
              <span className="text-rosso">constraint.</span>
              <br />
              The queue is.
            </h2>
            <p className="mt-6 max-w-md text-[16px] leading-[1.7] text-ink/75">
              A single high-fidelity solve is a night of meshing, a morning of residuals and an
              afternoon of post-processing. A design review wants forty shapes, not four. So the
              real bottleneck was never the solver — it was waiting for it.
            </p>
            <p className="serif-voice mt-6 max-w-md text-[clamp(1.15rem,1.8vw,1.5rem)] text-ink/80">
              “The surrogate doesn't replace the wind tunnel. It replaces the four hours of
              guessing which shape deserves a ticket into it.”
            </p>
          </div>

          <div className="lg:col-span-7">
            <table className="w-full border-collapse text-left">
              <caption className="label mb-3 text-left text-ash-dk">
                Table 2.1 — cost of one design iteration
              </caption>
              <thead>
                <tr className="border-y border-ink">
                  <th className="label py-2.5 pr-3 font-medium text-ink">Quantity</th>
                  <th className="label py-2.5 pr-3 text-right font-medium text-ash-dk">
                    CFD solve
                  </th>
                  <th className="label py-2.5 text-right font-medium text-rosso">
                    AeroSurrogate
                  </th>
                </tr>
              </thead>
              <tbody>
                {LEDGER.map(([k, a, b], i) => (
                  <tr key={k} className="border-b border-ink/15 transition-colors hover:bg-ink/[0.04]">
                    <td className="py-3.5 pr-3 text-[15px] leading-snug">
                      <span className="num mr-3 text-[11px] text-ash">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      {k}
                    </td>
                    <td className="num py-3.5 pr-3 text-right text-[14px] text-ink/70">{a}</td>
                    <td className="num py-3.5 text-right text-[14px] font-medium text-rosso">{b}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* logarithmic gap bar */}
            <div className="mt-8 border border-ink/20 p-5">
              <div className="label mb-4 text-ash-dk">Fig. 2.2 — gap, logarithmic</div>
              <div className="space-y-3">
                <div>
                  <div className="mb-1.5 flex justify-between font-mono text-[11px]">
                    <span className="text-ink/70">CFD · 6 h</span>
                    <span className="num text-ink">21,600,000 ms</span>
                  </div>
                  <div className="h-3 w-full bg-ink/10">
                    <div className="h-full w-full bg-ink/70" />
                  </div>
                </div>
                <div>
                  <div className="mb-1.5 flex justify-between font-mono text-[11px]">
                    <span className="text-rosso">AeroSurrogate</span>
                    <span className="num text-rosso">0.21 ms</span>
                  </div>
                  <div className="h-3 w-full bg-ink/10">
                    <div className="h-full bg-rosso" style={{ width: "0.06%" }} />
                  </div>
                </div>
              </div>
              <p className="label mt-4 leading-relaxed text-ash">
                Ratio ≈ 1.0 × 10⁸ — the surrogate answers roughly a hundred million times
                faster than the queue it was trained on.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
