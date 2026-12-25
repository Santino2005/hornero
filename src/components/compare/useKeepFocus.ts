"use client";
import { useEffect, useRef, type RefObject } from "react";

/**
 * Cuando cambia `phase` y el control que tenía el foco desapareció o quedó deshabilitado,
 * lo pasa al que lleva data-focus o, si no hay, a la caja (que necesita tabIndex -1).
 */
export function useKeepFocus(box: RefObject<HTMLElement | null>, phase: string) {
  const before = useRef(phase);
  useEffect(() => {
    if (before.current === phase) return;
    before.current = phase;
    const a = document.activeElement;
    if (a && a !== document.body && a !== box.current && !a.matches(":disabled")) return;
    (box.current?.querySelector<HTMLElement>("[data-focus]:not(:disabled)") ?? box.current)?.focus({ preventScroll: true });
  }, [box, phase]);
}
