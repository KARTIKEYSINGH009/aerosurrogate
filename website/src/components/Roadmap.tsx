import Triplane from "@/components/Triplane";
import type { DesignParams } from "@/neon/data/constants";

export function Roadmap({ params }: { params: DesignParams }) {
  return (
    <section id="roadmap" className="sec-page">
      <div className="wrap">
        <div>
          <p className="eyebrow">04 · Roadmap &amp; Next Phase</p>
          <h2 className="sec-h2">From Pooled Ensemble (0.92) to 3D Triplanes (0.95+)</h2>
        </div>

        <div className="cards-3">
          <article className="road-card reticle-card min-w-0">
            <span className="mono" style={{ fontSize: 11, color: "var(--accent)" }}>
              PHASE 01 · SHIPPED
            </span>
            <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 15, fontWeight: 400, letterSpacing: "0.01em" }}>
              Pooled Tabular Ensemble
            </h3>
            <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>
              Pooled 3-model ensemble (Spline/Poly2 Ridge + RBF SVR + LightGBM) in browser
              TypeScript + 71,811-param ONNX joint MLP. Test R² 0.9168. Seeded optimizer
              reaches Cd 0.2020 (+40.2 km) in 219 ms inside [0.200, 0.320].
            </p>
          </article>

          <article className="road-card current reticle-card min-w-0">
            <span className="mono" style={{ fontSize: 11, color: "var(--accent)" }}>
              PHASE 02 · STAGE 0 KILL GATE
            </span>
            <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 15, fontWeight: 400, letterSpacing: "0.01em" }}>
              TripNet-Style 3D Triplane CNN
            </h3>
            <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>
              The pooled tabular ensemble reaches R² 0.92; the remaining gap to 0.95 needs
              the 3D shape itself. Stage 0 tests 128×128 orthogonal mesh projections + 2D
              CNN on ~500 designs against a hard kill gate toward TripNet&apos;s 0.957 benchmark.
            </p>
          </article>

          <article className="road-card reticle-card min-w-0">
            <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
              PHASE 02 · STAGE 1–2
            </span>
            <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 15, fontWeight: 400, letterSpacing: "0.01em" }}>
              Full 4,051-Design 3D Ship
            </h3>
            <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>
              If Stage 0 beats tabular on the exact same subset, scale across all 4,051
              parametric meshes (~55 min generation) and ship via ONNX Runtime Web.
            </p>
          </article>
        </div>

        {/* ---- triplane phase detail (Phase 02 area) ---- */}
        <div
          id="triplane"
          className="mt-8 rounded-lg border bg-surface p-6 sm:p-8"
          style={{ borderColor: "var(--border-light)" }}
        >
          <div className="grid gap-8 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] lg:gap-14">
            <div className="min-w-0">
              <p className="eyebrow">Phase 02 · Triplane</p>
              <h3
                style={{
                  fontFamily: "var(--font-display)",
                  fontWeight: 400,
                  letterSpacing: "0.01em",
                  lineHeight: 1.25,
                  fontSize: "clamp(1.3rem,2.4vw,1.8rem)",
                  margin: 0,
                }}
              >
                Three views,
                <br />
                one feature volume
              </h3>
              <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
                The plan to close the remaining accuracy gap: the pooled tabular ensemble
                reaches R² 0.92, and only a model that reads the 3D shape itself can reach
                0.95.
              </p>
              <p className="mt-4 text-[15px] leading-relaxed text-ink-2">
                Phase 02, planned, rebuilds the encoder around an orthographic triplane: the
                geometry is projected into side, plan and front planes, the feature grids are
                fused, then regressed to Cd. Stage 0 is a proof of concept on ~500 designs
                with a hard kill gate — it must beat the tabular model on the same subset, or
                we stop. Training runs on a free Kaggle GPU. Target: Cd R² ≥ 0.95 on the val
                split.
              </p>
              <div className="mt-6 border-t pt-4" style={{ borderColor: "var(--border-light)" }}>
                <div className="flex items-baseline justify-between">
                  <span className="label text-ink-3">Cd R² · live model</span>
                  <span className="num text-[13px] font-medium">0.95 target</span>
                </div>
                <div className="mt-3 h-2 w-full" style={{ background: "var(--bg-subtle)" }}>
                  <div
                    className="h-full bg-accent transition-[width] duration-700 ease-out"
                    style={{ width: `${Math.round((0.92 / 0.95) * 100)}%` }}
                  />
                </div>
                <div className="label mt-2 flex justify-between text-ink-3">
                  <span>0.92 live</span>
                  <span>1.00</span>
                </div>
                <p className="label mt-3 leading-[1.7] text-ink-3">
                  Pooled ensemble — Cd MAE 0.0052, R² 0.92 on the test split.
                </p>
              </div>

              <div className="mt-6 border-t pt-4" style={{ borderColor: "var(--border-light)" }}>
                <div className="label text-ink-3">Planned stages — not built yet</div>
                <ol className="mt-4 space-y-4">
                  <li className="flex gap-3">
                    <span className="num shrink-0 text-[13px] font-medium leading-[1.5] text-accent">0</span>
                    <div>
                      <div className="label text-ink">Stage 0 — proof of concept</div>
                      <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">
                        ~500 designs on a free Kaggle GPU. Hard kill gate: it must beat the
                        tabular model on the same subset, or we stop.
                      </p>
                    </div>
                  </li>
                  <li className="flex gap-3">
                    <span className="num shrink-0 text-[13px] font-medium leading-[1.5] text-accent">1</span>
                    <div>
                      <div className="label text-ink">Stage 1 — full build</div>
                      <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">
                        All 4,051 triplanes, resolution sweep 128 vs 256, full val evaluation,
                        test split touched once.
                      </p>
                    </div>
                  </li>
                  <li className="flex gap-3">
                    <span className="num shrink-0 text-[13px] font-medium leading-[1.5] text-accent">2</span>
                    <div>
                      <div className="label text-ink">Stage 2 — ship</div>
                      <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">
                        ONNX export, latency check, then the website integration.
                      </p>
                    </div>
                  </li>
                </ol>
              </div>
            </div>

            <div className="flex min-w-0 flex-col justify-center">
              <Triplane params={params} />
              <p
                className="mt-4 border-t pt-3 font-mono text-[12px] leading-relaxed text-ink-3"
                style={{ borderColor: "var(--border-light)" }}
              >
                <span className="text-accent">Fig. 02 — schematic</span> — triplane
                sketch re-projected from the live geometry above, not a real triplane
                extraction. The encoder reads 128×128 depth maps per plane. Cobalt outlines mark
                the surface shell the encoder reads; the interior is the occupancy mass it has
                to infer. Voxel resolution 56 × 25 × 14.
              </p>
            </div>
          </div>
        </div>

        {/* Shadovane Honest Limits Card */}
        <div className="shadovane-box">
          <div className="min-w-0">
            <p className="eyebrow">Sequenced Next Project</p>
            <h3
              style={{
                margin: "0 0 10px",
                fontFamily: "var(--font-display)",
                fontSize: 19,
                fontWeight: 400,
                letterSpacing: "0.01em",
              }}
            >
              Shadovane — Inverse Car Designer
            </h3>
            <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)", lineHeight: 1.65 }}>
              A conditional VAE built on top of AeroSurrogate: give it a target drag
              coefficient and it proposes the 23 geometric deltas using the frozen surrogate
              as its loss. Sequenced after AeroSurrogate&apos;s 3D upgrade because it
              inherits the surrogate&apos;s ceiling.
            </p>
          </div>
          <div className="limit-stack">
            <div className="limit-item reticle-card">
              <div className="mono" style={{ fontSize: 11, color: "var(--miss-text)", fontWeight: 600 }}>
                LIMIT 01 · KL ≈ 0.0000
              </div>
              <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
                Posterior collapse across 200 training epochs means the latent space does not
                yet carry the full shape distribution.
              </p>
            </div>
            <div className="limit-item reticle-card">
              <div className="mono" style={{ fontSize: 11, color: "var(--miss-text)", fontWeight: 600 }}>
                LIMIT 02 · SURROGATE NOISE FLOOR
              </div>
              <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
                Target Cd 0.22 yields predicted 0.2330 (+0.0130); target 0.25 yields 0.2561
                (+0.0061). Not CFD-verified yet.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
