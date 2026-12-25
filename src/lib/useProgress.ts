"use client";
import { useEffect, useSyncExternalStore } from "react";
import { localDay } from "./dates";
import { mergeNewer, mergeProgress, progressSince, sameProgress } from "./merge";
import { emptyProgress, parseProgress, type Progress } from "./progress";

const KEY = "hornero:progreso";
/** De qué cuenta es el progreso de este navegador. No existe mientras nunca se entró. */
const OWNER = "hornero:cuenta";
/** Progreso de una cuenta anterior, apartado hasta que esa cuenta vuelva a entrar. */
const setAside = (id: string) => `${KEY}:${id}`;
/** Encabezado con el id de la cuenta que se está viendo: el servidor responde 409 si la sesión es de otra. */
export const USER = "X-Hornero-User";
const DEBOUNCE = 1500;

type Owner = {
  id: string;
  /** Hay cambios que el servidor todavía no confirmó. */
  dirty: boolean;
  /** Cómo estaba el progreso al cerrar la sesión; lo que se avance después es de quien entre. */
  base?: Progress;
};

export type SaveIssue = "corrupt" | "unavailable" | null;
export type SyncStatus = "off" | "saving" | "saved" | "error";
export type AccountInfo = { available: boolean; user: { id: string; name: string; email: string } | null };

type State = {
  progress: Progress;
  ready: boolean;
  today: string;
  issue: SaveIssue;
  sync: SyncStatus;
  account: AccountInfo | "loading" | "error";
};

// El estado vive fuera de React para que la subida pendiente sobreviva al cambio de pantalla.
const initial: State = { progress: emptyProgress(), ready: false, today: "", issue: null, sync: "off", account: "loading" };
let state = initial;
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((notify) => notify());
};

let started = false;
/** Cuenta con la que ya se fusionó en esta página. */
let linked: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
/** Cambia con cada guardado: permite saber si hubo otro mientras viajaba la subida. */
let revision = 0;
/** Solo cuenta la respuesta del último intercambio. */
let turn = 0;

function load() {
  set({ today: localDay() });
  try {
    const raw = localStorage.getItem(KEY);
    const { progress, corrupt } = parseProgress(raw);
    if (corrupt) localStorage.setItem(`${KEY}:copia`, raw!);
    set({ progress, ...(corrupt && { issue: "corrupt" as const }) });
  } catch {
    set({ issue: "unavailable" });
  }
  set({ ready: true });
}

function store(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    set({ issue: "unavailable" });
  }
}

function readOwner(): Owner | null {
  try {
    return JSON.parse(localStorage.getItem(OWNER) ?? "null");
  } catch {
    return null;
  }
}

function start() {
  if (started) return set({ today: localDay() });
  started = true;
  load();
  void checkAccount();
  // Otra pestaña guardó, o la página quedó abierta de un día para el otro.
  window.addEventListener("storage", (e) => { 
    if (e.key === KEY) load();
    if (e.key === OWNER && ownerChanged()) refresh();
  });
  window.addEventListener("online", refresh);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      set({ today: localDay() });
      refresh();
    } else if (canPush()) void syncNow(true);
  });
}

function save(next: Progress) {
  revision++;
  set({ progress: next });
  store(KEY, next);
  const owner = readOwner();
  if (owner && !owner.dirty) store(OWNER, { ...owner, dirty: true });
  if (signedIn()) {
    clearTimeout(timer);
    timer = setTimeout(() => void syncNow(), DEBOUNCE);
    set({ sync: "saving" });
  }
}

/** Id de la cuenta que se está viendo ahora mismo, para usar después de una espera. */
export const accountId = () => (typeof state.account === "object" ? state.account.user?.id : undefined);
const signedIn = () => accountId() !== undefined;

/** Otra pestaña entró, salió o cambió de cuenta. */
function ownerChanged() {
  const owner = readOwner();
  return accountId() !== (owner?.base ? undefined : owner?.id);
}

function canPush() {
  const owner = readOwner();
  return linked !== null && owner?.id === linked && owner.dirty;
}

function refresh() {
  if (signedIn()) void syncNow();
  else if (typeof state.account !== "object" || state.account.available) void checkAccount();
}

async function fetchAccount(): Promise<AccountInfo> {
  const res = await fetch("/api/cuenta", { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error();
  return res.json();
}

async function checkAccount() {
  try {
    const account = await fetchAccount();
    if (account.available && !account.user) return leaveAccount();
    set({ account });
    if (account.user) await syncNow();
  } catch {
    set({ account: "error", sync: readOwner() ? "error" : "off" });
  }
}

/** Sube lo pendiente o, si no hay nada, trae lo último. */
export async function syncNow(closing = false) {
  clearTimeout(timer);
  const mine = ++turn;
  set({ sync: "saving" });
  try {
    await (canPush() ? push(mine, closing) : pull(mine));
  } catch {
    if (mine === turn) set({ sync: "error" });
  }
}

async function push(mine: number, closing = false): Promise<void> {
  const sent = revision;
  const body = JSON.stringify(state.progress);
  const res = await fetch("/api/progreso", {
    method: "PUT",
    headers: { "Content-Type": "application/json", [USER]: linked! },
    body,
    // El navegador rechaza keepalive con más de 64 kB; en ese caso se intenta igual y, si no llega, sube la próxima vez.
    keepalive: closing && new Blob([body]).size < 60_000,
    signal: AbortSignal.timeout(15_000),
  });
  const remote = res.ok ? await readRemote(res) : null;
  if (mine !== turn) return;
  if (res.status === 401) return leaveAccount();
  if (res.status === 409) return pull(mine);
  if (!remote) throw new Error();
  const changed = revision !== sent;
  adopt(changed ? mergeNewer(remote, state.progress) : mergeNewer(state.progress, remote), changed);
  // Si hubo otro guardado en el medio, su propia subida ya está programada.
  if (!changed) set({ sync: "saved" });
}

async function pull(mine: number): Promise<void> {
  const res = await fetch("/api/progreso", { signal: AbortSignal.timeout(15_000) });
  const remote = res.ok ? await readRemote(res) : null;
  if (mine !== turn) return;
  if (res.status === 401) return leaveAccount();
  const id = res.headers.get(USER);
  if (!remote || !id) throw new Error();
  if (id !== accountId()) {
    // Entró otra cuenta desde otra pestaña: primero se muestra cuál es, después se toca el progreso.
    const account = await fetchAccount();
    if (mine !== turn) return;
    if (account.user?.id !== id) throw new Error();
    set({ account });
  }

  const owner = readOwner();
  let local = state.progress;
  let dirty = owner?.dirty ?? true;
  if (owner && owner.id !== id) {
    // Entró otra cuenta: lo de la anterior se aparta y solo pasa lo avanzado sin cuenta.
    // Si no se puede apartar, esto falla y no se toca nada.
    localStorage.setItem(setAside(owner.id), JSON.stringify(owner.base ?? local));
    local = owner.base ? progressSince(local, owner.base) : emptyProgress();
    dirty = true;
  }
  const kept = readKept(id);
  if (kept) {
    local = mergeProgress(local, kept);
    dirty = true;
  }

  const merged = dirty ? mergeNewer(remote, local) : mergeNewer(local, remote);
  const pending = !sameProgress(merged, remote);
  linked = id;
  adopt(merged, pending);
  if (kept) localStorage.removeItem(setAside(id));
  if (pending) await push(mine);
  else set({ sync: "saved" });
}

async function readRemote(res: Response): Promise<Progress> {
  const { progress, corrupt } = parseProgress(await res.text());
  if (corrupt) throw new Error();
  return progress;
}

function readKept(id: string): Progress | null {
  try {
    const raw = localStorage.getItem(setAside(id));
    return raw === null ? null : parseProgress(raw).progress;
  } catch {
    return null;
  }
}

function adopt(progress: Progress, dirty: boolean) {
  if (!sameProgress(progress, state.progress)) {
    set({ progress });
    store(KEY, progress);
  }
  store(OWNER, { id: linked!, dirty } satisfies Owner);
}

/** Se cerró la sesión, acá o en otro lado. El progreso queda en el navegador. */
export function leaveAccount() {
  const owner = readOwner();
  if (owner && !owner.base) store(OWNER, { ...owner, base: state.progress });
  disconnect();
}

/** Vuelve a consultar qué cuenta está abierta; sirve después de un 409. */
export const refreshAccount = () => refresh();

/** Se borró la cuenta: el progreso local pasa a ser de nadie. */
export function forgetAccount() {
  try {
    localStorage.removeItem(OWNER);
  } catch {
    // Sin localStorage no hay nada que olvidar.
  }
  disconnect();
}

function disconnect() {
  clearTimeout(timer);
  turn++;
  linked = null;
  set({ account: { available: true, user: null }, sync: "off" });
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
};

/** Para probar sin React. */
export const progressStore = { start, save, get: () => state };

function useStore() {
  const current = useSyncExternalStore(subscribe, () => state, () => initial);
  useEffect(start, []);
  return current;
}

export function useProgress() {
  const { progress, ready, today, issue, sync } = useStore();
  return { progress, save, ready, today, issue, sync };
}

/**
 * Cuenta que se está viendo: `undefined` mientras se consulta, `null` si no se pudo consultar.
 * Se actualiza al entrar, salir, borrar la cuenta o cambiarla en otra pestaña.
 * Los pedidos que toquen datos de la cuenta llevan `{ [USER]: account.user.id }` en los encabezados.
 */
export function useAccount(): AccountInfo | null | undefined {
  const { account } = useStore();
  return account === "loading" ? undefined : account === "error" ? null : account;
}
