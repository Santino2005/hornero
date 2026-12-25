"use client";
import { clock } from "@/lib/reference/capture";
import type { Comparison, Moment } from "@/lib/reference/types";

const KIND: Record<Moment["kind"], string> = { acorde: "Acorde", tiempo: "Tiempo", dedos: "Dedos" };
/** Por qué no hay puntaje de dedos: la referencia no los tiene, no se usó la cámara o no se vieron bien. */
export type NoFingers = "reference" | "camera" | "unseen";
const NO_FINGERS: Record<NoFingers, string> = {
  reference: "Esta referencia no tiene dedos registrados.",
  camera: "Para comparar los dedos, prendé la cámara y confirmá los puntos antes de tocar.",
  unseen: "La cámara estuvo prendida, pero no se vieron suficientes dedos en los mismos acordes. Confirmá los puntos antes de tocar y dejá la mano izquierda y el mástil siempre a la vista.",
};
const score = (n: number | null) => (n === null ? "Sin datos" : `${n} de 100`);

function speed(tempo: number | null): string {
  if (tempo === null) return "Sin datos";
  const percent = Math.round(Math.abs(tempo - 1) * 100);
  return percent <= 5 ? "Igual a la referencia" : `${percent} % más ${tempo < 1 ? "lento" : "rápido"}`;
}

export function Result({ result, noFingers, onSeek, onAgain, onChange }: {
  result: Comparison; noFingers: NoFingers;
  /** null si la referencia no se puede reproducir. */
  onSeek: ((seconds: number) => void) | null;
  onAgain(): void; onChange(): void;
}) {
  return (
    <div className="tool">
      <h2>Cómo te fue</h2>
      {result.overall === null ? (
        <p className="notice" role="status">No se oyeron suficientes acordes para comparar. Acercate al micrófono, dejá sonar cada acorde y tocá al menos dos distintos.</p>
      ) : (
        <div className="score ref-score" role="status"><strong>{result.overall}</strong><span>de 100 en general</span></div>
      )}
      <dl className="ref-parts">
        <div><dt>Acordes</dt><dd>{score(result.chords)}</dd></div>
        <div><dt>Tiempos</dt><dd>{score(result.timing)}</dd></div>
        <div><dt>Dedos</dt><dd>{score(result.fingers)}</dd></div>
        <div><dt>Velocidad</dt><dd>{speed(result.tempo)}</dd></div>
      </dl>
      {result.fingers === null && <p className="soft">{NO_FINGERS[noFingers]}</p>}

      {result.moments.length > 0 ? (
        <>
          <h3 className="ref-moments-title">Para corregir</h3>
          <ol className="ref-moments">
            {result.moments.map((m, i) => (
              <li key={i}>
                {onSeek
                  ? <button className="btn small" aria-label={`Ver en ${clock(m.at)}: ${m.text}`} onClick={() => onSeek(m.at)}>{clock(m.at)}</button>
                  : <span className="ref-time">{clock(m.at)}</span>}
                <p><span className="soft">{KIND[m.kind]}</span><br />{m.text}</p>
              </li>
            ))}
          </ol>
        </>
      ) : result.overall !== null && <p className="heard ok">No hay nada puntual para corregir.</p>}
      <div className="row ref-actions">
        <button className="btn primary" onClick={onAgain}>Tocar otra vez</button>
        <button className="btn" onClick={onChange}>Cambiar la referencia</button>
      </div>
    </div>
  );
}
