import { headers } from "next/headers";

export type SessionUser = { id: string; email: string; name: string };

/** Usuario de la sesión, o null si no entró o si el login no está configurado. */
export async function currentUser(): Promise<SessionUser | null> {
  const { auth } = await import("./auth");
  const session = await auth()?.api.getSession({ headers: await headers() });
  return session ? { id: session.user.id, email: session.user.email, name: session.user.name } : null;
}
