import type { Metadata } from "next";
import Link from "next/link";
import { Compare } from "@/components/compare/Compare";
import "./comparar.css";

export const metadata: Metadata = { title: "Comparar | Hornero" };

export default function Page() {
  return (
    <main className="practice compare">
      <header className="practice-top"><Link href="/" className="quit">Volver al diapasón</Link></header>
      <div className="task">
        <h1>Tocar como en el video</h1>
        <Compare />
      </div>
    </main>
  );
}
