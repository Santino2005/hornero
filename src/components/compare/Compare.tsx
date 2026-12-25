"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { compareTakes } from "@/lib/reference/compare";
import { deleteReference, loadReferences, saveReference, type SaveResult } from "@/lib/reference/store";
import type { Comparison, Reference, Take } from "@/lib/reference/types";
import { youtubeTitle } from "@/lib/reference/youtube";
import { AnalyzeFile } from "./AnalyzeFile";
import { CaptureTab } from "./CaptureTab";
import { ChooseReference } from "./ChooseReference";
import { FilePick } from "./FilePick";
import { Play } from "./Play";
import { Player, type PlayerHandle, type PlayerStatus, type Source } from "./Player";
import { Result, type NoFingers } from "./Result";

type Stage = "elegir" | "referencia" | "tocar" | "resultado";
type Media = Source & { file?: File };

const SAVE_NOTICE: Record<Exclude<SaveResult, "ok">, string> = {
  full: "Ya tenés 20 referencias guardadas. Esta sirve hasta que cierres la página; para guardar otras, borrá alguna de la lista.",
  unavailable: "No hay lugar para guardar esta referencia en el navegador. Sirve hasta que cierres la página; si querés conservarla, borrá alguna de la lista y volvé a analizarla.",
};

export function Compare() {
  const [stage, setStage] = useState<Stage>("elegir");
  const [saved, setSaved] = useState<Reference[]>([]);
  const [media, setMedia] = useState<Media | null>(null);
  const [title, setTitle] = useState("");
  const [reference, setReference] = useState<Reference | null>(null);
  const [result, setResult] = useState<Comparison | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [ended, setEnded] = useState(0);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [status, setStatus] = useState<PlayerStatus>("loading");
  const [usedCamera, setUsedCamera] = useState(false);
  const player = useRef<PlayerHandle>(null);
  const url = useRef<string | null>(null);
  /** Id del video elegido ahora: una respuesta que llega tarde puede ser de otro. */
  const wanted = useRef<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const seen = useRef<Stage>("elegir");
  const onEnded = useCallback(() => setEnded((n) => n + 1), []);

  useEffect(() => setSaved(loadReferences()), []);
  useEffect(() => () => { if (url.current) URL.revokeObjectURL(url.current); }, []);
  useEffect(() => {
    if (seen.current !== stage) panel.current?.focus({ preventScroll: stage === "elegir" });
    seen.current = stage;
  }, [stage]);

  const swapMedia = (next: Media | null) => {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = next?.kind === "file" ? next.url : null;
    wanted.current = next?.kind === "youtube" ? next.id : null;
    setStatus("loading");
    setMedia(next);
  };
  const fromFile = (file: File): Media => ({ kind: "file", url: URL.createObjectURL(file), hasVideo: !file.type.startsWith("audio/"), file });

  const change = () => { swapMedia(null); setReference(null); setResult(null); setNote(null); setSaved(loadReferences()); setStage("elegir"); };

  const pickYouTube = (id: string) => {
    swapMedia({ kind: "youtube", id });
    setTitle("");
    setStage("referencia");
    // Si mientras tanto la persona escribió un nombre, queda el suyo.
    void youtubeTitle(id).then((t) => { if (t && wanted.current === id) setTitle((old) => old || t); });
  };
  const pickFile = (file: File) => {
    swapMedia(fromFile(file));
    setTitle(file.name.replace(/\.[^.]+$/, ""));
    setStage("referencia");
  };
  const pickSaved = (ref: Reference) => {
    swapMedia(ref.youtubeId ? { kind: "youtube", id: ref.youtubeId } : null);
    setTitle(ref.title);
    setReference(ref);
    setStage("tocar");
  };

  const analyzed = (take: Take, more?: string) => {
    const youtube = media?.kind === "youtube" ? media.id : undefined;
    const ref: Reference = {
      id: `${Date.now()}`, title: title.trim() || (youtube ? "Video de YouTube" : "Referencia"),
      ...(youtube && { youtubeId: youtube }), createdAt: new Date().toISOString(), take,
    };
    const saving = saveReference(ref);
    setReference(ref);
    setNote([more, saving === "ok" ? null : SAVE_NOTICE[saving]].filter(Boolean).join(" ") || null);
    setStage("tocar");
  };
  const played = (mine: Take, camera: boolean) => { setUsedCamera(camera); setResult(compareTakes(reference!.take, mine)); setNote(null); setStage("resultado"); };

  const seek = (seconds: number) => {
    player.current?.seek(seconds);
    player.current?.play();
    player.current?.frame()?.scrollIntoView({ block: "nearest" });
  };

  const playable = Boolean(media) && status === "ready";
  const noFingers: NoFingers = !reference?.take.fingers?.length ? "reference" : usedCamera ? "unseen" : "camera";
  const name = reference?.title ?? title;
  return (
    <>
      {stage === "elegir" && <p className="how">Elegí a alguien tocando la canción. Hornero escucha sus acordes, después te escucha a vos y te dice en qué momentos difieren.</p>}
      {stage !== "elegir" && (
        <div className="ref-head">
          {stage === "referencia"
            ? <label className="ref-name">Nombre <input value={title} maxLength={120} placeholder="Video de YouTube" onChange={(e) => setTitle(e.target.value)} /></label>
            : <p className="ref-title">{name}</p>}
          {stage !== "resultado" && <button className="btn small" onClick={change}>Cambiar la referencia</button>}
        </div>
      )}
      {media && <Player ref={player} source={media} title={name || "video"} onEnded={onEnded} onStatus={setStatus} onVideo={setVideo} />}
      {!media && reference && (
        <div className="ref-missing">
          <p>El archivo de esta referencia no se guarda. Abrilo de nuevo si querés verlo mientras tocás y volver a cada momento.</p>
          <FilePick label="Abrir el archivo" onFile={(f) => swapMedia(fromFile(f))} />
        </div>
      )}
      {note && <p className="notice" role="status">{note}</p>}

      <div ref={panel} tabIndex={-1} className="ref-panel">
        {stage === "elegir" && (
          <ChooseReference saved={saved} onYouTube={pickYouTube} onFile={pickFile} onSaved={pickSaved} onDelete={(id) => setSaved(deleteReference(id))} />
        )}
        {stage === "referencia" && media?.kind === "youtube" && <CaptureTab key={media.id} player={player} status={status} ended={ended} onTake={analyzed} onFile={pickFile} />}
        {stage === "referencia" && media?.kind === "file" && (
          <AnalyzeFile key={media.url} file={media.file!} url={media.url} video={video} onTake={analyzed} onFile={pickFile} />
        )}
        {stage === "tocar" && reference && <Play key={reference.id} reference={reference} player={player} hasMedia={playable} onTake={played} />}
        {stage === "resultado" && result && reference && (
          <Result result={result} noFingers={noFingers} onSeek={playable ? seek : null}
            onAgain={() => { player.current?.pause(); setResult(null); setStage("tocar"); }} onChange={change} />
        )}
      </div>
    </>
  );
}
