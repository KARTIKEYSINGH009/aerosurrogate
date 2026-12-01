import { useEffect, useState } from "react";

export const SECTIONS = [
  { id: "architecture", n: "01", label: "Architecture" },
  { id: "wind-tunnel", n: "02", label: "Wind Tunnel" },
  { id: "benchmarks", n: "03", label: "Benchmarks" },
  { id: "roadmap", n: "04", label: "Roadmap" },
];

export function Mark({ className = "" }: { className?: string }) {
  // The AeroSurrogate swoosh mark: two curved strokes, the light stroke in
  // currentColor (ink on the light header) and the cobalt stroke kept.
  // Reads at 18 px.
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path
        d="M2 15C8 15 11 9 17.5 9C23 9 25 14 30 14"
        fill="none"
        stroke="#1D4ED8"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M2 21C8.5 21 11.5 16 17.5 16C23 16 25 20 30 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M2 26.5H30"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function useScrollState() {
  const [progress, setProgress] = useState(0);
  const [active, setActive] = useState("");

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);

      const probe = window.scrollY + window.innerHeight * 0.35;
      let current = "";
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
  const { progress, active } = useScrollState();
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <header className="navbar">
      <div
        className="scroll-progress"
        aria-hidden="true"
        style={{ transform: `scaleX(${progress.toFixed(4)})` }}
      />
      <div className="wrap nav-inner">
        <a href="#top" className="brand" aria-label="AeroSurrogate home">
          <span className="brand-mark" aria-hidden="true">
            <Mark className="h-[18px] w-[18px]" />
          </span>
          <span>AeroSurrogate</span>
        </a>

        <nav aria-label="Primary">
          <ul className="nav-links">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a
                  href={`#${s.id}`}
                  className={`nav-link${active === s.id ? " active" : ""}`}
                >
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <a href="#benchmarks" className="nav-status">
          <span className="pulse-dot" aria-hidden="true" />
          <span>Test R² 0.79 · MAE 0.0077</span>
        </a>

        <button
          type="button"
          className="mobile-btn"
          aria-expanded={drawerOpen}
          aria-label="Toggle navigation menu"
          onClick={() => setDrawerOpen((o) => !o)}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          >
            <line x1="4" y1="7" x2="20" y2="7" />
            <line x1="4" y1="12" x2="20" y2="12" />
            <line x1="4" y1="17" x2="20" y2="17" />
          </svg>
        </button>
      </div>

      <div className={`mobile-drawer${drawerOpen ? " open" : ""}`}>
        {SECTIONS.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            className="nav-link"
            onClick={() => setDrawerOpen(false)}
          >
            {s.label}
          </a>
        ))}
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="wrap footer-inner">
        <div>
          <div
            style={{
              fontFamily: "var(--font-display)",
              fontWeight: 400,
              fontSize: 14,
            }}
          >
            Built by Kartikey Singh · AI/ML Developer
          </div>
          <div
            className="mono"
            style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}
          >
            Dataset: DrivAerNet++ (MIT, NeurIPS 2024, CC BY-NC 4.0)
          </div>
        </div>

        <div className="footer-links">
          <a
            href="https://aerosurrogate.vercel.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="footer-btn"
          >
            aerosurrogate.vercel.app
          </a>
          <a
            href="https://github.com/KARTIKEYSINGH009/aerosurrogate"
            target="_blank"
            rel="noopener noreferrer"
            className="footer-btn"
          >
            github.com/KARTIKEYSINGH009/aerosurrogate
          </a>
        </div>
      </div>
    </footer>
  );
}
