import type { Metadata } from "next";
import Link from "next/link";
import { Account } from "@/components/Account";
import { Reminders } from "@/components/Reminders";
import "./ajustes.css";

export const metadata: Metadata = { title: "Ajustes | Hornero" };

export default function Page() {
  return (
    <main className="practice">
      <header className="practice-top"><Link href="/" className="quit">Volver al diapasón</Link></header>
      <div className="task">
        <h1>Ajustes</h1>
        <Account />
        <Reminders />
      </div>
    </main>
  );
}
