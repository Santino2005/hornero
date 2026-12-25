"use client";
import { useEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { accountId, forgetAccount, leaveAccount, refreshAccount, syncNow, USER, useAccount, useProgress, type SyncStatus } from "@/lib/useProgress";

const STATUS: Record<SyncStatus, string> = {
  off: "",
  saving: "Guardando en tu cuenta…",
  saved: "Tu avance está guardado en tu cuenta.",
  error: "No se pudo sincronizar. Tu avance está en este navegador y se vuelve a intentar solo.",
};

/** Los avisos no pueden trabar la salida: si algo falla o tarda, se sigue. */
const optional = <T,>(work: () => Promise<T>): Promise<T | null> =>
  Promise.race([work().catch(() => null), new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000))]);

const deviceSubscription = () =>
  optional(async () => (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription() ?? null);

const removeSubscription = (endpoint: string, id: string) => optional(() => fetch("/api/push", {
  method: "DELETE",
  headers: { "Content-Type": "application/json", [USER]: id },
  body: JSON.stringify({ endpoint }),
}));

const unsubscribe = (subscription: PushSubscription | null) => optional(async () => subscription?.unsubscribe());

export function Account() {
  const account = useAccount();
  const { sync } = useProgress();
  const userId = account?.user?.id;
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState("");
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // Better Auth vuelve con ?error= si Google no completó el ingreso.
    if (new URLSearchParams(window.location.search).has("error")) setProblem("No se pudo entrar con Google. Probá de nuevo.");
  }, []);
  // Si cambió la cuenta, lo que se estaba confirmando era sobre la otra.
  useEffect(() => { setConfirming(false); }, [userId]);
  useEffect(() => { if (confirming) cancelRef.current?.focus(); }, [confirming]);

  const attempt = async (action: () => Promise<void>, message: string) => {
    setBusy(true);
    setProblem("");
    try {
      await action();
    } catch {
      setProblem(message);
    }
    setBusy(false);
  };

  const enter = () => attempt(async () => {
    const here = window.location.pathname;
    const { error } = await authClient.signIn.social({ provider: "google", callbackURL: here, errorCallbackURL: here });
    if (error) throw error;
  }, "No se pudo entrar con Google. Probá de nuevo.");

  const leave = () => attempt(async () => {
    const id = userId!;
    await syncNow();
    // Al sincronizar se pudo descubrir que la sesión ya se cerró o es de otra cuenta.
    if (accountId() !== id) return;
    const subscription = await deviceSubscription();
    if (subscription) await removeSubscription(subscription.endpoint, id);
    const { error } = await authClient.signOut();
    if (error) throw error;
    await unsubscribe(subscription);
    leaveAccount();
  }, "No se pudo cerrar la sesión. Probá de nuevo.");

  const remove = () => attempt(async () => {
    const res = await fetch("/api/cuenta", { method: "DELETE", headers: { [USER]: userId! } });
    if (res.status === 409 || res.status === 401) refreshAccount();
    if (!res.ok) throw new Error();
    // En el servidor la suscripción se fue con la cuenta.
    await unsubscribe(await deviceSubscription());
    forgetAccount();
  }, "No se pudo borrar la cuenta. Probá de nuevo.");

  return (
    <section aria-labelledby="cuenta">
      <h2 id="cuenta">Tu cuenta</h2>
      {account === undefined ? <p className="soft" role="status">Consultando tu cuenta…</p>
        : account === null ? <p>No se pudo consultar tu cuenta. Tu avance queda en este navegador.</p>
        : !account.available ? <p>Por ahora tu avance queda en este navegador.</p>
        : !account.user ? (
          <>
            <p>Entrá para seguir tu avance en otros dispositivos. Sin cuenta, queda en este navegador.</p>
            <div className="row"><button className="btn primary" disabled={busy} onClick={enter}>Entrar con Google</button></div>
          </>
        ) : (
          <>
            <p><strong>{account.user.name}</strong> <span className="soft">{account.user.email}</span></p>
            <p className="soft" role="status">{STATUS[sync]}</p>
            {confirming ? (
              <div role="group" aria-labelledby="borrar">
                <p id="borrar">Se borran tu cuenta, el avance guardado en ella y tus recordatorios. No se puede deshacer. El avance de este navegador queda.</p>
                <div className="row">
                  <button className="btn" ref={cancelRef} disabled={busy} onClick={() => setConfirming(false)}>Cancelar</button>
                  <button className="btn primary" disabled={busy} onClick={remove}>Sí, borrar mi cuenta</button>
                </div>
              </div>
            ) : (
              <div className="row">
                <button className="btn" disabled={busy} onClick={leave}>Salir</button>
                <button className="btn" disabled={busy} onClick={() => setConfirming(true)}>Borrar mi cuenta</button>
              </div>
            )}
          </>
        )}
      {problem && <p className="notice" role="alert">{problem}</p>}
    </section>
  );
}
