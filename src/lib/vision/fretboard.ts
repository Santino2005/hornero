import { CHORDS } from "../chords";
import { solveHomography, type Point } from "./homography";

/** Medidas de una criolla estándar, en milímetros. x: desde la cejuela; y: 0 en el centro, positivo hacia la primera. */
const SCALE = 650;
const NUT_HALF = 21.5;
const F12_HALF = 26;

export const fretX = (n: number) => SCALE * (1 - 2 ** (-n / 12));
const halfWidth = (x: number) => NUT_HALF + ((F12_HALF - NUT_HALF) * x) / fretX(12);
export const stringY = (string: number, x: number) => halfWidth(x) * ((3.5 - string) / 2.5);

/** Esquinas en orden: sexta en la cejuela, primera en la cejuela, primera en el traste, sexta en el traste. */
export const corners = (fret: number): Point[] => [
  { x: 0, y: stringY(6, 0) }, { x: 0, y: stringY(1, 0) },
  { x: fretX(fret), y: stringY(1, fretX(fret)) }, { x: fretX(fret), y: stringY(6, fretX(fret)) },
];

export const calibrate = (image: Point[], fret: number) => {
  const toBoard = solveHomography(image, corners(fret));
  const toImage = solveHomography(corners(fret), image);
  return toBoard && toImage ? { toBoard, toImage } : null;
};

/** Traste (0 = fuera, detrás de la cejuela) y cuerda, con decimales en la cuerda. */
export function locate(p: Point): { fret: number; string: number } {
  const fret = p.x <= 0 ? 0 : Math.ceil(-12 * Math.log2(Math.max(1e-6, 1 - p.x / SCALE)));
  return { fret, string: 3.5 - (2.5 * p.y) / halfWidth(Math.max(0, p.x)) };
}

/** Traste y cuerda de cada yema (en mm). Las que quedaron lejos del diapasón se omiten, como si no se vieran. */
export function locateTips(tips: Partial<Record<number, Point>>): Partial<Record<1 | 2 | 3 | 4, { fret: number; string: number }>> {
  const near = Object.entries(tips).flatMap(([finger, p]) => {
    if (!p || !(p.x > -40 && p.x < fretX(19))) return [];
    const at = locate(p);
    return at.string > -0.5 && at.string < 7.5 ? [[finger, at]] : [];
  });
  return Object.fromEntries(near);
}

/** Punto donde conviene apoyar: cerca del traste, sin pisarlo. */
export const pressPoint = (string: number, fret: number): Point => {
  const x = fretX(fret - 1) + (fretX(fret) - fretX(fret - 1)) * 0.65;
  return { x, y: stringY(string, x) };
};

export type FingerCheck = { finger: number; string: number; fret: number; ok: boolean; hint: string | null };

/** Compara las yemas (dedos 1 a 4, en mm) con el acorde. Un dedo ausente queda sin juicio. */
export function checkFingers(chordId: string, tips: Partial<Record<number, Point>>): FingerCheck[] {
  const c = CHORDS[chordId];
  const targets = c.frets.flatMap((fret, i) => (fret > 0 ? [{ finger: c.fingers[i], string: 6 - i, fret }] : []));
  // De la cejilla solo se controla la punta del índice, que llega a la cuerda más grave.
  const single = targets.filter((t, i) => targets.findIndex((u) => u.finger === t.finger) === i);
  return single.map((t) => {
    const at = (p?: Point) => {
      if (!p) return null;
      const target = pressPoint(t.string, t.fret);
      const cell = (fretX(t.fret) - fretX(t.fret - 1)) / 2;
      const mid = fretX(t.fret - 1) + cell;
      // El margen cubre el error de la estimación y que la yema está por encima del diapasón.
      return { dx: Math.abs(p.x - mid) <= cell + 7 ? 0 : p.x - mid, ds: locate(p).string - t.string, dist: Math.hypot(p.x - target.x, p.y - target.y) };
    };
    const own = at(tips[t.finger]);
    if (!own) return { ...t, ok: false, hint: null };
    if (own.dx === 0 && Math.abs(own.ds) <= 0.85) return { ...t, ok: true, hint: null };
    const parts: string[] = [];
    if (own.dx) parts.push(own.dx > 0 ? "hacia la cejuela" : "hacia el cuerpo de la guitarra");
    if (Math.abs(own.ds) > 0.85) parts.push(own.ds > 0 ? "hacia las cuerdas agudas" : "hacia las cuerdas graves");
    return { ...t, ok: false, hint: `Dedo ${t.finger}: parece que va un poco más ${parts.join(" y ")} (cuerda ${t.string}, traste ${t.fret}).` };
  });
}
