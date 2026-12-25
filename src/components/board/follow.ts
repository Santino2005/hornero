import type { HandLandmarker } from "@mediapipe/tasks-vision";
import { calibrate } from "@/lib/vision/fretboard";
import { frettingTips } from "@/lib/vision/hands";
import type { Point } from "@/lib/vision/homography";
import { BoardTracker, isConvex, toGray } from "@/lib/vision/track";

export type Size = { w: number; h: number };
export type Tips = Record<number, Point>;
export type Cal = NonNullable<ReturnType<typeof calibrate>>;

/** Puntos iniciales, cerca de donde suele quedar el mástil. */
export const defaultQuad = ({ w, h }: Size): Point[] =>
  [{ x: w * 0.8, y: h * 0.42 }, { x: w * 0.8, y: h * 0.58 }, { x: w * 0.3, y: h * 0.6 }, { x: w * 0.3, y: h * 0.4 }];

/** Los puntos siempre adentro de la imagen, para que se puedan agarrar. */
export const clamp = (p: Point, { w, h }: Size): Point => ({ x: Math.max(0, Math.min(w, p.x)), y: Math.max(0, Math.min(h, p.y)) });

export function quadProblem(quad: Point[], fret: number): string | null {
  if (!calibrate(quad, fret)) return "Los cuatro puntos están alineados. Separalos sobre las esquinas del diapasón.";
  if (!isConvex(quad)) return "Los puntos están cruzados. Revisá que cada uno esté en la cuerda y el lugar que dice su etiqueta.";
  return null;
}

type Options = {
  video: HTMLVideoElement;
  size: Size;
  start: Point[];
  fret: number;
  hands: () => HandLandmarker | null;
  /** En cada cuadro analizado; null mientras no se encuentra el diapasón. */
  onBoard?: (quad: Point[] | null, t: number) => void;
  /** Unas siete veces por segundo, con las yemas en milímetros o null si no hay mano. */
  onHand: (quad: Point[], cal: Cal, tips: Tips | null) => void;
  /** Una sola vez, si el diapasón no aparece por un segundo y medio. */
  onLost: (last: Point[]) => void;
  /** Una sola vez, si el detector de manos se rompe andando. */
  onFail: () => void;
};

/** Sigue el diapasón y la mano sobre un video. Devuelve cómo frenarlo. */
export function followBoard({ video, size: { w, h }, start, fret, hands, onBoard, onHand, onLost, onFail }: Options): () => void {
  const work = document.createElement("canvas");
  work.width = w; work.height = h;
  const ctx = work.getContext("2d", { willReadFrequently: true })!;
  const read = () => { ctx.drawImage(video, 0, 0, w, h); return toGray(ctx.getImageData(0, 0, w, h).data, w, h); };
  let tracker: BoardTracker | null = null;
  let raf = 0;
  let last = 0;
  let lastHands = 0;
  let lostSince = 0;
  let smooth: Tips | null = null;

  const loop = (t: number) => {
    raf = requestAnimationFrame(loop);
    if (t - last < 30) return;
    if (video.readyState < 2) { lostSince = 0; return; }
    // Se arma aunque el video esté en pausa: los puntos valen para el cuadro que se ve ahora.
    tracker ??= new BoardTracker(read(), start);
    if (video.paused || video.ended || !hands()) { lostSince = 0; return; }
    last = t;
    const quad = tracker.update(read());
    onBoard?.(quad, t);
    if (!quad) {
      smooth = null;
      lostSince ||= t;
      if (t - lostSince > 1500) { cancelAnimationFrame(raf); onLost(tracker.quad); }
      return;
    }
    lostSince = 0;
    // El diapasón se sigue en cada cuadro; la mano, que cuesta más, unas siete veces por segundo.
    if (t - lastHands < 140) return;
    lastHands = t;
    const cal = calibrate(quad, fret);
    if (!cal) return;
    let landmarks;
    try {
      landmarks = hands()!.detectForVideo(video, t).landmarks;
    } catch {
      cancelAnimationFrame(raf);
      return onFail();
    }
    const found = landmarks.map((hand) => hand.map((p) => ({ x: p.x * w, y: p.y * h })));
    const tips = frettingTips(found, cal);
    smooth = tips && Object.fromEntries(Object.entries(tips).map(([k, p]) => {
      const s = smooth?.[+k];
      return [k, s ? { x: s.x + (p.x - s.x) * 0.4, y: s.y + (p.y - s.y) * 0.4 } : p];
    }));
    onHand(quad, cal, smooth);
  };
  raf = requestAnimationFrame(loop);
  return () => cancelAnimationFrame(raf);
}
