import { LiveTake } from "./analyze";
import type { FingerSample, Take } from "./types";

export const MAX_SECONDS = 600;
const MAX_MB = 500;
const RATE = 44100;

export type Tap = {
  rate: number;
  onBlock(cb: (block: Float32Array) => void): () => void;
  /** Cierra el audio y corta el stream entero. */
  stop(): void;
};

/** Lee el audio de cualquier stream por bloques, sin reproducirlo. */
export async function tapStream(stream: MediaStream): Promise<Tap> {
  const ctx = new AudioContext();
  const stop = () => { stopStream(stream); if (ctx.state !== "closed") void ctx.close(); };
  try {
    await ctx.audioWorklet.addModule("/mic-worklet.js");
    await ctx.resume();
    const node = new AudioWorkletNode(ctx, "tap", { numberOfOutputs: 0, channelCount: 1, channelCountMode: "explicit" });
    ctx.createMediaStreamSource(stream).connect(node);
    const subs = new Set<(b: Float32Array) => void>();
    node.port.onmessage = ({ data }: MessageEvent<{ block: Float32Array }>) => subs.forEach((cb) => cb(data.block));
    return { rate: ctx.sampleRate, stop, onBlock: (cb) => { subs.add(cb); return () => { subs.delete(cb); }; } };
  } catch (e) {
    stop();
    throw e;
  }
}

export const stopStream = (stream: MediaStream | null | undefined) => stream?.getTracks().forEach((t) => t.stop());

type CropTargetApi = { fromElement(el: Element): Promise<unknown> };
type CroppableTrack = MediaStreamTrack & { cropTo?(target: unknown): Promise<void> };
const cropApi = () => (window as { CropTarget?: CropTargetApi }).CropTarget;

/** Firefox y Safari comparten pantalla pero sin audio; solo Chromium de escritorio tiene CropTarget. */
export function canShareTab(): boolean {
  const mobile = (navigator as { userAgentData?: { mobile: boolean } }).userAgentData?.mobile;
  return Boolean(navigator.mediaDevices?.getDisplayMedia) && Boolean(cropApi()) && !mobile;
}

export class CaptureError extends Error {}

/** Pide compartir esta pestaña. `cropped`: la imagen quedó recortada al reproductor, y sirve para mirar los dedos. */
export async function shareTab(frame: Element | null): Promise<{ stream: MediaStream; cropped: boolean }> {
  const options = {
    video: true,
    audio: { suppressLocalAudioPlayback: false, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    preferCurrentTab: true,
    selfBrowserSurface: "include",
  };
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia(options as DisplayMediaStreamOptions);
  } catch (e) {
    throw new CaptureError(e instanceof DOMException && e.name === "NotAllowedError"
      ? "No se compartió la pestaña. Probá otra vez, elegí esta misma pestaña y tocá Compartir."
      : "El navegador no pudo compartir la pestaña. Recargá la página y probá otra vez, o subí el archivo.");
  }
  if (!stream.getAudioTracks().length) {
    stopStream(stream);
    throw new CaptureError("Se compartió la imagen, pero sin sonido. Probá otra vez, elegí esta pestaña y dejá activada la opción de compartir el audio de la pestaña.");
  }
  let cropped = false;
  const track = stream.getVideoTracks()[0] as CroppableTrack | undefined;
  try {
    if (frame && track?.cropTo) {
      await track.cropTo(await cropApi()!.fromElement(frame));
      cropped = true;
    }
  } catch { /* Compartió otra pestaña o ventana: el audio puede servir, la imagen no. */ }
  return { stream, cropped };
}

/** Duración según el reproductor; Infinity si el archivo no la declara. */
function mediaDuration(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const el = document.createElement("video");
    const done = (f: () => void) => { f(); el.removeAttribute("src"); el.load(); };
    el.preload = "metadata";
    el.onloadedmetadata = () => done(() => resolve(el.duration));
    el.onerror = () => { el.onerror = null; done(() => reject(new CaptureError(UNREADABLE))); };
    el.src = url;
  });
}

const UNREADABLE = "Este navegador no puede leer ese archivo. Convertilo a MP4, MP3 o WAV y probá otra vez.";
const TOO_LONG = `El archivo dura más de ${MAX_SECONDS / 60} minutos. Recortá la parte que querés tocar y subí solo eso.`;

/** Decodifica el audio en el navegador y lo mezcla en un canal. */
export async function readFile(file: File, url: string): Promise<{ samples: Float32Array; rate: number }> {
  if (file.size > MAX_MB * 1e6) throw new CaptureError(`El archivo pesa más de ${MAX_MB} MB. Recortalo o bajale la calidad y probá otra vez.`);
  const seconds = await mediaDuration(url);
  if (Number.isFinite(seconds) && seconds > MAX_SECONDS) throw new CaptureError(TOO_LONG);
  let audio: AudioBuffer;
  try {
    audio = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new CaptureError("No se pudo leer el sonido del archivo. Revisá que tenga audio, o convertilo a MP4, MP3 o WAV.");
  }
  if (audio.duration > MAX_SECONDS) throw new CaptureError(TOO_LONG);
  const samples = audio.getChannelData(0).slice();
  for (let c = 1; c < audio.numberOfChannels; c++) audio.getChannelData(c).forEach((v, i) => { samples[i] += v; });
  if (audio.numberOfChannels > 1) for (let i = 0; i < samples.length; i++) samples[i] /= audio.numberOfChannels;
  return { samples, rate: audio.sampleRate };
}

export const FEW_CHORDS = "No se distinguieron al menos dos acordes para comparar. Elegí una toma más larga, donde la guitarra se oiga sola o bien adelante.";
export const hasChanges = (take: Take) => take.chords.some((c, i) => i > 0 && c.id !== take.chords[i - 1].id);

/** Pasa los tiempos de la toma a segundos del video. */
export function shiftTake(take: Take, by: number): Take {
  return {
    duration: take.duration + by,
    chords: take.chords.map((c) => ({ ...c, start: c.start + by, end: c.end + by })),
    onsets: take.onsets.map((t) => t + by),
    ...(take.fingers && { fingers: take.fingers.map((f) => ({ ...f, t: f.t + by })) }),
  };
}

/** Junta hasta cinco muestras de dedos por segundo. Volver a pasar por un momento lo reemplaza. */
export class FingerLog {
  private slots = new Map<number, FingerSample>();
  add(t: number, tips: FingerSample["tips"]) {
    if (Object.keys(tips).length) this.slots.set(Math.round(t * 5), { t, tips });
  }
  get size() { return this.slots.size; }
  /** undefined si se vio demasiado poco como para comparar. */
  samples(): FingerSample[] | undefined {
    return this.size < 5 ? undefined : [...this.slots.values()].sort((a, b) => a.t - b.t);
  }
}

/** Con más que esto, un corte conserva la toma en lugar de empezar de nuevo. */
const KEEP_AFTER = 10;

/** Arma la toma de un video que se reproduce aparte, atenta a que el audio y la hora del video avancen a la par. */
export class VideoTake {
  private take: LiveTake;
  private fingers = new FingerLog();
  /** Segundo del video en que empezó la toma. */
  private offset: number | null = null;
  private peak = 0;

  constructor(private readonly rate: number) { this.take = new LiveTake(rate); }

  get duration() { return this.take.duration; }
  get chord() { return this.take.currentChord; }
  get silent() { return this.peak < 0.001; }

  /** `at`: segundo del video. Con "keep" o "restart" el bloque no se usó y hay que cerrar la toma o avisar. */
  push(block: Float32Array, at: number, speed = 1): "ok" | "wait" | "restart" | "keep" {
    if (speed !== 1) return this.duration ? this.cut() : "wait";
    const start = at - this.duration;
    if (this.offset !== null && Math.abs(start - this.offset) > 2) return this.cut();
    // El reproductor informa su hora con atraso: la lectura más alta de los primeros segundos es la más justa.
    if (this.offset === null || this.duration < 5) this.offset = Math.max(this.offset ?? start, start);
    this.take.push(block);
    for (const v of block) this.peak = Math.max(this.peak, Math.abs(v));
    return "ok";
  }

  addFingers(tips: FingerSample["tips"]) { this.fingers.add(this.duration, tips); }

  finish(): Take { return shiftTake({ ...this.take.finish(), fingers: this.fingers.samples() }, Math.max(0, this.offset ?? 0)); }

  private cut() {
    if (this.duration > KEEP_AFTER) return "keep";
    this.take = new LiveTake(this.rate);
    this.fingers = new FingerLog();
    this.offset = null;
    return "restart";
  }
}

export const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
