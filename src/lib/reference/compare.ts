import { sameSound } from "../audio/chroma";
import { CHORDS } from "../chords";
import type { ChordSpan, Comparison, FingerSample, Moment, Take } from "./types";

const STEP = 0.05;
/** Desvío de un cambio que no se juzga: es lo que puede errar la detección. */
const TIMING_SLACK = 0.15;
const STRING_SLACK = 0.85;
const MAX_MOMENTS = 8;
const FINGERS = [1, 2, 3, 4] as const;

type Pair = { ref: number; mine: number };
type Point = { r: number; m: number };
type Ranked = Moment & { weight: number };

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];
const name = (id: string) => CHORDS[id].name;
const valid = (s: ChordSpan) => Object.hasOwn(CHORDS, s.id) && s.end > s.start;

/** Un número por acorde, igual para los que suenan igual. Evita recalcular las notas en cada comparación. */
const SOUNDS = new Map(Object.keys(CHORDS).map((id, _, all) => [id, all.findIndex((x) => sameSound(x, id))]));
const same = (a: string, b: string) => SOUNDS.get(a) === SOUNDS.get(b);

export function compareTakes(reference: Take, mine: Take): Comparison {
  const ref = join(reference.chords.filter(valid));
  const own = join(mine.chords.filter(valid));
  if (ref.length < 2 || own.length < 2) return { overall: null, chords: null, timing: null, fingers: null, tempo: null, moments: [] };

  const pairs = align(ref, own);
  const slope = pairs.length < 2 ? null : slowness(pairs, ref, own);
  const toMine = timeMap(pairs, ref, own, slope ?? 1);

  const chords = judgeChords(ref, own, toMine);
  // Con pocos acordes en común dentro de lo que se tocó, los tiempos no dicen nada.
  const enough = slope !== null && pairs.length >= 3 && pairs.length >= 0.6 * (pairs.at(-1)!.ref - pairs[0].ref + 1);
  const timing = enough ? judgeTiming(pairs, ref, own, slope) : null;
  const fingers = judgeFingers(reference.fingers, mine.fingers, ref, own, toMine);

  // Tiempo y dedos se miden solo donde el acorde estuvo bien, así que pesan según cuánto se tocó bien.
  const right = chords.score / 100;
  const parts = [[chords.score, 0.5], [timing && timing.score * right, 0.3], [fingers && fingers.score * right, 0.2]]
    .filter((p): p is [number, number] => p[0] !== null);
  const total = parts.reduce((a, [s, w]) => a + s * w, 0) / parts.reduce((a, [, w]) => a + w, 0);
  return {
    overall: Math.round(total),
    chords: Math.round(chords.score),
    timing: timing && Math.round(timing.score),
    fingers: fingers && Math.round(fingers.score),
    tempo: enough ? 1 / slope : null,
    moments: [...chords.moments, ...(timing?.moments ?? []), ...(fingers?.moments ?? [])]
      .sort((a, b) => b.weight - a.weight || a.at - b.at)
      .slice(0, MAX_MOMENTS)
      .map(({ at, kind, text }) => ({ at, kind, text })),
  };
}

/** Posición del último de n valores ordenados que no pasa de t, o -1. */
function lastUntil(n: number, value: (i: number) => number, t: number): number {
  let lo = 0;
  let hi = n;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (value(mid) <= t) lo = mid + 1; else hi = mid; }
  return lo - 1;
}

/** Une tramos seguidos del mismo acorde. */
function join(spans: ChordSpan[]): ChordSpan[] {
  const out: ChordSpan[] = [];
  for (const s of spans) {
    const prev = out.at(-1);
    if (prev && same(prev.id, s.id) && s.start - prev.end < 0.5) out[out.length - 1] = { ...prev, end: s.end };
    else out.push(s);
  }
  return out;
}

const LOOKBACK = 6;
const SKIP = 0.15;
/** Velocidades globales que se prueban, en octavas: de 0,42 a 2,4 veces la de la referencia. */
const SPEEDS = Array.from({ length: 11 }, (_, i) => (i - 5) / 4);

/**
 * Empareja acordes iguales en orden, salteando los que sobran o faltan de cada lado.
 * En una vuelta que se repite hay muchas formas de emparejar: gana la que mantiene una velocidad pareja,
 * por eso se prueba con varias velocidades globales.
 */
function align(ref: ChordSpan[], own: ChordSpan[]): Pair[] {
  const cols = own.length;
  const n = SPEEDS.length;
  const keys = [ref, own].map((spans) => spans.map((s) => SOUNDS.get(s.id)!));
  // Por cada par de acordes y cada velocidad: el mejor puntaje de una cadena que termina ahí y de qué par viene.
  const scores = new Float32Array(ref.length * cols * n);
  const from = new Int32Array(scores.length).fill(-1);
  let best = { score: -Infinity, cell: -1, speed: 0 };
  for (let i = 0; i < ref.length; i++) for (let j = 0; j < cols; j++) {
    if (keys[0][i] !== keys[1][j]) continue;
    const at = (i * cols + j) * n;
    scores.fill(1 - 0.1 * Math.min(i, 5) - 0.05 * Math.min(j, 5), at, at + n);
    for (let a = Math.max(0, i - LOOKBACK); a < i; a++) for (let b = Math.max(0, j - LOOKBACK); b < j; b++) {
      if (keys[0][a] !== keys[1][b]) continue;
      const prev = (a * cols + b) * n;
      const pace = Math.log2((own[j].start - own[b].start) / (ref[i].start - ref[a].start));
      const gain = 1 - SKIP * (i - a - 1 + j - b - 1);
      for (let k = 0; k < n; k++) {
        const score = scores[prev + k] + gain - Math.min(0.8, 0.5 * Math.abs(pace - SPEEDS[k]));
        if (score > scores[at + k]) { scores[at + k] = score; from[at + k] = a * cols + b; }
      }
    }
    for (let k = 0; k < n; k++) {
      const score = scores[at + k] - 0.2 * Math.abs(SPEEDS[k]);
      if (score > best.score) best = { score, cell: i * cols + j, speed: k };
    }
  }
  const pairs: Pair[] = [];
  for (let c = best.cell; c >= 0; c = from[c * n + best.speed]) pairs.unshift({ ref: Math.floor(c / cols), mine: c % cols });
  return pairs;
}

/** Segundos propios por cada segundo de la referencia. La mediana entre cambios cercanos ignora una pausa suelta. */
function slowness(pairs: Pair[], ref: ChordSpan[], own: ChordSpan[]): number {
  const ratios: number[] = [];
  pairs.forEach((p, i) => pairs.slice(i + 1, i + 4).forEach((q) =>
    ratios.push((own[q.mine].start - own[p.mine].start) / (ref[q.ref].start - ref[p.ref].start))));
  return median(ratios);
}

/** Lleva un momento de la referencia al momento equivalente de la toma propia. */
function timeMap(pairs: Pair[], ref: ChordSpan[], own: ChordSpan[], slope: number) {
  const points: Point[] = pairs.map((p) => ({ r: ref[p.ref].start, m: own[p.mine].start }));
  if (!points.length) points.push({ r: ref[0].start, m: own[0].start });
  return (t: number) => {
    const i = lastUntil(points.length, (k) => points[k].r, t);
    const a = points[Math.max(i, 0)];
    const b = i < 0 ? undefined : points[i + 1];
    return a.m + (t - a.r) * (b ? (b.m - a.m) / (b.r - a.r) : slope);
  };
}

function spanAt(spans: ChordSpan[], t: number): ChordSpan | undefined {
  const s = spans[lastUntil(spans.length, (k) => spans[k].start, t)];
  return s && t < s.end ? s : undefined;
}

function judgeChords(ref: ChordSpan[], own: ChordSpan[], toMine: (t: number) => number) {
  const moments: Ranked[] = [];
  let good = 0;
  let all = 0;
  let mute: Ranked | null = null;
  ref.forEach((s, i) => {
    const heard = new Map<string, number>();
    let ok = 0;
    const n = Math.max(1, Math.round((s.end - s.start) / STEP));
    for (let k = 0; k < n; k++) {
      const id = spanAt(own, toMine(s.start + ((k + 0.5) * (s.end - s.start)) / n))?.id ?? "";
      if (id && same(id, s.id)) ok++;
      else heard.set(id, (heard.get(id) ?? 0) + 1);
    }
    good += ok * (s.end - s.start) / n;
    all += s.end - s.start;
    const [worst] = [...heard].sort((a, b) => b[1] - a[1]);
    if (ok / n >= 0.6 || !worst) { mute = null; return; }
    const weight = 1 + (n - ok) / n;
    if (!worst[0]) {
      // Un silencio largo es un solo problema, no uno por acorde.
      if (mute) { mute.weight += 0.2; return; }
      const text = ok ? `${name(s.id)} se cortó antes de tiempo` : `Va ${name(s.id)} y no se oyó ningún acorde`;
      mute = { at: s.start, kind: "acorde", text, weight };
      moments.push(mute);
      return;
    }
    mute = null;
    const stayed = i > 0 && same(ref[i - 1].id, worst[0]);
    const text = stayed
      ? `Va ${name(s.id)} y seguiste en ${name(worst[0])}`
      : `Va ${name(s.id)} y se oyó ${name(worst[0])}`;
    moments.push({ at: s.start, kind: "acorde", text, weight });
  });
  return { score: (100 * good) / all, moments };
}

function judgeTiming(pairs: Pair[], ref: ChordSpan[], own: ChordSpan[], slope: number) {
  const moments: Ranked[] = [];
  const lengths = pairs.slice(1).map((p, i) => ref[p.ref].start - ref[pairs[i].ref].start);
  const worst = clamp(median(lengths) / 2, 0.5, 1.2);
  let before = 0;
  let sum = 0;
  lengths.forEach((length, i) => {
    const [a, b] = [pairs[i], pairs[i + 1]];
    const raw = (own[b.mine].start - own[a.mine].start) / slope - length;
    // Volver al pulso después de un cambio corrido no es otro error.
    const off = raw * before >= 0 ? raw : Math.abs(raw) <= Math.abs(before) ? 0 : raw + before;
    before = raw;
    const bad = clamp((Math.abs(off) - TIMING_SLACK) / worst, 0, 1);
    sum += 1 - bad;
    if (bad < 0.15) return;
    const chord = ref[b.ref];
    const text = off > 0 ? `Entraste tarde al cambio a ${name(chord.id)}` : `Te adelantaste en el cambio a ${name(chord.id)}`;
    moments.push({ at: chord.start, kind: "tiempo", text, weight: 0.3 + bad });
  });
  return { score: (100 * sum) / lengths.length, moments };
}

const MAX_FINGER_GAP = 0.25;
const MIN_FINGER_SAMPLES = 5;

function nearest(samples: FingerSample[], t: number): FingerSample | null {
  const i = lastUntil(samples.length, (k) => samples[k].t, t);
  const around = [samples[i], samples[i + 1]].filter((s) => s && Math.abs(s.t - t) <= MAX_FINGER_GAP);
  return around.sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))[0] ?? null;
}

const uses = (id: string, finger: number) => CHORDS[id].fingers.some((f, i) => f === finger && CHORDS[id].frets[i] > 0);

function judgeFingers(
  theirs: FingerSample[] | undefined, mine: FingerSample[] | undefined,
  ref: ChordSpan[], own: ChordSpan[], toMine: (t: number) => number,
) {
  if (!theirs?.length || !mine?.length) return null;
  type Tally = { span: ChordSpan; finger: number; n: number; bad: number; fret: number; string: number };
  const tallies = new Map<string, Tally>();
  let used = 0;
  for (const sample of theirs) {
    const span = spanAt(ref, sample.t);
    const t = toMine(sample.t);
    const played = spanAt(own, t);
    const hand = span && played && same(span.id, played.id) ? nearest(mine, t) : null;
    if (!span || !hand) continue;
    let seen = false;
    for (const f of FINGERS) {
      const [want, got] = [sample.tips[f], hand.tips[f]];
      // La cámara ve los cuatro dedos, pero los que el acorde no usa pueden estar en cualquier lado.
      if (!want || !got || Math.round(want.fret) < 1 || !uses(span.id, f)) continue;
      seen = true;
      const key = `${span.start}/${f}`;
      const tally = tallies.get(key) ?? { span, finger: f, n: 0, bad: 0, fret: 0, string: 0 };
      tallies.set(key, tally);
      tally.n++;
      if (Math.round(want.fret) === Math.round(got.fret) && Math.abs(want.string - got.string) <= STRING_SLACK) continue;
      tally.bad++;
      tally.fret = Math.round(want.fret);
      tally.string = clamp(Math.round(want.string), 1, 6);
    }
    if (seen) used++;
  }
  if (used < MIN_FINGER_SAMPLES) return null;
  const all = [...tallies.values()];
  const moments: Ranked[] = all.filter((x) => x.n >= 3 && x.bad / x.n > 0.5).map((x) => ({
    at: x.span.start, kind: "dedos", weight: 0.8 * (x.bad / x.n),
    text: `En ${name(x.span.id)}, llevá el dedo ${x.finger} al traste ${x.fret} de la cuerda ${x.string}`,
  }));
  const [n, bad] = all.reduce(([a, b], x) => [a + x.n, b + x.bad], [0, 0]);
  return { score: 100 * (1 - bad / n), moments };
}
