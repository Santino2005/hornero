type P = { size?: number };
const base = (size: number) => ({ width: size, height: size, viewBox: "0 0 24 24", "aria-hidden": true as const });

export const Check = ({ size = 24 }: P) => (
  <svg {...base(size)}><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
export const Lock = ({ size = 22 }: P) => (
  <svg {...base(size)}><rect x="5" y="10.5" width="14" height="10" rx="2.5" fill="currentColor" /><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" strokeWidth="2.6" /></svg>
);
/** Nido de barro: marca el desafío semanal. */
export const Nest = ({ size = 28 }: P) => (
  <svg {...base(size)}><path d="M2 20c0-9 4-15 10-15s10 6 10 15z" fill="currentColor" /><path d="M10 20c-1-6 1-10 5-10 3 2 3 7 2 10z" fill="var(--hole, #2a150d)" /></svg>
);
export const Note = ({ size = 24 }: P) => (
  <svg {...base(size)}><path d="M10 17.5V5l9-2v12.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" /><ellipse cx="7" cy="17.8" rx="3.4" ry="2.7" fill="currentColor" /><ellipse cx="16" cy="15.8" rx="3.4" ry="2.7" fill="currentColor" /></svg>
);
export const Play = ({ size = 28 }: P) => (
  <svg {...base(size)}><path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>
);
