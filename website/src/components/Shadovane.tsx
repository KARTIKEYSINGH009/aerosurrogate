export function Shadovane() {
  return (
    <section
      id="shadovane"
      className="grain grain-dark relative scroll-mt-16 overflow-hidden bg-abyss text-paper"
    >
      <div className="relative z-10 mx-auto max-w-[1440px] px-5 py-16 sm:px-8 lg:px-14 lg:py-24">
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 border-b border-paper/25 pb-4">
          <span className="label text-rosso">08 — What it becomes</span>
          <span className="label text-paper/65">Inverse design · Phase 1 built</span>
        </div>

        <div className="max-w-3xl pt-10">
          <h2 className="display text-[clamp(2.6rem,7vw,6rem)]">Shadovane</h2>
          <p className="mt-6 max-w-xl text-[17px] leading-[1.6] text-paper/80 sm:text-[20px]">
            Give it a drag target. It hands back the car.
          </p>
          <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-paper/60">
            AeroSurrogate is the forward model — shape in, coefficients out. Shadovane
            is the inverse designer built on top of it: a conditional VAE that generates
            a car body shape for a target drag, using the frozen AeroSurrogate model as
            its loss, with CFD verification.
          </p>

          <div className="mt-10 grid gap-6 border-t border-paper/15 pt-8 sm:grid-cols-2">
            <div>
              <p className="label text-rosso-light">Limit 01 · KL ≈ 0.0000</p>
              <p className="mt-3 text-[15px] leading-relaxed text-paper/70">
                The generator's KL term collapsed — posterior collapse — so the latent
                space is not yet carrying the shape distribution it was meant to learn.
              </p>
            </div>
            <div>
              <p className="label text-rosso-light">Limit 02 · Error floor</p>
              <p className="mt-3 text-[15px] leading-relaxed text-paper/70">
                The surrogate's own error caps what Shadovane can promise. Nothing here
                has been verified by CFD yet.
              </p>
            </div>
          </div>

          <div className="mt-10 flex flex-wrap gap-3">
            <span className="label border border-paper/35 px-4 py-3 text-paper/75">
              Phase 1 built · not CFD-verified
            </span>
            <a
              href="https://aerosurrogate.vercel.app/"
              target="_blank"
              rel="noreferrer"
              className="label bg-rosso px-4 py-3 text-paper transition-colors hover:bg-paper hover:text-ink"
            >
              aerosurrogate.vercel.app ↗
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
