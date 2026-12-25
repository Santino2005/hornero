// Confirma con YouTube que cada video del plan existe y se puede insertar.
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../src/lib/curriculum/weeks.ts", import.meta.url), "utf8");
const ids = [...new Set([...src.matchAll(/\bv\("([\w-]{11})"/g)].map((m) => m[1]))];
const failed = [];

async function check(id) {
  const url = `https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) failed.push(`${id}: HTTP ${res.status}`);
  } catch (e) {
    failed.push(`${id}: ${e.message}`);
  }
}

const queue = [...ids];
await Promise.all(Array.from({ length: 8 }, async () => {
  while (queue.length) await check(queue.pop());
}));

console.log(`${ids.length - failed.length} de ${ids.length} videos disponibles`);
if (failed.length) { console.error(failed.join("\n")); process.exit(1); }
