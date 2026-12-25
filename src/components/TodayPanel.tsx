"use client";
import Link from "next/link";
import { getTask } from "@/lib/curriculum";
import { addDays } from "@/lib/dates";
import type { Progress } from "@/lib/progress";
import { MINUTES, currentNode, estimateFinish, planSession, points, type Minutes } from "@/lib/session";
import { streak } from "@/lib/streak";

export function TodayPanel({ progress, today, save }: { progress: Progress; today: string; save: (p: Progress) => void }) {
  const isToday = progress.session?.day === today;
  const plan = isToday ? progress : planSession(progress, progress.minutes, today);
  const tasks = plan.session!.taskIds.map((id) => getTask(id)!).filter(Boolean);
  const left = tasks.filter((t) => !progress.done[t.id]).length;
  const finished = tasks.length > 0 && left === 0;
  const node = currentNode(progress);
  const started = tasks.some((t) => progress.done[t.id]);
  const days = streak(progress.days, today);

  return (
    <aside className="today" aria-label="Práctica de hoy">
      <dl className="stats">
        <div><dt>Racha</dt><dd>{days} {days === 1 ? "día" : "días"}</dd></div>
        <div><dt>Puntos</dt><dd>{points(progress)}</dd></div>
      </dl>
      {!node ? (
        <><h2>Terminaste el año</h2><p>Las 52 semanas están hechas. Podés repasar cualquier práctica desde el diapasón.</p></>
      ) : (
        <>
          <h2>{finished ? "Hoy ya practicaste" : "¿Cuánto tiempo tenés hoy?"}</h2>
          <fieldset className="minutes">
            <legend className="sr">Minutos de práctica</legend>
            {MINUTES.map((m) => (
              <label key={m}>
                <input type="radio" name="minutos" checked={progress.minutes === m} onChange={() => save(planSession(progress, m as Minutes, today))} />
                <span><b>{m}</b> min</span>
              </label>
            ))}
          </fieldset>
          <ol className="plan">
            {tasks.map((t) => <li key={t.id} className={progress.done[t.id] ? "done" : ""}><span>{t.title}</span><span>{t.minutes} min</span></li>)}
          </ol>
          {finished
            ? <Link className="btn" href="/practica?otra=1">Hacer otra sesión</Link>
            : <Link className="btn primary" href="/practica">{started ? "Seguir la práctica" : "Empezar la práctica"}</Link>}
          <p className="pace">{pace(progress, today)}</p>
        </>
      )}
      <WeekDots days={progress.days} today={today} />
    </aside>
  );
}

function pace(p: Progress, today: string) {
  const end = estimateFinish(p, p.minutes, today);
  const date = new Date(`${end}T12:00:00`).toLocaleDateString("es-AR", { month: "long", year: "numeric" });
  const note = p.minutes === 15 ? " Con 30 minutos llegás en la mitad del tiempo." : "";
  return `Con ${p.minutes} minutos, seis días por semana, terminás en ${date}.${note}`;
}

function WeekDots({ days, today }: { days: Record<string, number>; today: string }) {
  const last = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  return (
    <ul className="dots" aria-label="Últimos siete días">
      {last.map((d) => {
        const name = new Date(`${d}T12:00:00`).toLocaleDateString("es-AR", { weekday: "long" });
        return <li key={d} className={days[d] ? "on" : ""} aria-label={`${name}: ${days[d] ?? 0} minutos`}><i />{name.slice(0, 2)}</li>;
      })}
    </ul>
  );
}
