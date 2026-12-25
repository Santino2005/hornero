type Event = { time: string; minutes: number; start: string; url?: string };

const TITLE = "Practicar guitarra";
const DETAILS = "Tu práctica de Hornero.";

/** Inicio y fin en hora de pared, con el formato básico de iCalendar. */
function range({ time, minutes, start }: Event): [string, string] {
  const from = Date.parse(`${start}T${time}:00Z`);
  const format = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace(/[-:]/g, "");
  return [format(from), format(from + minutes * 60_000)];
}

/** Link que abre Google Calendar con el evento diario ya cargado. `start` es el primer día, "AAAA-MM-DD". */
export function calendarLink(e: Event & { timezone: string }): string {
  const query = new URLSearchParams({
    action: "TEMPLATE",
    text: TITLE,
    details: e.url ? `${DETAILS} ${e.url}` : DETAILS,
    dates: range(e).join("/"),
    ctz: e.timezone,
    recur: "RRULE:FREQ=DAILY",
  });
  return `https://calendar.google.com/calendar/render?${query}`;
}

/**
 * Archivo para otros calendarios. La hora va sin zona ("flotante"): suena a la hora local del dispositivo
 * y evita tener que describir los cambios de horario con un VTIMEZONE.
 */
export function icsFile(e: Event, now = new Date()): string {
  const [from, to] = range(e);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Hornero//Practica diaria//ES",
    "BEGIN:VEVENT",
    "UID:practica-diaria@hornero",
    `DTSTAMP:${now.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`,
    `DTSTART:${from}`,
    `DTEND:${to}`,
    "RRULE:FREQ=DAILY",
    `SUMMARY:${TITLE}`,
    `DESCRIPTION:${DETAILS}`,
    ...(e.url ? [`URL:${e.url}`] : []),
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${TITLE}`,
    "TRIGGER:PT0S",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
