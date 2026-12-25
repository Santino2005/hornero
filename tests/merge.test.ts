import { describe, expect, it } from "vitest";
import { mergeNewer, mergeProgress, progressSince, sameProgress } from "../src/lib/merge";
import { emptyProgress, type Progress } from "../src/lib/progress";

const p = (x: Partial<Progress>): Progress => ({ ...emptyProgress(), ...x });
const session = (day: string, taskIds: string[], minutes = 30) => ({ day, minutes, taskIds });

const samples: Progress[] = [
  p({}),
  p({ minutes: 15 }),
  p({ done: { a: "2027-01-02" }, days: { "2027-01-02": 15 }, session: session("2027-01-02", ["a", "b"]) }),
  p({ done: { a: "2027-01-01", c: "2027-01-02" }, days: { "2027-01-01": 10, "2027-01-02": 20 }, missed: ["a"], session: session("2027-01-02", ["c", "d"]) }),
  p({ done: { a: "2027-01-03", b: "2027-01-03" }, missed: ["b", "a"], minutes: 60, session: session("2027-01-02", ["b", "a"], 60) }),
  p({ done: { b: "2027-01-01" }, missed: [], minutes: 15, session: session("2027-01-03", ["z"], 15) }),
];

describe("fusión de progreso", () => {
  it("es conmutativa, idempotente y no modifica lo que recibe", () => {
    const before = JSON.stringify(samples);
    for (const a of samples) {
      expect(sameProgress(mergeProgress(a, a), a)).toBe(true);
      for (const b of samples) {
        const ab = mergeProgress(a, b);
        expect(mergeProgress(b, a)).toEqual(ab);
        expect(mergeProgress(ab, b)).toEqual(ab);
        expect(mergeProgress(a, ab)).toEqual(ab);
      }
    }
    expect(JSON.stringify(samples)).toBe(before);
  });

  it("une tareas con la fecha más temprana y días con el máximo", () => {
    const m = mergeProgress(samples[2], samples[3]);
    expect(m.done).toEqual({ a: "2027-01-01", c: "2027-01-02" });
    expect(m.days).toEqual({ "2027-01-01": 10, "2027-01-02": 20 });
  });

  it("un desafío queda pendiente solo si nadie lo superó", () => {
    const missed = p({ done: { a: "2027-01-01" }, missed: ["a"] });
    expect(mergeProgress(missed, p({ done: { a: "2027-01-05" } })).missed).toEqual([]);
    expect(mergeProgress(missed, missed).missed).toEqual(["a"]);
    expect(mergeProgress(missed, p({})).missed).toEqual(["a"]);
  });

  it("elige la sesión más reciente y, en empate, la más avanzada", () => {
    expect(mergeProgress(samples[2], samples[5]).session?.day).toBe("2027-01-03");
    const half = p({ minutes: 15, done: { a: "2027-01-02" }, session: session("2027-01-02", ["a"], 15) });
    const blank = p({ minutes: 60, session: session("2027-01-02", ["x", "y"], 60) });
    expect(mergeProgress(blank, half)).toMatchObject({ minutes: 15, session: half.session });
  });
});

describe("fusión con lo último elegido", () => {
  const done = { a: "2027-01-02", b: "2027-01-02" };
  const finished = p({ done, session: session("2027-01-02", ["a", "b"]) });
  it("otra sesión del mismo día reemplaza a la terminada", () => {
    const another = p({ done, session: session("2027-01-02", ["c"]) });
    expect(mergeNewer(finished, another).session).toEqual(another.session);
  });
  it("respeta bajar el tiempo", () => {
    const long = p({ minutes: 60, session: session("2027-01-02", ["a", "b"], 60) });
    const short = p({ minutes: 15, session: session("2027-01-02", ["a"], 15) });
    expect(mergeNewer(long, short)).toMatchObject({ minutes: 15, session: short.session });
  });
  it("una recién armada no pisa a otra por la mitad, ni una vieja a una nueva", () => {
    const half = p({ done: { a: "2027-01-02" }, session: session("2027-01-02", ["a", "b"]) });
    expect(mergeNewer(half, p({ session: session("2027-01-02", ["x"]) })).session).toEqual(half.session);
    expect(mergeNewer(half, p({ session: session("2027-01-01", ["x"]) })).session).toEqual(half.session);
  });
});

it("separa lo avanzado desde una copia", () => {
  const base = p({ done: { a: "2027-01-01" }, days: { "2027-01-01": 15 }, missed: ["a"] });
  const now = p({ done: { a: "2027-01-01", b: "2027-01-01" }, days: { "2027-01-01": 25, "2027-01-02": 5 }, missed: ["a", "b"] });
  expect(progressSince(now, base)).toEqual(p({ done: { b: "2027-01-01" }, days: { "2027-01-01": 10, "2027-01-02": 5 }, missed: ["b"] }));
});
