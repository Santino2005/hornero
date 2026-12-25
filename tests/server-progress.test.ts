// Next lo carga al arrancar; hace falta para usar su contexto de pedidos fuera del servidor.
import "next/dist/server/node-environment-baseline.js";
import { createHmac } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE as deleteAccount, GET as getAccount } from "../src/app/api/cuenta/route";
import { GET, PUT } from "../src/app/api/progreso/route";
import { GET as authRoute } from "../src/app/api/auth/[...all]/route";
import { NODES } from "../src/lib/curriculum";
import { emptyProgress, type Progress } from "../src/lib/progress";
import { auth } from "../src/lib/server/auth";
import { createPool, useDb } from "../src/lib/server/db";
import { migrate } from "../scripts/migrate.mjs";

// Lo único simulado es la cookie que Next leería del pedido; sesión, consultas y fusión son las reales.
let cookie = "";
vi.mock("next/headers", () => ({ headers: async () => new Headers(cookie ? { cookie } : {}) }));

const pg = new PGlite();
/** Interfaz de pg.Pool sobre PGlite, que tiene una sola conexión. */
const query = async (text: string, params?: unknown[]) => {
  if (!params?.length) return (await pg.exec(text)).at(-1) ?? { rows: [] };
  const r = await pg.query(text, params);
  return { ...r, rowCount: r.affectedRows ?? r.rows.length, command: text.trim().split(/\s/)[0].toUpperCase() };
};
const pool = { query, connect: async () => ({ query, release() {} }), end: async () => {} };

const SECRET = "un-secreto-solo-para-tests-0123456789-abcdefghij";
const cookies: Record<string, string> = {};
const ids: Record<string, string> = {};

const p = (x: Partial<Progress>): Progress => ({ ...emptyProgress(), ...x });
const put = (body: unknown, headers: Record<string, string> = {}) =>
  PUT(new Request("http://hornero.test/api/progreso", {
    method: "PUT", headers: { host: "hornero.test", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body),
  }));
const get = async () => (await GET(new Request("http://hornero.test/api/progreso"))).json();

async function signUp(name: string) {
  const { internalAdapter } = await auth()!.$context;
  const user = await internalAdapter.createUser({ name, email: `${name}@test.ar`, emailVerified: true }, { method: "oauth" } as never);
  const { token } = await internalAdapter.createSession(user.id, false);
  const signature = createHmac("sha256", SECRET).update(token).digest("base64");
  ids[name] = user.id;
  cookies[name] = `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`;
}

beforeAll(async () => {
  useDb(pool as never);
  await migrate(pool);
  await migrate(pool);
}, 60_000);

beforeEach(async () => {
  vi.stubEnv("BETTER_AUTH_SECRET", SECRET);
  vi.stubEnv("BETTER_AUTH_URL", "http://hornero.test");
  vi.stubEnv("GOOGLE_CLIENT_ID", "id");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "secreto");
  await pg.exec(`delete from "user"`);
  await signUp("ana");
  await signUp("beto");
  cookie = cookies.ana;
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("api de progreso", () => {
  it("sin sesión responde 401", async () => {
    cookie = "";
    expect((await put(p({}))).status).toBe(401);
    expect((await GET(new Request("http://hornero.test/api/progreso"))).status).toBe(401);
    expect(await (await getAccount()).json()).toEqual({ available: true, user: null });
  });

  it("sin configurar no ofrece login ni falla", async () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "");
    expect(await (await getAccount()).json()).toEqual({ available: false, user: null });
    expect((await authRoute(new Request("http://hornero.test/api/auth/get-session"))).status).toBe(404);
    expect((await put(p({}))).status).toBe(401);
  });

  it("rechaza otro origen, otra cuenta, basura y tamaños enormes", async () => {
    expect((await put(p({}), { origin: "https://malo.test" })).status).toBe(403);
    expect((await put(p({}), { origin: "http://hornero.test" })).status).toBe(200);
    expect((await put(p({}), { "x-hornero-user": ids.beto })).status).toBe(409);
    for (const bad of ["{", "[]", { ...p({}), done: { a: 3 } }, { ...p({}), days: { d: "9" } }, { ...p({}), session: {} }])
      expect((await put(bad)).status).toBe(400);
    expect((await put(p({ done: { a: "x".repeat(200_000) } }))).status).toBe(413);
  });

  it("el plan entero entra en el límite", async () => {
    const done = Object.fromEntries(NODES.flatMap((n) => n.tasks).map((t) => [t.id, "2027-01-01"]));
    const days = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [new Date(Date.UTC(2027, 0, i + 1)).toISOString().slice(0, 10), 60]));
    expect((await put(p({ done, days, missed: Object.keys(done) }))).status).toBe(200);
  });

  it("fusiona, devuelve el resultado y cada quien ve lo suyo", async () => {
    await put(p({ done: { a: "2027-01-02" }, days: { "2027-01-02": 15 } }));
    const res = await put(p({ done: { a: "2027-01-01", b: "2027-01-03" }, days: { "2027-01-02": 10 } }));
    const merged = await res.json();
    expect(merged).toMatchObject({ done: { a: "2027-01-01", b: "2027-01-03" }, days: { "2027-01-02": 15 } });
    expect(await get()).toEqual(merged);
    cookie = cookies.beto;
    expect(await get()).toEqual(emptyProgress());
  });

  it("no pierde escrituras simultáneas", async () => {
    const all = ["a", "b", "c", "d"];
    const res = await Promise.all(all.map((id) => put(p({ done: { [id]: "2027-01-01" } }))));
    expect(res.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(Object.keys((await get()).done).sort()).toEqual(all);
  });

  it("borrar la cuenta se lleva sus datos y no los ajenos", async () => {
    await put(p({ done: { a: "2027-01-01" } }));
    const remove = async (headers: Record<string, string>) =>
      (await deleteAccount(new Request("http://hornero.test/api/cuenta", { method: "DELETE", headers: { host: "hornero.test", ...headers } }))).status;
    expect(await remove({ origin: "https://malo.test", "x-hornero-user": ids.ana })).toBe(403);
    // Sin decir qué cuenta, o diciendo la que se veía antes de cambiar en otra pestaña, no borra nada.
    expect(await remove({})).toBe(409);
    expect(await remove({ "x-hornero-user": ids.beto })).toBe(409);
    expect((await pg.query(`select id from "user"`)).rows).toHaveLength(2);
    expect(await remove({ origin: "http://hornero.test", "x-hornero-user": ids.ana })).toBe(204);
    for (const table of ["progress", "session"])
      expect((await pg.query(`select 1 from ${table} where ${table === "session" ? `"userId"` : "user_id"} = $1`, [ids.ana])).rows).toEqual([]);
    expect((await pg.query(`select id from "user"`)).rows).toEqual([{ id: ids.beto }]);
    expect((await put(p({}))).status).toBe(401);
  });

  it("renueva la sesión y la cookie con el uso", async () => {
    // Contexto real de Next para una ruta: ahí es donde la cookie tiene que quedar escrita.
    const { workAsyncStorage } = await import("next/dist/server/app-render/work-async-storage.external.js");
    const { workUnitAsyncStorage } = await import("next/dist/server/app-render/work-unit-async-storage.external.js");
    const written = new Map<string, { value: string; options: { maxAge?: number; httpOnly?: boolean } }>();
    const jar = { set: (name: string, value: string, options: object) => written.set(name, { value, options }) };
    const visit = () => workAsyncStorage.run({ route: "/api/cuenta" } as never, () =>
      workUnitAsyncStorage.run({ type: "request", phase: "action", headers: new Headers(), cookies: jar, userspaceMutableCookies: jar } as never, getAccount));

    await visit();
    expect(written.size).toBe(0);
    await pg.query(`update "session" set "expiresAt" = now() + interval '10 days' where "userId" = $1`, [ids.ana]);
    expect((await (await visit()).json()).user.id).toBe(ids.ana);
    const { rows } = await pg.query<{ days: number }>(`select extract(day from "expiresAt" - now())::int as days from "session" where "userId" = $1`, [ids.ana]);
    expect(rows[0].days).toBeGreaterThanOrEqual(59);
    expect(written.get("better-auth.session_token")?.options).toMatchObject({ maxAge: 60 * 60 * 24 * 60, httpOnly: true });
  });

  it("arma el ingreso con Google", async () => {
    const res = await auth()!.api.signInSocial({ body: { provider: "google", callbackURL: "/ajustes" } });
    expect(new URL(res.url!).searchParams.get("redirect_uri")).toBe("http://hornero.test/api/auth/callback/google");
  });
});

it("el pool aguanta que se corte una conexión ociosa y pide verificar el certificado", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const real = createPool("postgres://u:clave@localhost/x?sslmode=require&a=1");
  expect(real.options.connectionString).toBe("postgres://u:clave@localhost/x?sslmode=verify-full&a=1");
  expect(() => real.emit("error", Object.assign(new Error("clave"), { code: "57P01" }), {} as never)).not.toThrow();
  expect(log.mock.calls.flat().join(" ")).not.toContain("clave");
  log.mockRestore();
  await real.end();
});

/** Un navegador: su localStorage y una página recién abierta, conectada a las rutas reales. */
class Device {
  data = new Map<string, string>();
  online = true;
  calls: string[] = [];
  handlers: Record<string, () => void> = {};
  document = { visibilityState: "visible", addEventListener: (k: string, f: () => void) => { this.handlers[k] = f; } };
  store!: typeof import("../src/lib/useProgress");

  async open() {
    // Módulos nuevos, como al recargar la página. También se recarga db.ts, que user.ts importa en cada pedido.
    vi.resetModules();
    (await import("../src/lib/server/db")).useDb(pool as never);
    vi.stubGlobal("window", { addEventListener: (k: string, f: () => void) => { this.handlers[k] = f; } });
    vi.stubGlobal("document", this.document);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => this.data.get(k) ?? null,
      setItem: (k: string, v: string) => void this.data.set(k, v),
      removeItem: (k: string) => void this.data.delete(k),
    });
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      this.calls.push(`${init.method ?? "GET"} ${url}${init.keepalive ? " keepalive" : ""}`);
      if (!this.online) throw new TypeError("sin conexión");
      if (url === "/api/cuenta") return getAccount();
      const request = new Request(`http://hornero.test${url}`, { method: init.method, headers: init.headers, body: init.body });
      return init.method === "PUT" ? PUT(request) : GET(request);
    });
    this.store = await import("../src/lib/useProgress");
    this.store.progressStore.start();
    await this.settle();
    return this;
  }
  get state() { return this.store.progressStore.get(); }
  async settle() {
    await vi.waitFor(() => { if (this.state.account === "loading" || this.state.sync === "saving") throw new Error("sigue"); }, 5000);
  }
  complete(id: string, day = "2027-01-01") {
    const { progress } = this.state;
    this.store.progressStore.save({ ...progress, done: { ...progress.done, [id]: day } });
  }
  get done() { return Object.keys(this.state.progress.done).sort(); }
}

describe("sincronización del navegador", () => {
  it("sin cuenta guarda local y no sube nada", async () => {
    cookie = "";
    const d = await new Device().open();
    d.complete("a");
    expect(d.state.sync).toBe("off");
    expect(d.calls).toEqual(["GET /api/cuenta"]);
    expect(JSON.parse(d.data.get("hornero:progreso")!).done).toEqual({ a: "2027-01-01" });
  });

  it("dos dispositivos terminan con lo mismo", async () => {
    const one = await new Device().open();
    one.complete("a");
    await one.settle();
    expect(one.state.sync).toBe("saved");
    const two = await new Device().open();
    expect(two.done).toEqual(["a"]);
    two.complete("b");
    two.complete("c");
    await two.settle();
    expect(two.calls.filter((c) => c.startsWith("PUT"))).toHaveLength(1);
    await one.open();
    expect(one.done).toEqual(["a", "b", "c"]);
  });

  it("sin conexión no espera, y reintenta al volver", async () => {
    const d = await new Device().open();
    d.online = false;
    d.complete("a");
    await d.settle();
    expect(d.state.sync).toBe("error");
    expect(d.done).toEqual(["a"]);
    d.online = true;
    d.handlers.online();
    await d.settle();
    expect(d.state.sync).toBe("saved");
    expect((await get()).done).toEqual({ a: "2027-01-01" });
  });

  it("al ocultar la página sube enseguida lo pendiente", async () => {
    const d = await new Device().open();
    d.complete("a");
    d.document.visibilityState = "hidden";
    d.handlers.visibilitychange();
    expect(d.calls.at(-1)).toBe("PUT /api/progreso keepalive");
    await d.settle();
    expect((await get()).done).toEqual({ a: "2027-01-01" });
  });

  it("lo guardado mientras viaja una subida no se pierde", async () => {
    const d = await new Device().open();
    d.complete("a");
    const first = d.store.syncNow();
    d.complete("b");
    await first;
    expect(d.done).toEqual(["a", "b"]);
    await d.settle();
    expect(Object.keys((await get()).done).sort()).toEqual(["a", "b"]);
  });

  it("al cambiar de cuenta solo pasa lo hecho sin cuenta, y lo anterior vuelve con su dueña", async () => {
    cookie = "";
    const d = await new Device().open();
    d.complete("suelta");
    cookie = cookies.ana;
    await d.open();
    d.online = false;
    d.complete("de-ana");
    await d.settle();
    // Ana sale sin haber podido subir lo último.
    d.store.leaveAccount();
    expect(d.done).toEqual(["de-ana", "suelta"]);
    d.online = true;
    d.complete("sin-cuenta");

    cookie = cookies.beto;
    await d.open();
    expect(d.done).toEqual(["sin-cuenta"]);
    expect(Object.keys((await get()).done)).toEqual(["sin-cuenta"]);

    cookie = cookies.ana;
    await d.open();
    expect(d.done).toEqual(["de-ana", "suelta"]);
    expect(Object.keys((await get()).done).sort()).toEqual(["de-ana", "suelta"]);
  });

  it("si la cuenta cambió en otra pestaña no sube el progreso ajeno", async () => {
    const d = await new Device().open();
    d.complete("de-ana");
    cookie = cookies.beto;
    await d.settle();
    expect(d.done).toEqual([]);
    expect(await get()).toEqual(emptyProgress());
    expect(d.state.account).toMatchObject({ user: { id: ids.beto } });
  });

  it("al volver a una pestaña muestra la cuenta que entró en otra", async () => {
    const d = await new Device().open();
    expect(d.state.account).toMatchObject({ user: { id: ids.ana } });
    cookie = cookies.beto;
    d.handlers.visibilitychange();
    await d.settle();
    expect(d.state.account).toMatchObject({ user: { id: ids.beto, name: "beto" } });
    cookie = "";
    d.handlers.visibilitychange();
    await d.settle();
    expect(d.state.account).toEqual({ available: true, user: null });
  });
});
