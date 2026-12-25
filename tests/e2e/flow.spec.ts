import { expect, test, type Page } from "@playwright/test";
import { NODES } from "../../src/lib/curriculum";

const KEY = "hornero:progreso";
const next = (page: Page) => page.getByRole("button", { name: "Listo, siguiente" });

/** Deja hechas las primeras n prácticas. */
async function seed(page: Page, n: number, extra: object = {}) {
  const done = Object.fromEntries(NODES.slice(0, n).flatMap((x) => x.tasks.filter((t) => !t.extra)).map((t) => [t.id, "2026-12-01"]));
  await page.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); },
    [KEY, JSON.stringify({ version: 1, done, days: {}, minutes: 15, ...extra })] as const);
}

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  (page as Page & { errors?: string[] }).errors = errors;
});
test.afterEach(async ({ page }) => {
  expect((page as Page & { errors?: string[] }).errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), "desborde horizontal").toBeLessThanOrEqual(0);
});

test("sesión de 15: practicar, recargar en el medio y terminar", async ({ page }, info) => {
  await page.goto("/");
  await page.getByText("15 min", { exact: true }).click();
  await expect(page.locator(".plan li")).toHaveCount(2);
  await page.screenshot({ path: info.outputPath("inicio.png") });
  await page.getByRole("link", { name: "Empezar la práctica" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Soltar las manos");
  await next(page).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mirá la clase");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mirá la clase");
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: info.outputPath("video.png"), fullPage: true });
  await next(page).click();
  await expect(page.getByText("Hoy tocaste 15 minutos y llevás 1 día de racha.")).toBeVisible();
  await page.screenshot({ path: info.outputPath("fin.png") });
  await page.getByRole("link", { name: "Volver al diapasón" }).click();
  await expect(page.getByRole("heading", { name: "Hoy ya practicaste" })).toBeVisible();
  await page.getByRole("link", { name: "Hacer otra sesión" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("La postura en espejo");
});

test("diapasón: hecha se repasa, actual se empieza, bloqueada avisa", async ({ page }, info) => {
  await seed(page, 27, { days: { "2026-12-01": 30 } });
  await page.goto("/");
  await expect(page.locator(".node.done")).toHaveCount(27);
  await page.locator(".node.current").click();
  await expect(page.locator(".bubble").getByRole("link", { name: "Empezar" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("diapason.png") });
  await page.keyboard.press("Escape");
  await expect(page.locator(".bubble")).toHaveCount(0);
  await page.locator(".node.locked").first().click();
  await expect(page.locator(".bubble")).toContainText("Se abre cuando termines");
  await page.locator(".node.done").nth(26).click();
  await page.getByRole("link", { name: "Repasar" }).click();
  await next(page).click();
  await expect(page.getByText("2 de 4")).toBeVisible();
  const p = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), KEY);
  expect(Object.keys(p.done).length).toBe(NODES.slice(0, 27).flatMap((n) => n.tasks.filter((t) => !t.extra)).length);
});

test("acordes, metrónomo y reloj", async ({ page }, info) => {
  await seed(page, 27);
  await page.goto("/practica");
  await next(page).click();
  await expect(page.locator(".chord").first()).toBeVisible();
  await page.getByRole("button", { name: "Subir 2" }).click();
  await page.getByRole("button", { name: "Arrancar" }).click();
  await expect(page.locator(".beats .hit")).toBeVisible();
  await page.getByRole("button", { name: "Iniciar reloj" }).click();
  await expect(page.getByRole("timer")).toHaveText("9:58", { timeout: 5000 });
  await page.screenshot({ path: info.outputPath("acordes.png"), fullPage: true });
  await page.getByRole("button", { name: "Parar" }).click();
  await expect(page.locator(".beats .hit")).toHaveCount(0);
});

test("el desafío se puede dejar pasar sin sumar el premio", async ({ page }) => {
  await seed(page, 5, { minutes: 30 });
  await page.goto("/practica");
  await next(page).click();
  await next(page).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Desafío de la semana");
  await page.getByRole("button", { name: "Seguir sin superarlo" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Anotá cómo te fue");
  const p = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), KEY);
  expect(p.missed).toHaveLength(1);
});

test("progreso roto: avisa, guarda copia y sigue andando", async ({ page }) => {
  await page.addInitScript((k) => localStorage.setItem(k, "{roto"), KEY);
  await page.goto("/");
  await expect(page.locator(".notice")).toContainText("Quedó una copia");
  expect(await page.evaluate((k) => localStorage.getItem(`${k}:copia`), KEY)).toBe("{roto");
});

test("retroceder muestra la tarea anterior sin duplicar minutos", async ({ page }, info) => {
  await seed(page, 0, { minutes: 15 });
  await page.goto("/practica");
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toHaveText("Soltar las manos");
  await expect(page.getByRole("button", { name: "Anterior" })).toHaveCount(0);
  await next(page).click();
  await page.getByRole("button", { name: "Anterior" }).click();
  await expect(title).toHaveText("Soltar las manos");
  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  await expect(title).toHaveText("Mirá la clase");
  await page.screenshot({ path: info.outputPath("anterior.png") });
  await next(page).click();
  await page.getByRole("button", { name: "Volver a la última tarea" }).click();
  await expect(title).toHaveText("Mirá la clase");
  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  await expect(page.getByText("Hoy tocaste 15 minutos")).toBeVisible();
});
