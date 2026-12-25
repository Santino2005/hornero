"use client";
import { useCallback, useEffect, useState } from "react";
import { localDay } from "./dates";
import { emptyProgress, parseProgress, type Progress } from "./progress";

const KEY = "hornero:progreso";

export type SaveIssue = "corrupt" | "unavailable" | null;

export function useProgress() {
  const [progress, setProgress] = useState<Progress>(emptyProgress);
  const [ready, setReady] = useState(false);
  const [issue, setIssue] = useState<SaveIssue>(null);
  const [today, setToday] = useState("");

  useEffect(() => {
    const load = () => {
      setToday(localDay());
      try {
        const raw = localStorage.getItem(KEY);
        const { progress, corrupt } = parseProgress(raw);
        if (corrupt) {
          localStorage.setItem(`${KEY}:copia`, raw!);
          setIssue("corrupt");
        }
        setProgress(progress);
      } catch {
        setIssue("unavailable");
      }
      setReady(true);
    };
    load();
    // Otra pestaña guardó, o la página quedó abierta de un día para el otro.
    const onStorage = (e: StorageEvent) => e.key === KEY && load();
    const onVisible = () => document.visibilityState === "visible" && setToday(localDay());
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const save = useCallback((next: Progress) => {
    setProgress(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      setIssue("unavailable");
    }
  }, []);

  return { progress, save, ready, today, issue };
}
