"use client";
import { useEffect, useRef, useState } from "react";

const MIN = 40;
const MAX = 200;

export function Metronome({ range }: { range: [number, number] }) {
  const [bpm, setBpm] = useState(range[0]);
  const [on, setOn] = useState(false);
  const [beat, setBeat] = useState(-1);
  const bpmRef = useRef(bpm);

  useEffect(() => { bpmRef.current = bpm; }, [bpm]);

  useEffect(() => {
    if (!on) return;
    const ctx = new AudioContext();
    let next = ctx.currentTime + 0.08;
    let count = 0;
    const visuals = new Set<number>();
    // Se agendan los golpes en el reloj del audio: los timers del navegador solos no son parejos.
    const schedule = () => {
      // Si la pestaña estuvo dormida, retoma desde ahora en vez de disparar los golpes atrasados.
      if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
      while (next < ctx.currentTime + 0.12) {
        const n = count++ % 4;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.value = n === 0 ? 1320 : 880;
        gain.gain.setValueAtTime(0.4, next);
        gain.gain.exponentialRampToValueAtTime(0.001, next + 0.06);
        osc.connect(gain).connect(ctx.destination);
        osc.start(next);
        osc.stop(next + 0.07);
        const id = window.setTimeout(() => { visuals.delete(id); setBeat(n); }, (next - ctx.currentTime) * 1000);
        visuals.add(id);
        next += 60 / bpmRef.current;
      }
    };
    const timer = window.setInterval(schedule, 25);
    return () => {
      window.clearInterval(timer);
      visuals.forEach((id) => window.clearTimeout(id));
      void ctx.close();
      setBeat(-1);
    };
  }, [on]);

  const change = (n: number) => setBpm(Math.min(MAX, Math.max(MIN, n)));
  return (
    <section className="tool" aria-label="Metrónomo">
      <div className="tool-head"><h3>Metrónomo</h3><p>Empezá en {range[0]} y apuntá a {range[1]}.</p></div>
      <div className="metro">
        <button className="btn small" onClick={() => change(bpm - 2)} aria-label="Bajar 2">−</button>
        <label className="metro-bpm"><output>{bpm}</output>
          <input type="range" min={MIN} max={MAX} value={bpm} onChange={(e) => change(+e.target.value)} aria-label="Pulsos por minuto" />
        </label>
        <button className="btn small" onClick={() => change(bpm + 2)} aria-label="Subir 2">+</button>
        <div className="beats" aria-hidden="true">{[0, 1, 2, 3].map((i) => <i key={i} className={beat === i ? "hit" : ""} />)}</div>
        <button className="btn small" onClick={() => setOn(!on)} aria-pressed={on}>{on ? "Parar" : "Arrancar"}</button>
      </div>
    </section>
  );
}
