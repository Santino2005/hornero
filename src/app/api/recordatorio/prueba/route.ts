import type { Reminder } from "../../../../lib/reminders";
import { db } from "../../../../lib/server/db";
import { channelsFor, configuredSenders, pushTo } from "../../../../lib/server/notify";
import { fail, guard } from "../guard";

const DAILY = { push: 20, email: 3 };
const DAILY_EMAILS_TOTAL = 20;
const MESSAGE = { title: "Prueba de Hornero", body: "Así te va a llegar el recordatorio." };

export async function POST(request: Request) {
  const user = await guard(request);
  if (user instanceof Response) return user;
  const { rows: [reminder] } = await db().query<Reminder>("select push, email from reminder where user_id = $1", [user.id]);
  const channels = channelsFor(user.email);
  const wants = { push: Boolean(reminder?.push && channels.push), email: Boolean(reminder?.email && channels.email) };
  if (!wants.push && !wants.email) return fail(400, "Primero activá un aviso.");

  const allowed = { push: wants.push && await claim(user.id, "push"), email: wants.email && await claim(user.id, "email") };
  if (!allowed.push && !allowed.email) return fail(429, "Ya se mandaron las pruebas de hoy. Probá mañana.");

  const senders = configuredSenders();
  const [push, email] = await Promise.all([
    allowed.push ? pushTo(user.id, MESSAGE, senders.push!) : 0,
    allowed.email ? senders.email!([{ to: user, message: MESSAGE }]).then(([r]) => r === "sent", () => false) : false,
  ]);
  return push || email ? Response.json({ push: push > 0, email }) : fail(502, "No se pudo enviar. Volvé a activar el aviso y probá de nuevo.");
}

/** Cuenta la prueba antes de mandarla. Cada tope se controla en una sola sentencia, así los pedidos simultáneos no lo pasan. */
async function claim(user: string, channel: "push" | "email"): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  const { rows } = await db().query(
    `insert into test_send (user_id, channel, day, sent) values ($1, $2, $3::date, 1)
     on conflict (user_id, channel, day) do update set sent = test_send.sent + 1 where test_send.sent < $4::int returning sent`,
    [user, channel, day, DAILY[channel]],
  );
  if (!rows.length || channel === "push") return rows.length > 0;
  const total = await db().query(
    `insert into test_email_total (day, sent) values ($1::date, 1)
     on conflict (day) do update set sent = test_email_total.sent + 1 where test_email_total.sent < $2::int returning sent`,
    [day, DAILY_EMAILS_TOTAL],
  );
  return total.rows.length > 0;
}
