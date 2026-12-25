import type { HandLandmarker } from "@mediapipe/tasks-vision";
import { calibrate } from "./fretboard";
import { project, type Point } from "./homography";

const MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
/** Yemas de índice, mayor, anular y meñique en los 21 puntos de MediaPipe. */
const TIPS = [8, 12, 16, 20];

export async function loadHands(video: HTMLVideoElement): Promise<HandLandmarker> {
  const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
  const files = await FilesetResolver.forVisionTasks("/mediapipe");
  const make = (delegate: "GPU" | "CPU") =>
    HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: "VIDEO", numHands: 2 });
  let gpu: HandLandmarker | undefined;
  try {
    gpu = await make("GPU");
    // La primera detección prepara el motor; recién la segunda muestra cuánto tarda de verdad.
    gpu.detectForVideo(video, performance.now());
    const start = performance.now();
    gpu.detectForVideo(video, start);
    if (performance.now() - start < 200) return gpu;
  } catch {
    // Sin WebGL utilizable: sigue con CPU.
  }
  gpu?.close();
  return make("CPU");
}

/** De las manos vistas, las yemas (en mm) de la que está sobre el diapasón. */
export function frettingTips(hands: Point[][], cal: NonNullable<ReturnType<typeof calibrate>>): Record<number, Point> | null {
  let best: { n: number; tips: Point[] } = { n: 1, tips: [] };
  for (const hand of hands) {
    const tips = TIPS.map((i) => project(cal.toBoard, hand[i]));
    const n = tips.filter((t) => t.x > -40 && t.x < 420 && Math.abs(t.y) < 55).length;
    if (n > best.n) best = { n, tips };
  }
  return best.tips.length ? Object.fromEntries(best.tips.map((t, i) => [i + 1, t])) : null;
}
