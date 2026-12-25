import { dueDay, isTime, isTimezone, type Reminder } from "../../../lib/reminders";
import { db } from "../../../lib/server/db";
import { channelsFor } from "../../../lib/server/notify";
import { fail, guard, readBody } from "./guard";

export async function GET(request: Request) {
  const user = await guard(request);
  if (user instanceof Response) return user;
  const { rows } = await db().query<Reminder>("select at_time as time, timezone, push, email from reminder where user_id = $1", [user.id]);
  return Response.json({ reminder: rows[0] ?? null, channels: channelsFor(user.email) });
}

export async function PUT(request: Request) {
  const user = await guard(request);
  if (user instanceof Response) return user;
  const { time, timezone, push, email } = await readBody(request);
  if (!isTime(time)) return fail(400, "La hora no es válida.");
  if (!isTimezone(timezone)) return fail(400, "La zona horaria no es válida.");
  if (typeof push !== "boolean" || typeof email !== "boolean") return fail(400, "Falta elegir cómo avisarte.");
  // Si la hora acaba de pasar, lo que se activa o cambia ahora empieza mañana.
  const { rows } = await db().query<Reminder>(
    `insert into reminder (user_id, at_time, timezone, push, email, last_sent, last_email) values ($1, $2, $3, $4, $5, $6::date, $6::date)
     on conflict (user_id) do update set
       at_time = excluded.at_time, timezone = excluded.timezone, push = excluded.push, email = excluded.email,
       last_sent = case when reminder.push and (reminder.at_time, reminder.timezone) = (excluded.at_time, excluded.timezone)
                        then reminder.last_sent else greatest(reminder.last_sent, excluded.last_sent) end,
       last_email = case when reminder.email and (reminder.at_time, reminder.timezone) = (excluded.at_time, excluded.timezone)
                         then reminder.last_email else greatest(reminder.last_email, excluded.last_email) end
     returning at_time as time, timezone, push, email`,
    [user.id, time, timezone, push, email, dueDay({ time, timezone }, new Date())],
  );
  return Response.json({ reminder: rows[0], channels: channelsFor(user.email) });
}

export async function DELETE(request: Request) {
  const user = await guard(request);
  if (user instanceof Response) return user;
  await db().query("delete from reminder where user_id = $1", [user.id]);
  return new Response(null, { status: 204 });
}
