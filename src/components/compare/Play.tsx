"use client";
import { useEffect, useRef, useState } from "react";
import { deviceError } from "@/lib/audio/mic";
import { useMic } from "@/lib/audio/useMic";
import { CHORDS } from "@/lib/chords";
import { LiveTake } from "@/lib/reference/analyze";
import { FingerLog, MAX_SECONDS, clock, stopStream } from "@/lib/reference/capture";
import type { FingerSample, Reference, Take } from "@/lib/reference/types";
import { BoardWatch } from "./BoardWatch";
import type { PlayerHandle } from "./Player";
import { StreamVideo } from "./StreamVideo";
import { useKeepFocus } from "./useKeepFocus";

export function Play({ reference, player, hasMedia, onTake }: {
  reference: Reference; player: React.RefObject<PlayerHandle | null>; hasMedia: boolean; onTake(take: Take, camera: boolean): void;
}) {
  const { mic, start, stop, error, opening } = useMic();
  const [guide, setGuide] = useState(true);
  const [count, setCount] = useState(3);
  const [live, setLive] = useState<{ seconds: number; chord: string | null }>({ seconds: 0, chord: null });
  const [camera, setCamera] = useState<MediaStream | "opening" | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const finish = useRef<(() => void) | null>(null);
  const onFingers = useRef<((tips: FingerSample["tips"]) => void) | null>(null);
  const cameraLive = useRef<MediaStream | null>(null);
  const alive = useRef(true);
  const [unmarked, setUnmarked] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  /** Última vez que BoardWatch siguió el mástil: solo avisa con los puntos confirmados. */
  const markedAt = useRef(-Infinity);
  useKeepFocus(box, mic ? (count > 0 ? "count" : "playing") : opening ? "opening" : "idle");
  const latest = useRef({ onTake, guide: guide && hasMedia, from: 0 });
  useEffect(() => {
    // Un segundo antes del primer acorde, para no arrancar encima.
    latest.current = { onTake, guide: guide && hasMedia, from: Math.max(0, reference.take.chords[0].start - 1) };
  });

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; stopStream(cameraLive.current); };
  }, []);

  useEffect(() => {
    if (!mic) return;
    const { guide, from } = latest.current;
    const p = player.current;
    const take = new LiveTake(mic.rate);
    const fingers = new FingerLog();
    let off = () => {};
    let left = 3;
    setCount(left);
    setLive({ seconds: 0, chord: null });
    p?.pause();

    const done = () => {
      finish.current = null;
      off();
      latest.current.onTake({ ...take.finish(), fingers: fingers.samples() }, Boolean(cameraLive.current));
      stop();
    };
    const id = window.setInterval(() => {
      if (left > 0) {
        setCount(--left);
        if (left > 0) return;
        off = mic.onBlock((block) => take.push(block));
        finish.current = done;
        onFingers.current = (tips) => fingers.add(take.duration, tips);
        if (guide) { p?.mute(true); p?.seek(from); p?.play(); }
        return;
      }
      setLive({ seconds: take.duration, chord: take.currentChord });
      if (take.duration >= MAX_SECONDS) done();
    }, 1000);
    return () => {
      window.clearInterval(id);
      off();
      finish.current = null;
      onFingers.current = null;
      if (guide) { p?.pause(); p?.mute(false); }
    };
  }, [mic, stop, player]);

  const toggleCamera = async () => {
    setCameraError(null);
    setUnmarked(false);
    markedAt.current = -Infinity;
    if (camera) { stopStream(cameraLive.current); cameraLive.current = null; return setCamera(null); }
    setCamera("opening");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
      if (!alive.current) return stopStream(stream);
      cameraLive.current = stream;
      setCamera(stream);
    } catch (e) {
      if (alive.current) { setCamera(null); setCameraError(deviceError(e, "cámara")); }
    }
  };

  const begin = () => {
    if (camera && !unmarked && performance.now() - markedAt.current > 1000) return setUnmarked(true);
    setUnmarked(false);
    void start();
  };

  const seesFingers = Boolean(reference.take.fingers?.length);
  return (
    <div className="tool" ref={box} tabIndex={-1}>
      <h2>Ahora vos</h2>
      {!mic ? (
        <>
          <p>Vas a tener tres segundos para acomodarte. Tocá lo mismo que la referencia, a la velocidad que puedas, y al final tocá Terminar.</p>
          {hasMedia && <label className="check"><input type="checkbox" checked={guide} onChange={(e) => setGuide(e.target.checked)} />Pasar la referencia sin sonido mientras toco</label>}
        </>
      ) : count > 0 ? (
        <div className="score" role="status"><strong>{count}</strong><span>Preparate</span></div>
      ) : (
        <div className="score"><strong>{clock(live.seconds)}</strong><span>{live.chord ? `Se oye ${CHORDS[live.chord]?.name ?? live.chord}` : "Tocá, te estoy escuchando"}</span></div>
      )}
      {error && <p className="notice" role="alert">{error}</p>}
      <div className="row">
        {!mic ? <button className="btn primary" data-focus onClick={begin} disabled={opening || camera === "opening"}>{opening ? "Abriendo el micrófono…" : unmarked ? "Tocar sin los dedos" : "Empezar a tocar"}</button> : (
          <>
            {count === 0 && <button className="btn primary" data-focus onClick={() => finish.current?.()}>Terminar</button>}
            {/* Otra key por fase: si tenía el foco, al empezar pasa a Terminar en vez de quedar en Cancelar. */}
            <button key={count > 0 ? "count" : "playing"} className="btn" data-focus={count > 0 || undefined} onClick={stop}>Cancelar</button>
          </>
        )}
        {seesFingers && !mic && (
          <button className="btn" aria-pressed={Boolean(camera)} disabled={camera === "opening"} onClick={toggleCamera}>
            {camera === "opening" ? "Abriendo la cámara…" : camera ? "Apagar cámara" : "Mirar también mis dedos"}
          </button>
        )}
      </div>
      {unmarked && <p className="notice" role="alert">Falta confirmar los puntos del mástil, así que los dedos no se van a comparar. Tocá "Los puntos están bien" más abajo, o seguí solo con el sonido.</p>}
      {cameraError && <p className="notice" role="alert">{cameraError}</p>}
      {camera && camera !== "opening" && (
        <>
          <p className="ref-hint">Ubicá la cámara para que se vean tu mano izquierda y el mástil todo el tiempo, y marcá los puntos antes de empezar.</p>
          <StreamVideo stream={camera} onVideo={setVideo} />
          <BoardWatch video={video} mirrored onSample={(tips) => { markedAt.current = performance.now(); setUnmarked(false); onFingers.current?.(tips); }} />
        </>
      )}
    </div>
  );
}
