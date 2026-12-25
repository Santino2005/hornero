import { sameSound, type Match } from "./chroma";

export type Heard = { id: string; at: number };

/** Convierte lecturas sueltas en acordes estables: exige lecturas seguidas iguales. */
export class ChordTracker {
  readonly history: Heard[] = [];
  private candidate: string | null = null;
  private since = 0;
  private count = 0;

  constructor(private readonly needed = 3, private readonly minScore = 0.72) {}

  get current() { return this.history.at(-1)?.id ?? null; }

  /** Devuelve el acorde nuevo cuando se confirma. */
  feed(m: Match | null, at: number): Heard | null {
    if (!m || m.score < this.minScore) { this.candidate = null; this.count = 0; return null; }
    if (m.id !== this.candidate) { this.candidate = m.id; this.count = 0; this.since = at; }
    if (++this.count !== this.needed || m.id === this.current) return null;
    const heard = { id: m.id, at: this.since };
    this.history.push(heard);
    return heard;
  }
}

/** Cambios limpios entre dos acordes. Uno ajeno en el medio no suma ni resta. */
export function countChanges(history: Heard[], [a, b]: [string, string]): number {
  const only = history.map((h) => (sameSound(h.id, a) ? 0 : sameSound(h.id, b) ? 1 : -1)).filter((x) => x >= 0);
  return only.filter((x, i) => i > 0 && x !== only[i - 1]).length;
}
