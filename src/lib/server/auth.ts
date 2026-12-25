import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import type { Pool } from "pg";
import { db, hasDb } from "./db";

/** El login se ofrece solo si está todo configurado. */
export const authReady = (): boolean =>
  hasDb() && Boolean(process.env.BETTER_AUTH_SECRET && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

// Si se agregan plugins o campos que cambien las tablas, repetirlos en scripts/migrate.mjs.
const create = () =>
  betterAuth({
    database: db() as unknown as Pool,
    baseURL: process.env.BETTER_AUTH_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    socialProviders: {
      google: {
        clientId: process.env.GOOGLE_CLIENT_ID!,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
        prompt: "select_account",
      },
    },
    account: { encryptOAuthTokens: true },
    // Se renueva una vez por día de uso.
    session: { expiresIn: 60 * 60 * 24 * 60, updateAge: 60 * 60 * 24 },
    // Manda al navegador la cookie renovada cuando la sesión se consulta desde nuestras rutas. Tiene que ir última.
    plugins: [nextCookies()],
  });

let instance: ReturnType<typeof create> | undefined;

export const auth = () => (authReady() ? (instance ??= create()) : null);

/** Falso si el pedido viene de la página de otro sitio. */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("host") ?? new URL(request.url).host;
  return URL.canParse(origin) && new URL(origin).host === host;
}
