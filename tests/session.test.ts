import { describe, expect, it } from "vitest";
import { NODES, getTask } from "../src/lib/curriculum";
import { emptyProgress, type Progress } from "../src/lib/progress";
import { addMinutes, completeTask, currentNode, estimateFinish, isNodeDone, planSession, points, type Minutes } from "../src/lib/session";

const day = (n: number) => new Date(Date.UTC(2027, 0, n)).toISOString().slice(0, 10);
const mins = (p: Progress) => p.session!.taskIds.reduce((a, id) => a + getTask(id)!.minutes, 0);
const doAll = (p: Progress, today: string) => p.session!.taskIds.reduce((q, id) => completeTask(q, id, today), p);

describe("sesión del día", () => {
  it.each([15, 30, 60] as Minutes[])("suma exactamente %i minutos", (m) => {
    expect(mins(planSession(emptyProgress(), m, day(1)))).toBe(m);
  });

  it("con 15 min, lo que falta queda primero para mañana", () => {
    let p = doAll(planSession(emptyProgress(), 15, day(1)), day(1));
    expect(currentNode(p)!.id).toBe("s1d1");
    p = planSession(p, 15, day(2));
    expect(p.session!.taskIds.every((id) => id.startsWith("s1d1-"))).toBe(true);
    p = doAll(p, day(2));
    expect(currentNode(p)!.id).toBe("s1d2");
  });

  it("con 30 min después de un día de 15 cruza a la práctica siguiente", () => {
    let p = doAll(planSession(emptyProgress(), 15, day(1)), day(1));
    p = planSession(p, 30, day(2));
    expect(mins(p)).toBe(30);
    expect(new Set(p.session!.taskIds.map((id) => getTask(id)!.nodeId))).toEqual(new Set(["s1d1", "s1d2"]));
  });

  it("con 60 min suma extras, que nunca bloquean el avance", () => {
    let p = planSession(emptyProgress(), 60, day(1));
    const extras = p.session!.taskIds.filter((id) => getTask(id)!.extra);
    expect(extras).toHaveLength(3);
    for (const id of p.session!.taskIds) if (!extras.includes(id)) p = completeTask(p, id, day(1));
    expect(isNodeDone(p, NODES[0])).toBe(true);
  });

  it("al recargar el mismo día conserva la sesión, incluso terminada", () => {
    const p = doAll(planSession(emptyProgress(), 15, day(1)), day(1));
    expect(planSession(p, 15, day(1)).session).toEqual(p.session);
  });

  it("al alargar de 15 a 30 el mismo día conserva lo hecho", () => {
    const short = planSession(emptyProgress(), 15, day(1));
    const p = planSession(completeTask(short, short.session!.taskIds[0], day(1)), 30, day(1));
    expect(p.session!.taskIds[0]).toBe(short.session!.taskIds[0]);
    expect(mins(p)).toBe(30);
  });

  it("permite otra sesión el mismo día si se pide", () => {
    const p = doAll(planSession(emptyProgress(), 30, day(1)), day(1));
    const again = planSession(p, 30, day(1), { fresh: true });
    expect(again.session!.taskIds.every((id) => id.startsWith("s1d2-"))).toBe(true);
  });

  it("completar dos veces una tarea no duplica minutos", () => {
    const p = planSession(emptyProgress(), 15, day(1));
    const id = p.session!.taskIds[0];
    expect(completeTask(completeTask(p, id, day(1)), id, day(1)).days[day(1)]).toBe(5);
  });

  it("un desafío no superado deja avanzar, pero no suma los 20 puntos", () => {
    const id = NODES[5].tasks.find((t) => t.kind === "desafio")!.id;
    expect(points(completeTask(emptyProgress(), id, day(1)))).toBe(40);
    const missed = completeTask(emptyProgress(), id, day(1), { missed: true });
    expect(points(missed)).toBe(20);
    expect(missed.done[id]).toBe(day(1));
    const later = completeTask(missed, id, day(2));
    expect(points(later)).toBe(40);
    expect(later.days[day(2)]).toBeUndefined();
  });

  it("repasar suma minutos al día sin tocar el avance", () => {
    const p = addMinutes(emptyProgress(), 10, day(1));
    expect(p.days[day(1)]).toBe(10);
    expect(p.done).toEqual({});
  });

  it("al terminar el plan no quedan prácticas ni tareas", () => {
    const done = Object.fromEntries(NODES.flatMap((n) => n.tasks).map((t) => [t.id, day(1)]));
    const p = { ...emptyProgress(), done };
    expect(currentNode(p)).toBeUndefined();
    expect(planSession(p, 30, day(2)).session!.taskIds).toEqual([]);
  });

  it("estima un año con 30 min y dos con 15", () => {
    expect(estimateFinish(emptyProgress(), 30, "2027-01-01")).toBe("2027-12-29");
    expect(estimateFinish(emptyProgress(), 15, "2027-01-01")).toBe("2028-12-27");
  });
});
