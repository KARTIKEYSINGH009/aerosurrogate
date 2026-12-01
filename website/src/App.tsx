import { useEffect } from "react";
import { Colophon, Rail, TopBar } from "./components/Chrome";
import { Bottleneck, Hero } from "./components/Hero";
import { Console } from "./components/Console";
import { Method, Range } from "./components/Method";
import { Dataset, Validation } from "./components/Validation";
import { Shadovane } from "./components/Shadovane";
import { WakePlate } from "./components/WakePlate";

export default function App() {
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
        href="#console"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:bg-rosso focus:px-4 focus:py-2 focus:font-mono focus:text-[11px] focus:uppercase focus:tracking-widest focus:text-paper"
      >
        Skip to the console
      </a>
      <TopBar />
      <Rail />
      <main className="pt-12 lg:pl-[76px]">
        <Hero />
        <Bottleneck />
        <WakePlate />
        <Console />
        <Method />
        <Range />
        <Validation />
        <Dataset />
        <Shadovane />
        <Colophon />
      </main>
    </>
  );
}
