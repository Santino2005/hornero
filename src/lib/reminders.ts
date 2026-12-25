import { addDays } from "./dates";
import type { Progress } from "./progress";
import { currentNode } from "./session";
import { streak } from "./streak";

export type Reminder = { time: string; timezone: string; push: boolean; email: boolean };

/** Pasado este tiempo el recordatorio ya es viejo. Cubre el paso de la tarea, su retraso y un cambio de horario. */
const TOLERANCE_MIN = 75;

export const isTime = (x: unknown): x is string => typeof x === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(x);

export function isTimezone(x: unknown): x is string {
  // Intl también acepta desplazamientos como "+03:00", que no siguen el horario de verano.
  if (typeof x !== "string" || !/^[A-Za-z][\w+\-/]{0,63}$/.test(x)) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: x });
    return true;
  } catch {
    return false;
  }
}

function localTime(now: Date, timezone: string): { day: string; minute: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return { day: `${get("year")}-${get("month")}-${get("day")}`, minute: Number(get("hour")) * 60 + Number(get("minute")) };
}

/** Día local del recordatorio que está en hora, o null. El de las 23:50 puede salir pasada la medianoche. */
export function dueDay({ time, timezone }: Pick<Reminder, "time" | "timezone">, now: Date): string | null {
  const local = localTime(now, timezone);
  const [h, m] = time.split(":").map(Number);
  const late = local.minute - (h * 60 + m);
  if (late >= 0) return late <= TOLERANCE_MIN ? local.day : null;
  return late + 1440 <= TOLERANCE_MIN ? addDays(local.day, -1) : null;
}

/** Si está en hora y todavía no practicó. Que salga una vez por día lo asegura la reserva en la base. */
export function isDue(
  r: Pick<Reminder, "time" | "timezone"> & { days: Progress["days"] }, now: Date,
): boolean {
  const day = dueDay(r, now);
  return day !== null && !(r.days[day] > 0) && !(r.days[localTime(now, r.timezone).day] > 0);
}

export function reminderText(p: Progress, today: string): { title: string; body: string } {
  const node = currentNode(p);
  const run = streak(p.days, today);
  const streakText = run > 0 ? ` Llevás ${run} ${run === 1 ? "día" : "días"} de racha.` : "";
  return node
    ? { title: `Hoy: ${node.title}`, body: `Semana ${node.week}, ${p.minutes} minutos.${streakText}` }
    : { title: "Un rato de guitarra", body: `Ya terminaste el plan: ${p.minutes} minutos de lo que más te guste.${streakText}` };
}
