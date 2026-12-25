import { describe, expect, it } from "vitest";
import { CHORDS } from "../src/lib/chords";
import { NODES, UNITS, WEEKS } from "../src/lib/curriculum";

const sum = (xs: { minutes: number }[]) => xs.reduce((a, t) => a + t.minutes, 0);

describe("plan de estudio", () => {
  it("dura un año: 12 unidades, 52 semanas, 312 prácticas", () => {
    expect(UNITS).toHaveLength(12);
    expect(WEEKS).toHaveLength(52);
    expect(NODES).toHaveLength(312);
  });
  it("cada práctica tiene 30 min centrales y 30 extra", () => {
    for (const n of NODES) {
      expect(sum(n.tasks.filter((t) => !t.extra)), n.id).toBe(30);
      expect(sum(n.tasks.filter((t) => t.extra)), n.id).toBe(30);
    }
  });
  it("los primeros 15 min forman un bloque exacto", () => {
    for (const n of NODES) expect(sum(n.tasks.slice(0, 2)), n.id).toBe(15);
  });
  it("no repite ids de tareas", () => {
    const ids = NODES.flatMap((n) => n.tasks.map((t) => t.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("usa solo acordes definidos y cada semana tiene video", () => {
    for (const w of WEEKS) {
      expect(w.videos.length, w.title).toBeGreaterThan(0);
      for (const c of w.chords) expect(CHORDS, `${w.title}: ${c}`).toHaveProperty([c]);
    }
  });
  it("los diagramas son coherentes: seis cuerdas y dedo solo donde se pisa", () => {
    for (const [k, c] of Object.entries(CHORDS)) {
      expect(c.frets, k).toHaveLength(6);
      c.frets.forEach((f, i) => expect(c.fingers[i] > 0, `${k} cuerda ${6 - i}`).toBe(f > 0));
    }
  });
});
