import { CHORDS } from "@/lib/chords";

const X = (i: number) => 16 + i * 14;
const Y = (row: number) => 26 + row * 19;

export function ChordDiagram({ id }: { id: string }) {
  const c = CHORDS[id];
  const pressed = c.frets.filter((f) => f > 0);
  const base = Math.max(...pressed) > 4 ? Math.min(...pressed) : 1;
  const spoken = c.frets
    .map((f, i) => `cuerda ${6 - i} ${f < 0 ? "no se toca" : f === 0 ? "al aire" : `traste ${f} dedo ${c.fingers[i]}`}`)
    .join(", ");
  return (
    <figure className="chord">
      <svg viewBox="0 0 102 112" role="img" aria-label={`${c.name}: ${spoken}`}>
        {[0, 1, 2, 3, 4].map((r) => (
          <line key={r} x1={X(0)} x2={X(5)} y1={Y(r)} y2={Y(r)} stroke="var(--wood)" strokeWidth={r === 0 && base === 1 ? 5 : 1.5} />
        ))}
        {c.frets.map((_, i) => (
          <line key={i} x1={X(i)} x2={X(i)} y1={Y(0)} y2={Y(4)} stroke="var(--wood)" strokeWidth={2.2 - i * 0.22} />
        ))}
        {c.barre && (
          <rect x={X(6 - c.barre.from) - 6.5} y={Y(c.barre.fret - base) + 3} width={(c.barre.from - c.barre.to) * 14 + 13} height="13" rx="6.5" fill="var(--cedar)" />
        )}
        {c.frets.map((f, i) =>
          f <= 0 ? (
            <text key={i} x={X(i)} y="16" textAnchor="middle" className="chord-open">{f < 0 ? "×" : "○"}</text>
          ) : (
            <g key={i}>
              <circle cx={X(i)} cy={Y(f - base) + 9.5} r="6.5" fill="var(--cedar)" />
              <text x={X(i)} y={Y(f - base) + 13} textAnchor="middle" className="chord-finger">{c.fingers[i]}</text>
            </g>
          ),
        )}
      </svg>
      <figcaption><strong>{id === "Fchico" ? "F chico" : id}</strong> {c.name}</figcaption>
    </figure>
  );
}
