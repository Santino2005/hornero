"use client";
import Link from "next/link";
import { Path } from "@/components/Path";
import { SaveNotice } from "@/components/SaveNotice";
import { TodayPanel } from "@/components/TodayPanel";
import { useProgress } from "@/lib/useProgress";

export default function Home() {
  const { progress, save, ready, today, issue } = useProgress();
  return (
    <>
      <header className="masthead">
        <div><h1>Hornero</h1><p>Guitarra criolla en un año, de a una cuerda por día.</p></div>
        <Link className="btn small" href="/afinador">Afinador</Link>
      </header>
      <SaveNotice issue={issue} />
      <main className="home">
        {ready ? <><Path progress={progress} /><TodayPanel progress={progress} today={today} save={save} /></> : <p role="status">Cargando tu avance…</p>}
      </main>
    </>
  );
}
