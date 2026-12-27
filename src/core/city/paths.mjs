import { deepClone } from "../deep.mjs";
import { READERS } from "./city.mjs";
import { newPart, partOf } from "./parts.mjs";

/**
 * One change in the Configure page, said as a path: "kinds/house/parts/makes/rows/r1/amount". Lists are walked by id, so a
 * change made while someone else reorders or removes things still lands on the right line, or on nothing.
 * → the op core/city/editCity takes, or null when the thing is not there any more.
 */
function put(node, keys, change) {
  const [k, ...rest] = keys;
  if (Array.isArray(node)) {
    const i = node.findIndex((x) => x.id === k);
    if (i < 0) return undefined;
    if (!rest.length) { const v = change(node[i]); return v === null ? node.filter((_, n) => n !== i) : node.map((x, n) => (n === i ? v : x)); }
    const v = put(node[i], rest, change);
    return v === undefined ? undefined : node.map((x, n) => (n === i ? v : x));
  }
  if (!node || typeof node !== "object") return undefined;
  if (!rest.length) return { ...node, [k]: change(node[k]) };
  const v = put(node[k], rest, change);
  return v === undefined ? undefined : { ...node, [k]: v };
}

/** change(old value) → the new value (null takes a list entry out). */
export function opAt(city, path, change) {
  const [where, id, ...rest] = path.split("/");
  if (where === "city") return { do: "city", patch: { [id]: change(city[id]) } };
  if (!Object.hasOwn(READERS, where)) return null;
  let entry = city[where].find((x) => x.id === id);
  if (!entry || !rest.length) return null;
  // A building changes a part it took from its type: from now on that part is its own.
  if (where === "groups" && rest[0] === "parts" && rest.length > 1 && !entry.parts[rest[1]]) {
    const from = city.kinds.find((k) => k.id === entry.kind)?.parts[rest[1]];
    entry = { ...entry, parts: { ...entry.parts, [rest[1]]: from ? deepClone(from) : newPart(rest[1]) } };
  }
  const next = put(entry, rest, change);
  return next ? { do: "set", in: where, id, patch: { [rest[0]]: next[rest[0]] } } : null;
}
export function valueAt(city, path) {
  let node = city;
  for (const k of path.split("/").slice(path.startsWith("city/") ? 1 : 0)) node = Array.isArray(node) ? node.find((x) => x.id === k) : node?.[k];
  return node;
}

/** Turns a part on or off. A building that follows its type only writes down what is different from it. */
export function opPart(city, where, id, partId) {
  const entry = city[where]?.find((x) => x.id === id);
  if (!entry || !partOf(partId)) return null;
  const from = where === "groups" ? city.kinds.find((k) => k.id === entry.kind)?.parts[partId] : null;
  const own = entry.parts[partId];
  const parts = { ...entry.parts };
  const on = (own ?? from)?.on === true;
  if (on) parts[partId] = { ...(own ?? from), on: false };
  else parts[partId] = own ? { ...own, on: true } : { ...(from ? deepClone(from) : newPart(partId)), on: true };
  return { do: "set", in: where, id, patch: { parts } };
}
/** Follow the type again. */
export function opFollow(city, id, partId) {
  const g = city.groups.find((x) => x.id === id);
  if (!g?.kind || !g.parts[partId]) return null;
  const { [partId]: _gone, ...parts } = g.parts;
  return { do: "set", in: "groups", id, patch: { parts } };
}
