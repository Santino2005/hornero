import { db } from "../../../lib/server/db";
import { parseSubscription } from "../../../lib/server/notify";
import { fail, guard, readBody } from "../recordatorio/guard";

const MAX_DEVICES = 10;

export async function POST(request: Request) {
  const user = await guard(request);
  if (user instanceof Response) return user;
  const body = await readBody(request);
  const subscription = parseSubscription(body);
  if (!subscription) return fail(400, "La suscripción no es válida.");
  // Sin `claim` solo se confirma un dispositivo propio. Cambia de cuenta únicamente si la persona lo pide.
  if (body.claim !== true) {
    const { rows } = await db().query("select 1 from push_subscription where endpoint = $1 and user_id = $2", [subscription.endpoint, user.id]);
    return rows.length ? new Response(null, { status: 204 }) : fail(409, "Activá la notificación en este dispositivo.");
  }
  const { rows } = await db().query(
    `insert into push_subscription (endpoint, user_id, p256dh, auth)
     select $1::text, $2::text, $3::text, $4::text
     where (select count(*) from push_subscription where user_id = $2::text and endpoint <> $1::text) < ${MAX_DEVICES}
     on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth
     returning 1`,
    [subscription.endpoint, user.id, subscription.p256dh, subscription.auth],
  );
  return rows.length ? new Response(null, { status: 204 }) : fail(409, `Ya hay ${MAX_DEVICES} dispositivos con avisos.`);
}

export async function DELETE(request: Request) {
  const user = await guard(request);
  if (user instanceof Response) return user;
  const { endpoint } = await readBody(request);
  if (typeof endpoint !== "string") return fail(400, "Falta la suscripción.");
  await db().query("delete from push_subscription where endpoint = $1 and user_id = $2", [endpoint, user.id]);
  return new Response(null, { status: 204 });
}
