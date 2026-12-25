import { WINDOW } from "./chroma";

export type Mic = {
  ctx: AudioContext;
  rate: number;
  /** Las últimas n muestras, o null si todavía no hay suficientes. */
  latest(n: number): Float32Array | null;
  /** Avisa por cada bloque, con la hora del reloj de audio en que empieza. */
  onBlock(cb: (block: Float32Array, start: number) => void): () => void;
  stop(): void;
};

export async function openMic(): Promise<Mic> {
  // Los filtros pensados para voz deforman la guitarra.
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const ctx = new AudioContext();
  const release = () => { stream.getTracks().forEach((t) => t.stop()); if (ctx.state !== "closed") void ctx.close(); };
  try {
    await ctx.audioWorklet.addModule("/mic-worklet.js");
    await ctx.resume();
    const node = new AudioWorkletNode(ctx, "tap", { numberOfOutputs: 0, channelCount: 1, channelCountMode: "explicit" });
    ctx.createMediaStreamSource(stream).connect(node);
    const ring = new Float32Array(WINDOW);
    let total = 0;
    const subs = new Set<(b: Float32Array, start: number) => void>();
    node.port.onmessage = ({ data }: MessageEvent<{ block: Float32Array; end: number }>) => {
      ring.copyWithin(0, data.block.length);
      ring.set(data.block, WINDOW - data.block.length);
      total += data.block.length;
      subs.forEach((cb) => cb(data.block, (data.end - data.block.length) / ctx.sampleRate));
    };
    return {
      ctx, rate: ctx.sampleRate, stop: release,
      latest: (n) => (total >= n ? ring.slice(WINDOW - n) : null),
      onBlock: (cb) => { subs.add(cb); return () => subs.delete(cb); },
    };
  } catch (e) {
    release();
    throw e;
  }
}

export function deviceError(e: unknown, device: "micrófono" | "cámara"): string {
  const name = e instanceof DOMException ? e.name : "";
  const el = device === "cámara" ? "la cámara" : "el micrófono";
  if (!navigator.mediaDevices) return `Este navegador no permite usar ${el}. Abrí la página con https en Chrome, Firefox o Safari.`;
  if (name === "NotAllowedError") return `El permiso para usar ${el} está bloqueado. Habilitalo desde el candado de la barra de direcciones y probá otra vez.`;
  if (name === "NotFoundError") return `No se encontró ${el}. Conectá el dispositivo y probá otra vez.`;
  if (name === "NotReadableError") return `Otra aplicación está usando ${el}. Cerrala y probá otra vez.`;
  return `No se pudo abrir ${el}. Recargá la página y probá otra vez.`;
}
