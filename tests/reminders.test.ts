import { describe, expect, it } from "vitest";
import { calendarLink, icsFile } from "../src/lib/calendar";
import { NODES } from "../src/lib/curriculum";
import { emptyProgress } from "../src/lib/progress";
import { dueDay, isDue, isTimezone, reminderText } from "../src/lib/reminders";

const BA = "America/Argentina/Buenos_Aires";
const at = (iso: string) => new Date(iso);
const due = (now: string, over: object = {}) => isDue({ time: "19:00", timezone: BA, days: {}, ...over }, at(now));

describe("isDue", () => {
  it("sale desde la hora elegida y deja de salir cuando ya es viejo", () => {
    expect(due("2026-12-25T21:59:00Z")).toBe(false);
    expect(due("2026-12-25T22:00:00Z")).toBe(true);
    expect(due("2026-12-25T23:15:00Z")).toBe(true);
    expect(due("2026-12-25T23:16:00Z")).toBe(false);
  });

  it("no sale si ya practicó ese día", () => {
    expect(due("2026-12-25T22:15:00Z", { days: { "2026-12-25": 10 } })).toBe(false);
    expect(due("2026-12-25T22:15:00Z", { days: { "2026-12-24": 10, "2026-12-25": 0 } })).toBe(true);
  });

  it("el de las 23:50 puede salir pasada la medianoche y cuenta para el día anterior", () => {
    const late = { time: "23:50", timezone: BA };
    expect(dueDay(late, at("2026-12-26T03:05:00Z"))).toBe("2026-12-25");
    expect(isDue({ ...late, days: { "2026-12-26": 5 } }, at("2026-12-26T03:05:00Z"))).toBe(false);
  });

  it("sigue el horario de verano", () => {
    const madrid = { timezone: "Europe/Madrid" };
    expect(due("2026-07-01T17:05:00Z", madrid)).toBe(true);
    expect(due("2026-12-01T17:05:00Z", madrid)).toBe(false);
    expect(due("2026-12-01T18:05:00Z", madrid)).toBe(true);
    // El 29 de marzo de 2026 las 02:30 no existen en Madrid: a las 01:00 UTC ya son las 03:00.
    expect(due("2026-03-29T00:59:00Z", { ...madrid, time: "02:30" })).toBe(false);
    expect(due("2026-03-29T01:00:00Z", { ...madrid, time: "02:30" })).toBe(true);
  });

  it("valida la zona horaria", () => {
    for (const z of [BA, "UTC", "Etc/GMT+3"]) expect(isTimezone(z)).toBe(true);
    for (const z of ["Marte/Base", "+03:00", "", null, "America/X'; drop"]) expect(isTimezone(z)).toBe(false);
  });
});

describe("reminderText", () => {
  it("nombra la próxima práctica, los minutos y la racha", () => {
    const p = { ...emptyProgress(), days: { "2026-12-24": 30, "2026-12-23": 30 } };
    expect(reminderText(p, "2026-12-25")).toEqual({ title: `Hoy: ${NODES[0].title}`, body: "Semana 1, 30 minutos. Llevás 2 días de racha." });
    expect(reminderText(emptyProgress(), "2026-12-25").body).toBe("Semana 1, 30 minutos.");
  });
  it("con el plan terminado sigue teniendo sentido", () => {
    const done = Object.fromEntries(NODES.flatMap((n) => n.tasks).map((t) => [t.id, "2026-12-01"]));
    expect(reminderText({ ...emptyProgress(), done }, "2026-12-25").body).toContain("Ya terminaste el plan");
  });
});

describe("calendario", () => {
  it("arma el evento diario de Google", () => {
    const url = new URL(calendarLink({ time: "23:45", timezone: BA, minutes: 30, start: "2026-12-31", url: "https://h.app/practica" }));
    expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      action: "TEMPLATE", text: "Practicar guitarra", details: "Tu práctica de Hornero. https://h.app/practica",
      dates: "20261231T234500/20270101T001500", ctz: BA, recur: "RRULE:FREQ=DAILY",
    });
  });
  it("arma el ics con alarma y saltos CRLF", () => {
    const ics = icsFile({ time: "19:00", minutes: 15, start: "2026-12-25" }, at("2026-12-25T12:00:00Z"));
    expect(ics.replaceAll("\r\n", "")).not.toContain("\n");
    const lines = ics.split("\r\n");
    expect(lines).toEqual(expect.arrayContaining(["DTSTAMP:20261225T120000Z", "DTSTART:20261225T190000", "DTEND:20261225T191500", "RRULE:FREQ=DAILY", "BEGIN:VALARM", "TRIGGER:PT0S"]));
    expect(lines.every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
  });
});
