import type { PracticeNode, Task, TaskKind, WeekContent } from "./types";
import { UNITS } from "./weeks";

export { UNITS };
export type * from "./types";

export const DAYS_PER_WEEK = 6;

export type Week = WeekContent & { number: number; unit: number };

export const WEEKS: Week[] = UNITS.flatMap((u) => u.weeks.map((w) => ({ ...w, unit: u.id }))).map((w, i) => ({
  ...w,
  number: i + 1,
}));

const WARMUPS = [
  ["Soltar las manos", "Hombros, muñecas y dedos sueltos. Después cuerdas al aire con p-i-m-a, suave y lento."],
  ["Araña 1-2-3-4", "Un dedo por traste en cada cuerda, de la sexta a la primera. Dejá cada dedo apoyado hasta que lo necesites."],
  ["Alternar i-m", "Cuatro notas por cuerda, sin repetir dedo. Escuchá que todas tengan el mismo volumen."],
  ["Araña al revés", "4-3-2-1 de la primera a la sexta. El meñique arranca: que caiga con la punta."],
  ["Respirar y arpegiar", "p-i-m-a en cuerdas al aire. Aflojá la mandíbula y los hombros en cada vuelta."],
  ["Todo despacio", "Dos minutos de araña y dos de i-m. Es el día del desafío: llegá con las manos tibias, no cansadas."],
] as const;

const DAY_TITLES = ["Aprender", "Afirmar", "Sumar técnica", "Llevarlo a la música", "Unir todo", "Desafío"];

function nodesForWeek(w: Week): PracticeNode[] {
  return DAY_TITLES.map((title, i) => {
    const day = i + 1;
    const id = `s${w.number}d${day}`;
    const [d1, d2, d3] = w.drills;
    let n = 0;
    const task = (
      kind: TaskKind, minutes: number, src: { name: string; how: string; bpm?: [number, number] },
      opts: { extra?: boolean; videos?: boolean; chords?: boolean } = {},
    ): Task => ({
      id: `${id}-${++n}`, nodeId: id, kind, minutes, title: src.name, how: src.how, bpm: src.bpm,
      extra: opts.extra ?? false,
      videos: opts.videos ? w.videos : [],
      chords: opts.chords === false ? [] : w.chords,
    });

    const [wName, wHow] = WARMUPS[i];
    const warm = task("calentar", 5, { name: wName, how: wHow, bpm: [60, 72] }, { chords: false });
    const watch = { name: "Mirá la clase", how: `Mirá el video con la guitarra en la mano y frenalo para probar. Si es largo, quedate con la parte que corresponde a esta semana. Objetivo: ${lower(w.goal)}` };
    const revisit = { name: "Volvé al video", how: "Mirá solo la parte que ayer no te salió y compará tu mano con la del video." };
    const p = w.piece;

    const core: Record<number, () => Task[]> = {
      1: () => [task("ver", 10, watch, { videos: true }), task("ejercicio", 10, d1), task("repaso", 5, { name: "Una vez más, lento", how: `Repetí "${d1.name}" a la mitad de velocidad y sin errores. Lo último que tocás es lo que queda.` })],
      2: () => [task("ejercicio", 10, d1), task("ver", 5, revisit, { videos: true }), task("pieza", 10, p)],
      3: () => [task("ejercicio", 10, d2), task("repaso", 5, { ...d1, how: `Repaso rápido: ${lower(d1.how)}` }), task("pieza", 10, p)],
      4: () => [task("pieza", 10, p), task("ejercicio", 5, d2), task("ejercicio", 10, d3)],
      5: () => [task("ejercicio", 10, d3), task("repaso", 5, { ...d2, how: `Repaso rápido: ${lower(d2.how)}` }), task("pieza", 10, p)],
      6: () => [task("pieza", 10, p), { ...task("desafio", 10, { name: "Desafío de la semana", how: w.challenge }), check: w.check }, task("repaso", 5, { name: "Anotá cómo te fue", how: "Tocá una vez lo que mejor te sale. Después pensá qué fue lo más difícil de la semana: lo vas a reencontrar en la próxima." })],
    };

    const older = weekToReview(w.number, day);
    const extras = [
      task("extra", 10, { name: `Subí un escalón: ${lower(p.name)}`, how: "Trabajá los dos compases que peor salen. Tres veces seguidas bien y subís cuatro puntos de metrónomo.", bpm: p.bpm }, { extra: true }),
      older
        ? { ...task("extra", 10, { name: `Repertorio: ${lower(older.piece.name)}`, how: `De la semana ${older.number}. ${older.piece.how}`, bpm: older.piece.bpm }, { extra: true }), chords: older.chords }
        : task("extra", 10, { name: "Escuchar", how: "Poné un disco de guitarra y elegí un tema. Seguí el pulso con el pie y tratá de distinguir los bajos de la melodía." }, { extra: true, chords: false }),
      task("extra", 10, { name: "Tocar por tocar", how: "Diez minutos sin metrónomo ni objetivo. Inventá, buscá una melodía conocida o tocá lo que más te gusta." }, { extra: true }),
    ];

    return { id, week: w.number, day, unit: w.unit, title, isChallenge: day === 6, tasks: [warm, ...core[day](), ...extras] };
  });
}

/** Semana anterior a repasar: rota entre las últimas ocho para que nada quede olvidado. */
function weekToReview(week: number, day: number): Week | undefined {
  if (week === 1) return undefined;
  const reach = Math.min(week - 1, 8);
  return WEEKS[week - 2 - ((day - 1) % reach)];
}

function lower(s: string) {
  // Los nombres propios y las notas conservan la mayúscula.
  return /^(Do|Re|Mi|Fa|Sol|La (menor|mayor)|Si|Romance|Knockin|Himno|Andantino|Malagueña|La casa|Estudio)\b/.test(s)
    ? s
    : s.charAt(0).toLowerCase() + s.slice(1);
}

export const NODES: PracticeNode[] = WEEKS.flatMap(nodesForWeek);

const nodeById = new Map(NODES.map((n) => [n.id, n]));
const taskById = new Map(NODES.flatMap((n) => n.tasks).map((t) => [t.id, t]));

export const getNode = (id: string) => nodeById.get(id);
export const getTask = (id: string) => taskById.get(id);
