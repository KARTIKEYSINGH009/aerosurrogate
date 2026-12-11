import { useEffect, useMemo, useState } from "react";
import { Footer, TopBar } from "./components/Chrome";
import { Hero, Ticker } from "./components/Hero";
import { Architecture } from "./components/Architecture";
import { Console } from "./components/Console";
import { Benchmarks } from "./components/Benchmarks";
import { Roadmap } from "./components/Roadmap";
import {
  DEFAULT_DESIGN_PARAMS,
  predictAero,
  type DesignParams,
} from "./neon/data/constants";
import type { WheelType } from "./lib/pooledEnsemble";

export default function App() {
  // Geometry state lives here so the wind tunnel, the triplane figure and
  // the SAE J2263 bridge all read the same live prediction.
  const [params, setParams] = useState<DesignParams>(DEFAULT_DESIGN_PARAMS);
  // Wheel type is a model input now (the pooled ensemble takes it); the
  // sample design F_S_WWC_WM_520 runs WWC wheels.
  const [wheel, setWheel] = useState<WheelType>('WWC');
  const pred = useMemo(() => predictAero(params, wheel), [params, wheel]);

  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>("main > section"));
    const revealAll = () => nodes.forEach((n) => n.classList.add("is-in"));

    if (!("IntersectionObserver" in window)) {
      revealAll();
      return;
    }

    nodes.forEach((n) => n.classList.add("reveal"));
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("is-in");
            io.unobserve(e.target);
          }
        });
      },
      { threshold: 0, rootMargin: "0px 0px -4% 0px" },
    );
    nodes.forEach((n) => io.observe(n));

    // safety net: never leave content hidden
    const t = window.setTimeout(revealAll, 2500);
    return () => {
      io.disconnect();
      window.clearTimeout(t);
    };
  }, []);

  return (
    <>
      <a
        href="#wind-tunnel"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:bg-accent focus:px-4 focus:py-2 focus:font-mono focus:text-[11px] focus:uppercase focus:tracking-widest focus:text-white"
      >
        Skip to the wind tunnel
      </a>
      <TopBar />
      <main>
        <Hero />
        <Ticker />
        <Architecture />
        <Console params={params} onParamsChange={setParams} wheel={wheel} onWheelChange={setWheel} />
        <Benchmarks liveCd={pred.cd} liveFrontalArea={pred.frontalArea} />
        <Roadmap params={params} />
        <Footer />
      </main>
    </>
  );
}
