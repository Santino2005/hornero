"use client";
import { useEffect, useRef } from "react";

/** Reproduce un stream sin mostrarlo: BoardWatch dibuja su propia vista a partir de este <video>. */
export function StreamVideo({ stream, onVideo }: { stream: MediaStream; onVideo(el: HTMLVideoElement | null): void }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.srcObject = stream;
    void el.play().catch(() => {});
    onVideo(el);
    return () => { el.srcObject = null; onVideo(null); };
  }, [stream, onVideo]);
  return <video ref={ref} className="sr" muted playsInline aria-hidden="true" />;
}
