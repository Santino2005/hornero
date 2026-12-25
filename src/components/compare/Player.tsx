"use client";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { ENDED, PLAYING, loadYouTube, youtubeError, type YTPlayer } from "@/lib/reference/youtube";

export type Source = { kind: "youtube"; id: string } | { kind: "file"; url: string; hasVideo: boolean };

/** Lo mismo para YouTube y para un archivo, así el resto no distingue. */
export type PlayerHandle = {
  time(): number;
  playing(): boolean;
  /** 1 = velocidad normal. */
  speed(): number;
  normalSpeed(): void;
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  mute(on: boolean): void;
  /** Lo que se ve en la página, para recortar la captura. */
  frame(): HTMLElement | null;
};

export type PlayerStatus = "loading" | "ready" | "error";

type Props = { source: Source; title: string; ref: Ref<PlayerHandle>; onEnded(): void; onStatus(status: PlayerStatus): void; onVideo?(el: HTMLVideoElement | null): void };

export function Player({ source, ...rest }: Props) {
  return source.kind === "youtube" ? <YouTube key={source.id} id={source.id} {...rest} /> : <LocalFile key={source.url} source={source} {...rest} />;
}

function YouTube({ id, title, ref, onEnded, onStatus }: Omit<Props, "source" | "onVideo"> & { id: string }) {
  const box = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const state = useRef(-1);
  const speed = useRef(1);
  const ended = useRef(onEnded);
  const [error, setError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  useEffect(() => { ended.current = onEnded; }, [onEnded]);

  useEffect(() => {
    let alive = true;
    let made: YTPlayer | null = null;
    const fail = (message: string) => { if (!alive) return; window.clearTimeout(late); setSlow(false); setError(message); onStatus("error"); };
    // Un bloqueador puede frenar el iframe sin que la API avise.
    const late = window.setTimeout(() => setSlow(true), 8000);
    onStatus("loading");
    // La API reemplaza el elemento por el iframe, así que React no tiene que conocerlo.
    const slot = document.createElement("div");
    box.current!.append(slot);
    loadYouTube().then((yt) => {
      if (!alive) return;
      made = new yt.Player(slot, {
        videoId: id, host: "https://www.youtube-nocookie.com", width: "100%", height: "100%",
        playerVars: { rel: 0, playsinline: 1, origin: window.location.origin },
        events: {
          onReady: () => {
            if (!alive) return;
            window.clearTimeout(late);
            setSlow(false);
            player.current = made;
            speed.current = made!.getPlaybackRate();
            onStatus("ready");
          },
          onPlaybackRateChange: ({ data }) => { speed.current = data; },
          onStateChange: ({ data }) => { state.current = data; if (data === ENDED) ended.current(); },
          onError: ({ data }) => fail(youtubeError(data)),
        },
      });
    }).catch(() => fail("No se pudo cargar YouTube. Revisá la conexión o si algo lo bloquea, y recargá la página. También podés cambiar la referencia por un archivo."));
    const el = box.current!;
    return () => { alive = false; window.clearTimeout(late); player.current = null; made?.destroy(); el.replaceChildren(); };
  }, [id, onStatus]);

  useImperativeHandle(ref, () => ({
    time: () => player.current?.getCurrentTime() ?? 0,
    playing: () => state.current === PLAYING,
    speed: () => speed.current,
    normalSpeed: () => player.current?.setPlaybackRate(1),
    play: () => { player.current?.setPlaybackRate(1); player.current?.playVideo(); },
    pause: () => player.current?.pauseVideo(),
    seek: (s) => player.current?.seekTo(s, true),
    mute: (on) => (on ? player.current?.mute() : player.current?.unMute()),
    frame: () => box.current,
  }), []);

  return (
    <div className="ref-player">
      <div className="video-frame" ref={box} role="group" aria-label={`Video de referencia: ${title}`} />
      {error && <p className="notice" role="alert">{error}</p>}
      {slow && <p className="notice" role="status">YouTube tarda más de lo normal. Revisá la conexión o si una extensión lo bloquea; si no aparece, recargá la página o usá un archivo.</p>}
      <p className="soft"><a href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noreferrer">Abrir en YouTube</a></p>
    </div>
  );
}

function LocalFile({ source, title, ref, onEnded, onStatus, onVideo }: Omit<Props, "source"> & { source: Extract<Source, { kind: "file" }> }) {
  const media = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!source.hasVideo) return;
    onVideo?.(media.current);
    return () => onVideo?.(null);
  }, [source, onVideo]);

  useImperativeHandle(ref, () => ({
    time: () => media.current?.currentTime ?? 0,
    speed: () => media.current?.playbackRate ?? 1,
    normalSpeed: () => { if (media.current) media.current.playbackRate = 1; },
    playing: () => Boolean(media.current && !media.current.paused),
    play: () => { const m = media.current; if (m) { m.playbackRate = 1; void m.play().catch(() => {}); } },
    pause: () => media.current?.pause(),
    seek: (s) => { if (media.current) media.current.currentTime = s; },
    mute: (on) => { if (media.current) media.current.muted = on; },
    frame: () => media.current,
  }), []);

  const props = { ref: media, src: source.url, controls: true, onEnded, onLoadedMetadata: () => onStatus("ready"), onError: () => { setError(true); onStatus("error"); }, "aria-label": `Referencia: ${title}` };
  return (
    <div className="ref-player">
      {source.hasVideo ? <video {...props} playsInline /> : <audio {...props} />}
      {error && <p className="notice" role="alert">Este navegador no puede reproducir ese archivo. Convertilo a MP4 o MP3 y volvé a elegirlo.</p>}
    </div>
  );
}
