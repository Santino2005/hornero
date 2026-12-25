import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useDb } from "../src/lib/server/db";
import { emailContent, sendEmails, type Email, type EmailResult } from "../src/lib/server/email";
import { channelsFor, parseSubscription, sendDue, type Subscription } from "../src/lib/server/notify";

const session = vi.hoisted(() => ({ user: null as { id: string; email: string; name: string } | null }));
vi.mock("../src/lib/server/user", () => ({ currentUser: async () => session.user }));

const NOW = new Date("2026-12-25T22:05:00Z"); // 19:05 en Buenos Aires
const ZONE = "America/Argentina/Buenos_Aires";
const pg = new PGlite();

async function addUser(id: string, over: { time?: string; zone?: string; push?: boolean; email?: boolean; days?: object } = {}) {
  await pg.query(`insert into "user" values ($1, $2, $3)`, [id, `${id}@x.com`, id]);
  await pg.query("insert into reminder (user_id, at_time, timezone, push, email) values ($1, $2, $3, $4, $5)",
    [id, over.time ?? "19:00", over.zone ?? ZONE, over.push ?? false, over.email ?? true]);
  if (over.days) await pg.query("insert into progress (user_id, data) values ($1, $2)", [id, { version: 1, done: {}, days: over.days, minutes: 15 }]);
}
const addDevice = (user: string, endpoint: string) => pg.query("insert into push_subscription values ($1, $2, 'p', 'a')", [endpoint, user]);
const accept = () => vi.fn(async (emails: Email[]): Promise<EmailResult[]> => emails.map(() => "sent"));
const noWait = async () => {};
const lastEmail = async (id: string) => (await pg.query<{ d: string | null }>("select last_email::text d from reminder where user_id = $1", [id])).rows[0].d;
const lastSent = async (id: string) => (await pg.query<{ d: string | null }>("select last_sent::text d from reminder where user_id = $1", [id])).rows[0].d;

beforeAll(async () => {
  await pg.exec(`create table "user" (id text primary key, email text, name text)`);
  const schema = readFileSync("db/schema.sql", "utf8");
  await pg.exec(schema);
  await pg.exec(schema); // Se puede aplicar de nuevo.
  useDb(pg);
});
beforeEach(async () => {
  await pg.exec(`delete from "user"; delete from test_email_total`);
  for (const name of ["EMAIL_ONLY_TO", "RESEND_API_KEY", "EMAIL_FROM", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"]) vi.stubEnv(name, "");
  session.user = null;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("sendDue", () => {
  it("elige solo los que tocan y anota el día", async () => {
    await addUser("toca", { days: { "2026-12-24": 15 } });
    await addUser("practico", { days: { "2026-12-25": 15 } });
    await addUser("mas-tarde", { time: "21:00" });
    await addUser("sin-canales", { email: false });
    const email = accept();
    expect(await sendDue(NOW, { email })).toEqual({ push: 0, email: 1 });
    expect(email.mock.calls[0][0]).toMatchObject([{ to: { id: "toca" }, message: { body: "Semana 1, 15 minutos. Llevás 1 día de racha." } }]);
    expect(await lastEmail("toca")).toBe("2026-12-25");
    expect(await lastEmail("practico")).toBeNull();
  });

  it("dos ejecuciones simultáneas no duplican y al otro día vuelve a salir", async () => {
    await addUser("a", { push: true });
    await addDevice("a", "ok");
    const senders = { email: accept(), push: vi.fn(async () => {}) };
    await Promise.all([sendDue(NOW, senders), sendDue(NOW, senders)]);
    await sendDue(new Date(NOW.getTime() + 15 * 60_000), senders);
    expect(senders.email).toHaveBeenCalledTimes(1);
    expect(senders.push).toHaveBeenCalledTimes(1);
    await sendDue(new Date(NOW.getTime() + 24 * 3600_000), senders);
    expect(senders.email).toHaveBeenCalledTimes(2);
    expect(senders.push).toHaveBeenCalledTimes(2);
  });

  it("reserva antes de enviar", async () => {
    await addUser("a");
    let during: string | null = null;
    await sendDue(NOW, { email: async () => { during = await lastEmail("a"); return ["sent"]; } });
    expect(during).toBe("2026-12-25");
  });

  it("un fallo no frena al resto ni se repite", async () => {
    await addUser("zona-rota", { zone: "Marte/Base" });
    await addUser("falla");
    await addUser("anda");
    const email = vi.fn(async (emails: Email[]) => emails.map(({ to }): EmailResult => (to.id === "falla" ? "failed" : "sent")));
    expect(await sendDue(NOW, { email })).toEqual({ push: 0, email: 1 });
    expect(await sendDue(NOW, { email })).toEqual({ push: 0, email: 0 });
    expect(email).toHaveBeenCalledTimes(1);
  });

  it("si Resend rechaza por límite, reintenta solo el email en la próxima corrida", async () => {
    await addUser("a", { push: true });
    await addDevice("a", "ok");
    const push = vi.fn(async () => {});
    const email = accept();
    email.mockResolvedValueOnce(["rejected"]);
    expect(await sendDue(NOW, { push, email })).toEqual({ push: 1, email: 0 });
    expect(await lastEmail("a")).toBeNull();
    expect(await lastSent("a")).toBe("2026-12-25");
    expect(await sendDue(new Date(NOW.getTime() + 15 * 60_000), { push, email })).toEqual({ push: 0, email: 1 });
    // Fuera de la tolerancia ya no se manda.
    await pg.query("update reminder set last_email = null");
    expect(await sendDue(new Date(NOW.getTime() + 90 * 60_000), { push, email })).toEqual({ push: 0, email: 0 });
  });

  it("manda de a 100 con una pausa y corta ante un rechazo", async () => {
    await pg.exec(`insert into "user" select 'u' || n, 'u' || n || '@x.com', '' from generate_series(1, 250) n;
      insert into reminder (user_id, at_time, timezone, push, email) select id, '19:00', '${ZONE}', false, true from "user"`);
    const email = accept();
    const wait = vi.fn(noWait);
    email.mockImplementationOnce(async (e) => e.map(() => "sent")).mockImplementationOnce(async (e) => e.map(() => "rejected"));
    expect((await sendDue(NOW, { email }, wait)).email).toBe(100);
    expect(email.mock.calls.map(([e]) => e.length)).toEqual([100, 100]);
    expect(wait).toHaveBeenCalledTimes(1);
    expect((await sendDue(NOW, { email }, wait)).email).toBe(150);
  });

  it("EMAIL_ONLY_TO limita el canal a una dirección", async () => {
    await addUser("a");
    await addUser("b");
    vi.stubEnv("EMAIL_ONLY_TO", "B@x.com ");
    const email = accept();
    expect((await sendDue(NOW, { email })).email).toBe(1);
    expect(email.mock.calls[0][0][0].to.id).toBe("b");
  });

  it("borra las suscripciones vencidas y conserva las que fallaron por otra cosa", async () => {
    await addUser("a", { push: true, email: false });
    for (const e of ["ok", "404", "410", "500"]) await addDevice("a", e);
    const push = async (s: Subscription) => { if (s.endpoint !== "ok") throw Object.assign(new Error("push"), { statusCode: Number(s.endpoint) }); };
    expect(await sendDue(NOW, { push })).toEqual({ push: 1, email: 0 });
    const { rows } = await pg.query<{ endpoint: string }>("select endpoint from push_subscription order by 1");
    expect(rows.map((r) => r.endpoint)).toEqual(["500", "ok"]);
  });
});

describe("sendEmails", () => {
  const emails = ["a", "b"].map((id): Email => ({ to: { id, email: `${id}@x.com`, name: id }, message: { title: "Hoy", body: "b" } }));
  const limited = (name = "rate_limit_exceeded", headers = {}) => Response.json({ statusCode: 429, name, message: "x" }, { status: 429, headers });
  const stubFetch = (...replies: Response[]) => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => replies.shift()!);
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };
  beforeEach(() => { vi.stubEnv("RESEND_API_KEY", "re_x"); vi.stubEnv("EMAIL_FROM", "Hornero <h@h.app>"); vi.stubEnv("APP_URL", "https://h.app/"); });

  it("arma un solo pedido y separa los rechazos parciales", async () => {
    const fetch = stubFetch(Response.json({ data: [{ id: "1" }], errors: [{ index: 1, message: "mala" }] }));
    expect(await sendEmails(emails, noWait)).toEqual(["sent", "failed"]);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toMatch(/\/emails\/batch$/);
    expect(new Headers(init.headers).get("x-batch-validation")).toBe("permissive");
    expect(JSON.parse(init.body as string)).toMatchObject([
      { from: "Hornero <h@h.app>", to: "a@x.com", headers: { "List-Unsubscribe": "<https://h.app/ajustes>" } }, { to: "b@x.com" },
    ]);
  });

  it("ante un 429 espera y repite con la misma clave", async () => {
    const fetch = stubFetch(limited("rate_limit_exceeded", { "retry-after": "3" }), Response.json({ data: [{ id: "1" }, { id: "2" }] }));
    const wait = vi.fn(async (_ms: number) => {});
    expect(await sendEmails(emails, wait)).toEqual(["sent", "sent"]);
    expect(wait).toHaveBeenCalledExactlyOnceWith(3000);
    const keys = fetch.mock.calls.map(([, init]) => new Headers(init.headers).get("idempotency-key"));
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });

  it("solo un 429 permite repetir más tarde", async () => {
    expect(stubFetch(limited(), limited(), limited()) && await sendEmails(emails, noWait)).toEqual(["rejected", "rejected"]);
    const quota = stubFetch(limited("daily_quota_exceeded"));
    expect(await sendEmails(emails, noWait)).toEqual(["rejected", "rejected"]);
    expect(quota).toHaveBeenCalledTimes(1);
    stubFetch(Response.json({ statusCode: 500, name: "internal_server_error", message: "x" }, { status: 500 }));
    expect(await sendEmails(emails, noWait)).toEqual(["failed", "failed"]);
    // Sin respuesta no se sabe si salió: no se repite.
    vi.stubGlobal("fetch", async () => { throw new TypeError("red"); });
    expect(await sendEmails(emails, noWait)).toEqual(["failed", "failed"]);
  });
});

it("ofrece email solo con clave, remitente y dirección permitida", () => {
  vi.stubEnv("RESEND_API_KEY", "re_x");
  expect(channelsFor("a@x.com").email).toBe(false);
  vi.stubEnv("EMAIL_FROM", "onboarding@resend.dev");
  expect(channelsFor("a@x.com").email).toBe(true);
  vi.stubEnv("EMAIL_ONLY_TO", "A@x.com");
  expect(channelsFor("a@x.com").email).toBe(true);
  expect(channelsFor("b@x.com").email).toBe(false);
});

it("el email escapa lo que viene del usuario y permite apagarlo", () => {
  const mail = emailContent(`<img src=x onerror="a">`, { title: "Hoy", body: "a & b" }, "https://h.app");
  expect(mail.html).not.toContain("<img");
  expect(mail.html).toContain("a &#38; b");
  expect(mail.html).toContain("https://h.app/ajustes");
  expect(mail.text).toContain("https://h.app/practica");
  expect(mail.headers["List-Unsubscribe"]).toBe("<https://h.app/ajustes>");
});

const keys = { p256dh: "B".repeat(87), auth: "a".repeat(22) };
it("solo acepta servicios de push conocidos", () => {
  const ok = (endpoint: unknown, k: object = keys) => parseSubscription({ endpoint, keys: k }) !== null;
  for (const host of ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com", "wns2-by3p.notify.windows.com"]) expect(ok(`https://${host}/x`)).toBe(true);
  for (const bad of ["http://fcm.googleapis.com/x", "https://localhost/x", "https://169.254.169.254/", "https://evilpush.apple.com.x.io/", "https://fcm.googleapis.com@evil.io/",
    "https://fcm.googleapis.com:8080/x", "https://evil.io/fcm.googleapis.com", "nada", 3]) expect(ok(bad), String(bad)).toBe(false);
  expect(ok("https://fcm.googleapis.com/x", { p256dh: "corta", auth: "x" })).toBe(false);
});

describe("rutas", () => {
  const user = { id: "a", email: "a@x.com", name: "a" };
  const request = (method: string, body?: object, origin: string | null = "https://h.app", shown: string | null = session.user?.id ?? null) => new Request("https://h.app/api/x", {
    method, headers: { host: "h.app", ...(origin && { origin }), ...(shown && { "X-Hornero-User": shown }) }, body: body && JSON.stringify(body),
  });
  const reminder = { time: "19:00", timezone: ZONE, push: true, email: false };

  it("rechaza sin sesión y desde otro sitio", async () => {
    const { GET, PUT } = await import("../src/app/api/recordatorio/route");
    expect((await GET(request("GET", undefined, null))).status).toBe(401);
    session.user = user;
    expect((await PUT(request("PUT", reminder, "https://otro.app"))).status).toBe(403);
    expect((await PUT(request("PUT", reminder, null))).status).toBe(403);
    expect((await PUT(request("PUT", reminder, "null"))).status).toBe(403);
  });

  it("rechaza una pestaña que muestra otra cuenta", async () => {
    session.user = user;
    const main = await import("../src/app/api/recordatorio/route");
    const devices = await import("../src/app/api/push/route");
    const { POST: prueba } = await import("../src/app/api/recordatorio/prueba/route");
    const calls = [["PUT", main.PUT], ["DELETE", main.DELETE], ["POST", devices.POST], ["DELETE", devices.DELETE], ["POST", prueba]] as const;
    for (const [method, handler] of calls) for (const shown of [null, "b"]) {
      expect((await handler(request(method, {}, undefined, shown))).status).toBe(409);
    }
    expect((await main.GET(request("GET", undefined, null, "b"))).status).toBe(409);
  });

  it("guarda, valida, informa los canales y apaga", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub"); vi.stubEnv("VAPID_PRIVATE_KEY", "priv"); vi.stubEnv("RESEND_API_KEY", "");
    await pg.query(`insert into "user" values ('a', 'a@x.com', 'a')`);
    session.user = user;
    const { DELETE, GET, PUT } = await import("../src/app/api/recordatorio/route");
    expect((await PUT(request("PUT", { ...reminder, time: "25:00" }))).status).toBe(400);
    expect((await PUT(request("PUT", { ...reminder, timezone: "Marte/Base" }))).status).toBe(400);
    expect((await PUT(request("PUT", { ...reminder, email: "si" }))).status).toBe(400);
    expect((await PUT(request("PUT", reminder))).status).toBe(200);
    expect(await (await GET(request("GET", undefined, null))).json()).toEqual({ reminder, channels: { push: "pub", email: false } });
    expect((await DELETE(request("DELETE"))).status).toBe(204);
    expect((await (await GET(request("GET"))).json()).reminder).toBeNull();
  });

  it("una hora que acaba de pasar empieza mañana, pero cambiar el canal no saltea el aviso de hoy", async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    await pg.query(`insert into "user" values ('a', 'a@x.com', 'a')`);
    session.user = user;
    const { PUT } = await import("../src/app/api/recordatorio/route");
    await PUT(request("PUT", { ...reminder, time: "18:30" }));
    expect(await lastSent("a")).toBe("2026-12-25");
    await pg.query("update reminder set last_sent = null, last_email = null, at_time = '19:00'");
    await PUT(request("PUT", { ...reminder, email: true }));
    expect(await lastSent("a")).toBeNull();
    // El email se activó cuando la hora ya había pasado: empieza mañana.
    expect(await lastEmail("a")).toBe("2026-12-25");
  });

  it("limita los dispositivos y solo borra los propios", async () => {
    await pg.query(`insert into "user" values ('a', 'a@x.com', 'a'), ('b', 'b@x.com', 'b')`);
    session.user = user;
    const { DELETE, POST } = await import("../src/app/api/push/route");
    const add = async (n: number) => (await POST(request("POST", { endpoint: `https://fcm.googleapis.com/${n}`, keys, claim: true }))).status;
    for (let i = 0; i < 10; i++) expect(await add(i)).toBe(204);
    expect(await add(10)).toBe(409);
    expect(await add(3)).toBe(204);
    expect((await POST(request("POST", { endpoint: "https://evil.io/x", keys, claim: true }))).status).toBe(400);
    const count = async () => (await pg.query("select 1 from push_subscription")).rows.length;
    session.user = { ...user, id: "b" };
    await DELETE(request("DELETE", { endpoint: "https://fcm.googleapis.com/3" }));
    expect(await count()).toBe(10);
    session.user = user;
    await DELETE(request("DELETE", { endpoint: "https://fcm.googleapis.com/3" }));
    expect(await count()).toBe(9);
  });

  it("un dispositivo cambia de cuenta solo si se pide", async () => {
    await pg.query(`insert into "user" values ('a', 'a@x.com', 'a'), ('b', 'b@x.com', 'b')`);
    const { POST } = await import("../src/app/api/push/route");
    const send = async (id: string, claim?: boolean) => {
      session.user = { ...user, id };
      return (await POST(request("POST", { endpoint: "https://fcm.googleapis.com/x", keys, claim }))).status;
    };
    const owner = async () => (await pg.query<{ user_id: string }>("select user_id from push_subscription")).rows[0]?.user_id;
    expect(await send("a")).toBe(409);
    expect(await owner()).toBeUndefined();
    expect(await send("a", true)).toBe(204);
    expect(await send("a")).toBe(204);
    expect(await send("b")).toBe(409);
    expect(await owner()).toBe("a");
    expect(await send("b", true)).toBe(204);
    expect(await owner()).toBe("b");
  });

  describe("prueba", () => {
    const fetch = vi.fn(async () => Response.json({ data: [{ id: "1" }] }));
    beforeEach(() => {
      fetch.mockClear();
      vi.stubGlobal("fetch", fetch);
      vi.stubEnv("RESEND_API_KEY", "re_x"); vi.stubEnv("EMAIL_FROM", "h@h.app");
    });
    const send = async (id: string) => {
      session.user = { id, email: `${id}@x.com`, name: id };
      const { POST } = await import("../src/app/api/recordatorio/prueba/route");
      return (await POST(request("POST"))).status;
    };

    it("tres emails por día y por persona, también a la vez", async () => {
      await pg.query(`insert into "user" values ('sin', 's@x.com', 's')`);
      expect(await send("sin")).toBe(400);
      await addUser("a");
      const statuses = await Promise.all(Array.from({ length: 5 }, () => send("a")));
      expect(statuses.sort()).toEqual([200, 200, 200, 429, 429]);
      expect(fetch).toHaveBeenCalledTimes(3);
      await pg.query("update test_send set day = day - 1");
      expect(await send("a")).toBe(200);
    });

    it("veinte emails por día entre todos, aunque se borren cuentas", async () => {
      for (let i = 0; i < 7; i++) {
        await addUser(`u${i}`);
        for (let n = 0; n < 3; n++) expect(await send(`u${i}`)).toBe(i * 3 + n < 20 ? 200 : 429);
      }
      await pg.exec(`delete from "user"`);
      await addUser("nueva");
      expect(await send("nueva")).toBe(429);
      expect(fetch).toHaveBeenCalledTimes(20);
    });

    it("no manda a una dirección no permitida", async () => {
      vi.stubEnv("EMAIL_ONLY_TO", "otra@x.com");
      await addUser("a");
      expect(await send("a")).toBe(400);
      expect(fetch).not.toHaveBeenCalled();
    });
  });
});

it("la tarea programada rechaza pedidos que no vienen del programador", async () => {
  const { POST } = await import("../src/app/api/tareas/recordatorios/route");
  expect((await POST(new Request("https://h.app/api/tareas/recordatorios", { method: "POST" }))).status).toBe(400);
});
