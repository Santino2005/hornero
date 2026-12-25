import { rms } from "./fft";

export const STRINGS = [
  { string: 6, name: "Mi", midi: 40 },
  { string: 5, name: "La", midi: 45 },
  { string: 4, name: "Re", midi: 50 },
  { string: 3, name: "Sol", midi: 55 },
  { string: 2, name: "Si", midi: 59 },
  { string: 1, name: "Mi", midi: 64 },
] as const;

export const SILENCE = 0.004;
export const midiToHz = (m: number) => 440 * 2 ** ((m - 69) / 12);
export const hzToMidi = (f: number) => 69 + 12 * Math.log2(f / 440);

/** Frecuencia fundamental de una sola cuerda (método de McLeod), o null si no hay una nota clara. */
export function detectPitch(x: Float32Array, rate: number): number | null {
  if (rms(x) < SILENCE) return null;
  const minLag = Math.floor(rate / 450);
  const maxLag = Math.min(Math.ceil(rate / 60), x.length >> 1);
  const nsdf = new Float32Array(maxLag + 1);
  for (let lag = 0; lag <= maxLag; lag++) {
    let ac = 0;
    let en = 0;
    for (let i = 0; i + lag < x.length; i++) {
      ac += x[i] * x[i + lag];
      en += x[i] * x[i] + x[i + lag] * x[i + lag];
    }
    nsdf[lag] = en ? (2 * ac) / en : 0;
  }
  // Un pico por cada tramo positivo, después de que la curva baja de cero por primera vez.
  let lag = 1;
  while (lag < maxLag && nsdf[lag] > 0) lag++;
  const peaks: number[] = [];
  while (lag < maxLag) {
    while (lag < maxLag && nsdf[lag] <= 0) lag++;
    let best = lag;
    while (lag < maxLag && nsdf[lag] > 0) { if (nsdf[lag] > nsdf[best]) best = lag; lag++; }
    if (best >= minLag && best < maxLag) peaks.push(best);
  }
  if (!peaks.length) return null;
  const top = Math.max(...peaks.map((p) => nsdf[p]));
  if (top < 0.8) return null;
  // El primer pico casi tan alto como el mayor evita caer una octava abajo.
  const p = peaks.find((q) => nsdf[q] >= top * 0.92)!;
  const [a, b, c] = [nsdf[p - 1], nsdf[p], nsdf[p + 1]];
  const shift = a - 2 * b + c ? (a - c) / (2 * (a - 2 * b + c)) : 0;
  return rate / (p + shift);
}

export function nearestString(hz: number, only?: number) {
  const midi = hzToMidi(hz);
  const options = STRINGS.filter((s) => !only || s.string === only);
  const s = options.reduce((a, b) => (Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a));
  return { ...s, cents: Math.round((midi - s.midi) * 100) };
}
