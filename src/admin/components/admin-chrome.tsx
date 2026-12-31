import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { BODY, PIECE } from "@/components/site/mark";

const INTRO_SESSION_KEY = "inlay.admin.introPlayed";

function hasPlayedThisSession(): boolean {
  try {
    return sessionStorage.getItem(INTRO_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

function markPlayedThisSession(): void {
  try {
    sessionStorage.setItem(INTRO_SESSION_KEY, "1");
  } catch {
    // Ignore storage errors in private/restricted browsers.
  }
}

/** Short post-login curtain reveal (under 700 ms), played once per session. */
export function AdminIntro() {
  const reduce = useReducedMotion();
  const [stage, setStage] = useState<"build" | "leave" | "gone">(() =>
    hasPlayedThisSession() ? "gone" : "build",
  );

  useEffect(() => {
    if (reduce || stage === "gone") return;
    markPlayedThisSession();
    const leaveTimer = window.setTimeout(() => setStage("leave"), 320);
    const doneTimer = window.setTimeout(() => setStage("gone"), 660);
    return () => {
      clearTimeout(leaveTimer);
      clearTimeout(doneTimer);
    };
  }, [reduce, stage]);

  if (reduce || stage === "gone") return null;

  return (
    <motion.div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[100] flex items-center justify-center bg-black text-white"
      initial={{ clipPath: "circle(150% at 100% 0%)" }}
      animate={{
        clipPath:
          stage === "leave"
            ? "circle(0% at 100% 0%)"
            : "circle(150% at 100% 0%)",
      }}
      transition={{ duration: 0.34, ease: [0.76, 0, 0.24, 1] }}
    >
      <svg
        viewBox="0 0 400 400"
        className="w-[min(24vw,180px)] overflow-visible"
        fill="currentColor"
      >
        <motion.path
          d={BODY}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
        />
        <motion.path
          d={PIECE}
          initial={{ x: 140, y: -140, opacity: 0 }}
          animate={{ x: 0, y: 0, opacity: 1 }}
          transition={{ type: "spring", stiffness: 320, damping: 24, delay: 0.08 }}
        />
      </svg>
    </motion.div>
  );
}

/** Non-blocking quarter-circle wipe under 300 ms when changing screens. */
export function AdminWipe({ transitionKey }: { transitionKey: number }) {
  const reduce = useReducedMotion();
  if (reduce || transitionKey === 0) return null;

  return (
    <div
      key={transitionKey}
      aria-hidden="true"
      className="admin-wipe-overlay pointer-events-none fixed inset-0 z-[90] bg-black"
    />
  );
}
