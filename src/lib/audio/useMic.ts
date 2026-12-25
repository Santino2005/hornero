"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { deviceError, openMic, type Mic } from "./mic";

export function useMic() {
  const [mic, setMic] = useState<Mic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const alive = useRef(true);
  const live = useRef<Mic | null>(null);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; live.current?.stop(); live.current = null; };
  }, []);

  const start = useCallback(async () => {
    setError(null);
    setOpening(true);
    try {
      const m = await openMic();
      if (!alive.current) return m.stop();
      live.current = m;
      setMic(m);
    } catch (e) {
      if (alive.current) setError(deviceError(e, "micrófono"));
    } finally {
      if (alive.current) setOpening(false);
    }
  }, []);

  const stop = useCallback(() => { live.current?.stop(); live.current = null; setMic(null); }, []);
  return { mic, start, stop, error, opening };
}
