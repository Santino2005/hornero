"use client";
import { useEffect, useRef, useState } from "react";

export function Timer({ minutes }: { minutes: number }) {
  const [left, setLeft] = useState(minutes * 60);
  const [on, setOn] = useState(false);
  const leftRef = useRef(left);
  useEffect(() => { leftRef.current = left; }, [left]);

  useEffect(() => {
    if (!on) return;
    // Se mide contra una hora de fin: en segundo plano los intervalos se atrasan.
    const end = Date.now() + leftRef.current * 1000;
    const id = window.setInterval(() => {
      const s = Math.max(0, Math.round((end - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) setOn(false);
    }, 250);
    return () => window.clearInterval(id);
  }, [on]);

  return (
    <div className="timer">
      <span role="timer" className="timer-num">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</span>
      {left === 0
        ? <span role="status">Tiempo cumplido</span>
        : <button className="btn small" onClick={() => setOn(!on)}>{on ? "Pausar" : left === minutes * 60 ? "Iniciar reloj" : "Seguir"}</button>}
    </div>
  );
}
