import { beforeEach, describe, expect, it, vi } from "vitest";
import { FingerLog, VideoTake, clock, hasChanges, shiftTake } from "../src/lib/reference/capture";
import { KEY, MAX, deleteReference, loadReferences, parseReferences, saveReference } from "../src/lib/reference/store";
import type { Reference } from "../src/lib/reference/types";
import { youtubeId } from "../src/lib/reference/youtube";

const ID = "dQw4w9WgXcQ";

describe("link de YouTube", () => {
  it.each([
    `https://www.youtube.com/watch?v=${ID}`,
    `https://www.youtube.com/watch?list=PL1&v=${ID}&t=42s`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}?si=abc`,
    `youtu.be/${ID}`,
    `  www.youtube.com/shorts/${ID}/ `,
    `https://www.youtube.com/embed/${ID}?start=3`,
    `https://www.youtube-nocookie.com/embed/${ID}`,
    `https://www.youtube.com/live/${ID}`,
  ])("reconoce %s", (link) => expect(youtubeId(link)).toBe(ID));

  it.each([
    "", "hola", "https://vimeo.com/123", `https://youtube.com.malo.com/watch?v=${ID}`, "https://youtu.be/corto",
    "https://www.youtube.com/@canal", "https://www.youtube.com/playlist?list=PL1", `https://www.youtube.com/watch?v=${ID}x`, `javascript:alert("${ID}")`,
  ])("rechaza %j", (link) => expect(youtubeId(link)).toBeNull());
});

const ref = (id: string): Reference => ({
  id, title: `Toma ${id}`, createdAt: "2026-12-25T12:00:00.000Z",
  take: { duration: 4, chords: [{ id: "Em", start: 0, end: 2, score: 0.9 }, { id: "Am", start: 2, end: 4, score: 0.9 }], onsets: [0, 2] },
});

describe("referencias guardadas", () => {
  let data: Map<string, string>;
  let full: boolean;
  beforeEach(() => {
    data = new Map();
    full = false;
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => { if (full) throw new Error("QuotaExceededError"); data.set(k, v); },
    });
  });

  it("guarda la más nueva primero, reemplaza la repetida y borra", () => {
    saveReference(ref("1"));
    saveReference(ref("2"));
    expect(saveReference({ ...ref("1"), title: "Otra" })).toBe("ok");
    expect(loadReferences().map((r) => r.title)).toEqual(["Otra", "Toma 2"]);
    expect(deleteReference("1").map((r) => r.id)).toEqual(["2"]);
  });

  it("descarta lo roto y conserva lo sano", () => {
    expect(parseReferences("{no es json")).toEqual([]);
    expect(parseReferences('{"a":1}')).toEqual([]);
    const broken = { ...ref("2"), take: { duration: 4, chords: [{ id: "Em" }], onsets: [] } };
    expect(parseReferences(JSON.stringify([null, broken, ref("1")])).map((r) => r.id)).toEqual(["1"]);
  });

  it.each([
    ["sin acordes", []],
    ["acorde desconocido", [{ id: "H9", start: 0, end: 1, score: 1 }]],
    ["nombre heredado de Object", [{ id: "toString", start: 0, end: 1, score: 1 }]],
    ["fin antes del comienzo", [{ id: "Em", start: 2, end: 1, score: 1 }]],
    ["duración nula", [{ id: "Em", start: 2, end: 2, score: 1 }]],
    ["tiempo no numérico", [{ id: "Em", start: null, end: 2, score: 1 }]],
  ])("descarta una toma con %s", (_, chords) => {
    expect(parseReferences(JSON.stringify([{ ...ref("1"), take: { ...ref("1").take, chords } }]))).toEqual([]);
  });

  it("no pasa del máximo ni borra otra para hacer lugar", () => {
    for (let i = 0; i < MAX; i++) expect(saveReference(ref(`${i}`))).toBe("ok");
    expect(saveReference(ref("de más"))).toBe("full");
    expect(loadReferences()).toHaveLength(MAX);
  });

  it("avisa si no hay espacio y no pierde lo anterior", () => {
    saveReference(ref("1"));
    full = true;
    expect(saveReference(ref("2"))).toBe("unavailable");
    expect(loadReferences().map((r) => r.id)).toEqual(["1"]);
  });

  it("redondea a milésimos", () => {
    saveReference({ ...ref("1"), take: { ...ref("1").take, onsets: [1.23456789] } });
    expect(data.get(KEY)).toContain("[1.235]");
  });
});

describe("toma", () => {
  it("pasa los tiempos al segundo del video", () => {
    const t = shiftTake({ ...ref("1").take, fingers: [{ t: 1, tips: {} }] }, 30);
    expect([t.duration, t.chords[1].start, t.chords[1].end, t.onsets[1], t.fingers![0].t]).toEqual([34, 32, 34, 32, 31]);
  });

  it("pide al menos un cambio de acorde", () => {
    const { take } = ref("1");
    expect(hasChanges(take)).toBe(true);
    expect(hasChanges({ ...take, chords: take.chords.slice(0, 1) })).toBe(false);
  });

  it("junta cinco muestras de dedos por segundo, en orden, y reemplaza las repetidas", () => {
    const log = new FingerLog();
    const tips = { 1: { fret: 1, string: 2 } };
    log.add(0.4, {});
    expect(log.samples()).toBeUndefined();
    for (let i = 29; i >= 0; i--) log.add(i / 10, tips);
    log.add(1, { 1: { fret: 3, string: 2 } });
    const s = log.samples()!;
    expect(s.length).toBeLessThanOrEqual(16);
    expect(s.map((x) => x.t)).toEqual(s.map((x) => x.t).sort((a, b) => a - b));
    expect(s.find((x) => x.t === 1)!.tips[1]!.fret).toBe(3);
  });

  it("muestra minutos y segundos", () => expect([clock(5.9), clock(83)]).toEqual(["0:05", "1:23"]));
});

describe("toma de un video", () => {
  const RATE = 8000;
  const block = new Float32Array(RATE / 10).fill(0.1);
  /** Reproduce `seconds` a partir de `from`, a la velocidad dada. */
  const play = (take: VideoTake, from: number, seconds: number, speed = 1) =>
    Array.from({ length: Math.round(seconds * 10) }, (_, i) => take.push(block, from + (i / 10) * speed, speed));

  it("usa los segundos del video", () => {
    const take = new VideoTake(RATE);
    expect(new Set(play(take, 30, 4))).toEqual(new Set(["ok"]));
    expect(take.finish().duration).toBeCloseTo(34, 1);
  });

  it("espera a la velocidad normal antes de empezar, sin avisar de más", () => {
    const take = new VideoTake(RATE);
    expect(new Set(play(take, 0, 5, 0.5))).toEqual(new Set(["wait"]));
    expect(take.duration).toBe(0);
    play(take, 2.5, 3);
    expect(take.finish().duration).toBeCloseTo(5.5, 1);
  });

  it.each([0.5, 1.25])("a %sx avisa una sola vez y sigue al volver a la normal", (speed) => {
    const take = new VideoTake(RATE);
    play(take, 0, 4);
    const states = play(take, 4, 3, speed);
    expect(states.filter((s) => s === "restart")).toHaveLength(1);
    expect(new Set(play(take, 20, 4))).toEqual(new Set(["ok"]));
    expect(take.finish().duration).toBeCloseTo(24, 1);
  });

  it("conserva lo escuchado si el corte llega después de los diez segundos", () => {
    const take = new VideoTake(RATE);
    play(take, 0, 11);
    expect(take.push(block, 60)).toBe("keep");
    expect(take.push(block, 11, 1.25)).toBe("keep");
    expect(take.finish().duration).toBeCloseTo(11, 1);
  });

  it("empieza de nuevo si salta al principio, y distingue el silencio", () => {
    const take = new VideoTake(RATE);
    expect(take.silent).toBe(true);
    play(take, 0, 3);
    expect(take.silent).toBe(false);
    expect(take.push(block, 40)).toBe("restart");
    expect(take.duration).toBe(0);
  });
});
