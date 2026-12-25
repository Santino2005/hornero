import type { SaveIssue } from "@/lib/useProgress";

export function SaveNotice({ issue }: { issue: SaveIssue }) {
  if (!issue) return null;
  return (
    <p className="notice" role="alert">
      {issue === "corrupt"
        ? "No se pudo leer tu progreso guardado. Quedó una copia en este navegador y el plan arranca de nuevo."
        : "Este navegador no deja guardar datos: tu avance se pierde al cerrar la página. Probá fuera del modo privado."}
    </p>
  );
}
