import { useEffect, useState } from "react";
import { logoImg } from "@/assets/images";

export const SECTIONS = [
  { id: "overview", n: "01", label: "Overview" },
  { id: "bottleneck", n: "02", label: "Bottleneck" },
  { id: "console", n: "03", label: "Console" },
  { id: "method", n: "04", label: "Method" },
  { id: "range", n: "05", label: "Range" },
  { id: "validation", n: "06", label: "Validation" },
  { id: "dataset", n: "07", label: "Dataset" },
  { id: "shadovane", n: "08", label: "Shadovane" },
  { id: "colophon", n: "09", label: "Colophon" },
];

export function Mark({ className = "" }: { className?: string }) {
  // The AeroSurrogate swoosh mark: two curved strokes, the light stroke in
  // currentColor (ink on the light header, paper on dark) and the red stroke
  // kept. Reads at 18 px.
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path
        d="M3 20C9 12 16 10 29 14"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <path
        d="M4 24C12 24 16 12 28 10"
        fill="none"
        stroke="#D9300F"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function useScrollState() {
  const [progress, setProgress] = useState(0);
  const [active, setActive] = useState("overview");

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);

      const probe = window.scrollY + window.innerHeight * 0.35;
      let current = SECTIONS[0].id;
      for (const s of SECTIONS) {
        const el = document.getElementById(s.id);
        if (el && el.offsetTop <= probe) current = s.id;
      }
      setActive(current);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return { progress, active };
}

export function TopBar() {
  const { progress } = useScrollState();
  return (
    <header className="fixed inset-x-0 top-0 z-50 h-12 border-b border-ink/15 bg-paper/92 backdrop-blur-[3px]">
      <div className="flex h-full items-center gap-4 pr-4 sm:pr-6">
        <a
          href="#overview"
          className="flex h-full shrink-0 items-center gap-2.5 border-r border-ink/15 px-4 text-ink sm:px-5"
        >
          <Mark className="h-[18px] w-[29px]" />
          <span className="display text-[13px] leading-none">AeroSurrogate</span>
        </a>

        <span className="label hidden text-ash-dk md:inline">
          Test report 04 · DrivAerNet++
        </span>

        <nav className="ml-auto hidden items-center gap-5 lg:flex">
          {SECTIONS.slice(1, 8).map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className="label text-ash-dk transition-colors hover:text-rosso"
            >
              <span className="text-rosso/70">{s.n}</span> {s.label}
            </a>
          ))}
        </nav>

        <a
          href="https://github.com/KARTIKEYSINGH009/aerosurrogate"
          target="_blank"
          rel="noreferrer"
          className="label ml-auto flex items-center gap-2 border border-ink/25 px-3 py-1.5 text-ink transition-colors hover:border-rosso hover:bg-rosso hover:text-paper lg:ml-6"
        >
          Repository <span aria-hidden="true">↗</span>
        </a>
      </div>
      <div
        className="absolute bottom-[-1px] left-0 h-[2px] bg-rosso transition-[width] duration-150"
        style={{ width: `${progress * 100}%` }}
      />
    </header>
  );
}

export function Rail() {
  const { progress, active } = useScrollState();
  const activeIdx = Math.max(0, SECTIONS.findIndex((s) => s.id === active));

  return (
    <aside className="fixed bottom-0 left-0 top-12 z-40 hidden w-[76px] flex-col border-r border-ink/15 bg-paper lg:flex">
      <div className="flex flex-col items-stretch border-b border-ink/15 py-3">
        <span className="label text-center text-ash">idx</span>
        <span className="num mt-1 text-center text-[15px] font-medium leading-none text-ink">
          {SECTIONS[activeIdx].n}
        </span>
      </div>

      <nav className="flex flex-1 flex-col justify-center gap-1 py-4">
        {SECTIONS.map((s, i) => {
          const on = i === activeIdx;
          return (
            <a
              key={s.id}
              href={`#${s.id}`}
              title={s.label}
              className="group flex items-center gap-2 py-1.5 pl-3 pr-2"
            >
              <span
                className={`h-[7px] w-[7px] shrink-0 transition-colors ${
                  on ? "bg-rosso" : "bg-ink/25 group-hover:bg-ink/60"
                }`}
              />
              <span
                className={`num text-[11px] tracking-wider transition-colors ${
                  on ? "text-ink" : "text-ash group-hover:text-ink"
                }`}
              >
                {s.n}
              </span>
            </a>
          );
        })}
      </nav>

      <div className="border-t border-ink/15 px-2 py-3 text-center">
        <div className="label mb-1.5 text-ash">run</div>
        <div className="num text-[11px] leading-tight text-ink">
          {(progress * 100).toFixed(0).padStart(3, "0")}%
        </div>
        <div className="mt-2.5 flex h-10 items-end justify-center gap-[3px]">
          {[0.3, 0.55, 0.4, 0.8, 0.6, 0.95, 0.45].map((h, i) => (
            <span
              key={i}
              className="w-[3px] bg-ink/35"
              style={{ height: `${Math.max(8, h * 100 * (0.35 + progress * 0.65))}%` }}
            />
          ))}
        </div>
        <div className="label mt-2 text-ash">Re 4.1M</div>
      </div>
    </aside>
  );
}

export function Colophon() {
  return (
    <footer id="colophon" className="grain grain-dark relative bg-abyss text-paper">
      <div className="relative z-10 px-5 py-14 sm:px-8 lg:px-14">
        <div className="grid gap-10 border-b border-paper/15 pb-12 lg:grid-cols-12 lg:gap-14">
          <div className="lg:col-span-5">
            <img
              src={logoImg}
              alt="AeroSurrogate logo"
              className="w-[200px]"
              loading="lazy"
            />
            <p className="display mt-5 text-[clamp(1.6rem,3vw,2.3rem)]">
              Aero<span className="text-rosso">Surrogate</span>
            </p>
            <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-paper/75">
              A physics-informed surrogate for vehicle aerodynamics, built as a two-week
              research spike: 22&nbsp;Nov&nbsp;–&nbsp;5&nbsp;Dec&nbsp;2026.
            </p>
          </div>

          <div className="lg:col-span-3">
            <div className="label mb-4 text-paper/62">08.1 · Artifacts</div>
            <ul className="space-y-2.5 text-[15px]">
              {[
                ["Repository", "https://github.com/KARTIKEYSINGH009/aerosurrogate"],
                ["Live site", "https://aerosurrogate.vercel.app/"],
                ["DrivAerNet++ (MIT)", "https://github.com/MIT-ShapeLab/DrivAerNetPlusPlus"],
                ["Tracker · day-by-day", "https://github.com/KARTIKEYSINGH009/aerosurrogate"],
              ].map(([t, href]) => (
                <li key={t}>
                  <a
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    className="group inline-flex items-baseline gap-1.5 text-paper/75 transition-colors hover:text-laser"
                  >
                    <span className="border-b border-paper/25 group-hover:border-laser">{t}</span>
                    <span className="text-[11px]">↗</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-4">
            <div className="label mb-4 text-paper/62">08.2 · Terms</div>
            <dl className="space-y-2.5 text-[13px] leading-relaxed">
              <div className="flex gap-3 border-b border-paper/10 pb-2.5">
                <dt className="label w-24 shrink-0 pt-1 text-paper/62">Code</dt>
                <dd className="num text-paper/75">MIT</dd>
              </div>
              <div className="flex gap-3 border-b border-paper/10 pb-2.5">
                <dt className="label w-24 shrink-0 pt-1 text-paper/62">Dataset</dt>
                <dd className="num text-paper/75">CC BY-NC 4.0</dd>
              </div>
              <div className="flex gap-3 border-b border-paper/10 pb-2.5">
                <dt className="label w-24 shrink-0 pt-1 text-paper/62">Data use</dt>
                <dd className="text-paper/75">Non-commercial research &amp; education only</dd>
              </div>
              <div className="flex gap-3">
                <dt className="label w-24 shrink-0 pt-1 text-paper/62">Measured</dt>
                <dd className="num text-paper/75">22 Nov 2026 · laptop CPU</dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="flex flex-col gap-3 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="label text-paper/58">
            AeroSurrogate · test report 04 · rev. 5 Dec 2026
          </p>
          <p className="label text-paper/58">
            Figures from <span className="num">benchmarks/baselines_day3-4.md</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
