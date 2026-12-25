import { addDays } from "./dates";

/** Días con práctica. Tolera un descanso cada siete días; hoy sin practicar todavía no corta. */
export function streak(days: Record<string, number>, today: string): number {
  const played = (d: string) => (days[d] ?? 0) > 0;
  let count = 0;
  let sinceRest = 7;
  let pendingRest = false;
  for (let d = played(today) ? today : addDays(today, -1); ; d = addDays(d, -1)) {
    if (played(d)) {
      count++;
      sinceRest++;
      pendingRest = false;
    } else {
      if (pendingRest || sinceRest < 6) return count;
      pendingRest = true;
      sinceRest = 0;
    }
  }
}
