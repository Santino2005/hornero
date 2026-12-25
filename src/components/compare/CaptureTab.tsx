"use client";
import { useEffect, useRef, useState } from "react";
import { CHORDS } from "@/lib/chords";
import { CaptureError, FEW_CHORDS, MAX_SECONDS, VideoTake, canShareTab, clock, hasChanges, shareTab, tapStream, type Tap } from "@/lib/reference/capture";
import type { FingerSample, Take } from "@/lib/reference/types";
import { BoardWatch } from "./BoardWatch";
import { FilePick } from "./FilePick";
import type { PlayerHandle, PlayerStatus } from "./Player";
import { StreamVideo } from "./StreamVideo";
import { useKeepFocus } from "./useKeepFocus";

type Phase = "idle" | "sharing" | "calibrating" | "recording";
type Shared = { tap: Tap; stream: MediaStream; cropped: boolean };

/** Escucha un video de YouTube compartiendo esta pestaña: el iframe es de otro origen y no se puede leer de otra forma. */
export function CaptureTab({ player, status, ended, onTake, onFile }: {
  player: React.RefObject<PlayerHandle | null>;
  status: PlayerStatus;
  /** Cambia cada vez que el video llega al final. */
  ended: number;
  onTake(take: Take, note?: string): void;
  onFile(file: File): void;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [withFingers, setWithFingers] = useState(false);
  const [shared, setShared] = useState<Shared | null>(null);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [live, setLive] = useState<{ seconds: number; chord: string | null; silent: boolean; stalled: boolean } | null>(null);
  const [restarted, setRestarted] = useState(false);
  const [unmarked, setUnmarked] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const watch = useRef(0);
  /** Última vez que BoardWatch siguió el mástil: solo avisa con los puntos confirmados. */
  const markedAt = useRef(-Infinity);
  useKeepFocus(box, phase);
  const alive = useRef(true);
  const current = useRef<Shared | null>(null);
  const finish = useRef<((note?: string) => void) | null>(null);
  const onFingers = useRef<((tips: FingerSample["tips"]) => void) | null>(null);

  const release = () => { window.clearInterval(watch.current); current.current?.tap.stop(); current.current = null; finish.current = null; onFingers.current = null; };
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; release(); };
  }, []);
  useEffect(() => { if (ended) finish.current?.(); }, [ended]);

  const reset = (message: string | null) => { release(); setShared(null); setLive(null); setRestarted(false); setUnmarked(false); setPhase("idle"); setError(message); };

  const share = async () => {
    setError(null);
    setPhase("sharing");
    try {
      const { stream, cropped } = await shareTab(player.current?.frame() ?? null);
      const tap = await tapStream(stream);
      if (!alive.current) return tap.stop();
      const next = { tap, stream, cropped };
      current.current = next;
      setShared(next);
      stream.getTracks().forEach((t) => t.addEventListener("ended", () => {
        if (current.current !== next || !alive.current) return;
        if (finish.current) finish.current("Se dejó de compartir la pestaña, así que la referencia llega hasta ahí.");
        else reset("Se dejó de compartir la pestaña. Compartila otra vez para seguir.");
      }));
      if (withFingers && cropped) setPhase("calibrating");
      else {
        if (withFingers) setError("Los dedos no se pueden mirar porque no se compartió esta pestaña, o el navegador no permite recortarla. Se escucha solo el sonido.");
        record(next);
      }
    } catch (e) {
      if (alive.current) reset(e instanceof CaptureError ? e.message : "No se pudo escuchar la pestaña. Recargá la página y probá otra vez, o subí el archivo.");
    }
  };

  const record = ({ tap }: Shared) => {
    const take = new VideoTake(tap.rate);
    const p = player.current!;
    let shownAt = 0;
    let movedAt = performance.now();

    const show = () => setLive({
      seconds: take.duration, chord: take.chord, silent: take.silent && take.duration > 5,
      stalled: performance.now() - movedAt > 5000,
    });
    const done = (note?: string) => {
      finish.current = null;
      off();
      p.pause();
      const heard = take.finish();
      if (take.silent) return reset("No llegó sonido. Dale play al video, subí su volumen y, al compartir, elegí esta misma pestaña con su audio.");
      if (!hasChanges(heard)) return reset(FEW_CHORDS);
      release();
      onTake(heard, note);
    };

    const off = tap.onBlock((block) => {
      if (!p.playing()) return;
      const speed = p.speed();
      if (speed !== 1) p.normalSpeed();
      const state = take.push(block, p.time(), speed);
      if (state === "wait") return;
      if (state === "keep") return done(speed !== 1
        ? "Cambió la velocidad del video, así que la referencia llega hasta ese momento. Dejalo en velocidad normal mientras se escucha."
        : "El video saltó a otra parte, así que la referencia llega hasta ese momento.");
      movedAt = performance.now();
      if (state === "restart") { setRestarted(true); shownAt = 0; return show(); }
      if (take.duration - shownAt > 0.25) { shownAt = take.duration; show(); }
      if (take.duration >= MAX_SECONDS) done("Se llegó al máximo de 10 minutos.");
    });
    // Con el video quieto no se procesa ningún bloque: este reloj es el que avisa.
    watch.current = window.setInterval(show, 1000);
    finish.current = done;
    onFingers.current = (tips) => { if (p.playing()) take.addFingers(tips); };
    setRestarted(false);
    show();
    setPhase("recording");
    p.mute(false);
    p.play();
  };

  if (!canShareTab())
    return (
      <div className="tool">
        <h2>Acá no se puede escuchar YouTube</h2>
        <p>Este navegador no comparte el sonido de una pestaña. Abrí Hornero en una computadora con Chrome o Edge, o subí un archivo con la misma canción.</p>
        <div className="row"><FilePick label="Elegir archivo" onFile={onFile} /></div>
      </div>
    );

  return (
    <div className="tool" ref={box} tabIndex={-1}>
      <h2>Escuchar el video</h2>
      {(phase === "idle" || phase === "sharing") && status === "loading" && <p role="status" className="soft">Esperando que cargue el video…</p>}
      {(phase === "idle" || phase === "sharing") && (
        <>
          <p>Ubicá el video donde empieza la parte que querés tocar. Después compartí esta misma pestaña con su audio: el video arranca solo y Hornero lo escucha.</p>
          <label className="check"><input type="checkbox" checked={withFingers} disabled={phase === "sharing"} onChange={(e) => setWithFingers(e.target.checked)} />
            Mirar también los dedos. Sirve si en el video se ven la mano izquierda y el mástil todo el tiempo.</label>
          <div className="row"><button className="btn primary" data-focus disabled={phase === "sharing" || status !== "ready"} onClick={share}>{phase === "sharing" ? "Esperando que compartas…" : "Compartir y escuchar"}</button></div>
        </>
      )}
      {phase === "calibrating" && (
        <>
          <p>Marcá el mástil sobre la copia del video. Después volvé el original a donde empieza la parte que querés y dejalo siempre a la vista.</p>
          <div className="row">
            <button className="btn primary" data-focus onClick={() => {
              if (!unmarked && performance.now() - markedAt.current > 1000) return setUnmarked(true);
              setUnmarked(false);
              record(shared!);
            }}>{unmarked ? "Escuchar sin los dedos" : "Empezar a escuchar"}</button>
            <button className="btn" onClick={() => reset(null)}>Cancelar</button>
          </div>
          {unmarked && <p className="notice" role="alert">Falta confirmar los puntos del mástil, así que los dedos no se van a registrar. Tocá "Los puntos están bien" más abajo, o seguí solo con el sonido.</p>}
        </>
      )}
      {phase === "recording" && live && (
        <>
          <div className="score"><strong>{clock(live.seconds)}</strong><span>{live.chord ? `Se oye ${CHORDS[live.chord]?.name ?? live.chord}` : "Escuchando el video…"}</span></div>
          {live.stalled && <p className="notice" role="status">El video no avanza. Dale play y dejalo en velocidad normal; si está cargando o muestra un aviso, esperá a que siga. Si no arranca, cancelá y recargá la página.</p>}
          {restarted && <p className="notice" role="status">El video saltó, mostró un aviso o cambió de velocidad, así que se empezó a escuchar de nuevo desde ahí, a velocidad normal.</p>}
          {live.silent && <p className="notice" role="status">Todavía no llega sonido. Subí el volumen dentro del video. Si sigue igual, cancelá y compartí esta misma pestaña con su audio.</p>}
          <div className="row">
            <button className="btn primary" data-focus onClick={() => finish.current?.()}>Terminar acá</button>
            <button className="btn" onClick={() => { player.current?.pause(); reset(null); }}>Cancelar</button>
          </div>
        </>
      )}
      {error && <p className="notice" role="alert">{error}</p>}
      {shared?.cropped && withFingers && (phase === "calibrating" || phase === "recording") && (
        <>
          <StreamVideo stream={shared.stream} onVideo={setVideo} />
          <BoardWatch video={video} onSample={(tips) => { markedAt.current = performance.now(); setUnmarked(false); onFingers.current?.(tips); }} />
        </>
      )}
    </div>
  );
}
