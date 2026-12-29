import { useEffect, useRef } from "react";

/** Oversized text whose letters widen under the pointer, and breathe on their own when there is none. */
export function Stretch({ text, className = "" }: { text: string; className?: string }) {
  const root = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = root.current!;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const letters = [...el.querySelectorAll<HTMLElement>("[data-l]")];
    const now = letters.map(() => 85);
    let pointer: number | null = null, frame = 0, visible = false;
    const tick = (t: number) => {
      const box = el.getBoundingClientRect();
      const spread = box.width * 0.2;
      letters.forEach((l, i) => {
        let near: number;
        if (pointer !== null) {
          const r = l.getBoundingClientRect();
          near = Math.exp(-(((pointer - r.left - r.width / 2) / spread) ** 2));
        } else near = (Math.sin(t / 900 - i * 0.55) + 1) / 2;
        now[i] += (64 + near * 61 - now[i]) * 0.12;
        l.style.fontStretch = `${now[i].toFixed(1)}%`;
      });
      if (visible) frame = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(frame);
      visible = e.isIntersecting;
      if (visible) frame = requestAnimationFrame(tick);
    });
    io.observe(el);
    const move = (e: PointerEvent) => { if (e.pointerType === "mouse") pointer = e.clientX; };
    const leave = () => { pointer = null; };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => { cancelAnimationFrame(frame); io.disconnect(); el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", leave); };
  }, []);
  return (
    <span ref={root} className={`block whitespace-nowrap ${className}`}>
      <span className="sr-only">{text}</span>
      <span aria-hidden>{[...text].map((c, i) => <span key={i} data-l className="inline-block whitespace-pre" style={{ fontStretch: "85%" }}>{c}</span>)}</span>
    </span>
  );
}
