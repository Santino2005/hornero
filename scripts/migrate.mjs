// Crea o actualiza las tablas. Se puede correr las veces que haga falta (Node 22.18 o más, porque importa un .ts):
//   node --env-file=.env.local scripts/migrate.mjs
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { getMigrations } from "better-auth/db/migration";
import { createPool } from "../src/lib/server/db.ts";

export async function migrate(pool) {
  // Primero Better Auth: schema.sql referencia su tabla "user".
  const { runMigrations } = await getMigrations({ database: pool });
  await runMigrations();
  await pool.query(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.DATABASE_URL) {
    console.error("Falta DATABASE_URL.");
    process.exit(1);
  }
  const pool = createPool(process.env.DATABASE_URL, 1);
  try {
    await migrate(pool);
    console.log("Tablas al día.");
  } finally {
    await pool.end();
  }
}
