import { useRef, useState } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";

/* A list of large rows. On hover the row rolls up and away and the same one
   follows from below, while the others step back. An image travels along next
   to the pointer and slides in from above or below depending on the row. */

export interface HoverImageItem {
  text: string;
  note: string;
  image: string;
  alt: string;
}

const spring = { stiffness: 120, damping: 24, mass: 0.6 } as const;
const roll = { type: "spring", stiffness: 400, damping: 40, mass: 1 } as const;

export function HoverImageReveal({ items: ITEMS }: { items: HoverImageItem[] }) {
  const reduce = useReducedMotion();
  const boxRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, spring);
  const y = useSpring(rawY, spring);

  const onMove = (e: React.MouseEvent) => {
    const r = boxRef.current?.getBoundingClientRect();
    if (!r) return;
    rawX.set(Math.min(e.clientX - r.left + 230, r.width - 430));
    rawY.set(e.clientY - r.top);
  };

  return (
    <div
      ref={boxRef}
      onMouseMove={onMove}
      onMouseLeave={() => setActive(null)}
      className="relative"
    >
      {/* The travelling image. All subjects sit stacked on top of each other, only
          the active one is at height zero. */}
      {!reduce && (
        <motion.div
          aria-hidden
          className="pointer-events-none absolute left-0 top-0 z-10 hidden overflow-hidden md:block"
          style={{ x, y, translateX: "-50%", translateY: "-50%", width: 320, height: 400 }}
          animate={{ opacity: active === null ? 0 : 1 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        >
          {ITEMS.map((item, i) => (
            <motion.div
              key={item.text}
              initial={false}
              animate={{
                y: active === null ? "100%" : i < active ? "-100%" : i > active ? "100%" : "0%",
              }}
              transition={roll}
              className="absolute inset-0 overflow-hidden"
            >
              <img
                src={item.image}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover"
                draggable={false}
              />
            </motion.div>
          ))}
        </motion.div>
      )}

      {ITEMS.map((item, i) => (
        <div key={item.text} onMouseEnter={() => setActive(i)} className="cursor-default border-t border-current/25 last:border-b">
          <div className="flex flex-col gap-2 py-5 md:flex-row md:items-center md:justify-between md:py-4">
            <div className="overflow-hidden">
              <motion.div className="relative" animate={{ y: active === i && !reduce ? "-100%" : "0%" }} transition={roll}>
                <span className="team-name block transition-opacity duration-200" style={{ opacity: active === null || active === i ? 1 : 0.35 }}>
                  {item.text}
                </span>
                <span aria-hidden className="team-name absolute left-0 top-full block w-full">
                  {item.text}
                </span>
              </motion.div>
            </div>
            <span className="text-base md:text-lg">{item.note}</span>
          </div>
          <img src={item.image} alt={item.alt} loading="lazy" className="mb-6 aspect-[4/5] w-full object-cover md:hidden" />
        </div>
      ))}
    </div>
  );
}

export default HoverImageReveal;
