"use client";
import { useEffect, useRef, useState } from "react";
import { WINDOW, candidates, chroma, matchChord, sameSound, type Match } from "@/lib/audio/chroma";
import type { Mic } from "@/lib/audio/mic";
import { ChordTracker, countChanges, type Heard } from "@/lib/audio/tracker";
import { useMic } from "@/lib/audio/useMic";
import { CHORDS } from "@/lib/chords";
import { Camera } from "./Camera";

/** Lee el acorde diez veces por segundo. */
export function useChords(mic: Mic | null, among: string[], onHeard?: (history: Heard[]) => void) {
  const [now, setNow] = useState<Match | null>(null);
  const cb = useRef(onHeard);
  useEffect(() => { cb.current = onHeard; }, [onHeard]);
  const key = among.join();
  useEffect(() => {
    if (!mic) return;
    const tracker = new ChordTracker();
    const list = candidates(key.split(","));
    const id = window.setInterval(() => {
      const x = mic.latest(WINDOW);
      const c = x && chroma(x, mic.rate);
      const m = c ? matchChord(c, list) : null;
      setNow(m && m.score >= 0.72 ? m : null);
      if (tracker.feed(m, mic.ctx.currentTime)) cb.current?.([...tracker.history]);
    }, 100);
    return () => { window.clearInterval(id); setNow(null); };
  }, [mic, key]);
  return now;
}

export function Listen({ chords }: { chords: string[] }) {
  const { mic, start, stop, error, opening } = useMic();
  const [target, setTarget] = useState(chords[0]);
  const [camera, setCamera] = useState(false);
  const [changes, setChanges] = useState(0);
  const now = useChords(mic, chords, (h) =>
    setChanges(h.filter((x, i) => i > 0 && x.id !== h[i - 1].id && chords.some((c) => sameSound(c, x.id))).length));
  const right = now ? sameSound(now.id, target) : false;

  return (
    <section className="tool" aria-label="Escucha">
      <div className="tool-head"><h3>Que te escuche</h3><p>Elegí un acorde, tocalo y dejalo sonar.</p></div>
      <div className="chips" role="group" aria-label="Acorde a practicar">
        {chords.map((c) => <button key={c} className="btn small" aria-pressed={c === target} onClick={() => setTarget(c)}>{CHORDS[c].name}</button>)}
      </div>
      {mic && (
        <p className={`heard ${right ? "ok" : ""}`} role="status">
          {!now ? "Escuchando…" : right ? `Suena ${CHORDS[target].name}` : `Se parece más a ${CHORDS[now.id].name}`}
        </p>
      )}
      {mic && chords.length > 1 && <p className="soft">Acordes seguidos: {changes}</p>}
      {error && <p className="notice" role="alert">{error}</p>}
      <div className="row">
        <button className="btn small" onClick={mic ? stop : start} disabled={opening}>{mic ? "Apagar micrófono" : opening ? "Abriendo…" : "Activar micrófono"}</button>
        <button className="btn small" aria-pressed={camera} onClick={() => setCamera(!camera)}>{camera ? "Apagar cámara" : "Mirar mi mano con la cámara"}</button>
      </div>
      {camera && <Camera chord={target} soundsRight={right} />}
    </section>
  );
}

/** Desafío: cambios limpios entre dos acordes durante un minuto. */
export function ChangesTest({ chords, goal, seconds = 60 }: { chords: [string, string]; goal: number; seconds?: number }) {
  const { mic, start, stop, error, opening } = useMic();
  const [count, setCount] = useState(0);
  const [left, setLeft] = useState(seconds);
  const [result, setResult] = useState<number | null>(null);
  const counter = useRef(0);
  const now = useChords(mic, chords, (h) => { counter.current = countChanges(h, chords); setCount(counter.current); });

  useEffect(() => {
    if (!mic) return;
    const end = Date.now() + seconds * 1000;
    const id = window.setInterval(() => {
      const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) { setResult(counter.current); stop(); }
    }, 200);
    return () => window.clearInterval(id);
  }, [mic, seconds, stop]);

  const begin = () => { counter.current = 0; setCount(0); setResult(null); setLeft(seconds); void start(); };
  return (
    <section className="tool" aria-label="Medición del desafío">
      <div className="tool-head"><h3>Contar los cambios</h3><p>{CHORDS[chords[0]].name} y {CHORDS[chords[1]].name}. Meta: {goal}.</p></div>
      {mic && <div className="score"><strong>{count}</strong><span>cambios, quedan {left} s</span><span className="soft">{now ? `Se oye ${CHORDS[now.id].name}` : "Escuchando…"}</span></div>}
      {result !== null && <p className={`heard ${result >= goal ? "ok" : ""}`} role="status">{result >= goal ? `Superado: ${result} cambios` : `Llegaste a ${result} de ${goal}. Probá otra vez o seguí y repasalo.`}</p>}
      {error && <p className="notice" role="alert">{error}</p>}
      <button className="btn small" onClick={mic ? stop : begin} disabled={opening}>{mic ? "Cancelar" : result === null ? "Empezar a contar" : "Otra vez"}</button>
    </section>
  );
}
