"use client";
import { useEffect, useState } from "react";
import { STRINGS, detectPitch, midiToHz, nearestString } from "@/lib/audio/pitch";
import { useMic } from "@/lib/audio/useMic";

type Reading = { string: number; cents: number };

export function Tuner() {
  const { mic, start, stop, error, opening } = useMic();
  const [only, setOnly] = useState<number | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);

  useEffect(() => {
    if (!mic) return;
    let recent: Reading[] = [];
    let quiet = 0;
    const id = window.setInterval(() => {
      const x = mic.latest(4096);
      const hz = x && detectPitch(x, mic.rate);
      if (!hz) { if (++quiet > 20) { setReading(null); recent = []; } return; }
      quiet = 0;
      const n = nearestString(hz, only ?? undefined);
      if (recent.at(-1)?.string !== n.string) recent = [];
      recent = [...recent, n].slice(-5);
      const mid = recent.map((r) => r.cents).sort((a, b) => a - b)[recent.length >> 1];
      if (recent.length >= 2) setReading({ string: n.string, cents: mid });
    }, 70);
    return () => { window.clearInterval(id); setReading(null); };
  }, [mic, only]);

  const play = (midi: number) => {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = midiToHz(midi);
    gain.gain.setValueAtTime(0.35, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 2.5);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 2.5);
    osc.onended = () => void ctx.close();
  };

  const s = reading && STRINGS.find((x) => x.string === reading.string)!;
  const tuned = reading && Math.abs(reading.cents) <= 5;
  const say = !mic ? "Activá el micrófono y tocá una cuerda sola."
    : !reading ? "Tocá una cuerda y dejala sonar."
    : tuned ? "Afinada" : reading.cents < 0 ? "Está baja: ajustá la clavija" : "Está alta: aflojá la clavija";

  return (
    <section className="tuner" aria-label="Afinador">
      <div className={`tuner-note ${tuned ? "ok" : ""}`}><strong>{s ? s.name : "–"}</strong><span>{s ? `cuerda ${s.string}` : ""}</span></div>
      <div className="needle" aria-hidden="true"><b />{reading && <i className={tuned ? "ok" : ""} style={{ left: `${50 + Math.max(-50, Math.min(50, reading.cents))}%` }} />}</div>
      <p role="status" className="tuner-say">{say}</p>
      <fieldset className="tuner-strings">
        <legend>Cuerda</legend>
        <button className="btn small" aria-pressed={only === null} onClick={() => setOnly(null)}>Automática</button>
        {STRINGS.map((x) => <button key={x.string} className="btn small" aria-pressed={only === x.string} onClick={() => setOnly(x.string)}>{x.string}: {x.name}</button>)}
      </fieldset>
      {error && <p className="notice" role="alert">{error}</p>}
      <div className="row">
        <button className="btn primary" onClick={mic ? stop : start} disabled={opening}>{mic ? "Apagar micrófono" : opening ? "Abriendo…" : "Activar micrófono"}</button>
        {only && <button className="btn" onClick={() => play(STRINGS.find((x) => x.string === only)!.midi)}>Escuchar la nota</button>}
      </div>
    </section>
  );
}
