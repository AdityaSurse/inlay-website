import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import ImmersiveFullscreenNav from "@/components/ui/immersive-full-screen-nav";
import { WordmarkRevealFooter } from "@/components/ui/wordmark-reveal-footer";
import mark from "@/assets/mark-black.svg";
import { pages, site } from "@/site.config";
import { BODY, Mark, PIECE } from "./mark";

export const Nav = () => (
  <ImmersiveFullscreenNav
    navConfig={{
      brand: <Mark className="h-9 w-9" />, brandLabel: "Inlay, home", brandHref: "#home",
      overlayBg: "#ffffff", openDuration: 0.9, closeDuration: 0.8, clipOrigin: "top",
    }}
    navContent={{ links: pages, agencyName: "", tagline: "AI that fits right in.", location: `${site.city}, India`, images: [mark], socials: [] }}
  />
);

export const Footer = () => (
  <WordmarkRevealFooter
    className="on-black overflow-clip"
    wordmark="inlay"
    reflection={false}
    brand={{ name: site.name, mark: <Mark />, blurb: `AI tools and automations that fit into how your business already works. Built in ${site.city}.` }}
    columns={[
      { title: "Pages", links: pages },
      { title: "Contact", links: [{ label: "Start a project", href: "#contact" }, { label: site.email, href: `mailto:${site.email}` }] },
    ]}
    status={{ label: site.status }}
    offices={[{ city: site.city, timeZone: "Asia/Kolkata" }]}
  />
);

/** First load: the piece slides in, clicks into the logo, and the curtain leaves along the logo's own curve. */
export function Intro() {
  const reduce = useReducedMotion();
  const [stage, setStage] = useState<"build" | "leave" | "gone">("build");
  useEffect(() => {
    const a = setTimeout(() => setStage("leave"), 1250), b = setTimeout(() => setStage("gone"), 2100);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);
  if (reduce || stage === "gone") return null;
  return (
    <motion.div aria-hidden className="fixed inset-0 z-[100] flex items-center justify-center bg-white text-black"
      initial={{ clipPath: "circle(150% at 100% 0%)" }} animate={{ clipPath: stage === "leave" ? "circle(0% at 100% 0%)" : "circle(150% at 100% 0%)" }}
      transition={{ duration: 0.8, ease: [0.76, 0, 0.24, 1] }}>
      <svg viewBox="0 0 400 400" className="w-[min(38vw,38vh)] overflow-visible" fill="currentColor">
        <motion.path d={BODY} initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: "easeOut" }} />
        <motion.path d={PIECE} initial={{ x: 260, y: -260, opacity: 0 }} animate={{ x: 0, y: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 210, damping: 19, delay: 0.42 }} />
      </svg>
    </motion.div>
  );
}

/** Page change: the piece grows from the corner, covers the screen, then leaves the other way. */
export const Wipe = ({ covering }: { covering: boolean }) => (
  <motion.div aria-hidden className="pointer-events-none fixed inset-0 z-[90] flex items-center justify-center bg-white text-black" initial={false}
    animate={covering ? { clipPath: ["circle(0% at 100% 0%)", "circle(150% at 100% 0%)"] } : { clipPath: ["circle(150% at 0% 100%)", "circle(0% at 0% 100%)"] }}
    transition={{ duration: 0.55, ease: [0.76, 0, 0.24, 1] }}>
    <Mark className="w-24" />
  </motion.div>
);
