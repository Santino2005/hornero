export type Session = { day: string; minutes: number; taskIds: string[] };

export type Progress = {
  version: 1;
  /** Tarea hecha y el día en que se hizo por primera vez. */
  done: Record<string, string>;
  /** Minutos practicados por día. */
  days: Record<string, number>;
  minutes: 15 | 30 | 60;
  /** Desafíos que se dejaron pasar sin superarlos. */
  missed?: string[];
  session?: Session;
};

export const emptyProgress = (): Progress => ({ version: 1, done: {}, days: {}, minutes: 30 });

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

export function parseProgress(raw: string | null): { progress: Progress; corrupt: boolean } {
  if (raw === null) return { progress: emptyProgress(), corrupt: false };
  try {
    const p: unknown = JSON.parse(raw);
    if (isRecord(p) && p.version === 1 && isRecord(p.done) && isRecord(p.days) && [15, 30, 60].includes(p.minutes as number))
      return { progress: p as Progress, corrupt: false };
  } catch {
    // Cae al mismo resultado que un formato desconocido.
  }
  return { progress: emptyProgress(), corrupt: true };
}
