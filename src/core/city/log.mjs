import { isPlainObject } from "../deep.mjs";
import { ID, readThing, str, num, round, idOf } from "./fields.mjs";

/**
 * The board (flag `cityLog`): newest first, the last 200. A pinned notice never falls off by age.
 * entry: { id, at (ms), day, kind, who, text?, to?, days?, lines?: [{ thing, n }], owed?, made?, spent?, idle?, pin? }
 */
export const LOG_KINDS = Object.freeze(["note", "in", "out", "pass", "undo", "build", "up", "move", "death", "boost", "money", "set"]);
export const LOG_MAX = 200;
const things = (raw) => (Array.isArray(raw) ? raw : []).slice(0, 60).map((x) => { const thing = readThing(x?.thing); return thing ? { thing, n: round(num(x.n, -1e9, 1e9, 0)) } : null; }).filter(Boolean);

function readEntry(e) {
  if (!isPlainObject(e) || !ID.test(e.id ?? "") || !LOG_KINDS.includes(e.kind)) return null;
  const out = { id: e.id, at: num(e.at, 0, 1e15, 0), day: Math.round(num(e.day, 0, 1e6, 0)), kind: e.kind, who: str(e.who, 80) };
  for (const k of ["text", "to"]) if (e[k]) out[k] = str(e[k], k === "text" ? 4000 : 120);
  if (e.days) out.days = Math.round(num(e.days, 0, 3650, 0));
  if (e.group) out.group = idOf(e.group);
  if (e.pin === true) out.pin = true;
  for (const k of ["lines", "made", "spent", "owed"]) { const t = things(e[k]); if (t.length) out[k] = t; }
  if (Array.isArray(e.idle) && e.idle.length) out.idle = e.idle.slice(0, 20).map((x) => str(x));
  return out;
}
export function readLog(raw) {
  return (Array.isArray(raw?.list) ? raw.list : []).map(readEntry).filter(Boolean);
}
export function writeLog(raw, entry) {
  const list = [readEntry(entry), ...readLog(raw)].filter(Boolean);
  const loose = list.filter((e) => !e.pin).slice(0, LOG_MAX);
  return { schemaVersion: 1, list: list.filter((e) => e.pin || loose.includes(e)) };
}
/** set: { text?, pin? } · null takes the entry out. */
export const editLog = (raw, id, set) => ({ schemaVersion: 1, list: readLog(raw).flatMap((e) => (e.id !== id ? [e] : set === null ? [] : [readEntry({ ...e, ...set })])) });
