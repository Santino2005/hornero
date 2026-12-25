"use client";
import type { HandLandmarker } from "@mediapipe/tasks-vision";
import { useCallback, useEffect, useRef, useState } from "react";
import { deviceError } from "@/lib/audio/mic";
import { CHORDS } from "@/lib/chords";
import { calibrate, checkFingers, pressPoint } from "@/lib/vision/fretboard";
import { frettingTips, loadHands } from "@/lib/vision/hands";
import { project, type Point } from "@/lib/vision/homography";
import { BoardTracker, toGray } from "@/lib/vision/track";

const W = 640;
const LABELS = ["Sexta cuerda, en la cejuela", "Primera cuerda, en la cejuela", "Primera cuerda, en el traste", "Sexta cuerda, en el traste"];
const SHORT = ["6 cejuela", "1 cejuela", "1 traste", "6 traste"];

export function Camera({ chord, soundsRight }: { chord: string; soundsRight: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const hands = useRef<HandLandmarker | null>(null);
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
        setQuad([{ x: W * 0.8, y: h * 0.42 }, { x: W * 0.8, y: h * 0.58 }, { x: W * 0.3, y: h * 0.6 }, { x: W * 0.3, y: h * 0.4 }]);
        setState("calibrate");
      } catch {
        if (alive) setError("No se pudo cargar el detector de manos. Revisá la conexión y volvé a abrir la cámara.");
      }
    })();
    return () => { alive = false; stream?.getTracks().forEach((t) => t.stop()); hands.current?.close(); hands.current = null; };
  }, []);

  const grab = useCallback(() => {
    const c = document.createElement("canvas");
    c.width = W; c.height = height;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    return () => { ctx.drawImage(video.current!, 0, 0, W, height); return toGray(ctx.getImageData(0, 0, W, height).data, W, height); };
  }, [height]);

  const start = useRef<Point[]>([]);
  useEffect(() => {
    if (state !== "watching") return;
    const v = video.current!;
    const read = grab();
    const tracker = new BoardTracker(read(), start.current);
    let raf = 0;
    let last = 0;
    let lastHands = 0;
    let lostSince = 0;
    let smooth: Record<number, Point> | null = null;
    let votes: { hints: string[]; ok: boolean }[] = [];
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (t - last < 30 || v.readyState < 2 || !hands.current) return;
      last = t;
      const q = tracker.update(read());
      if (!q) {
        lostSince ||= t;
        if (t - lostSince > 1500) { setLost(true); setQuad(tracker.quad); setState("calibrate"); }
        return;
      }
      lostSince = 0;
      // El diapasón se sigue en cada cuadro; la mano, que cuesta más, unas siete veces por segundo.
      if (t - lastHands < 140) return;
      lastHands = t;
      const cal = calibrate(q, fret);
      if (!cal) return;
      const found = hands.current.detectForVideo(v, t).landmarks.map((h) => h.map((p) => ({ x: p.x * W, y: p.y * height })));
      const tips = frettingTips(found, cal);
      smooth = tips && Object.fromEntries(Object.entries(tips).map(([k, p]) => {
        const s = smooth?.[+k];
        return [k, s ? { x: s.x + (p.x - s.x) * 0.4, y: s.y + (p.y - s.y) * 0.4 } : p];
      }));
      const checks = checkFingers(chord, smooth ?? {});
      draw(canvas.current!, q, cal.toImage, chord, checks, smooth);
      if (!smooth) { votes = []; setHints(null); setPlaced(false); return; }
      // Una indicación aparece solo si se repite en la mayoría de los últimos cuadros.
      votes = [...votes, { hints: checks.flatMap((c) => c.hint ?? []), ok: checks.every((c) => c.ok) }].slice(-8);
      const count = new Map<string, number>();
      votes.flatMap((v) => v.hints).forEach((h) => count.set(h, (count.get(h) ?? 0) + 1));
      const stable = [...count].filter(([, n]) => n >= 6).map(([h]) => h);
      setPlaced(votes.filter((v) => v.ok).length >= 6);
      setHints((old) => (old && old.join() === stable.join() ? old : stable));
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [state, chord, fret, height, grab]);

  const move = (i: number, x: number, y: number) =>
    setQuad((q) => q.map((p, k) => (k === i ? { x: Math.max(0, Math.min(W, x)), y: Math.max(0, Math.min(height, y)) } : p)));
  const drag = (i: number) => (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const r = e.currentTarget.parentElement!.getBoundingClientRect();
    move(i, W - ((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * height);
  };
  const nudge = (i: number) => (e: React.KeyboardEvent) => {
    const d = { ArrowLeft: [2, 0], ArrowRight: [-2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key];
    if (!d) return;
    e.preventDefault();
    move(i, quad[i].x + d[0], quad[i].y + d[1]);
  };
  const begin = () => {
    if (!calibrate(quad, fret)) return setError("Los cuatro puntos están alineados. Separalos sobre las esquinas del diapasón.");
    setError(null); setLost(false); setHints(null);
    start.current = quad;
    setState("watching");
  };

  if (error && state === "opening") return <p className="notice" role="alert">{error}</p>;
  return (
    <div className="camera">
      <div className="stage" style={{ aspectRatio: `${W} / ${height}` }}>
        <video ref={video} muted playsInline />
        {state === "watching" && <canvas ref={canvas} width={W * 2} height={height * 2} />}
        {state === "opening" && <p role="status">Preparando la cámara…</p>}
        {state === "calibrate" && (
          <>
            <svg viewBox={`0 0 ${W} ${height}`} aria-hidden="true"><polygon points={quad.map((p) => `${W - p.x},${p.y}`).join(" ")} /></svg>
            {quad.map((p, i) => (
              <button key={i} className="corner" aria-label={`${LABELS[i]}. Mover con las flechas`}
                style={{ left: `${100 - (p.x / W) * 100}%`, top: `${(p.y / height) * 100}%` }}
                onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={drag(i)} onKeyDown={nudge(i)}>
                <span>{SHORT[i]}</span>
              </button>
            ))}
          </>
        )}
      </div>
      {state === "calibrate" && (
        <>
          <p>{lost ? "Se perdió de vista el diapasón. Volvé a ubicar los puntos." : "Poné la guitarra como para tocar y llevá cada punto a su lugar: donde la sexta y la primera cuerda cruzan la cejuela y el traste elegido."}</p>
          <div className="row">
            <label>Traste de referencia{" "}
              <select value={fret} onChange={(e) => setFret(+e.target.value)}>{[5, 7, 9, 12].map((f) => <option key={f}>{f}</option>)}</select>
            </label>
            <button className="btn small primary" onClick={begin}>Los puntos están bien</button>
          </div>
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
