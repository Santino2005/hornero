import { CHORDS } from "../src/lib/chords";
import { STRINGS, midiToHz } from "../src/lib/audio/pitch";

export const RATE = 48000;

/** Ruido repetible, para que los tests den siempre lo mismo. */
export function noise(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 31) - 1;
}

/** Cuerda pulsada (Karplus-Strong) con afinación fraccionaria. */
export function pluck(hz: number, seconds: number, seed = 1): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  const rnd = noise(seed);
  const period = RATE / hz - 0.5;
  const n = Math.floor(period);
  const frac = period - n;
  let lp = 0;
  for (let i = 0; i < out.length; i++) {
    if (i <= n + 1) { lp += 0.35 * (rnd() - lp); out[i] = lp; continue; }
    const at = (j: number) => out[i - n - j] * (1 - frac) + out[i - n - 1 - j] * frac;
    out[i] = 0.996 * 0.5 * (at(0) + (i - n - 2 >= 0 ? at(1) : 0));
  }
  return out;
}

export function strum(id: string, seconds = 1, cents = 0): Float32Array {
  const mix = new Float32Array(Math.round(seconds * RATE));
  CHORDS[id].frets.forEach((f, i) => {
    if (f < 0) return;
    const s = pluck(midiToHz(STRINGS[i].midi + f + cents / 100), seconds, i + 7);
    const delay = i * 400;
    for (let k = delay; k < mix.length; k++) mix[k] += s[k - delay] * 0.15;
  });
  return mix;
}
