import { expect, test } from "@playwright/test";
import { RATE, pluck } from "../synth";
import { fakeMic, wav } from "./wav";

// Quinta cuerda, 20 centésimas baja.
const low = pluck(110 * 2 ** (-20 / 1200), 2).map((x) => x * 0.6);
test.use({ launchOptions: fakeMic(wav("la-baja", Float32Array.from(low).subarray(0, RATE * 2))), permissions: ["microphone"] });

test("el afinador identifica la cuerda y dice hacia dónde ajustar", async ({ page }, info) => {
  await page.goto("/afinador");
  await page.getByRole("button", { name: "Activar micrófono" }).click();
  await expect(page.locator(".tuner-note")).toHaveText("Lacuerda 5");
  await expect(page.getByText("Está baja: ajustá la clavija")).toBeVisible();
  await page.screenshot({ path: info.outputPath("afinador.png") });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
