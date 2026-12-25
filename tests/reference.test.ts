import { describe, expect, it } from "vitest";
import { LiveTake, analyzeSamples } from "../src/lib/reference/analyze";
import { compareTakes } from "../src/lib/reference/compare";
import type { FingerSample, Take } from "../src/lib/reference/types";
import { RATE, strum } from "./synth";

/** Audio con un rasguido por segundo; "-" es silencio. */
function song(ids: string[], strums = 2, seconds = 1): Float32Array {
  const n = Math.round(seconds * RATE);
  const out = new Float32Array(ids.length * strums * n);
  ids.forEach((id, i) => {
    if (id === "-") return;
    for (let k = 0; k < strums; k++) out.set(strum(id, seconds), (i * strums + k) * n);
  });
  return out;
}

/** Toma a mano: cada acorde dura `each` segundos, salvo los que traen su propia duración ("Am:3"). */
function take(chords: string, each = 2, start = 0): Take {
  let t = start;
  const spans = chords.split(" ").flatMap((c) => {
    const [id, own] = c.split(":");
    const s = { id, start: t, end: (t += own ? Number(own) : each), score: 0.9 };
    return id === "-" ? [] : [s];
  });
  return { duration: t, chords: spans, onsets: spans.map((s) => s.start) };
}

const ids = (t: Take) => t.chords.map((c) => c.id);
const texts = (a: Take, b: Take) => compareTakes(a, b).moments.map((m) => m.text);
const LOOP = "Em C G D Em C G D";

describe("análisis", () => {
  it("saca la progresión con sus tiempos y ataques", async () => {
    const seen: number[] = [];
    const t = await analyzeSamples(song(["Em", "C", "G", "D"]), RATE, (p) => seen.push(p));
    expect(ids(t)).toEqual(["Em", "C", "G", "D"]);
    t.chords.forEach((c, i) => expect(Math.abs(c.start - i * 2)).toBeLessThan(0.25));
    expect(t.chords[3].end).toBeCloseTo(8, 1);
    expect(t.duration).toBeCloseTo(8, 5);
    expect(t.onsets.length).toBeGreaterThanOrEqual(7);
    expect(seen.at(-1)).toBe(1);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
  });
  it("el silencio cierra el acorde, que puede volver a sonar", async () => {
    const t = await analyzeSamples(song(["-", "Am", "-", "Am"]), RATE);
    expect(ids(t)).toEqual(["Am", "Am"]);
    [[2, 4], [6, 8]].forEach(([start, end], i) => {
      expect(Math.abs(t.chords[i].start - start)).toBeLessThan(0.25);
      expect(Math.abs(t.chords[i].end - end)).toBeLessThan(0.25);
    });
  });
  it("distingue mayor de menor", async () => {
    expect(ids(await analyzeSamples(song(["Am", "A", "Em", "E", "D", "Dm"]), RATE))).toEqual(["Am", "A", "Em", "E", "D", "Dm"]);
  });
  it("en vivo da lo mismo con bloques de cualquier tamaño", async () => {
    const x = song(["Em", "Am"]);
    const live = new LiveTake(RATE);
    expect(live.currentChord).toBeNull();
    for (let i = 0, n = 1; i < x.length; i += n, n = (n * 7 + 128) % 30011) live.push(x.subarray(i, i + n));
    expect(live.currentChord).toBe("Am");
    expect(live.duration).toBe(4);
    expect(live.finish()).toEqual(await analyzeSamples(x, RATE));
  });
  it("silencio o audio muy corto no dan acordes", async () => {
    for (const n of [0, 1000, RATE * 2]) expect((await analyzeSamples(new Float32Array(n), RATE)).chords).toEqual([]);
  });
  it("se puede abortar, antes de empezar o en el medio", async () => {
    await expect(analyzeSamples(new Float32Array(RATE), RATE, undefined, AbortSignal.abort())).rejects.toMatchObject({ name: "AbortError" });
    const stop = new AbortController();
    let last = 0;
    const work = analyzeSamples(new Float32Array(RATE * 600).fill(0.1), RATE, (p) => { last = p; stop.abort(); }, stop.signal);
    await expect(work).rejects.toMatchObject({ name: "AbortError" });
    expect(last).toBeLessThan(1);
  });
  it("de punta a punta: más lento y con comienzo tardío sigue alto", async () => {
    const a = await analyzeSamples(song(["Em", "C", "G", "D", "Am"]), RATE);
    const slow = song(["Em", "C", "G", "D", "Am"], 2, 1.25);
    const late = new Float32Array(slow.length + 3 * RATE);
    late.set(slow, 3 * RATE);
    const c = compareTakes(a, await analyzeSamples(late, RATE));
    expect(c.overall).toBeGreaterThan(90);
    expect(Math.abs(c.tempo! - 0.8)).toBeLessThan(0.04);
  });
});

describe("comparación", () => {
  it("una toma idéntica da 100 y ningún momento", () => {
    expect(compareTakes(take(LOOP), take(LOOP))).toEqual({ overall: 100, chords: 100, timing: 100, fingers: null, tempo: 1, moments: [] });
  });
  it("no castiga otra velocidad ni empezar tarde", () => {
    for (const speed of [0.6, 0.8, 1.25]) {
      const c = compareTakes(take(LOOP), take(LOOP, 2 / speed, 5));
      expect(c.overall).toBe(100);
      expect(c.tempo).toBeCloseTo(speed, 2);
    }
  });
  it("un acorde equivocado baja el puntaje y dice cuál", () => {
    const c = compareTakes(take("G Am D C"), take("G Em D C"));
    expect(c.chords).toBe(75);
    expect(c.moments).toEqual([{ at: 2, kind: "acorde", text: "Va La menor y se oyó Mi menor" }]);
  });
  it("otra canción da bajo", () => {
    expect(compareTakes(take("Em C G D"), take("F Am E Dm")).overall).toBe(0);
  });
  it("un acorde salteado no desalinea el resto", () => {
    const c = compareTakes(take("Em C G D Am E"), take("Em G D Am E"));
    expect(c.chords).toBeGreaterThanOrEqual(80);
    expect(c.moments.filter((m) => m.kind === "acorde")).toEqual([{ at: 2, kind: "acorde", text: "Va Do mayor y seguiste en Mi menor" }]);
  });
  it("un acorde de más tampoco", () => {
    expect(compareTakes(take("Em C G D Am"), take("Em C F:0.4 G D Am")).chords).toBeGreaterThanOrEqual(90);
  });
  it("tocar una sola vuelta de dos cuenta la mitad y avisa una vez", () => {
    const c = compareTakes(take(LOOP), take("Em C G D"));
    expect(c.chords).toBe(50);
    expect(c.overall).toBe(50);
    expect(c.moments).toEqual([{ at: 8, kind: "acorde", text: "Va Mi menor y no se oyó ningún acorde" }]);
  });
  it("marca el cambio tardío una sola vez, aunque después se recupere", () => {
    const c = compareTakes(take("Em C G D Am E"), take("Em C:2.8 G:1.2 D Am E"));
    expect(c.chords).toBe(100);
    expect(c.timing).toBeLessThan(95);
    expect(c.moments).toEqual([{ at: 4, kind: "tiempo", text: "Entraste tarde al cambio a Sol mayor" }]);
  });
  it("marca el cambio adelantado", () => {
    expect(texts(take("Em C G D Am E"), take("Em C:1.2 G:2.8 D Am E"))).toEqual(["Te adelantaste en el cambio a Sol mayor"]);
  });
  it("una pausa no arruina los cambios que siguen", () => {
    const c = compareTakes(take(LOOP), take("Em C G -:3 D Em C G D"));
    expect(c.tempo).toBeCloseTo(1, 2);
    expect(c.moments.filter((m) => m.kind === "tiempo")).toHaveLength(1);
  });
  it("las dos digitaciones de Fa valen igual", () => {
    expect(compareTakes(take("C F G"), take("C Fchico G")).chords).toBe(100);
  });
  it("sin datos suficientes devuelve null", () => {
    const none = { overall: null, chords: null, timing: null, fingers: null, tempo: null, moments: [] };
    const empty: Take = { duration: 0, chords: [], onsets: [] };
    for (const [a, b] of [[empty, empty], [take(LOOP), empty], [empty, take(LOOP)], [take("Em"), take("Em")]]) expect(compareTakes(a, b)).toEqual(none);
  });
  it("sin coincidencias suficientes tampoco hay tempo", () => {
    const c = compareTakes(take("Em C G D"), take("F G Am Em", 1));
    expect(c.timing).toBeNull();
    expect(c.tempo).toBeNull();
  });
  it("ignora acordes desconocidos sin romperse", () => {
    expect(compareTakes(take("X Y toString"), take("Em C G")).overall).toBeNull();
    expect(compareTakes(take("Em C G"), take("X Y Z")).overall).toBeNull();
    expect(compareTakes(take("Em C G D"), take("Em X G D")).chords).toBe(75);
  });
  it("diez minutos con un acorde por segundo no traban la página", () => {
    const long = (ids: string) => take(Array(600 / ids.split(" ").length).fill(ids).join(" "), 1);
    compareTakes(long("Em C G D"), long("Em C G D"));
    const t0 = performance.now();
    const c = compareTakes(long("Em C"), long("Em C"));
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(c.overall).toBe(100);
  });
  it("devuelve como máximo 8 momentos, en segundos de la referencia", () => {
    const ref = take(Array(6).fill("Em C G D").join(" "));
    const c = compareTakes(ref, take(Array(6).fill("Em F G Am").join(" "), 3, 4));
    expect(c.moments).toHaveLength(8);
    c.moments.forEach((m) => expect(ref.chords.some((s) => s.start === m.at)).toBe(true));
  });
});

describe("dedos", () => {
  const withFingers = (t: Take, move = 0, only?: string): Take => {
    const fingers: FingerSample[] = [];
    for (let s = 0; s < t.duration; s += 0.2) {
      const id = t.chords.find((c) => s >= c.start && s < c.end)?.id;
      fingers.push({ t: s, tips: { 1: { fret: 1, string: 2.2 + (id === only ? move : 0) }, 2: { fret: 2, string: 4 } } });
    }
    return { ...t, fingers };
  };
  it("sin dedos en alguna de las dos tomas no juzga", () => {
    const t = take("Am C Em G");
    expect(compareTakes(withFingers(t), t).fingers).toBeNull();
    expect(compareTakes(t, withFingers(t)).fingers).toBeNull();
    expect(compareTakes(withFingers(t), { ...t, fingers: [{ t: 0, tips: {} }] }).fingers).toBeNull();
  });
  it("misma posición a otra velocidad da 100", () => {
    expect(compareTakes(withFingers(take("Am C Em G")), withFingers(take("Am C Em G", 2.5, 1))).fingers).toBe(100);
  });
  it("tolera menos de una cuerda y marca el dedo corrido", () => {
    const ref = withFingers(take("Am C Em G"));
    expect(compareTakes(ref, withFingers(take("Am C Em G"), 0.8, "C")).fingers).toBe(100);
    const c = compareTakes(ref, withFingers(take("Am C Em G"), 1.5, "C"));
    expect(c.fingers).toBeGreaterThan(80);
    expect(c.fingers).toBeLessThan(95);
    expect(c.moments).toEqual([{ at: 2, kind: "dedos", text: "En Do mayor, llevá el dedo 1 al traste 1 de la cuerda 2" }]);
  });
  it("no juzga los dedos que el acorde no usa ni los que están al aire", () => {
    const em = (free: number, fret2 = 2): Take => ({
      ...take("Em G"),
      fingers: Array.from({ length: 10 }, (_, i) => ({
        t: i * 0.2, tips: { 1: { fret: free, string: 1 + free }, 2: { fret: fret2, string: 5 }, 3: { fret: 2, string: 4 } },
      })),
    });
    const c = compareTakes(em(0), em(3));
    expect(c.fingers).toBe(100);
    expect(c.moments).toEqual([]);
    expect(compareTakes(em(0, 0), em(0, 3)).fingers).toBe(100);
    expect(compareTakes(em(0), em(0, 3)).fingers).toBe(50);
  });
  it("no compara dedos donde el acorde es otro", () => {
    const c = compareTakes(withFingers(take("Am C Em G")), withFingers(take("Am F Em G"), 3, "F"));
    expect(c.fingers).toBe(100);
  });
});
