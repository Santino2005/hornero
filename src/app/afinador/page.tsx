import type { Metadata } from "next";
import Link from "next/link";
import { Tuner } from "@/components/Tuner";

export const metadata: Metadata = { title: "Afinador | Hornero" };

export default function Page() {
  return (
    <main className="practice">
      <header className="practice-top"><Link href="/" className="quit">Volver al diapasón</Link></header>
      <div className="task">
        <h1>Afinador</h1>
        <p className="how">Afiná de la sexta a la primera. Las cuerdas de nylon ceden: si son nuevas, repasalas varias veces.</p>
        <Tuner />
      </div>
    </main>
  );
}
