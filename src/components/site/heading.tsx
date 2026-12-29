import { useEffect, useRef } from "react";
import { useInView, useReducedMotion } from "motion/react";
import { VerticalCutReveal, type VerticalCutRevealRef } from "@/components/ui/vertical-cut-reveal";
import { cn } from "@/lib/utils";

/** A heading whose words rise out of a cut the first time it is seen. */
export function Heading({ as: Tag = "h2", children, className }: { as?: "h1" | "h2" | "h3"; children: string; className?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const cut = useRef<VerticalCutRevealRef>(null);
  const seen = useInView(ref, { once: true, amount: 0.3 });
  const reduce = useReducedMotion();
  useEffect(() => { if (seen) cut.current?.startAnimation(); }, [seen]);
  return (
    <Tag ref={ref} className={cn("display", className)}>
      {reduce ? children : (
        <VerticalCutReveal ref={cut} autoStart={false} staggerDuration={0.05} transition={{ type: "spring", stiffness: 170, damping: 24 }}>{children}</VerticalCutReveal>
      )}
    </Tag>
  );
}
