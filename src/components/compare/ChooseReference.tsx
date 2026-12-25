"use client";
import { useEffect, useRef, useState } from "react";
import { youtubeId } from "@/lib/reference/youtube";
import { clock } from "@/lib/reference/capture";
import type { Reference } from "@/lib/reference/types";
import { FilePick } from "./FilePick";

type Props = {
  saved: Reference[];
  onYouTube(id: string): void;
  onFile(file: File): void;
  onSaved(ref: Reference): void;
  onDelete(id: string): void;
};

export function ChooseReference({ saved, onYouTube, onFile, onSaved, onDelete }: Props) {
  const [link, setLink] = useState("");
  const [bad, setBad] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);

  const box = useRef<HTMLDivElement>(null);
  /** Referencia sobre la que se preguntó: su botón Borrar recupera el foco, o el título si ya no está. */
  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (asking) { asked.current = asking; return; }
    if (!asked.current) return;
    const back = box.current?.querySelector<HTMLElement>(`[data-delete="${CSS.escape(asked.current)}"]`) ?? box.current?.querySelector<HTMLElement>("#ref-saved");
    asked.current = null;
    (back ?? box.current)?.focus();
  }, [asking]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const id = youtubeId(link);
    setBad(!id);
    if (id) onYouTube(id);
  };

  return (
    <div ref={box} tabIndex={-1}>
      <form className="ref-link" onSubmit={submit} noValidate>
        <label htmlFor="ref-link">Link de YouTube</label>
        <div className="row">
          <input id="ref-link" type="url" inputMode="url" autoComplete="off" placeholder="https://www.youtube.com/watch?v=…" value={link}
            aria-invalid={bad} aria-describedby={bad ? "ref-link-error" : undefined} onChange={(e) => { setLink(e.target.value); setBad(false); }} />
          <button className="btn primary">Usar este video</button>
        </div>
        {bad && <p id="ref-link-error" className="notice" role="alert">Ese no es un link de un video de YouTube. Abrí el video, tocá Compartir y pegá acá el link que te da.</p>}
      </form>

      <section className="tool" aria-labelledby="ref-file">
        <div className="tool-head"><h2 id="ref-file">O un archivo tuyo</h2><p>Video o audio de hasta 10 minutos. No se sube a ningún lado.</p></div>
        <div className="row"><FilePick label="Elegir archivo" onFile={onFile} /></div>
      </section>

      {saved.length > 0 && (
        <section className="tool" aria-labelledby="ref-saved">
          <h2 id="ref-saved" tabIndex={-1}>Tus referencias</h2>
          <ul className="ref-saved">
            {saved.map((r) => (
              <li key={r.id}>
                <p><strong>{r.title}</strong><br /><span className="soft">{r.youtubeId ? "YouTube" : "Archivo"}, {clock(r.take.duration)}{r.take.fingers?.length ? ", con dedos" : ""}</span></p>
                <div className="row">
                  {asking === r.id ? (
                    <>
                      <button className="btn small" autoFocus onClick={() => setAsking(null)}>Conservar</button>
                      <button className="btn small primary" onClick={() => { setAsking(null); onDelete(r.id); }}>Sí, borrar</button>
                    </>
                  ) : (
                    <>
                      <button className="btn small" data-delete={r.id} aria-label={`Borrar ${r.title}`} onClick={() => setAsking(r.id)}>Borrar</button>
                      <button className="btn small primary" aria-label={`Tocar ${r.title}`} onClick={() => onSaved(r)}>Tocar</button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
