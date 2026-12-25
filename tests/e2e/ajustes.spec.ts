import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("el calendario funciona sin cuenta", async ({ page }, info) => {
  await page.route("**/api/cuenta", (r) => r.fulfill({ json: { available: false, user: null } }));
  await page.clock.setFixedTime(new Date("2026-12-25T12:00:00-03:00"));
  await page.goto("/ajustes");
  await page.getByLabel("Hora de practicar").fill("20:30");

  const google = page.getByRole("link", { name: "Agregar a Google Calendar" });
  await expect(google).toHaveAttribute("href", /203000/);
  const url = new URL((await google.getAttribute("href"))!);
  expect(url.hostname).toBe("calendar.google.com");
  expect(url.searchParams.get("dates")).toBe("20261225T203000/20261225T210000");
  expect(url.searchParams.get("ctz")).toMatch(/Buenos_Aires$/);
  expect(url.searchParams.get("recur")).toBe("RRULE:FREQ=DAILY");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar para otro calendario" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("hornero.ics");
  const ics = readFileSync(await file.path(), "utf8");
  expect(ics).toContain("DTSTART:20261225T203000");
  expect(ics).toContain("BEGIN:VALARM");

  await expect(page.getByRole("button", { name: "Email" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), "desborde horizontal").toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath("ajustes.png"), fullPage: true });
});

test("al salir de la cuenta no quedan botones de avisos", async ({ page }) => {
  let user: object | null = { id: "a", name: "Ana", email: "ana@x.com" };
  const reminder = { time: "18:15", timezone: "America/Argentina/Buenos_Aires", push: false, email: true };
  await page.route("**/api/cuenta", (r) => r.fulfill({ json: { available: true, user } }));
  await page.route("**/api/progreso", (r) => r.fulfill({ headers: { "X-Hornero-User": "a" }, json: { version: 1, done: {}, days: {}, minutes: 30 } }));
  await page.route("**/api/recordatorio", (r) => {
    expect(r.request().headers()["x-hornero-user"]).toBe("a");
    return r.fulfill({ json: { reminder, channels: { push: null, email: true } } });
  });
  await page.route("**/api/auth/sign-out", (r) => { user = null; return r.fulfill({ json: { success: true } }); });
  await page.goto("/ajustes");
  await expect(page.getByLabel("Hora de practicar")).toHaveValue("18:15");
  await expect(page.getByRole("button", { name: "Email" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Salir" }).click();
  await expect(page.getByText("Entrá con tu cuenta para activarlos.")).toBeVisible();
  for (const name of ["Email", "Mandar una prueba", "Apagar todo"]) await expect(page.getByRole("button", { name })).toHaveCount(0);
});
