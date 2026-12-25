import { CHORDS } from "../chords";
import type { ChordSpan, FingerSample, Reference, Take } from "./types";

export const KEY = "hornero:referencias";
export const MAX = 20;

export type SaveResult = "ok" | "full" | "unavailable";

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const obj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

const isSpan = (v: unknown): v is ChordSpan => obj(v) && typeof v.id === "string" && Object.hasOwn(CHORDS, v.id)
  && num(v.start) && num(v.end) && v.end > v.start && num(v.score);
const isSample = (v: unknown): v is FingerSample =>
  obj(v) && num(v.t) && obj(v.tips) && Object.values(v.tips).every((p) => obj(p) && num(p.fret) && num(p.string));
const isTake = (v: unknown): v is Take =>
  obj(v) && num(v.duration) && Array.isArray(v.chords) && v.chords.length > 0 && v.chords.every(isSpan) && Array.isArray(v.onsets) && v.onsets.every(num)
  && (v.fingers === undefined || (Array.isArray(v.fingers) && v.fingers.every(isSample)));
const isReference = (v: unknown): v is Reference =>
  obj(v) && typeof v.id === "string" && typeof v.title === "string" && typeof v.createdAt === "string"
  && (v.youtubeId === undefined || typeof v.youtubeId === "string") && isTake(v.take);

/** Descarta lo ilegible y conserva el resto. */
export function parseReferences(raw: string | null): Reference[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(list) ? list.filter(isReference).slice(0, MAX) : [];
  } catch {
    return [];
  }
}

export function loadReferences(): Reference[] {
  try {
    return parseReferences(localStorage.getItem(KEY));
  } catch {
    return [];
  }
}

function write(list: Reference[]): boolean {
  try {
    // Con milésimos alcanza, y los dedos ocupan mucho menos.
    localStorage.setItem(KEY, JSON.stringify(list, (_, v) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v)));
    return true;
  } catch {
    return false;
  }
}

/** Guarda la más nueva primero; si ya existe la reemplaza. Nunca borra otra para hacer lugar. */
export function saveReference(ref: Reference): SaveResult {
  const rest = loadReferences().filter((r) => r.id !== ref.id);
  if (rest.length >= MAX) return "full";
  return write([ref, ...rest]) ? "ok" : "unavailable";
}

export function deleteReference(id: string): Reference[] {
  const rest = loadReferences().filter((r) => r.id !== id);
  write(rest);
  return loadReferences();
}
