import { expect, test } from "@playwright/test";
import { NODES } from "../../src/lib/curriculum";
import { RATE, strum } from "../synth";
import { fakeMic, wav } from "./wav";

// Mi menor y La menor, un segundo y medio cada uno, en bucle.
const loop = new Float32Array(RATE * 3);
loop.set(strum("Em", 1.5), 0);
loop.set(strum("Am", 1.5), RATE * 1.5);
test.use({ launchOptions: fakeMic(wav("em-am", loop)), permissions: ["microphone"] });

const seed = (n: number, more: string[] = []) => JSON.stringify({
  version: 1, minutes: 30, days: {},
  done: Object.fromEntries([...NODES.slice(0, n).flatMap((x) => x.tasks.filter((t) => !t.extra).map((t) => t.id)), ...more].map((id) => [id, "2026-12-01"])),
});

test("reconoce los acordes que suenan", async ({ page }, info) => {
  await page.addInitScript((v) => localStorage.setItem("hornero:progreso", v), seed(27, ["s5d4-1"]));
  await page.goto("/practica");
  await page.getByRole("button", { name: "Activar micrófono" }).click();
  await expect(page.getByText("Suena Mi menor")).toBeVisible();
  await expect(page.getByText("Se parece más a La menor")).toBeVisible();
  await expect(page.getByText(/Acordes seguidos: [3-9]/)).toBeVisible({ timeout: 10_000 });
  await page.screenshot({ path: info.outputPath("escucha.png"), fullPage: true });
});

test("el desafío cuenta los cambios y da un resultado", async ({ page }, info) => {
  await page.clock.install();
  await page.addInitScript((v) => localStorage.setItem("hornero:progreso", v), seed(29, NODES[29].tasks.slice(0, 2).map((t) => t.id)));
  await page.goto("/practica");
  await page.getByRole("button", { name: "Empezar a contar" }).click();
  await expect(page.locator(".score strong")).toHaveText(/^[4-9]$/, { timeout: 12_000 });
  await page.clock.fastForward(60_000);
  await expect(page.getByText(/Llegaste a \d+ de 15/)).toBeVisible();
  await page.screenshot({ path: info.outputPath("desafio.png") });
  await expect(page.getByRole("button", { name: "Me salió" })).toBeVisible();
});
