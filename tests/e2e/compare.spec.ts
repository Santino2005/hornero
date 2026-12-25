import { expect, test, type Page } from "@playwright/test";
import { RATE, strum } from "../synth";
import { fakeMic, wav } from "./wav";

// Mi menor y La menor, un segundo y medio cada uno. La referencia son cuatro vueltas; el micrófono repite la misma.
const loop = new Float32Array(RATE * 3);
loop.set(strum("Em", 1.5), 0);
loop.set(strum("Am", 1.5), RATE * 1.5);
const song = new Float32Array(loop.length * 4);
for (let i = 0; i < 4; i++) song.set(loop, i * loop.length);
const reference = wav("referencia", song);
test.use({ launchOptions: fakeMic(wav("em-am-comparar", loop)), permissions: ["microphone"] });

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("compara lo que toco con un archivo de referencia", async ({ page }, info) => {
  test.setTimeout(60_000);
  await page.goto("/comparar");
  await page.getByLabel("Elegir archivo").setInputFiles(reference);
  await page.getByRole("button", { name: "Seguir y tocar" }).click({ timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Ahora vos" })).toBeVisible();
  expect(await fits(page)).toBe(true);

  await page.getByRole("button", { name: "Empezar a tocar" }).click();
  await expect(page.getByText("Preparate")).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancelar" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Terminar" })).toBeFocused();
  await expect(page.locator(".score strong")).toHaveText("0:11", { timeout: 25_000 });
  await page.getByRole("button", { name: "Terminar" }).click();

  await expect(page.getByRole("heading", { name: "Cómo te fue" })).toBeVisible();
  const row = (name: string) => page.locator(".ref-parts div").filter({ hasText: name }).locator("dd");
  expect(parseInt(await row("Acordes").innerText())).toBeGreaterThanOrEqual(70);
  await expect(row("Dedos")).toHaveText("Sin datos");
  expect(await fits(page)).toBe(true);
  await page.screenshot({ path: info.outputPath("resultado.png"), fullPage: true });

  await page.getByRole("button", { name: "Tocar otra vez" }).click();
  await expect(page.getByRole("button", { name: "Empezar a tocar" })).toBeVisible();

  // Queda guardada sin el audio y se puede borrar.
  await page.reload();
  await page.getByRole("button", { name: /^Tocar referencia/ }).click();
  await expect(page.getByText("Abrir el archivo")).toBeVisible();
  await page.getByRole("button", { name: "Cambiar la referencia" }).click();
  await page.getByRole("button", { name: /^Borrar referencia/ }).click();
  await page.getByRole("button", { name: "Conservar" }).click();
  await expect(page.getByRole("button", { name: /^Borrar referencia/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Sí, borrar" }).click();
  await expect(page.getByRole("heading", { name: "Tus referencias" })).toBeHidden();
});

test("un link que no es de YouTube explica qué hacer", async ({ page }, info) => {
  await page.goto("/comparar");
  await page.getByLabel("Link de YouTube").fill("https://vimeo.com/123");
  await page.getByRole("button", { name: "Usar este video" }).click();
  await expect(page.locator("#ref-link-error")).toContainText("no es un link de un video de YouTube");
  await expect(page.getByLabel("Link de YouTube")).toHaveAttribute("aria-invalid", "true");
  expect(await fits(page)).toBe(true);
  await page.screenshot({ path: info.outputPath("link.png"), fullPage: true });
});

test("un archivo sin sonido legible da un error claro", async ({ page }) => {
  await page.goto("/comparar");
  await page.getByLabel("Elegir archivo").setInputFiles({ name: "roto.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("esto no es audio") });
  await expect(page.locator(".tool .notice")).toContainText("Convertilo a MP4, MP3 o WAV");
  await expect(page.getByText("Elegir otro archivo")).toBeVisible();
});

const oembed = "https://www.youtube.com/oembed**";
const pick = async (page: Page, id: string) => {
  await page.getByLabel("Link de YouTube").fill(`https://youtu.be/${id}`);
  await page.getByRole("button", { name: "Usar este video" }).click();
};

test("con YouTube bloqueado explica qué pasa y no deja compartir", async ({ page }, info) => {
  await page.route("https://www.youtube.com/**", (r) => r.abort());
  await page.goto("/comparar");
  await pick(page, "aaaaaaaaaaa");
  await expect(page.getByText("No se pudo cargar YouTube")).toBeVisible();
  // En el celular no se ofrece escuchar la pestaña.
  if (info.project.name === "compu") await expect(page.getByRole("button", { name: "Compartir y escuchar" })).toBeDisabled();
});

test("el título que llega tarde no pisa el del video elegido después", async ({ page }) => {
  await page.route("https://www.youtube.com/iframe_api", (r) => r.abort());
  let release = () => {};
  const held = new Promise<void>((r) => { release = r; });
  await page.route(oembed, async (r) => {
    const first = r.request().url().includes("aaaaaaaaaaa");
    if (first) await held;
    await r.fulfill({ json: { title: first ? "Primero" : "Segundo" }, headers: { "access-control-allow-origin": "*" } });
  });
  await page.goto("/comparar");
  await pick(page, "aaaaaaaaaaa");
  await page.getByRole("button", { name: "Cambiar la referencia" }).click();
  await pick(page, "bbbbbbbbbbb");
  await expect(page.getByLabel("Nombre")).toHaveValue("Segundo");
  await page.getByLabel("Nombre").fill("");
  const late = page.waitForResponse((r) => r.url().includes("aaaaaaaaaaa"));
  release();
  await late;
  await page.waitForTimeout(200);
  await expect(page.getByLabel("Nombre")).toHaveValue("");
});
