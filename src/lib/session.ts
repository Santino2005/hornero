import { DAYS_PER_WEEK, NODES, getTask, type PracticeNode, type Task } from "./curriculum";
import { addDays } from "./dates";
import type { Progress } from "./progress";

export type Minutes = Progress["minutes"];
export const MINUTES: Minutes[] = [15, 30, 60];

const core = (n: PracticeNode) => n.tasks.filter((t) => !t.extra);

export const isNodeDone = (p: Progress, n: PracticeNode) => core(n).every((t) => p.done[t.id]);
export const currentNode = (p: Progress) => NODES.find((n) => !isNodeDone(p, n));

/** Arma la sesión de hoy. Si ya hay una para hoy con el mismo tiempo, la devuelve igual. */
export function planSession(p: Progress, minutes: Minutes, today: string, opts: { fresh?: boolean } = {}): Progress {
  const existing = p.session?.day === today && !opts.fresh ? p.session : undefined;
  if (existing?.minutes === minutes) return p;

  // Al cambiar de tiempo a mitad del día, lo ya hecho cuenta para el nuevo total.
  const tasks: Task[] = (existing?.taskIds ?? []).filter((id) => p.done[id]).map((id) => getTask(id)!).filter(Boolean);
  const total = (extra: boolean) => tasks.filter((t) => t.extra === extra).reduce((a, t) => a + t.minutes, 0);
  const chosen = new Set(tasks.map((t) => t.id));

  const coreBudget = Math.min(minutes, 30);
  const node = currentNode(p);
  for (const t of node ? NODES.slice(NODES.indexOf(node)).flatMap(core) : []) {
    if (total(false) >= coreBudget) break;
    if (!p.done[t.id] && !chosen.has(t.id)) tasks.push(t);
  }
  if (minutes === 60 && node) {
    for (const t of node.tasks) if (t.extra && !p.done[t.id] && total(true) < 30) tasks.push(t);
  }
  return { ...p, minutes, session: { day: today, minutes, taskIds: tasks.map((t) => t.id) } };
}

export const addMinutes = (p: Progress, minutes: number, today: string): Progress => ({
  ...p,
  days: { ...p.days, [today]: (p.days[today] ?? 0) + minutes },
});

export function completeTask(p: Progress, taskId: string, today: string, opts: { missed?: boolean } = {}): Progress {
  const task = getTask(taskId);
  if (!task) return p;
  if (p.done[taskId]) {
    // Volver a un desafío pendiente y superarlo suma su premio, pero no los minutos otra vez.
    return !opts.missed && p.missed?.includes(taskId) ? { ...p, missed: p.missed.filter((id) => id !== taskId) } : p;
  }
  return {
    ...addMinutes(p, task.minutes, today),
    done: { ...p.done, [taskId]: today },
    missed: opts.missed ? [...(p.missed ?? []), taskId] : p.missed,
  };
}

/** Día en que terminaría el plan practicando seis días por semana con ese tiempo. */
export function estimateFinish(p: Progress, minutes: Minutes, today: string): string {
  const left = NODES.flatMap(core).filter((t) => !p.done[t.id]).reduce((a, t) => a + t.minutes, 0);
  const sessions = Math.ceil(left / Math.min(minutes, 30));
  if (sessions === 0) return today;
  const fullWeeks = Math.floor((sessions - 1) / DAYS_PER_WEEK);
  return addDays(today, fullWeeks * 7 + ((sessions - 1) % DAYS_PER_WEEK));
}

/** 2 puntos por minuto y 20 más por cada desafío superado. */
export function points(p: Progress): number {
  const minutes = Object.values(p.days).reduce((a, b) => a + b, 0);
  const challenges = Object.keys(p.done).filter((id) => getTask(id)?.kind === "desafio" && !p.missed?.includes(id)).length;
  return minutes * 2 + challenges * 20;
}
