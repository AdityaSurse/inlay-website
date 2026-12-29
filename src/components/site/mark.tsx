import type { SVGProps } from "react";

export const BODY = "M0 0 H184 A216 216 0 0 0 400 216 V400 H0 Z";
export const PIECE = "M216 0 H400 V184 A184 184 0 0 1 216 0 Z";

/** The Inlay logo. */
export const Mark = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 400 400" fill="currentColor" aria-hidden="true" {...props}><path d={BODY} /><path d={PIECE} /></svg>
);

/** Just the quarter-round piece. */
export const Piece = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 100 100" fill="currentColor" aria-hidden="true" {...props}><path d="M0 0 H100 V100 A100 100 0 0 1 0 0 Z" /></svg>
);
