import { describe, expect, it } from "vitest";
import { CHORDS } from "../src/lib/chords";
import { WINDOW, candidates, chroma, matchChord, sameSound } from "../src/lib/audio/chroma";
import { STRINGS, detectPitch, midiToHz, nearestString } from "../src/lib/audio/pitch";
import { OnsetDetector, isSteady, rateRhythm } from "../src/lib/audio/rhythm";
import { ChordTracker, countChanges } from "../src/lib/audio/tracker";
import { RATE, noise, pluck, strum } from "./synth";

describe("afinador", () => {
  it.each(STRINGS.flatMap((s) => [-30, 0, 20].map((c) => [s.string, c, s.midi] as const)))(
    "cuerda %i con %i centésimas", (string, cents, midi) => {
      const hz = detectPitch(pluck(midiToHz(midi + cents / 100), 0.4).subarray(8000, 12096), RATE)!;
      const n = nearestString(hz);
      expect(n.string).toBe(string);
      expect(Math.abs(n.cents - cents)).toBeLessThanOrEqual(5);
    });
  it("silencio y ruido no dan nota", () => {
    expect(detectPitch(new Float32Array(4096), RATE)).toBeNull();
    const r = noise(3);
    expect(detectPitch(Float32Array.from({ length: 4096 }, () => r() * 0.2), RATE)).toBeNull();
  });
});

describe("acordes", () => {
  it.each(Object.keys(CHORDS))("reconoce %s cuando es el pedido", (id) => {
    const m = matchChord(chroma(strum(id).subarray(6000, 6000 + WINDOW), RATE)!, candidates([id]));
    expect(sameSound(m.id, id), `oyó ${m.id}`).toBe(true);
    expect(m.score).toBeGreaterThan(0.8);
  });
  it("tolera la guitarra 15 centésimas corrida", () => {
    for (const id of ["Em", "Am", "C", "G", "D"]) expect(matchChord(chroma(strum(id, 1, 15).subarray(6000, 6000 + WINDOW), RATE)!, candidates([id])).id).toBe(id);
  });
  it("no da por bueno otro acorde básico", () => {
    for (const [asked, played] of [["Am", "C"], ["Am", "E"], ["Em", "E"], ["Em", "G"], ["C", "Am"], ["C", "Em"], ["A", "D"], ["G", "D"], ["F", "Dm"]])
      expect(matchChord(chroma(strum(played).subarray(6000, 6000 + WINDOW), RATE)!, candidates([asked])).id, `${played} por ${asked}`).toBe(played);
  });
  it("cuenta cambios y descarta lecturas aisladas", () => {
    const t = new ChordTracker(2);
    "Em Em Em Am Em Em Am Am G Am Em Em".split(" ").forEach((id, i) => t.feed({ id, score: 0.9, margin: 0.1 }, i));
    expect(t.history.map((h) => h.id)).toEqual(["Em", "Am", "Em"]);
    expect(countChanges(t.history, ["Em", "Am"])).toBe(2);
  });
});

describe("pulso", () => {
  it("encuentra los ataques aunque el acorde anterior siga sonando", () => {
    const d = new OnsetDetector(RATE);
    const x = new Float32Array(RATE * 5);
    const s = strum("Em", 1.5);
    for (let b = 0; b < 8; b++) for (let i = 0; i < s.length; i++) x[24000 + b * 24000 + i] += s[i];
    for (let i = 0; i < x.length; i += 128) d.push(x.subarray(i, i + 128));
    expect(d.onsets).toHaveLength(8);
    d.onsets.forEach((t, b) => expect(Math.abs(t - (0.5 + b * 0.5))).toBeLessThan(0.02));
  });
  const beats = (bpm: number, jitter = 0) => { const r = noise(5); return Array.from({ length: 24 }, (_, i) => 1 + (i * 60) / bpm + r() * jitter); };
  it("parejo a tempo aprueba; corrido o irregular no", () => {
    expect(isSteady(rateRhythm(beats(72), 72)!, 72)).toBe(true);
    expect(rateRhythm(beats(80), 72)!.bpm).toBeCloseTo(80, 0);
    expect(isSteady(rateRhythm(beats(80), 72)!, 72)).toBe(false);
    expect(isSteady(rateRhythm(beats(72, 0.13), 72)!, 72)).toBe(false);
  });
  it("un golpe salteado no rompe la medida", () => {
    expect(isSteady(rateRhythm(beats(72).filter((_, i) => i !== 9), 72)!, 72)).toBe(true);
  });
});
