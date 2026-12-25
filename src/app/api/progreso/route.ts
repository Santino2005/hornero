import { mergeNewer } from "../../../lib/merge";
import { emptyProgress, parseProgress, type Progress } from "../../../lib/progress";
import { sameOrigin } from "../../../lib/server/auth";
import { db } from "../../../lib/server/db";
import { currentUser, type SessionUser } from "../../../lib/server/user";

export const dynamic = "force-dynamic";

const MAX_BYTES = 200_000;
/** Dice de quién es el progreso: el navegador lo usa para no mezclar cuentas. */
const USER = "X-Hornero-User";
const headers = { "Cache-Control": "private, no-store" };

const fail = (status: number, error: string) => Response.json({ error }, { status, headers });
const reply = (user: SessionUser, progress: Progress) => Response.json(progress, { headers: { ...headers, [USER]: user.id } });

export async function GET(request: Request) {
  if (!sameOrigin(request)) return fail(403, "Origen no permitido.");
  const user = await currentUser();
  if (!user) return fail(401, "Entrá con tu cuenta.");
  const { rows } = await db().query<{ data: Progress }>("select data from progress where user_id = $1", [user.id]);
  return reply(user, rows[0]?.data ?? emptyProgress());
}

export async function PUT(request: Request) {
  if (!sameOrigin(request)) return fail(403, "Origen no permitido.");
  const user = await currentUser();
  if (!user) return fail(401, "Entrá con tu cuenta.");
  // La cuenta pudo cambiar en otra pestaña después de que esta cargara su progreso.
  if ((request.headers.get(USER) ?? user.id) !== user.id) return fail(409, "Entraste con otra cuenta.");

  if (Number(request.headers.get("content-length")) > MAX_BYTES) return fail(413, "El progreso es demasiado grande.");
  const raw = await request.text();
  if (tooBig(raw)) return fail(413, "El progreso es demasiado grande.");
  const { progress, corrupt } = parseProgress(raw);
  if (corrupt || !wellFormed(progress)) return fail(400, "El progreso no tiene el formato esperado.");

  // Se escribe solo si nadie cambió la fila desde que se leyó; si no, se vuelve a fusionar con lo nuevo.
  for (let attempt = 0; attempt < 8; attempt++) {
    const { rows } = await db().query<{ data: string }>("select data::text as data from progress where user_id = $1", [user.id]);
    const before = rows[0]?.data;
    const merged = mergeNewer(before ? JSON.parse(before) : emptyProgress(), progress);
    const next = JSON.stringify(merged);
    if (tooBig(next)) return fail(413, "El progreso es demasiado grande.");
    const written = before
      ? await db().query(
          "update progress set data = $2::jsonb, updated_at = now() where user_id = $1 and data = $3::jsonb returning user_id",
          [user.id, next, before],
        )
      : await db().query(
          "insert into progress (user_id, data) values ($1, $2::jsonb) on conflict (user_id) do nothing returning user_id",
          [user.id, next],
        );
    if (written.rows.length) return reply(user, merged);
  }
  return fail(503, "No se pudo guardar. Probá de nuevo.");
}

const tooBig = (text: string) => Buffer.byteLength(text) > MAX_BYTES;

/** parseProgress mira la forma general; acá se controla lo que la fusión da por cierto. */
function wellFormed({ done, days, missed, session }: Progress): boolean {
  const strings = (x: unknown) => Array.isArray(x) && x.every((s) => typeof s === "string");
  return (
    Object.values(done).every((day) => typeof day === "string") &&
    Object.values(days).every((m) => Number.isFinite(m) && m >= 0) &&
    (missed === undefined || strings(missed)) &&
    (session === undefined ||
      (typeof session === "object" && session !== null && typeof session.day === "string" &&
        Number.isFinite(session.minutes) && strings(session.taskIds)))
  );
}
