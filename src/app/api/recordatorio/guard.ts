import { currentUser, type SessionUser } from "../../../lib/server/user";

export const fail = (status: number, error: string) => Response.json({ error }, { status });

/** Usuario de la sesión, o la respuesta de rechazo. El navegador siempre manda Origin en POST, PUT y DELETE. */
export async function guard(request: Request): Promise<SessionUser | Response> {
  const reading = request.method === "GET";
  const origin = request.headers.get("origin");
  const own = origin !== null && URL.canParse(origin) && new URL(origin).host === request.headers.get("host");
  if (!own && (origin !== null || !reading)) return fail(403, "Pedido de otro sitio.");
  const user = await currentUser();
  if (!user) return fail(401, "Entrá con tu cuenta.");
  // Una pestaña vieja puede seguir mostrando otra cuenta.
  const shown = request.headers.get("X-Hornero-User");
  if (shown !== user.id && (shown !== null || !reading)) return fail(409, "Entraste con otra cuenta. Recargá la página.");
  return user;
}

export async function readBody(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  return typeof body === "object" && body !== null ? body as Record<string, unknown> : {};
}
