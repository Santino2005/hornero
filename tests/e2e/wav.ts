import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RATE } from "../synth";

/** Guarda audio para usarlo como micrófono simulado de Chromium. */
export function wav(name: string, x: Float32Array): string {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36); b.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => b.writeInt16LE(Math.max(-1, Math.min(1, v)) * 32000, 44 + i * 2));
  const dir = join(tmpdir(), "hornero-e2e");
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${name}-${process.pid}.wav`);
  writeFileSync(path, b);
  return path;
}

export const fakeMic = (path: string) => ({
  args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${path}`],
});
