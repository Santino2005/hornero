"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { getNode, getTask, type Task } from "@/lib/curriculum";
import { addMinutes, completeTask, planSession } from "@/lib/session";
import { streak } from "@/lib/streak";
import { useProgress } from "@/lib/useProgress";
import { ChordDiagram } from "./ChordDiagram";
import { Hornero } from "./Hornero";
import { ChangesTest, Listen } from "./Listen";
import { Metronome } from "./Metronome";
import { PulseTest } from "./PulseTest";
import { SaveNotice } from "./SaveNotice";
import { Timer } from "./Timer";
import { Video } from "./Video";

export function Practice({ review, another }: { review?: string; another: boolean }) {
  const { progress, save, ready, today, issue } = useProgress();
  const [reviewed, setReviewed] = useState<string[]>([]);
  /** Tarea ya hecha que se está volviendo a mirar; null = la que toca. */
  const [back, setBack] = useState<number | null>(null);
  const planned = useRef(false);
  const shown = useRef<number | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const reviewNode = review ? getNode(review) : undefined;

  useEffect(() => {
    if (!ready || review || planned.current) return;
    planned.current = true;
    const s = progress.session;
    const finished = s?.day === today && s.taskIds.length > 0 && s.taskIds.every((id) => progress.done[id]);
    const next = planSession(progress, progress.minutes, today, { fresh: another && finished });
    if (next !== progress) save(next);
    // Recargar después de terminar no tiene que armar otra sesión más.
    if (another) window.history.replaceState(null, "", "/practica");
  }, [ready, review, another, progress, save, today]);

  const tasks: Task[] = reviewNode
    ? reviewNode.tasks.filter((t) => !t.extra)
    : (progress.session?.taskIds ?? []).map((id) => getTask(id)!).filter(Boolean);
  const isDone = (t: Task) => (reviewNode ? reviewed.includes(t.id) : Boolean(progress.done[t.id]));
  const pending = tasks.findIndex((t) => !isDone(t));
  const index = back ?? pending;
  const task = tasks[index];

  useEffect(() => {
    if (!ready) return;
    if (shown.current !== null && shown.current !== index) { titleRef.current?.focus(); window.scrollTo(0, 0); }
    shown.current = index;
  }, [index, ready]);

  if (review && !reviewNode)
    return <Shell><h1>Esa práctica no existe</h1><Link className="btn primary" href="/">Volver al diapasón</Link></Shell>;
  if (!ready || (!reviewNode && progress.session?.day !== today)) return <Shell><p role="status">Preparando la práctica…</p></Shell>;

  if (!task) {
    const days = streak(progress.days, today);
    return (
      <Shell>
        <div className="finish">
          <Hornero size={150} />
          <h1>{reviewNode ? "Repaso terminado" : tasks.length ? "Práctica terminada" : "No te queda nada pendiente"}</h1>
          <p>Hoy tocaste {progress.days[today] ?? 0} minutos y llevás {days} {days === 1 ? "día" : "días"} de racha.</p>
          <SaveNotice issue={issue} />
          <Link className="btn primary" href="/">Volver al diapasón</Link>
          {tasks.length > 0 && <button className="btn" onClick={() => setBack(tasks.length - 1)}>Volver a la última tarea</button>}
        </div>
      </Shell>
    );
  }

  const finish = (missed = false) => {
    if (back !== null) setBack(back + 1 === pending || back + 1 === tasks.length ? null : back + 1);
    if (reviewNode) {
      if (isDone(task)) return;
      setReviewed([...reviewed, task.id]);
      save(addMinutes(progress, task.minutes, today));
    } else save(completeTask(progress, task.id, today, { missed }));
  };

  return (
    <Shell>
      <header className="practice-top">
        <Link href="/" className="quit">Salir</Link>
        <div className="steps" role="progressbar" aria-label="Avance de la sesión" aria-valuemin={0} aria-valuemax={tasks.length} aria-valuenow={index}>
          {tasks.map((t) => <i key={t.id} style={{ flexGrow: t.minutes }} className={t === task ? "now" : isDone(t) ? "done" : ""} />)}
        </div>
        <span>{index + 1} de {tasks.length}</span>
        <Link href="/afinador" target="_blank" className="quit">Afinador</Link>
      </header>
      <SaveNotice issue={issue} />
      <article key={task.id} className="task">
        <h1 tabIndex={-1} ref={titleRef}>{task.title}</h1>
        <p className="how">{task.how}</p>
        <Timer minutes={task.minutes} />
        {task.videos.length > 0 && <div className="videos">{task.videos.map((v) => <Video key={v.id} video={v} />)}</div>}
        {task.chords.length > 0 && <div className="chords">{task.chords.map((c) => <ChordDiagram key={c} id={c} />)}</div>}
        {task.check?.kind === "cambios" && <ChangesTest chords={task.check.chords} goal={task.check.goal} />}
        {task.check?.kind === "pulso" && <PulseTest bpm={task.check.bpm} seconds={task.check.seconds} />}
        {task.chords.length > 0 && !task.check && <Listen chords={task.chords} />}
        {task.bpm && <Metronome range={task.bpm} />}
      </article>
      <footer className="actions">
        {index > 0 && <button className="btn prev" onClick={() => setBack(index - 1)}>Anterior</button>}
        {task.kind === "desafio" && !reviewNode ? (
          <>
            <button className="btn" onClick={() => finish(true)}>Seguir sin superarlo</button>
            <button className="btn primary" onClick={() => finish()}>Me salió</button>
          </>
        ) : <button className="btn primary" onClick={() => finish()}>{back === null ? "Listo, siguiente" : "Siguiente"}</button>}
      </footer>
    </Shell>
  );
}

const Shell = ({ children }: { children: React.ReactNode }) => <main className="practice">{children}</main>;
