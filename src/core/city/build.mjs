import { groupNow } from "./city.mjs";
import { round, sameThing } from "./fields.mjs";
import { countKind, missingIn } from "./needs.mjs";

/** The building types there are to build. A type without the Building part is only a template for the GM. */
export const buildable = (city) => city.kinds.filter((k) => k.parts.building?.on);

/** Why a type cannot be built (or upgraded to) now. → null | { reason, needs? } */
export function buildProblem(city, kindId, ctx, { gm = false } = {}) {
  const k = city.kinds.find((x) => x.id === kindId);
  const b = k?.parts.building;
  if (!b?.on || (k.hidden && !gm)) return { reason: "gone" };
  if (gm) return null;
  if (!city.build) return { reason: "gm-only" };
  if (b.limit && countKind(city, kindId, true) >= b.limit) return { reason: "limit" };
  const needs = missingIn(city, b.needs, ctx);
  return needs.length ? { reason: "needs", needs } : null;
}
const optionsOf = (k) => (k?.parts.building?.on ? k.parts.building.options.filter((o) => o.lines.length) : []);

/** What building it costs, or what upgrading to it costs: only the difference. → [{ id, lines }] ([]: free) */
export function priceOf(city, kindId, fromGroupId = "") {
  const to = optionsOf(city.kinds.find((k) => k.id === kindId));
  const from = fromGroupId ? optionsOf(city.kinds.find((k) => k.id === city.groups.find((g) => g.id === fromGroupId)?.kind)) : [];
  if (!from.length) return to;
  return to.map((o) => {
    // Compared with the way of paying that shares the most with it.
    const share = (f) => o.lines.reduce((s, l) => s + Math.min(l.n, f.lines.find((x) => sameThing(x, l))?.n ?? 0), 0);
    const was = [...from].sort((a, b) => share(b) - share(a))[0];
    return { id: o.id, lines: o.lines.map((l) => ({ ...l, n: round(l.n - (was.lines.find((x) => sameThing(x, l))?.n ?? 0)) })).filter((l) => l.n > 0) };
  });
}
/** What a group can be upgraded to. → kind | null */
export function nextKind(city, groupId) {
  const g = city.groups.find((x) => x.id === groupId);
  const up = city.kinds.find((k) => k.id === g?.kind)?.parts.building?.up;
  return city.kinds.find((k) => k.id === up && k.parts.building?.on) ?? null;
}

/** The second House is "House 2"; the first keeps following its type's name. */
export function nameFor(city, kindId, wanted = "") {
  const typed = wanted.trim().slice(0, 80);
  if (typed) return typed;
  const base = city.kinds.find((k) => k.id === kindId)?.name ?? "";
  const taken = new Set(city.groups.map((g) => groupNow(city, g).name));
  if (!taken.has(base)) return "";
  let n = 2;
  while (taken.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}
export const built = (city, kindId, id, name) => ({ ...city, groups: [...city.groups, { id, side: "town", kind: kindId, name: nameFor(city, kindId, name), img: "", color: "", text: "", hidden: false, off: false, parts: {} }] });
export const upgraded = (city, groupId, kindId) => ({ ...city, groups: city.groups.map((g) => (g.id === groupId ? { ...g, kind: kindId, name: g.name && /^.+ \d+$/.test(g.name) && g.name.startsWith(`${city.kinds.find((k) => k.id === g.kind)?.name} `) ? nameFor(city, kindId) : g.name } : g)) });
