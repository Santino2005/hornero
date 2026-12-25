"use client";
import type { HandLandmarker } from "@mediapipe/tasks-vision";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { FingerSample } from "@/lib/reference/types";
import { locateTips } from "@/lib/vision/fretboard";
import { closeHands, loadHands } from "@/lib/vision/hands";
import { project, type Point } from "@/lib/vision/homography";
import { ConfirmCorners, Corners } from "../board/Corners";
import { clamp, defaultQuad, followBoard, quadProblem, type Size } from "../board/follow";
import "../board/board.css";

const LONG_SIDE = 640;
const EMPTY_EVERY = 140;

type View = { size: Size | null; quad: Point[]; phase: "calibrate" | "watching"; note: string | null };
type Overlay = { quad: Point[]; tips: Point[] };
const WAITING: View = { size: null, quad: [], phase: "calibrate", note: null };

function sizeOf(v: HTMLVideoElement): Size | null {
  if (!v.videoWidth || !v.videoHeight) return null;
  const s = LONG_SIDE / Math.max(v.videoWidth, v.videoHeight);
  return { w: Math.round(v.videoWidth * s), h: Math.round(v.videoHeight * s) };
}

/** Un stream cambia de resolución sin cambiar de forma; el redondeo no obliga a marcar de nuevo. */
const sameShape = (a: Size | null, b: Size | null) => a === b || (!!a && !!b && Math.abs(a.w - b.w) <= 4 && Math.abs(a.h - b.h) <= 4);

/** Marca y sigue el mástil sobre un video ajeno, y avisa dónde está cada dedo. */
export function BoardWatch({ video, mirrored = false, onSample }: { video: HTMLVideoElement | null; mirrored?: boolean; onSample: (tips: FingerSample["tips"]) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const hands = useRef<HandLandmarker | null>(null);
  const overlay = useRef<Overlay | null>(null);
  const start = useRef<Point[]>([]);
  const [detector, setDetector] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<View>(WAITING);
  const [fret, setFret] = useState(12);
  const [error, setError] = useState<string | null>(null);
  const [handSeen, setHandSeen] = useState(false);
  const { size, quad, phase, note } = view;

  const [shown, setShown] = useState(video);
  if (shown !== video) { setShown(video); setView(WAITING); setError(null); }

  useEffect(() => {
    let alive = true;
    let mine: HandLandmarker | undefined;
    // Una imagen vacía alcanza para preparar el motor sin esperar al video.
    const blank = document.createElement("canvas");
    blank.width = LONG_SIDE; blank.height = 360;
    blank.getContext("2d")!.fillRect(0, 0, blank.width, blank.height);
    loadHands(blank).then(
      (lm) => {
        if (!alive) return lm.close();
        mine = hands.current = lm;
        setDetector("ready");
      },
      () => { if (alive) setDetector("error"); },
    );
    return () => { alive = false; hands.current = null; closeHands(mine); };
  }, [attempt]);

  useEffect(() => {
    if (!video) return;
    const measure = () => {
      const next = sizeOf(video);
      setView((v) => sameShape(v.size, next) ? v : {
        size: next, quad: next ? defaultQuad(next) : [], phase: "calibrate",
        note: v.phase === "watching" ? "Cambió la forma de la imagen. Volvé a ubicar los puntos." : null,
      });
    };
    const clear = () => setView(WAITING);
    measure();
    video.addEventListener("loadedmetadata", measure);
    video.addEventListener("resize", measure);
    video.addEventListener("emptied", clear);
    return () => {
      video.removeEventListener("loadedmetadata", measure);
      video.removeEventListener("resize", measure);
      video.removeEventListener("emptied", clear);
    };
  }, [video]);

  // La vista previa se copia siempre, también en pausa: así se ve el cuadro elegido para marcar.
  useEffect(() => {
    if (!video || !size) return;
    const g = canvas.current!.getContext("2d")!;
    let raf = 0;
    let last = 0;
    const paint = (t: number) => {
      raf = requestAnimationFrame(paint);
      if (t - last < 30 || video.readyState < 2) return;
      last = t;
      const k = g.canvas.width / size.w;
      g.setTransform(mirrored ? -k : k, 0, 0, k, mirrored ? g.canvas.width : 0, 0);
      g.drawImage(video, 0, 0, size.w, size.h);
      if (overlay.current) drawOverlay(g, overlay.current);
    };
    raf = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(raf);
  }, [video, size, mirrored]);

  const emit = useEffectEvent((tips: FingerSample["tips"]) => onSample(tips));
  const watching = phase === "watching";
  useEffect(() => {
    if (!watching || !video || !size) return;
    let lastEmpty = 0;
    let misses = 0;
    const seen = (yes: boolean) => {
      misses = yes ? 0 : misses + 1;
      // El texto espera a varias ausencias seguidas para no titilar.
      if (yes || misses === 8) setHandSeen(yes);
    };
    const stop = followBoard({
      video, size, fret, start: start.current,
      hands: () => hands.current,
      onBoard: (q, t) => {
        overlay.current = q && { quad: q, tips: overlay.current?.tips ?? [] };
        if (q || t - lastEmpty < EMPTY_EVERY) return;
        lastEmpty = t;
        seen(false);
        emit({});
      },
      onHand: (q, cal, tips) => {
        overlay.current = { quad: q, tips: Object.values(tips ?? {}).map((p) => project(cal.toImage, p)) };
        const found = locateTips(tips ?? {});
        seen(Object.keys(found).length > 0);
        emit(found);
      },
      onLost: (q) => setView((v) => ({
        ...v, quad: q.map((p) => clamp(p, size)), phase: "calibrate",
        note: "Se perdió de vista el mástil, quizás por un salto o un cambio de plano. Pausá el video donde se vea bien y volvé a ubicar los puntos.",
      })),
      onFail: () => {
        const now = overlay.current?.quad ?? start.current;
        hands.current = null;
        setDetector("error");
        setView((v) => ({ ...v, quad: now.map((p) => clamp(p, size)), phase: "calibrate", note: "El detector de manos se cortó. Cuando vuelva a cargar, revisá los puntos y confirmalos." }));
      },
    });
    const hide = () => { overlay.current = null; };
    video.addEventListener("seeking", hide);
    return () => { stop(); hide(); video.removeEventListener("seeking", hide); };
  }, [watching, video, size, fret]);

  const begin = () => {
    const problem = quadProblem(quad, fret);
    setError(problem);
    if (problem) return;
    start.current = quad;
    setHandSeen(false);
    setView((v) => ({ ...v, phase: "watching", note: null }));
  };
  const relocate = () => {
    const now = overlay.current?.quad ?? start.current;
    setView((v) => ({ ...v, quad: v.size ? now.map((p) => clamp(p, v.size!)) : [], phase: "calibrate", note: null }));
  };
  const retry = () => { setDetector("loading"); setAttempt((n) => n + 1); };

  return (
    <div className="camera">
      <div className="stage board-preview" style={{ aspectRatio: size ? `${size.w} / ${size.h}` : "16 / 9", "--ratio": size ? size.w / size.h : 16 / 9 } as React.CSSProperties}>
        {size ? <canvas ref={canvas} width={size.w * 2} height={size.h * 2} /> : <p role="status">{video ? "Esperando la imagen del video…" : "Acá vas a ver el video para marcar el mástil."}</p>}
        {size && !watching && (
          <Corners quad={quad} size={size} mirrored={mirrored} onMove={(i, p) => setView((v) => ({ ...v, quad: v.quad.map((old, k) => (k === i ? p : old)) }))} />
        )}
      </div>
      {detector === "loading" && <p role="status">Preparando el detector de manos. La primera vez puede tardar; mientras tanto, ubicá los puntos.</p>}
      {detector === "error" && (
        <div className="notice" role="alert">
          <p>No se pudo cargar el detector de manos. Revisá la conexión y probá de nuevo, o seguí sin registrar los dedos.</p>
          <button type="button" className="btn small" onClick={retry}>Probar de nuevo</button>
        </div>
      )}
      {size && !watching && (
        <>
          <p role={note ? "status" : undefined}>{note ?? "Pausá el video donde se vea bien el mástil y llevá cada punto a su lugar: donde la sexta y la primera cuerda cruzan la cejuela y el traste elegido."}</p>
          <ConfirmCorners fret={fret} onFret={setFret} onConfirm={begin} disabled={detector !== "ready"} />
        </>
      )}
      {size && watching && (
        <>
          {detector === "ready" && <p role="status">{handSeen ? "Registrando los dedos." : "Todavía no se ve la mano sobre el mástil."}</p>}
          <button type="button" className="btn small" onClick={relocate}>Reubicar los puntos</button>
        </>
      )}
      {error && !watching && <p className="notice" role="alert">{error}</p>}
      <p className="soft">La posición de los dedos es una estimación. El video no sale de tu dispositivo.</p>
    </div>
  );
}

/** Dibuja en coordenadas de la imagen; el espejado ya está en la transformación del canvas. */
function drawOverlay(g: CanvasRenderingContext2D, { quad, tips }: Overlay) {
  g.lineWidth = 1.5;
  g.strokeStyle = "#e3b368";
  g.beginPath();
  quad.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.closePath();
  g.stroke();
  for (const p of tips) {
    g.beginPath();
    g.arc(p.x, p.y, 4, 0, 7);
    g.fillStyle = "#a4532a";
    g.fill();
    g.strokeStyle = "#fff8e9";
    g.stroke();
  }
}
