import { Resend } from "resend";

export type Message = { title: string; body: string };
export type Recipient = { id: string; email: string; name: string };
export type Email = { to: Recipient; message: Message };
/** "rejected": Resend no lo aceptó por límite o cupo, así que repetirlo más tarde no duplica. */
export type EmailResult = "sent" | "failed" | "rejected";

/** Máximo de Resend por pedido. */
export const EMAIL_BATCH = 100;
const RETRY_WAITS = [1000, 2000];
const TIMEOUT_MS = 10_000;

export const appUrl = () => (process.env.APP_URL
  ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")
).replace(/\/$/, "");

export const emailReady = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

/** Sin dominio propio Resend solo entrega al dueño de la cuenta: EMAIL_ONLY_TO limita el canal a esa dirección. */
export function emailAllowed(address: string): boolean {
  const only = process.env.EMAIL_ONLY_TO?.trim().toLowerCase();
  return !only || address.trim().toLowerCase() === only;
}

export const sleep = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

/** Manda hasta 100 emails en un pedido. El resultado va en el mismo orden. */
export async function sendEmails(emails: Email[], wait = sleep): Promise<EmailResult[]> {
  const resend = new Resend(process.env.RESEND_API_KEY);
  const url = appUrl();
  const payload = emails.map(({ to, message }) => ({ from: process.env.EMAIL_FROM!, to: to.email, ...emailContent(to.name, message, url) }));
  const idempotencyKey = crypto.randomUUID();
  const all = (result: EmailResult) => emails.map(() => result);

  for (let attempt = 0; ; attempt++) {
    // Con "permissive" una dirección inválida no voltea a las demás.
    const { data, error, headers } = await resend.batch.send(payload, {
      batchValidation: "permissive", idempotencyKey, signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!error) {
      const bad = new Set(data.errors?.map((e) => e.index));
      if (bad.size) console.error("Emails rechazados por Resend", { users: emails.filter((_, i) => bad.has(i)).map((e) => e.to.id) });
      return emails.map((_, i) => (bad.has(i) ? "failed" : "sent"));
    }
    console.error("Resend no aceptó el pedido", { status: error.statusCode, reason: error.name });
    if (error.statusCode !== 429) return all("failed");
    // El cupo diario o mensual no se libera en unos segundos.
    if (error.name !== "rate_limit_exceeded" || attempt === RETRY_WAITS.length) return all("rejected");
    const asked = Number(headers?.["retry-after"]) * 1000;
    await wait(asked > 0 ? Math.min(asked, 5000) : RETRY_WAITS[attempt]);
  }
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function emailContent(name: string, { title, body }: Message, url: string) {
  const hello = name.trim() ? `Hola, ${name.trim()}.` : "Hola.";
  const link = escapeHtml(url);
  return {
    subject: title,
    text: `${hello}\n\n${title}\n${body}\n\nEmpezar la práctica: ${url}/practica\n\nCambiar o apagar este aviso: ${url}/ajustes\n`,
    html: `<!doctype html><html lang="es-AR"><body style="margin:0;padding:24px;background:#f7ead0;color:#38200f;font:17px/1.5 sans-serif">
<div style="max-width:480px;margin:0 auto;padding:24px;background:#fff8e9;border:2px solid #57301d;border-radius:14px">
<p style="margin:0 0 16px">${escapeHtml(hello)}</p>
<h1 style="margin:0 0 8px;font-size:26px;line-height:1.2">${escapeHtml(title)}</h1>
<p style="margin:0 0 24px">${escapeHtml(body)}</p>
<a href="${link}/practica" style="display:inline-block;padding:12px 22px;background:#a4532a;color:#ffffff;border-radius:12px;font-weight:bold;text-decoration:none">Empezar la práctica</a>
</div>
<p style="max-width:480px;margin:16px auto 0;color:#704c35;font-size:14px"><a href="${link}/ajustes" style="color:#704c35">Cambiar o apagar este aviso</a></p>
</body></html>`,
    headers: { "List-Unsubscribe": `<${url}/ajustes>` },
  };
}
