"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { NODES, UNITS, WEEKS, type PracticeNode, type Week } from "@/lib/curriculum";
import type { Progress } from "@/lib/progress";
import { currentNode, isNodeDone } from "@/lib/session";
import { Hornero } from "./Hornero";
import { Check, Lock, Nest, Note } from "./icons";

type State = "done" | "current" | "locked";

export function Path({ progress }: { progress: Progress }) {
  const current = currentNode(progress);
  const [open, setOpen] = useState<string | null>(null);
  const currentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Al principio del plan se deja ver el encabezado; más adelante se va directo a la práctica actual.
    if (current && NODES.indexOf(current) > 2) currentRef.current?.scrollIntoView({ block: "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);

  return (
    <div className="path">
      {UNITS.map((u) => {
        const weeks = WEEKS.filter((w) => w.unit === u.id);
        const nodes = NODES.filter((n) => n.unit === u.id);
        const done = nodes.filter((n) => isNodeDone(progress, n)).length;
        return (
          <section key={u.id} aria-labelledby={`u${u.id}`}>
            <header className="unit">
              <Rosette part={done / nodes.length} />
              <div>
                <h2 id={`u${u.id}`}>{u.id}. {u.title}</h2>
                <p>{u.outcome}</p>
              </div>
              {current?.unit === u.id && <Hornero size={72} />}
            </header>
            {weeks.map((w) => (
              <WeekFret key={w.number} week={w}>
                {NODES.slice((w.number - 1) * 6, w.number * 6).map((n) => {
                  const state: State = isNodeDone(progress, n) ? "done" : n === current ? "current" : "locked";
                  return (
                    <NodeSpot key={n.id} node={n} state={state} isOpen={open === n.id}
                      onToggle={() => setOpen(open === n.id ? null : n.id)}
                      spotRef={state === "current" ? currentRef : undefined} />
                  );
                })}
              </WeekFret>
            ))}
          </section>
        );
      })}
    </div>
  );
}

/** Una semana es un espacio entre trastes; cada práctica, una cuerda. */
function WeekFret({ week, children }: { week: Week; children: React.ReactNode }) {
  return (
    <div className="week">
      <div className="week-note">
        <h3>Semana {week.number}: {week.title}</h3>
        <p>{week.goal}</p>
      </div>
      <div className="fret">
        <div className="strings" aria-hidden="true">{[6, 5, 4, 3, 2, 1].map((s) => <i key={s} style={{ width: 1 + s * 0.55 }} />)}</div>
        <div className="spots">{children}</div>
      </div>
    </div>
  );
}

function NodeSpot({ node, state, isOpen, onToggle, spotRef }: {
  node: PracticeNode; state: State; isOpen: boolean; onToggle: () => void; spotRef?: React.Ref<HTMLDivElement>;
}) {
  // Las semanas impares van de la sexta cuerda a la primera y las pares vuelven.
  const string = node.week % 2 ? node.day - 1 : 6 - node.day;
  const label = { done: "hecha", current: "actual", locked: "bloqueada" }[state];
  return (
    <div className="spot" ref={spotRef} style={{ "--x": `${((string + 0.5) / 6) * 100}%` } as React.CSSProperties}>
      <button className={`node ${state} ${node.isChallenge ? "challenge" : ""}`} onClick={onToggle} aria-expanded={isOpen}
        aria-label={`Semana ${node.week}, práctica ${node.day}: ${node.title}, ${label}`}>
        {node.isChallenge ? <Nest /> : state === "done" ? <Check /> : state === "current" ? <Note /> : <Lock />}
      </button>
      {isOpen && (
        <div className="bubble">
          <h4>{node.title}</h4>
          <ul>{node.tasks.filter((t) => !t.extra).map((t) => <li key={t.id}>{t.title}, {t.minutes} min</li>)}</ul>
          {state === "done" && <Link className="btn" href={`/practica?repaso=${node.id}`}>Repasar</Link>}
          {state === "current" && <Link className="btn primary" href="/practica">Empezar</Link>}
          {state === "locked" && <p>Se abre cuando termines las prácticas anteriores.</p>}
        </div>
      )}
    </div>
  );
}

/** Roseta de la boca: se completa con el avance de la unidad. */
function Rosette({ part }: { part: number }) {
  const r = 26;
  const len = 2 * Math.PI * r;
  return (
    <svg className="rosette" viewBox="0 0 80 80" role="img" aria-label={`${Math.round(part * 100)} % de la unidad`}>
      <circle cx="40" cy="40" r="36" fill="none" stroke="var(--wood)" strokeWidth="2" />
      <circle cx="40" cy="40" r={r} fill="none" stroke="var(--maple)" strokeWidth="13" strokeDasharray="4.1 2.7" />
      <circle cx="40" cy="40" r={r} fill="none" stroke="var(--teal)" strokeWidth="13" strokeDasharray={`${part * len} ${len}`} transform="rotate(-90 40 40)" />
      <circle cx="40" cy="40" r="17" fill="var(--wood-deep)" />
    </svg>
  );
}
