/** Detecta ataques en audio continuo, comparando la energía de cada tramo con la reciente. */
export class OnsetDetector {
  readonly onsets: number[] = [];
  private readonly hop: number;
  private energy = 0;
  private filled = 0;
  private samples = 0;
  private prev = 0;
  private recent: number[] = [];

  constructor(private readonly rate: number) { this.hop = Math.round(rate * 0.006); }

  push(block: Float32Array) {
    for (const x of block) {
      // La diferencia entre muestras resalta el ataque frente a las cuerdas que siguen sonando.
      const d = x - this.prev;
      this.prev = x;
      this.energy += d * d;
      this.samples++;
      if (++this.filled === this.hop) this.step();
    }
  }

  private step() {
    const level = Math.sqrt(this.energy / this.hop);
    const t = (this.samples - this.hop) / this.rate;
    const base = this.recent.length ? this.recent.reduce((a, b) => a + b, 0) / this.recent.length : 0;
    const last = this.onsets.at(-1) ?? -1;
    if (this.recent.length >= 4 && level > 0.0012 && level > base * 1.9 && t - last > 0.11) this.onsets.push(t);
    this.recent.push(level);
    if (this.recent.length > 8) this.recent.shift();
    this.energy = 0;
    this.filled = 0;
  }
}

export type Rhythm = { bpm: number; spreadMs: number; hits: number };

/**
 * Pulso real y regularidad de los ataques. Los ubica en una grilla de medios tiempos y ajusta una recta,
 * así la demora fija del micrófono no cuenta como error.
 */
export function rateRhythm(onsets: number[], targetBpm: number): Rhythm | null {
  const half = 30 / targetBpm;
  const pts: [k: number, t: number][] = [];
  for (const t of onsets) {
    const last = pts.at(-1);
    if (!last) { pts.push([0, t]); continue; }
    const step = Math.round((t - last[1]) / half);
    // Más cerca que medio casillero: es el arrastre del mismo rasgueo o un adorno, no un golpe del pulso.
    if (step > 0) pts.push([last[0] + step, t]);
  }
  if (pts.length < 8) return null;
  const n = pts.length;
  const mk = pts.reduce((a, p) => a + p[0], 0) / n;
  const mt = pts.reduce((a, p) => a + p[1], 0) / n;
  const slope = pts.reduce((a, p) => a + (p[0] - mk) * (p[1] - mt), 0) / pts.reduce((a, p) => a + (p[0] - mk) ** 2, 0);
  const spread = Math.sqrt(pts.reduce((a, p) => a + (p[1] - mt - slope * (p[0] - mk)) ** 2, 0) / n);
  return { bpm: 30 / slope, spreadMs: spread * 1000, hits: n };
}

export const isSteady = (r: Rhythm, targetBpm: number) => Math.abs(r.bpm / targetBpm - 1) < 0.05 && r.spreadMs < 45;
