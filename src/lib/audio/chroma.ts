import { CHORDS } from "../chords";
import { rms, spectrum } from "./fft";
import { SILENCE, STRINGS, hzToMidi } from "./pitch";

export const WINDOW = 16384;

/** Energía por nota (Do = 0 … Si = 11), o null si hay silencio. */
export function chroma(x: Float32Array, rate: number): number[] | null {
  if (rms(x) < SILENCE) return null;
  const mag = spectrum(x);
  const hz = rate / x.length;
  const lo = Math.floor(75 / hz);
  const hi = Math.min(Math.ceil(1100 / hz), mag.length - 2);
  let max = 0;
  for (let i = lo; i <= hi; i++) max = Math.max(max, mag[i]);
  const bins = new Array<number>(12).fill(0);
  for (let i = lo; i <= hi; i++) {
    const m = mag[i];
    if (m < max * 0.03 || m <= mag[i - 1] || m < mag[i + 1]) continue;
    const d = (mag[i - 1] - mag[i + 1]) / (2 * (mag[i - 1] - 2 * m + mag[i + 1]));
    const midi = hzToMidi((i + d) * hz);
    const off = Math.abs(midi - Math.round(midi));
    // La raíz comprime: que una cuerda fuerte no tape a las demás.
    bins[((Math.round(midi) % 12) + 12) % 12] += Math.sqrt(m) * (1 - off);
  }
  return unit(bins);
}

const unit = (v: number[]) => {
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
};

/** Lo que se espera oír: las cuerdas del acorde con sus primeros armónicos. */
export function template(id: string): number[] {
  const bins = new Array<number>(12).fill(0);
  CHORDS[id].frets.forEach((f, i) => {
    if (f < 0) return;
    for (let h = 1; h <= 5; h++) bins[Math.round(STRINGS[i].midi + f + 12 * Math.log2(h)) % 12] += 0.55 ** (h - 1);
  });
  return unit(bins.map(Math.sqrt));
}

const notes = (id: string) =>
  [...new Set(CHORDS[id].frets.flatMap((f, i) => (f < 0 ? [] : [(STRINGS[i].midi + f) % 12])))].sort((a, b) => a - b).join();

/** Dos digitaciones con las mismas notas (Fa y Fa chico) suenan igual. */
export const sameSound = (a: string, b: string) => notes(a) === notes(b);

const TEMPLATES = Object.keys(CHORDS).map((id) => ({ id, t: template(id) }));

export type Match = { id: string; score: number; margin: number };

export function matchChord(c: number[], among?: string[]): Match {
  const scored = TEMPLATES.filter((x) => !among || among.includes(x.id))
    .map(({ id, t }) => ({ id, score: t.reduce((a, v, i) => a + v * c[i], 0) }))
    .sort((a, b) => b.score - a.score);
  const rival = scored.find((s) => !sameSound(s.id, scored[0].id));
  return { ...scored[0], margin: scored[0].score - (rival?.score ?? 0) };
}

const BASIC = ["C", "D", "E", "F", "G", "A", "B", "Am", "Bm", "Dm", "Em", "F#m"];
const contains = (a: string, b: string) => {
  const set = notes(a).split(",");
  return notes(b).split(",").every((n) => set.includes(n));
};

/**
 * Contra qué comparar cuando se sabe qué se practica: los acordes pedidos y los básicos.
 * Quedan afuera los que son el pedido con una nota de más o de menos (Sol y Sol 7), porque de oído se confunden.
 */
export const candidates = (targets: string[]) => [
  ...targets,
  ...BASIC.filter((b) => !targets.some((t) => t === b || contains(t, b) || contains(b, t))),
];
