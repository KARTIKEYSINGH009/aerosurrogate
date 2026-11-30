import Tunnel from "@/components/Tunnel";
import {
  Footer,
  Gap,
  Hero,
  Masthead,
  ModelCard,
  Rail,
  Roadmap,
  Shadovane,
  useScrollSpy,
} from "@/components/Sections";

export default function App() {
  const active = useScrollSpy();

  return (
    <div className="min-h-screen bg-bone">
      <Masthead />
      <Rail active={active} />
      <main className="pt-12 lg:pl-[92px]">
        <Hero />
        <Gap />
        <Tunnel />
        <ModelCard />
        <Roadmap />
        <Shadovane />
        <Footer />
      </main>
    </div>
  );
}
