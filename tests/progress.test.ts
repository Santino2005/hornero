import { describe, expect, it } from "vitest";
import { emptyProgress, parseProgress } from "../src/lib/progress";
import { streak } from "../src/lib/streak";

const days = (...ds: string[]) => Object.fromEntries(ds.map((d) => [d, 15]));

describe("racha", () => {
  it("vacía es 0", () => expect(streak({}, "2027-01-10")).toBe(0));
  it("hoy pendiente no la corta", () =>
    expect(streak(days("2027-01-08", "2027-01-09"), "2027-01-10")).toBe(2));
  it("cuenta hoy", () => expect(streak(days("2027-01-09", "2027-01-10"), "2027-01-10")).toBe(2));
  it("permite un descanso, que no suma", () =>
    expect(streak(days("2027-01-07", "2027-01-08", "2027-01-10"), "2027-01-10")).toBe(3));
  it("dos días seguidos sin tocar la cortan", () =>
    expect(streak(days("2027-01-07", "2027-01-10"), "2027-01-10")).toBe(1));
  it("dos descansos en menos de siete días la cortan", () =>
    expect(streak(days("2027-01-05", "2027-01-07", "2027-01-08", "2027-01-10"), "2027-01-10")).toBe(3));
  it("un descanso por semana se mantiene indefinidamente", () => {
    const d: Record<string, number> = {};
    for (let i = 1; i <= 28; i++) if (i % 7) d[`2027-02-${String(i).padStart(2, "0")}`] = 30;
    expect(streak(d, "2027-02-28")).toBe(24);
  });
  it("cruza fin de año", () => expect(streak(days("2026-12-31", "2027-01-01"), "2027-01-01")).toBe(2));
});

describe("lectura del progreso", () => {
  it("sin datos empieza de cero", () => expect(parseProgress(null)).toEqual({ progress: emptyProgress(), corrupt: false }));
  it("avisa si está roto", () => {
    for (const raw of ["{", "[]", "null", '{"version":1,"done":3,"days":{}}', '{"version":9}'])
      expect(parseProgress(raw).corrupt, raw).toBe(true);
  });
  it("ida y vuelta", () => {
    const p = { ...emptyProgress(), days: days("2027-01-01") };
    expect(parseProgress(JSON.stringify(p))).toEqual({ progress: p, corrupt: false });
  });
});
