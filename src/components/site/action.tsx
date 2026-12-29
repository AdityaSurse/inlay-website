import type { ReactNode } from "react";
import { MagneticButton } from "@/components/ui/magnetic-button";

export const Action = ({ href, line, children }: { href: string; line?: boolean; children: ReactNode }) => (
  <MagneticButton asChild strength={0.25} className={`btn ${line ? "btn-line" : "btn-solid"}`}><a href={href}>{children}</a></MagneticButton>
);
