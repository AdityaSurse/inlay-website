import { Mark } from "@/components/site/mark";
import { cn } from "@/lib/utils";
import type { CSSProperties } from "react";

/**
 * Single place to tune dashboard screen-switch transitions.
 * All durations are in milliseconds. Cover (320 ms) + Reveal (380 ms) = 700 ms total.
 */
export const SCREEN_TRANSITION_CONFIG = {
  /** Black quarter-circle growing from the top-right corner to cover the content area. */
  coverMs: 320,
  /** Soft fade-in duration for the centred white Inlay mark while covered. */
  markFadeMs: 140,
  /** Brief calm pause with the white mark visible while fully covered. */
  markHoldMs: 110,
  /** Quarter-circle opening from the bottom-left corner to reveal the new screen. */
  revealMs: 380,
  /** Vertical rise (px) of the new screen content while revealing. */
  contentRisePx: 12,
  /** Simple opacity fade duration when prefers-reduced-motion is enabled. */
  reducedFadeMs: 150,
  /** Calm, fluid easing curve — no bounce, no sudden stops. */
  easing: "cubic-bezier(0.76, 0, 0.24, 1)",
} as const;

export type TransitionPhase =
  | "idle"
  | "mount_cover"
  | "covering"
  | "covered"
  | "revealing"
  | "reduced_out"
  | "reduced_in";

export interface ScreenTransitionOverlayProps {
  phase: TransitionPhase;
}

/**
 * Content-area-only quarter-circle curtain.
 * Animates only GPU-composited properties: clip-path, opacity, and transform.
 */
export function ScreenTransitionOverlay({ phase }: ScreenTransitionOverlayProps) {
  if (phase === "idle" || phase === "reduced_out" || phase === "reduced_in") {
    return null;
  }

  const isMount = phase === "mount_cover";
  const isCovering = phase === "covering";
  const isCovered = phase === "covered";
  const isRevealing = phase === "revealing";

  const curtainStyle: CSSProperties = {
    // Growing from top-right (0% -> 155%) covers the content area.
    // Shrinking back to top-right (155% -> 0%) opens cleanly from the bottom-left corner.
    clipPath:
      isCovering || isCovered
        ? "circle(155% at 100% 0%)"
        : "circle(0% at 100% 0%)",
    transitionProperty: isMount ? "none" : "clip-path",
    transitionTimingFunction: SCREEN_TRANSITION_CONFIG.easing,
    transitionDuration: isCovering
      ? `${SCREEN_TRANSITION_CONFIG.coverMs}ms`
      : isRevealing
        ? `${SCREEN_TRANSITION_CONFIG.revealMs}ms`
        : "0ms",
    willChange: "clip-path",
  };

  const showMark = isCovered || isCovering;
  const markStyle: CSSProperties = {
    opacity: isCovered ? 1 : isCovering ? 0.92 : 0,
    transform: isCovered || isCovering ? "scale(1)" : "scale(0.94)",
    transitionProperty: "opacity, transform",
    transitionTimingFunction: SCREEN_TRANSITION_CONFIG.easing,
    transitionDuration: showMark
      ? `${SCREEN_TRANSITION_CONFIG.markFadeMs}ms`
      : "110ms",
    transitionDelay: isCovering ? "120ms" : "0ms",
    willChange: "opacity, transform",
  };

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-40 overflow-clip"
    >
      <div className="sticky top-0 h-[calc(100svh-80px)] max-h-full w-full overflow-hidden">
        <div
          className="flex h-full w-full items-center justify-center bg-black text-white"
          style={curtainStyle}
        >
          <div style={markStyle}>
            <Mark className="h-12 w-12 text-white" />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Wrapper around the active screen content that rises 12 px and fades in on reveal,
 * or performs a simple 150 ms opacity fade when prefers-reduced-motion is enabled.
 */
export function ScreenTransitionContent({
  phase,
  className,
  children,
}: {
  phase: TransitionPhase;
  className?: string;
  children: React.ReactNode;
}) {
  let style: CSSProperties | undefined;

  if (phase === "covered") {
    style = {
      transform: `translate3d(0, ${SCREEN_TRANSITION_CONFIG.contentRisePx}px, 0)`,
      opacity: 0,
      willChange: "transform, opacity",
    };
  } else if (phase === "revealing") {
    style = {
      transform: "translate3d(0, 0, 0)",
      opacity: 1,
      transitionProperty: "transform, opacity",
      transitionTimingFunction: SCREEN_TRANSITION_CONFIG.easing,
      transitionDuration: `${SCREEN_TRANSITION_CONFIG.revealMs}ms`,
      willChange: "transform, opacity",
    };
  } else if (phase === "reduced_out") {
    style = {
      opacity: 0,
      transitionProperty: "opacity",
      transitionTimingFunction: "ease-out",
      transitionDuration: `${SCREEN_TRANSITION_CONFIG.reducedFadeMs}ms`,
    };
  } else if (phase === "reduced_in") {
    style = {
      opacity: 1,
      transitionProperty: "opacity",
      transitionTimingFunction: "ease-out",
      transitionDuration: `${SCREEN_TRANSITION_CONFIG.reducedFadeMs}ms`,
    };
  }

  return (
    <div className={cn("min-w-0", className)} style={style}>
      {children}
    </div>
  );
}
