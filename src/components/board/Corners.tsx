"use client";
import type { Point } from "@/lib/vision/homography";
import { clamp, type Size } from "./follow";

const LABELS = ["Sexta cuerda, en la cejuela", "Primera cuerda, en la cejuela", "Primera cuerda, en el traste", "Sexta cuerda, en el traste"];
const SHORT = ["6 cejuela", "1 cejuela", "1 traste", "6 traste"];

type Props = { quad: Point[]; size: Size; mirrored: boolean; onMove: (i: number, p: Point) => void };

/** Los cuatro puntos del diapasón. Van dentro de .stage; `quad` está en coordenadas de la imagen sin espejar. */
export function Corners({ quad, size, mirrored, onMove }: Props) {
  const { w, h } = size;
  const flip = (x: number) => (mirrored ? w - x : x);
  const move = (i: number, x: number, y: number) => onMove(i, clamp({ x, y }, size));
  const drag = (i: number) => (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const r = e.currentTarget.parentElement!.getBoundingClientRect();
    move(i, flip(((e.clientX - r.left) / r.width) * w), ((e.clientY - r.top) / r.height) * h);
  };
  const nudge = (i: number) => (e: React.KeyboardEvent) => {
    const d = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key];
    if (!d) return;
    e.preventDefault();
    move(i, quad[i].x + (mirrored ? -d[0] : d[0]), quad[i].y + d[1]);
  };
  return (
    <>
      <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true"><polygon points={quad.map((p) => `${flip(p.x)},${p.y}`).join(" ")} /></svg>
      {quad.map((p, i) => (
        <button key={i} type="button" className="corner" aria-label={`${LABELS[i]}. Mover con las flechas`}
          style={{ left: `${(flip(p.x) / w) * 100}%`, top: `${(p.y / h) * 100}%` }}
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={drag(i)} onKeyDown={nudge(i)}>
          <span>{SHORT[i]}</span>
        </button>
      ))}
    </>
  );
}

export function ConfirmCorners({ fret, onFret, onConfirm, disabled }: { fret: number; onFret: (fret: number) => void; onConfirm: () => void; disabled?: boolean }) {
  return (
    <div className="row">
      <label>Traste de referencia{" "}
        <select value={fret} onChange={(e) => onFret(+e.target.value)}>{[5, 7, 9, 12].map((f) => <option key={f}>{f}</option>)}</select>
      </label>
      <button type="button" className="btn small primary" onClick={onConfirm} disabled={disabled}>Los puntos están bien</button>
    </div>
  );
}
