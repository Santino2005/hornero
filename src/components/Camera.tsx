"use client";
import type { HandLandmarker } from "@mediapipe/tasks-vision";
import { useEffect, useRef, useState } from "react";
import { deviceError } from "@/lib/audio/mic";
import { CHORDS } from "@/lib/chords";
import { checkFingers, pressPoint } from "@/lib/vision/fretboard";
import { closeHands, loadHands } from "@/lib/vision/hands";
import { project, type Point } from "@/lib/vision/homography";
import { ConfirmCorners, Corners } from "./board/Corners";
import { clamp, defaultQuad, followBoard, quadProblem } from "./board/follow";

const W = 640;

export function Camera({ chord, soundsRight }: { chord: string; soundsRight: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const hands = useRef<HandLandmarker | null>(null);
  const release = useRef<() => void>(() => {});
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"opening" | "calibrate" | "watching">("opening");
  const [error, setError] = useState<string | null>(null);
  const [height, setHeight] = useState(360);
  const [fret, setFret] = useState(12);
  // La imagen se muestra espejada; los puntos se guardan en coordenadas de la imagen real.
  const [quad, setQuad] = useState<Point[]>([]);
  const [hints, setHints] = useState<string[] | null>(null);
  const [placed, setPlaced] = useState(false);
  const [lost, setLost] = useState(false);

  useEffect(() => {
    let alive = true;
    let stream: MediaStream | undefined;
    const stop = () => { stream?.getTracks().forEach((t) => t.stop()); closeHands(hands.current); hands.current = null; };
    release.current = stop;
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
      } catch (e) {
        if (alive) setError(deviceError(e, "cámara"));
        return;
      }
      const v = video.current;
      if (!alive || !v) return stream.getTracks().forEach((t) => t.stop());
      v.srcObject = stream;
      try {
        await v.play();
        const h = Math.round((W * v.videoHeight) / v.videoWidth);
        const lm = await loadHands(v);
        if (!alive) return lm.close();
        hands.current = lm;
        setHeight(h);
        setQuad(defaultQuad({ w: W, h }));
        setState("calibrate");
      } catch {
        if (!alive) return;
        stop();
        setError("No se pudo cargar el detector de manos. Revisá la conexión y volvé a abrir la cámara.");
      }
    })();
    return () => { alive = false; stop(); };
  }, [attempt]);

  const start = useRef<Point[]>([]);
  useEffect(() => {
    if (state !== "watching") return;
    let votes: { hints: string[]; ok: boolean }[] = [];
    return followBoard({
      video: video.current!, size: { w: W, h: height }, start: start.current, fret,
      hands: () => hands.current,
      onLost: (q) => { setLost(true); setQuad(q.map((p) => clamp(p, { w: W, h: height }))); setState("calibrate"); },
      onFail: () => {
        release.current();
        setError("El detector de manos dejó de funcionar. Volvé a abrir la cámara para seguir.");
        setState("opening");
      },
      onHand: (q, cal, tips) => {
        const checks = checkFingers(chord, tips ?? {});
        draw(canvas.current!, q, cal.toImage, chord, checks, tips);
        if (!tips) { votes = []; setHints(null); setPlaced(false); return; }
        // Una indicación aparece solo si se repite en la mayoría de los últimos cuadros.
        votes = [...votes, { hints: checks.flatMap((c) => c.hint ?? []), ok: checks.every((c) => c.ok) }].slice(-8);
        const count = new Map<string, number>();
        votes.flatMap((v) => v.hints).forEach((h) => count.set(h, (count.get(h) ?? 0) + 1));
        const stable = [...count].filter(([, n]) => n >= 6).map(([h]) => h);
        setPlaced(votes.filter((v) => v.ok).length >= 6);
        setHints((old) => (old && old.join() === stable.join() ? old : stable));
      },
    });
  }, [state, chord, fret, height]);

  const begin = () => {
    const problem = quadProblem(quad, fret);
    if (problem) return setError(problem);
    setError(null); setLost(false); setHints(null);
    start.current = quad;
    setState("watching");
  };

  const retry = () => { setError(null); setLost(false); setAttempt((n) => n + 1); };

  if (error && state === "opening") return (
    <div className="notice" role="alert">
      <p>{error}</p>
      <button type="button" className="btn small" onClick={retry}>Volver a abrir la cámara</button>
    </div>
  );
  return (
    <div className="camera">
      <div className="stage" style={{ aspectRatio: `${W} / ${height}` }}>
        <video ref={video} muted playsInline />
        {state === "watching" && <canvas ref={canvas} width={W * 2} height={height * 2} />}
        {state === "opening" && <p role="status">Preparando la cámara…</p>}
        {state === "calibrate" && (
          <Corners quad={quad} size={{ w: W, h: height }} mirrored onMove={(i, p) => setQuad((q) => q.map((old, k) => (k === i ? p : old)))} />
        )}
      </div>
      {state === "calibrate" && (
        <>
          <p>{lost ? "Se perdió de vista el diapasón. Volvé a ubicar los puntos." : "Poné la guitarra como para tocar y llevá cada punto a su lugar: donde la sexta y la primera cuerda cruzan la cejuela y el traste elegido."}</p>
          <ConfirmCorners fret={fret} onFret={setFret} onConfirm={begin} />
        </>
      )}
      {state === "watching" && (
        <>
          <div role="status" className="hints">
            {soundsRight ? <p className="heard ok">Suena bien: esa posición te sirve.</p>
              : hints === null ? <p>No se ve tu mano izquierda sobre el diapasón.</p>
              : placed ? <p>Los dedos parecen en su lugar. Tocá cuerda por cuerda para confirmarlo.</p>
              : hints.length === 0 ? <p>Mirando tu mano. Dejala quieta un momento.</p>
              : <ul>{hints.map((h) => <li key={h}>{h}</li>)}</ul>}
          </div>
          <button className="btn small" onClick={() => { setQuad(start.current); setState("calibrate"); }}>Reubicar los puntos</button>
        </>
      )}
      {error && <p className="notice" role="alert">{error}</p>}
      <p className="soft">La cámara estima los dedos tapados, así que tomá las indicaciones como una ayuda. El video no sale de tu dispositivo.</p>
    </div>
  );
}

function draw(c: HTMLCanvasElement, quad: Point[], toImage: number[], chord: string, checks: ReturnType<typeof checkFingers>, tips: Record<number, Point> | null) {
  const g = c.getContext("2d")!;
  const s = c.width / W;
  const at = (p: Point) => [c.width - p.x * s, p.y * s] as const;
  g.clearRect(0, 0, c.width, c.height);
  g.lineWidth = 3;
  g.strokeStyle = "#e3b368";
  g.beginPath();
  quad.forEach((p, i) => (i ? g.lineTo(...at(p)) : g.moveTo(...at(p))));
  g.closePath();
  g.stroke();
  const dot = (p: Point, r: number, fill: string, label?: number) => {
    const [x, y] = at(p);
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fillStyle = fill;
    g.fill();
    if (label === undefined) return;
    g.fillStyle = "#38200f";
    g.font = `700 ${r * 1.4}px sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(label), x, y);
  };
  CHORDS[chord].frets.forEach((f, i) => {
    if (f <= 0) return;
    const finger = CHORDS[chord].fingers[i];
    dot(project(toImage, pressPoint(6 - i, f)), 15, checks.find((k) => k.finger === finger)?.ok ? "#7fd1bf" : "#fff8e9", finger);
  });
  if (tips) for (const p of Object.values(tips)) dot(project(toImage, p), 6, "#a4532a");
}
