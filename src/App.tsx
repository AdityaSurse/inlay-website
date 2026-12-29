import { useEffect, useRef, useState } from "react";
import Lenis from "lenis";
import { Footer, Intro, Nav, Wipe } from "@/components/site/chrome";
import Home from "@/pages/home";
import Work from "@/pages/work";
import About from "@/pages/about";
import Contact from "@/pages/contact";

const routes = { home: Home, work: Work, about: About, contact: Contact };
type Route = keyof typeof routes;
const read = (): Route => { const h = location.hash.slice(1); return h in routes ? (h as Route) : "home"; };

export default function App() {
  const [route, setRoute] = useState<Route>(read);
  const [covering, setCovering] = useState(false);
  const [moved, setMoved] = useState(false);
  const lenis = useRef<Lenis | null>(null);

  useEffect(() => {
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!calm) lenis.current = new Lenis({ autoRaf: true, lerp: 0.11 });
    const top = () => { lenis.current?.scrollTo(0, { immediate: true, force: true }); window.scrollTo(0, 0); };
    let timer = 0;
    const go = () => {
      if (calm) { setRoute(read()); top(); return; }
      setMoved(true); setCovering(true);
      clearTimeout(timer);
      timer = window.setTimeout(() => { setRoute(read()); top(); setCovering(false); }, 620);
    };
    const menu = (e: Event) => ((e as CustomEvent<boolean>).detail ? lenis.current?.stop() : lenis.current?.start());
    addEventListener("hashchange", go);
    addEventListener("inlay:menu", menu);
    return () => { clearTimeout(timer); removeEventListener("hashchange", go); removeEventListener("inlay:menu", menu); lenis.current?.destroy(); lenis.current = null; };
  }, []);

  const Page = routes[route];
  return (
    <>
      <Intro />
      {moved && <Wipe covering={covering} />}
      <Nav />
      <main key={route}><Page /></main>
      <Footer />
    </>
  );
}
