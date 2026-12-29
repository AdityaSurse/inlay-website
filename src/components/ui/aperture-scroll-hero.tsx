"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import {
  cubicBezier,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from "motion/react";

const cn = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(" ");
// Scroll progress (0 to 1 over the whole hero) at which the window is fully open, and when the pitch fades in.
const OPEN_BY = 0.6;
const REVEAL = [0, 0.38, 0.6, 1];
const OPEN_EASE = cubicBezier(0.76, 0, 0.24, 1);

interface Inset {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

// A clip-path that starts as the slot in the headline and opens to the whole stage as `openness` goes 0 → 1.
function useAperture(
  stageRef: RefObject<HTMLElement | null>,
  slotRef: RefObject<HTMLElement | null>,
  openness: MotionValue<number>,
): MotionValue<string> {
  const slot = useMotionValue<Inset | null>(null);
  const hole = useMotionValue(0);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      const box = stage.getBoundingClientRect();
      const box2 = slotRef.current?.getBoundingClientRect();
      if (!box2) return;
      hole.set(box2.width);
      slot.set({
        top: box2.top - box.top,
        right: box.right - box2.right,
        bottom: box.bottom - box2.bottom,
        left: box2.left - box.left,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    if (slotRef.current?.parentElement) observer.observe(slotRef.current.parentElement);
    document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, [stageRef, slotRef, slot, hole]);

  return useTransform(() => {
    // Read every value up front so all of them are tracked, even while the slot is unmeasured.
    const inset = slot.get();
    const open = openness.get();
    const corner = hole.get();
    // Until the slot is measured, keep the window shut rather than flashing it open.
    if (!inset) return "inset(50%)";
    const closed = 1 - open;
    // The shut window is the inlay piece from the logo: square, with one full quarter-round corner.
    const radius = corner * closed;
    return `inset(${inset.top * closed}px ${inset.right * closed}px ${inset.bottom * closed}px ${inset.left * closed}px round 0px 0px 0px ${radius}px)`;
  });
}


export interface ApertureScrollProps {
  // The headline's two halves; the window opens between them.
  titleStart: string;
  titleEnd: string;
  /** Shown once the window is open. Buttons and links in here stay inert until then. */
  children: ReactNode;
  /** Sits behind the headline, e.g. a fluid simulation. */
  backdrop?: ReactNode;
  /** Decoration inside the window, visible from the first frame. */
  windowArt?: ReactNode;
  // How many screens of scrolling the opening takes.
  scrollScreens?: number;
  className?: string;
}

// A scroll-driven hero: a small window sits between the two halves of the headline. As you scroll the halves
// part and the window opens to fill the screen, revealing the pitch. Reduced motion shows it open.
export function ApertureScroll({
  titleStart,
  titleEnd,
  children,
  backdrop,
  windowArt,
  scrollScreens = 3,
  className,
}: ApertureScrollProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const slotRef = useRef<HTMLSpanElement>(null);
  const shouldReduceMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ["start start", "end end"] });
  const fullyOpen = useMotionValue(1);
  const progress = shouldReduceMotion ? fullyOpen : scrollYProgress;

  const openness = useTransform(progress, [0, OPEN_BY], [0, 1], { ease: OPEN_EASE });
  const clipPath = useAperture(stageRef, slotRef, openness);
  const startX = useTransform(openness, [0, 1], ["0vw", "-40vw"]);
  const endX = useTransform(openness, [0, 1], ["0vw", "40vw"]);
  const titleOpacity = useTransform(openness, [0, 0.7], [1, 0]);
  const contentOpacity = useTransform(progress, REVEAL, [0, 0, 1, 1]);
  const contentY = useTransform(progress, REVEAL, [24, 24, 0, 0]);
  const [isRevealed, setIsRevealed] = useState(false);
  useMotionValueEvent(contentOpacity, "change", (value) => setIsRevealed(value > 0.5));
  const isOpen = !!shouldReduceMotion || isRevealed;

  return (
    <section
      ref={sectionRef}
      style={{ height: `${shouldReduceMotion ? 100 : scrollScreens * 100}svh` }}
      className={cn("relative bg-background text-foreground", className)}
    >
      <div ref={stageRef} className="sticky top-0 flex h-svh items-center justify-center overflow-hidden px-4">
        {backdrop}
        <h1 className="hero-type pointer-events-none relative z-10">
          <motion.span className="block" style={{ x: startX, opacity: titleOpacity }}>{titleStart}</motion.span>
          <span ref={slotRef} aria-hidden className="hero-slot block shrink-0" />
          <motion.span className="block" style={{ x: endX, opacity: titleOpacity }}>{titleEnd}</motion.span>
        </h1>
        <motion.div style={{ clipPath, WebkitClipPath: clipPath }} className="absolute inset-0 z-20">
          <div className="on-white relative flex h-full items-end overflow-hidden bg-background text-foreground">
            {windowArt}
            <motion.div inert={!isOpen} style={{ opacity: contentOpacity, y: contentY }} className="relative h-full w-full">
              {children}
            </motion.div>
          </div>
        </motion.div>
        <motion.p style={{ opacity: titleOpacity }} className="absolute bottom-7 left-0 right-0 z-10 text-center text-sm">
          Scroll to open
        </motion.p>
      </div>
    </section>
  );
}

export default ApertureScroll;
