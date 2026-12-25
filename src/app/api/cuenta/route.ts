import { authReady, sameOrigin } from "../../../lib/server/auth";
import { db } from "../../../lib/server/db";
import { currentUser } from "../../../lib/server/user";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  const user = await currentUser();
  return Response.json({ available: authReady(), user: user && { id: user.id, name: user.name, email: user.email } }, { headers });
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Origen no permitido." }, { status: 403, headers });
  const user = await currentUser();
  if (!user) return Response.json({ error: "Entrá con tu cuenta." }, { status: 401, headers });
  // La cuenta pudo cambiar en otra pestaña: se borra solo la que la persona está viendo.
  if (request.headers.get("X-Hornero-User") !== user.id) return Response.json({ error: "Entraste con otra cuenta." }, { status: 409, headers });
  // Sesiones, cuentas vinculadas, progreso y recordatorios caen en cascada.
  await db().query(`delete from "user" where id = $1`, [user.id]);
  return new Response(null, { status: 204, headers });
}
