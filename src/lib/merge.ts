import type { Progress } from "./progress";

const doneIn = (p: Progress, done: Progress["done"]) => p.session?.taskIds.filter((id) => done[id]).length ?? 0;

/**
 * Une el avance de dos dispositivos. El orden no importa y repetirla no cambia nada.
 * - done: todas las tareas, con la fecha más temprana.
 * - days: el máximo de cada día. Sumar duplicaría lo que ya estaba en los dos.
 * - missed: un desafío sigue pendiente solo si está pendiente en todos los lados que lo tienen hecho. Si en uno
 *   figura hecho y no pendiente, ahí se superó. El lado que nunca llegó a esa tarea no opina.
 * - minutes y session van juntos: los del día más reciente y, en empate, los de la sesión con más tareas hechas.
 */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const done = { ...a.done };
  for (const [id, day] of Object.entries(b.done)) if (!done[id] || day < done[id]) done[id] = day;
  const days = { ...a.days };
  for (const [day, minutes] of Object.entries(b.days)) days[day] = Math.max(days[day] ?? 0, minutes);

  const passed = (p: Progress, id: string) => Boolean(p.done[id]) && !p.missed?.includes(id);
  const missed = [...new Set([...(a.missed ?? []), ...(b.missed ?? [])])].filter((id) => !passed(a, id) && !passed(b, id)).sort();

  const { minutes, session } = compareSessions(a, b, done) >= 0 ? a : b;
  return { version: 1, done, days, minutes, ...((a.missed || b.missed) && { missed }), ...(session && { session }) };
}

/** Los dos últimos criterios solo desempatan, para que el resultado no dependa del orden. */
function compareSessions(a: Progress, b: Progress, done: Progress["done"]): number {
  const key = (p: Progress) => [p.session?.day ?? "", doneIn(p, done), p.minutes, p.session?.minutes ?? 0, p.session?.taskIds.join() ?? ""];
  const [ka, kb] = [key(a), key(b)];
  const i = ka.findIndex((x, i) => x !== kb[i]);
  return i < 0 ? 0 : ka[i] > kb[i] ? 1 : -1;
}

/**
 * Como mergeProgress, pero sabiendo que `newer` es lo último que eligió la persona: su sesión del mismo día gana.
 * Sin esto, "otra sesión" o bajar de 60 a 15 minutos se desharían al sincronizar. Una sesión recién armada, sin
 * nada hecho, no pisa a otra que quedó por la mitad en otro dispositivo.
 */
export function mergeNewer(base: Progress, newer: Progress): Progress {
  const merged = mergeProgress(base, newer);
  const { session, minutes } = newer;
  if (!session || session.day < (base.session?.day ?? "")) return merged;
  const baseDone = doneIn(base, merged.done);
  const baseHalfway = base.session?.day === session.day && baseDone > 0 && baseDone < base.session.taskIds.length;
  return baseHalfway && doneIn(newer, merged.done) === 0 ? merged : { ...merged, minutes, session };
}

/** Lo que se avanzó desde `base`: sirve para separar lo hecho sin cuenta de lo que era de la cuenta anterior. */
export function progressSince(now: Progress, base: Progress): Progress {
  const done = Object.fromEntries(Object.entries(now.done).filter(([id]) => !base.done[id]));
  const days = Object.fromEntries(
    Object.entries(now.days).map(([day, m]) => [day, m - (base.days[day] ?? 0)] as const).filter(([, m]) => m > 0),
  );
  const missed = now.missed?.filter((id) => done[id]);
  return { version: 1, done, days, minutes: now.minutes, ...(missed?.length && { missed }) };
}

const sorted = (r: Record<string, unknown>) => Object.entries(r).sort(([a], [b]) => (a < b ? -1 : 1));

/** Compara sin importar el orden de las claves: Postgres no lo conserva. */
export function sameProgress(a: Progress, b: Progress): boolean {
  const key = ({ done, days, minutes, missed, session: s }: Progress) =>
    JSON.stringify([sorted(done), sorted(days), minutes, [...(missed ?? [])].sort(), s && [s.day, s.minutes, s.taskIds]]);
  return key(a) === key(b);
}
