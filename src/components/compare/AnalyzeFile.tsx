"use client";
import { useEffect, useRef, useState } from "react";
import { analyzeSamples } from "@/lib/reference/analyze";
import { CaptureError, FEW_CHORDS, FingerLog, clock, hasChanges, readFile } from "@/lib/reference/capture";
import type { Take } from "@/lib/reference/types";
import { BoardWatch } from "./BoardWatch";
import { FilePick } from "./FilePick";
import { useKeepFocus } from "./useKeepFocus";

export function AnalyzeFile({ file, url, video, onTake, onFile }: {
  file: File; url: string;
  /** null si es solo audio: no hay dedos que mirar. */
  video: HTMLVideoElement | null;
  onTake(take: Take): void;
  onFile(file: File): void;
}) {
  const [progress, setProgress] = useState<number | null>(null);
  const [take, setTake] = useState<Take | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [watching, setWatching] = useState(false);
  const [seen, setSeen] = useState(0);
  const fingers = useRef(new FingerLog());
  const box = useRef<HTMLDivElement>(null);
  useKeepFocus(box, `${watching}`);

  useEffect(() => {
    const abort = new AbortController();
    const { signal } = abort;
    void (async () => {
      try {
        const { samples, rate } = await readFile(file, url);
        if (signal.aborted) return;
        setProgress(0);
        const found = await analyzeSamples(samples, rate, (p) => { if (!signal.aborted) setProgress(p); }, signal);
        if (signal.aborted) return;
        if (hasChanges(found)) setTake(found);
        else setError(FEW_CHORDS);
      } catch (e) {
        if (!signal.aborted) setError(e instanceof CaptureError ? e.message : "No se pudo analizar el archivo. Probá otra vez o elegí otro.");
      }
    })();
    return () => abort.abort();
  }, [file, url]);

  if (error)
    return <div className="tool"><p className="notice" role="alert">{error}</p><div className="row"><FilePick label="Elegir otro archivo" onFile={onFile} /></div></div>;

  if (!take) {
    const percent = Math.round((progress ?? 0) * 100);
    return (
      <div className="tool">
        <h2>Analizando el archivo</h2>
        <p role="status">{progress === null ? "Leyendo el sonido…" : "Buscando los acordes…"}</p>
        <progress className="ref-progress" max={100} value={progress === null ? undefined : percent} aria-label="Avance del análisis" />
      </div>
    );
  }

  const next = () => onTake({ ...take, fingers: fingers.current.samples() });
  return (
    <div className="tool" ref={box} tabIndex={-1}>
      <h2>Referencia lista</h2>
      <p role="status">Se oyeron {take.chords.length} acordes en {clock(take.duration)}.</p>
      {watching && (
        <>
          <p>Marcá el mástil y después reproducí el video entero. {seen ? `Ya hay ${seen} posiciones registradas.` : "Todavía no se registró ninguna posición."}</p>
          <BoardWatch video={video} onSample={(tips) => {
            if (!video || video.paused) return;
            fingers.current.add(video.currentTime, tips);
            setSeen(fingers.current.size);
          }} />
        </>
      )}
      {!watching && video && <p className="soft">Si en el video se ven la mano izquierda y el mástil todo el tiempo, también podés comparar los dedos.</p>}
      <div className="row">
        <button className="btn primary" onClick={next}>Seguir y tocar</button>
        {!watching && video && <button className="btn" onClick={() => setWatching(true)}>Registrar los dedos</button>}
      </div>
    </div>
  );
}
