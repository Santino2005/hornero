import { expect, test } from "@playwright/test";
import { NODES } from "../../src/lib/curriculum";

test.use({ launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] }, permissions: ["camera"] });

test("la cámara abre, deja calibrar y no inventa una mano", async ({ page }, info) => {
  test.setTimeout(40_000);
  const done = Object.fromEntries([...NODES.slice(0, 27).flatMap((n) => n.tasks), NODES[27].tasks[0]].map((t) => [t.id, "2026-12-01"]));
  await page.addInitScript((v) => localStorage.setItem("hornero:progreso", v), JSON.stringify({ version: 1, minutes: 30, days: {}, done }));
  await page.goto("/practica");
  await page.getByRole("button", { name: "Mirar mi mano con la cámara" }).click();
  const corner = page.getByRole("button", { name: /Sexta cuerda, en la cejuela/ });
  await expect(corner).toBeVisible({ timeout: 25_000 });
  const before = (await corner.boundingBox())!.x;
  await corner.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await corner.boundingBox())!.x).toBeGreaterThan(before);
  await page.screenshot({ path: info.outputPath("calibrar.png"), fullPage: true });
  await page.getByRole("button", { name: "Los puntos están bien" }).click();
  await expect(page.getByText(/No se ve tu mano|Se perdió de vista/)).toBeVisible();
  await expect(page.getByText("Los dedos parecen en su lugar")).toHaveCount(0);
});
