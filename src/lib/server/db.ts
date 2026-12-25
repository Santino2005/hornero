import { Pool } from "pg";

type Queryable = { query<T>(text: string, params?: unknown[]): Promise<{ rows: T[] }> };

let current: Queryable | undefined;

/** La base está configurada recién cuando existe DATABASE_URL; sin ella la app funciona solo en el navegador. */
export const hasDb = () => Boolean(current ?? process.env.DATABASE_URL);

/** Único lugar donde se crea un pool: lo comparten las consultas propias, Better Auth y la migración. */
export function createPool(url: string, max = 3): Pool {
  // Hoy pg ya verifica el certificado con estos modos, pero avisa que va a dejar de hacerlo. Se pide explícito.
  const connectionString = url.includes("uselibpqcompat=") ? url : url.replace(/([?&]sslmode=)(prefer|require|verify-ca)(?=&|$)/, "$1verify-full");
  const pool = new Pool({ connectionString, max });
  // Sin esto, una conexión ociosa que corta la base termina el proceso. El pool abre otra cuando haga falta.
  pool.on("error", (e: Error & { code?: string }) => console.error("Se cortó una conexión ociosa con la base:", e.code ?? "sin código"));
  return pool;
}

export function db(): Queryable {
  return (current ??= createPool(process.env.DATABASE_URL!) as unknown as Queryable);
}

/** Para los tests: reemplaza la base por una en memoria (PGlite). */
export const useDb = (q: Queryable) => { current = q; };
