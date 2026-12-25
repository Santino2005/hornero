import { WINDOW, candidates, chroma, matchChord, sameSound, type Match } from "../audio/chroma";
import { OnsetDetector } from "../audio/rhythm";
import { ChordTracker } from "../audio/tracker";
import type { ChordSpan, Take } from "./types";

const HOP = 0.1;
const MIN_SPAN = 0.3;
/** Más exigente que en los ejercicios: acá no se sabe qué acorde esperar y la voz no tiene que pasar por uno. */
const MIN_SCORE = 0.82;
/** Ventaja con la que se acepta que un acorde es mayor o menor. */
const CLEAR_MODE = 0.06;
/** Segundos sin reconocer el acorde abierto antes de darlo por terminado. */
const MAX_DOUBT = 1;
const TRIADS = candidates([]);

type Open = { id: string; start: number; last: number; sum: number; n: number };

/** Arma una toma a medida que llega el audio. De las muestras solo guarda la última ventana. */
export class LiveTake {
  private readonly window = new Float32Array(WINDOW);
  private readonly hop: number;
  private readonly half: number;
  private readonly detector: OnsetDetector;
  private spans: ChordSpan[] = [];
  private tracker = new ChordTracker(3, MIN_SCORE);
  private open: Open | null = null;
  private filled = 0;
  private samples = 0;
  private silent = false;

  constructor(private readonly rate: number) {
    this.hop = Math.round(rate * HOP);
    this.half = WINDOW / 2 / rate;
    this.detector = new OnsetDetector(rate);
  }

  get duration() { return this.samples / this.rate; }
  get currentChord() { return this.open?.id ?? null; }

  push(block: Float32Array) {
    this.detector.push(block);
    for (let i = 0; i < block.length;) {
      const part = block.subarray(i, i + WINDOW - this.filled);
      this.window.set(part, this.filled);
      this.filled += part.length;
      this.samples += part.length;
      i += part.length;
      if (this.filled < WINDOW) continue;
      this.read();
      this.window.copyWithin(0, this.hop);
      this.filled = WINDOW - this.hop;
    }
  }

  finish(): Take {
    return { duration: this.duration, chords: this.closed(this.duration), onsets: [...this.detector.onsets] };
  }

  private read() {
    // Cada lectura vale para el centro de la ventana, que es donde más pesa.
    const at = this.duration - this.half;
    const c = chroma(this.window, this.rate);
    if (!c) {
      this.cut(at - this.half);
      this.silent = true;
      return;
    }
    const m = this.settleMode(c, matchChord(c, TRIADS));
    const heard = this.tracker.feed(m, at);
    if (heard) {
      // Al salir del silencio, el acorde recién asoma por el final de la ventana.
      const start = this.silent ? Math.min(heard.at + this.half, at) : heard.at <= this.half + HOP / 2 ? 0 : heard.at;
      this.spans = this.closed(start);
      this.open = { id: heard.id, start, last: at, sum: 0, n: 0 };
      this.silent = false;
    }
    if (!this.open) return;
    if (m.id === this.open.id && m.score >= MIN_SCORE) {
      this.open.last = at;
      this.open.sum += m.score;
      this.open.n++;
    } else if (at - this.open.last > MAX_DOUBT) this.cut(this.open.last);
  }

  /** Si la tercera casi no se oye, mayor y menor empatan: vale el que ya venía sonando o, si no, el mayor. */
  private settleMode(c: number[], m: Match): Match {
    const minor = m.id.endsWith("m");
    const other = minor ? m.id.slice(0, -1) : `${m.id}m`;
    if (!TRIADS.includes(other) || (!minor && this.open?.id !== other)) return m;
    if (minor && this.open?.id === m.id) return m;
    const rival = matchChord(c, [other]);
    return m.score - rival.score < CLEAR_MODE ? rival : m;
  }

  private cut(end: number) {
    this.spans = this.closed(end);
    this.open = null;
    // Con el historial limpio, el mismo acorde puede volver a confirmarse.
    this.tracker = new ChordTracker(3, MIN_SCORE);
  }

  /** Los tramos hasta ahora, con el abierto terminado en `end`. */
  private closed(end: number): ChordSpan[] {
    const o = this.open;
    if (!o || end - o.start < MIN_SPAN) return [...this.spans];
    const span = { id: o.id, start: o.start, end, score: o.sum / Math.max(1, o.n) };
    const prev = this.spans.at(-1);
    if (!prev || !sameSound(prev.id, span.id) || span.start - prev.end > MIN_SPAN) return [...this.spans, span];
    return [...this.spans.slice(0, -1), { ...prev, end, score: (prev.score + span.score) / 2 }];
  }
}

/** Analiza una grabación entera sin trabar la página. `onProgress` recibe de 0 a 1. Al abortar rechaza con el motivo de `signal`. */
export async function analyzeSamples(
  samples: Float32Array, rate: number, onProgress?: (p: number) => void, signal?: AbortSignal,
): Promise<Take> {
  signal?.throwIfAborted();
  const live = new LiveTake(rate);
  const step = Math.round(rate / 4);
  let rested = performance.now();
  for (let i = 0; i < samples.length; i += step) {
    live.push(samples.subarray(i, i + step));
    if (performance.now() - rested < 40) continue;
    onProgress?.(Math.min(1, (i + step) / samples.length));
    await new Promise((r) => setTimeout(r, 0));
    signal?.throwIfAborted();
    rested = performance.now();
  }
  onProgress?.(1);
  return live.finish();
}
