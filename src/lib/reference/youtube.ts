/** Saca el id de un link de YouTube, o null si no lo es. Acepta el link sin https. */
export function youtubeId(text: string): string | null {
  const raw = text.trim();
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  const [first, second] = url.pathname.split("/").filter(Boolean);
  const id = host === "youtu.be" ? first
    : host !== "youtube.com" && host !== "youtube-nocookie.com" ? null
    : first === "watch" ? url.searchParams.get("v")
    : ["shorts", "embed", "live", "v"].includes(first) ? second
    : null;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

export async function youtubeTitle(id: string): Promise<string | null> {
  try {
    const link = encodeURIComponent(`https://www.youtube.com/watch?v=${id}`);
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${link}`);
    const { title } = await res.json();
    return typeof title === "string" && title ? title : null;
  } catch {
    return null;
  }
}

export type YTPlayer = {
  playVideo(): void; pauseVideo(): void; seekTo(seconds: number, allowSeekAhead: boolean): void;
  mute(): void; unMute(): void; setPlaybackRate(rate: number): void; getPlaybackRate(): number;
  getCurrentTime(): number; getPlayerState(): number; getIframe(): HTMLIFrameElement; destroy(): void;
};
type YTApi = {
  Player: new (el: HTMLElement, options: {
    videoId: string; host: string; width: string; height: string; playerVars: Record<string, string | number>;
    events: { onReady(): void; onStateChange(e: { data: number }): void; onPlaybackRateChange(e: { data: number }): void; onError(e: { data: number }): void };
  }) => YTPlayer;
};
declare global {
  interface Window { YT?: YTApi; onYouTubeIframeAPIReady?: () => void }
}

export const PLAYING = 1;
export const ENDED = 0;

let api: Promise<YTApi> | null = null;

/** Carga una sola vez la API que permite saber en qué segundo está el video y moverlo. */
export function loadYouTube(): Promise<YTApi> {
  api ??= new Promise<YTApi>((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT);
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!);
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => { api = null; script.remove(); reject(new Error("youtube")); };
    document.head.append(script);
  });
  return api;
}

export function youtubeError(code: number): string {
  if (code === 101 || code === 150) return "Quien subió este video no permite verlo en otras páginas. Elegí otro o subí el archivo.";
  if (code === 100) return "Ese video no existe o es privado. Revisá el link o elegí otro.";
  return "YouTube no pudo abrir el video. Recargá la página o probá con otro link.";
}
