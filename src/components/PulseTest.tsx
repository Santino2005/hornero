"use client";
import { useEffect, useState } from "react";
import { OnsetDetector, isSteady, rateRhythm, type Rhythm } from "@/lib/audio/rhythm";
import { useMic } from "@/lib/audio/useMic";

/** Desafío de pulso: cuatro golpes de guía y después silencio, para no confundir el metrónomo con la guitarra. */
export function PulseTest({ bpm, seconds }: { bpm: number; seconds: number }) {
  const { mic, start, stop, error, opening } = useMic();
  const [left, setLeft] = useState<number | null>(null);
  const [result, setResult] = useState<Rhythm | "few" | null>(null);

  useEffect(() => {
    if (!mic) return;
    const { ctx } = mic;
    const beat = 60 / bpm;
    const first = ctx.currentTime + 0.5;
    const from = first + 4 * beat;
    for (let i = 0; i < 4; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = i ? 880 : 1320;
      gain.gain.setValueAtTime(0.4, first + i * beat);
      gain.gain.exponentialRampToValueAtTime(0.001, first + i * beat + 0.06);
      osc.connect(gain).connect(ctx.destination);
      osc.start(first + i * beat);
      osc.stop(first + i * beat + 0.07);
    }
    const detector = new OnsetDetector(mic.rate);
    let origin: number | null = null;
    const off = mic.onBlock((block, at) => { origin ??= at; detector.push(block); });
    const id = window.setInterval(() => {
      const t = ctx.currentTime;
      setLeft(t < from ? null : Math.max(0, Math.ceil(from + seconds - t)));
      if (t < from + seconds) return;
      setResult(rateRhythm(detector.onsets.map((o) => o + (origin ?? 0)).filter((o) => o > from - 0.15), bpm) ?? "few");
      stop();
    }, 100);
    return () => { off(); window.clearInterval(id); };
  }, [mic, bpm, seconds, stop]);

  const ok = result && result !== "few" && isSteady(result, bpm);
  return (
    <section className="tool" aria-label="Medición del desafío">
      <div className="tool-head"><h3>Medir el pulso</h3><p>Cuatro golpes te marcan {bpm}. Después seguís vos, sin metrónomo.</p></div>
      {mic && <div className="score"><strong>{left ?? "…"}</strong><span>{left === null ? "Escuchá la guía" : "segundos: tocá parejo"}</span></div>}
      {result && (
        <p className={`heard ${ok ? "ok" : ""}`} role="status">
          {result === "few" ? "Se oyeron muy pocos golpes. Acercate al micrófono y probá otra vez."
            : `${ok ? "Superado" : "Todavía no"}: tocaste a ${Math.round(result.bpm)} y cada golpe se corrió unos ${Math.round(result.spreadMs)} milésimos.`}
        </p>
      )}
      {error && <p className="notice" role="alert">{error}</p>}
      <button className="btn small" onClick={mic ? stop : () => { setResult(null); setLeft(null); void start(); }} disabled={opening}>{mic ? "Cancelar" : result ? "Otra vez" : "Empezar la medición"}</button>
    </section>
  );
}
