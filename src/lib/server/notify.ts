import { sendNotification } from "web-push";
import { parseProgress } from "../progress";
import { dueDay, isDue, reminderText, type Reminder } from "../reminders";
import { db } from "./db";
import { appUrl, EMAIL_BATCH, emailAllowed, emailReady, sendEmails, sleep, type Email, type EmailResult, type Message, type Recipient } from "./email";

export type Subscription = { endpoint: string; p256dh: string; auth: string };

/** Cada canal existe solo si está configurado. Los tests pasan los suyos. */
export type Senders = {
  push?: (to: Subscription, message: Message) => Promise<unknown>;
  email?: (emails: Email[]) => Promise<EmailResult[]>;
};

const PUSH_HOSTS = /^(fcm\.googleapis\.com|jmt17\.google\.com|([\w-]+\.)+(push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com))$/;

/**
 * Suscripción tal como la da el navegador, o null. El servidor le va a hacer un pedido a `endpoint`:
 * solo se aceptan servicios de push conocidos para que nadie lo apunte a otra parte.
 */
export function parseSubscription(x: Record<string, unknown>): Subscription | null {
  const { endpoint, keys } = x;
  const { p256dh, auth } = (keys ?? {}) as Record<string, unknown>;
  if (typeof endpoint !== "string" || endpoint.length > 1000 || !URL.canParse(endpoint)) return null;
  const url = new URL(endpoint);
  if (url.protocol !== "https:" || url.port || url.username || url.password || !PUSH_HOSTS.test(url.hostname)) return null;
  if (typeof p256dh !== "string" || !/^[\w-]{87}=?$/.test(p256dh)) return null;
  if (typeof auth !== "string" || !/^[\w-]{22}(==)?$/.test(auth)) return null;
  return { endpoint: url.href, p256dh, auth };
}

const TIMEOUT_MS = 10_000;
/** Resend acepta pocos pedidos por segundo. */
const EMAIL_PAUSE_MS = 600;
const PUSH_BATCH = 10;

const pushKey = () => (process.env.VAPID_PRIVATE_KEY && process.env.VAPID_PUBLIC_KEY) || null;

export const channelsFor = (address: string) => ({ push: pushKey(), email: emailReady() && emailAllowed(address) });

export function configuredSenders(): Senders {
  const key = pushKey();
  return {
    push: key ? (to, message) => sendNotification(
      { endpoint: to.endpoint, keys: { p256dh: to.p256dh, auth: to.auth } },
      JSON.stringify(message),
      {
        vapidDetails: { subject: process.env.VAPID_SUBJECT ?? appUrl(), publicKey: key, privateKey: process.env.VAPID_PRIVATE_KEY! },
        // Si el celular estuvo apagado, un aviso de hace horas ya no sirve.
        TTL: 2 * 3600, urgency: "high", topic: "practica", timeout: TIMEOUT_MS,
      },
    ) : undefined,
    email: emailReady() ? (emails) => sendEmails(emails) : undefined,
  };
}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout;
  const limit = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS); });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

const statusOf = (e: unknown) => (e as { statusCode?: number } | null)?.statusCode;

/** El log lleva solo el id: ni el email ni el endpoint, que alcanza para mandar avisos. */
const logFailure = (channel: string, user: string, e: unknown) =>
  console.error("No salió el recordatorio", { channel, user, reason: statusOf(e) ?? (e instanceof Error ? e.message : "desconocido") });

/** Avisa en todos los dispositivos de la persona y devuelve en cuántos salió. */
export async function pushTo(user: string, message: Message, push: NonNullable<Senders["push"]>): Promise<number> {
  const { rows } = await db().query<Subscription>("select endpoint, p256dh, auth from push_subscription where user_id = $1", [user]);
  let sent = 0;
  await Promise.all(rows.map(async (subscription) => {
    try {
      await withTimeout(push(subscription, message));
      sent++;
    } catch (e) {
      logFailure("push", user, e);
      // 404 y 410: el navegador dio de baja la suscripción y no vuelve.
      if ([404, 410].includes(statusOf(e)!)) await db().query("delete from push_subscription where endpoint = $1", [subscription.endpoint]);
    }
  }));
  return sent;
}

type Row = Recipient & Pick<Reminder, "time" | "timezone"> & { data: unknown };
type Due = { row: Row; day: string; message: Message };

/** Manda los recordatorios que tocan ahora. Ante la duda no repite: mejor perder un aviso que duplicarlo. */
export async function sendDue(now = new Date(), senders = configuredSenders(), wait = sleep): Promise<{ push: number; email: number }> {
  const { rows } = await db().query<Row>(
    `select u.id, u.email, u.name, r.at_time as time, r.timezone, p.data
     from reminder r join "user" u on u.id = r.user_id left join progress p on p.user_id = r.user_id
     where r.push or r.email`,
  );
  const due = rows.flatMap((row): Due[] => {
    try {
      const { progress } = parseProgress(row.data ? JSON.stringify(row.data) : null);
      if (!isDue({ ...row, days: progress.days }, now)) return [];
      const day = dueDay(row, now)!;
      return [{ row, day, message: reminderText(progress, day) }];
    } catch (e) {
      logFailure("todos", row.id, e);
      return [];
    }
  });
  const [push, email] = await Promise.all([
    senders.push ? pushDue(due, senders.push) : 0,
    senders.email ? emailDue(due.filter(({ row }) => emailAllowed(row.email)), senders.email, wait) : 0,
  ]);
  return { push, email };
}

/** Reserva el día de un canal antes de enviar: de dos ejecuciones simultáneas, solo una lo consigue. */
async function reserve(channel: "push" | "email", { row, day }: Due): Promise<boolean> {
  const last = channel === "push" ? "last_sent" : "last_email";
  try {
    const { rows } = await db().query(
      `update reminder set ${last} = $2::date
       where user_id = $1 and ${channel} and at_time = $3 and timezone = $4 and (${last} is null or ${last} < $2::date)
       returning user_id`,
      [row.id, day, row.time, row.timezone],
    );
    return rows.length > 0;
  } catch (e) {
    logFailure(channel, row.id, e);
    return false;
  }
}

async function pushDue(due: Due[], push: NonNullable<Senders["push"]>): Promise<number> {
  let sent = 0;
  for (let i = 0; i < due.length; i += PUSH_BATCH) {
    const counts = await Promise.all(due.slice(i, i + PUSH_BATCH).map(async (d) => {
      if (!(await reserve("push", d))) return 0;
      return pushTo(d.row.id, d.message, push).catch((e) => { logFailure("push", d.row.id, e); return 0; });
    }));
    sent += counts.reduce((a, b) => a + b, 0);
  }
  return sent;
}

async function emailDue(due: Due[], send: NonNullable<Senders["email"]>, wait: typeof sleep): Promise<number> {
  let sent = 0;
  for (let i = 0; i < due.length; i += EMAIL_BATCH) {
    const reserved: Due[] = [];
    for (const d of due.slice(i, i + EMAIL_BATCH)) if (await reserve("email", d)) reserved.push(d);
    if (!reserved.length) continue;
    if (sent) await wait(EMAIL_PAUSE_MS);
    const results = await send(reserved.map(({ row, message }) => ({ to: row, message })))
      .catch((e): EmailResult[] => { logFailure("email", "lote", e); return []; });
    sent += results.filter((r) => r === "sent").length;
    const rejected = reserved.filter((_, k) => results[k] === "rejected");
    // Seguro que no salieron: se libera el día y la próxima corrida vuelve a probar si todavía está a tiempo.
    for (const { row, day } of rejected) {
      await db().query("update reminder set last_email = null where user_id = $1 and last_email = $2::date", [row.id, day]);
    }
    if (rejected.length) break;
  }
  return sent;
}
