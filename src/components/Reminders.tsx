"use client";
import { useEffect, useRef, useState } from "react";
import { calendarLink, icsFile } from "@/lib/calendar";
import { isTime, type Reminder } from "@/lib/reminders";
import { USER, useAccount, useProgress } from "@/lib/useProgress";

type Channels = { push: string | null; email: boolean };
/** Datos de una cuenta. Si la cuenta en pantalla ya es otra, no se usan. */
type Loaded = { user: string; reminder: Reminder | null; channels: Channels; error?: boolean };
type PushState = "unsupported" | "iphone" | "blocked" | "off" | "on";

const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

async function api<T>(user: string, path: string, method = "GET", body?: object): Promise<T> {
  const res = await fetch(path, {
    method, cache: "no-store", headers: { [USER]: user, ...(body && { "Content-Type": "application/json" }) }, body: body && JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? "No se pudo guardar. Probá de nuevo.");
  return data as T;
}

async function deviceSubscription() {
  return (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription() ?? null;
}

async function readPush(): Promise<PushState> {
  if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) {
    // iPadOS se presenta como una Mac con pantalla táctil.
    const ios = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    return ios ? "iphone" : "unsupported";
  }
  if (Notification.permission === "denied") return "blocked";
  return (await deviceSubscription()) ? "on" : "off";
}

export function Reminders() {
  const { progress, ready, today } = useProgress();
  const [time, setTime] = useState("19:00");
  const account = useAccount();
  const user = account?.user ?? null;
  const userId = user?.id;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [push, setPush] = useState<PushState>("off");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  /** Cuenta en pantalla ahora: descarta lo que termine después de un cambio. */
  const current = useRef(userId);

  useEffect(() => {
    current.current = userId;
    setLoaded(null);
    setMessage(null);
    if (!userId) return;
    let alive = true;
    const load = async () => {
      const data = await api<Omit<Loaded, "user">>(userId, "/api/recordatorio");
      let device = await readPush();
      if (device === "on") {
        // El dispositivo pudo quedar a nombre de otra cuenta, o el servidor pudo haberlo dado de baja.
        const subscription = await deviceSubscription();
        const mine = subscription && await api(userId, "/api/push", "POST", subscription.toJSON()).then(() => true, () => false);
        if (!mine) device = "off";
      }
      if (!alive) return;
      setPush(device);
      if (data.reminder) setTime(data.reminder.time);
      setLoaded({ user: userId, ...data });
    };
    load().catch(() => { if (alive) setLoaded({ user: userId, reminder: null, channels: { push: null, email: false }, error: true }); });
    return () => { alive = false; };
  }, [userId]);

  const server = user && loaded?.user === user.id && !loaded.error ? loaded : null;
  const notice = account === undefined ? "Cargando…"
    : account === null || (user && loaded?.user === user.id && loaded.error) ? "No se pudieron cargar. Revisá la conexión y recargá la página."
    : !account.available ? "Todavía no están disponibles. Mientras tanto, usá el calendario."
    : !user ? "Entrá con tu cuenta para activarlos."
    : !server ? "Cargando…"
    : !server.channels.push && !server.channels.email ? "Todavía no están disponibles. Mientras tanto, usá el calendario."
    : null;

  const valid = isTime(time);
  const reminder = server?.reminder ?? null;
  const event = { time, minutes: progress.minutes, start: today };
  const google = ready && valid
    ? calendarLink({ ...event, timezone: browserZone(), url: `${location.origin}/practica` })
    : undefined;

  const download = () => {
    const url = URL.createObjectURL(new Blob([icsFile({ ...event, url: `${location.origin}/practica` })], { type: "text/calendar" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "hornero.ics";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  /** Corre una acción por vez y muestra su resultado. */
  const run = async (action: () => Promise<string>) => {
    setBusy(true);
    setMessage(null);
    const result = await action().then(
      (text) => ({ text }),
      (e) => ({ text: e instanceof Error ? e.message : "Algo falló. Probá de nuevo.", error: true }),
    );
    if (current.current === userId) setMessage(result);
    setBusy(false);
  };

  /** Guarda en pantalla la respuesta, salvo que mientras tanto haya cambiado la cuenta. */
  const update = (from: string, change: Partial<Loaded>) => setLoaded((l) => (l?.user === from ? { ...l, ...change } : l));

  const save = async (from: string, change: Partial<Pick<Reminder, "push" | "email">>) => {
    const next = { push: false, email: false, ...reminder, ...change, time, timezone: browserZone() };
    update(from, await api<Pick<Loaded, "reminder" | "channels">>(from, "/api/recordatorio", "PUT", next));
  };

  const enablePush = async (from: string, key: string) => {
    // Va primero: Safari exige que el pedido salga directo del toque.
    const permission = await Notification.requestPermission();
    if (permission === "denied") { setPush("blocked"); return ""; }
    if (permission !== "granted") return "No se activaron: falta el permiso.";
    // Antes de tocar la suscripción: si la sesión ya es de otra cuenta, esto falla y su dispositivo queda como estaba.
    await api(from, "/api/recordatorio");
    await navigator.serviceWorker.register("/sw.js");
    const { pushManager } = await navigator.serviceWorker.ready;
    // Una suscripción anterior pudo haberse hecho con otra clave.
    await (await pushManager.getSubscription())?.unsubscribe();
    const subscription = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    await api(from, "/api/push", "POST", { ...subscription.toJSON(), claim: true });
    await save(from, { push: true });
    if (current.current === from) setPush("on");
    return "Listo: este dispositivo te va a avisar.";
  };

  const disablePush = async (from: string) => {
    const subscription = await deviceSubscription();
    if (subscription) {
      await api(from, "/api/push", "DELETE", { endpoint: subscription.endpoint });
      await subscription.unsubscribe();
    }
    if (current.current === from) setPush("off");
    return "Este dispositivo ya no recibe avisos.";
  };

  const turnOff = async (from: string) => {
    await api(from, "/api/recordatorio", "DELETE");
    update(from, { reminder: null });
    return "Recordatorios apagados. El evento del calendario se borra desde el calendario.";
  };

  const test = async (from: string) => {
    const sent = await api<{ push: boolean; email: boolean }>(from, "/api/recordatorio/prueba", "POST");
    return `Prueba enviada por ${sent.push && sent.email ? "notificación y email" : sent.push ? "notificación" : "email"}.`;
  };

  const pushOn = push === "on" && Boolean(reminder?.push);
  const stale = reminder && (reminder.time !== time || reminder.timezone !== browserZone());

  return (
    <section className="tool reminders" aria-labelledby="recordatorios">
      <h2 id="recordatorios">Recordatorios</h2>
      <div className="reminder-time">
        <label htmlFor="hora">Hora de practicar</label>
        <input id="hora" type="time" required value={time} onChange={(e) => setTime(e.target.value)} />
        {server && stale && <button className="btn small primary" disabled={busy || !valid} onClick={() => run(async () => { await save(server.user, {}); return "Horario guardado."; })}>Guardar horario</button>}
      </div>
      {stale && reminder.timezone !== browserZone() && <p className="soft">El aviso guardado usa la hora de {reminder.timezone}. Guardá para usar la de acá.</p>}

      <div className="reminder-block">
        <h3>En tu calendario</h3>
        <p className="soft">Un evento que se repite todos los días. No hace falta una cuenta de Hornero. Si después cambiás la hora, cambiala también en el calendario.</p>
        <div className="row">
          <a className="btn" href={google} target="_blank" rel="noreferrer">Agregar a Google Calendar</a>
          <button className="btn" disabled={!google} onClick={download}>Descargar para otro calendario</button>
        </div>
      </div>

      <div className="reminder-block">
        <h3>Notificación y email</h3>
        {notice && <p className="soft">{notice}</p>}
        {server && !notice && <>
          <p className="soft">Llegan hasta media hora después de la hora elegida, y solo si ese día todavía no practicaste.</p>
          {server.channels.push && push === "iphone" && <p>Para recibir notificaciones en iPhone o iPad: tocá Compartir, después Agregar a inicio, y abrí Hornero desde ese ícono.</p>}
          {server.channels.push && push === "unsupported" && <p>Este navegador no permite notificaciones.</p>}
          {server.channels.push && push === "blocked" && <p>Las notificaciones están bloqueadas. Abrí los permisos del sitio, al lado de la dirección, permití Notificaciones y recargá la página.</p>}
          <div className="row">
            {server.channels.push && (push === "on" || push === "off") && (
              <button className="btn" aria-pressed={pushOn} disabled={busy || !valid} onClick={() => run(() => (pushOn ? disablePush(server.user) : enablePush(server.user, server.channels.push!)))}>
                Notificación en este dispositivo
              </button>
            )}
            {server.channels.email && (
              <button className="btn" aria-pressed={Boolean(reminder?.email)} disabled={busy || !valid} onClick={() => run(async () => {
                await save(server.user, { email: !reminder?.email });
                return reminder?.email ? "Ya no te mandamos emails." : `Listo: te escribimos a ${user!.email}.`;
              })}>Email</button>
            )}
          </div>
          {reminder && <div className="row">
            <button className="btn small" disabled={busy} onClick={() => run(() => test(server.user))}>Mandar una prueba</button>
            <button className="btn small" disabled={busy} onClick={() => run(() => turnOff(server.user))}>Apagar todo</button>
          </div>}
        </>}
      </div>
      <div role="status">{message?.text && !message.error && <p className="notice">{message.text}</p>}</div>
      <div role="alert">{message?.error && <p className="notice">{message.text}</p>}</div>
    </section>
  );
}
