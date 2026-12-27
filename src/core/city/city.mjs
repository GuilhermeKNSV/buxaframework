import { isPlainObject } from "../deep.mjs";
import { ID, LIMITS, idOf, isHex, list, num, readFields, readThing, round, str } from "./fields.mjs";
import { readParts } from "./parts.mjs";

/**
 * A city (docs/CITY_PLAN.md). Pure. The flag `city` of its actor; the name and picture are the actor's own.
 * group:  { side: "town" | "store", kind, name, img, color, text, hidden, off, parts }   ("" = as its type says)
 * person: { group, uuid, name, img, qty, named, off, dead, times }   (named: qty is always 1)
 * kind:   a building type { name, img, color, text, hidden, parts }
 * rule:   a conversion { name, from: [{ thing, n, gives }], to: thing, needs, off }
 * cost:   { name, per: "person" | "city", every, options, by: "order" | "players", first, off }
 * mod:    a production bonus { name, how: "always" | "period" | "days", days, lines, left, to, group, what, n, as, off }
 */
export const CITY_VERSION = 1;
const OPTION_FIELDS = [{ k: "every", t: "every", def: 1 }, { k: "options", t: "options" }];
export const MOD_FIELDS = Object.freeze([
  { k: "how", t: "pick", of: ["always", "period", "days"], def: "always" }, { k: "days", t: "every", def: 7, when: "how:period,days" }, { k: "lines", t: "lines", when: "how:period,days" },
  { k: "to", t: "pick", of: ["all", "group", "thing"], def: "all" }, { k: "group", t: "group", side: "town", when: "to:group" }, { k: "what", t: "thing", when: "to:thing" },
  { k: "n", t: "num", min: -9999, max: 9999, def: 10 }, { k: "as", t: "pick", of: ["percent", "flat"], def: "percent" }
]);

const face = (r) => ({ name: str(r.name), img: str(r.img, 500), color: isHex(r.color) ? r.color : "", text: str(r.text, LIMITS.text), hidden: r.hidden === true });
const readGroup = (r) => ({ side: r.side === "store" ? "store" : "town", kind: idOf(r.kind), ...face(r), off: r.off === true, parts: readParts(r.parts) });
const readKind = (r) => ({ ...face(r), parts: readParts(r.parts) });
function readPerson(r) {
  if (typeof r.uuid !== "string" || !r.uuid) return null;
  const named = r.named === true;
  return { group: idOf(r.group), uuid: r.uuid.slice(0, 300), name: str(r.name, 200) || "?", img: str(r.img, 500), qty: named ? 1 : Math.round(num(r.qty, 1, 99999, 1)), named, off: r.off === true, dead: r.dead === true, times: round(num(r.times, 0, 1000, 1)) };
}
const readRule = (r) => ({
  name: str(r.name), off: r.off === true, to: readThing(r.to),
  from: list(r.from, (x) => { const thing = readThing(x.thing); return thing?.kind === "item" ? { thing, n: Math.round(num(x.n, 1, 9999, 1)), gives: Math.round(num(x.gives, 1, 9999, 1)) } : null; }),
  ...readFields([{ k: "needs", t: "needs" }], r)
});
const readCost = (r) => ({ name: str(r.name), per: r.per === "city" ? "city" : "person", ...readFields(OPTION_FIELDS, r), by: r.by === "players" ? "players" : "order", first: idOf(r.first), off: r.off === true });
const readMod = (r) => ({ name: str(r.name), off: r.off === true, left: Math.round(num(r.left, 0, LIMITS.days, 0)), ...readFields(MOD_FIELDS, r) });
export const READERS = Object.freeze({ groups: readGroup, people: readPerson, kinds: readKind, rules: readRule, costs: readCost, mods: readMod });

export function readCity(raw) {
  if (!isPlainObject(raw) || (raw.schemaVersion ?? CITY_VERSION) > CITY_VERSION) return null;
  const c = { schemaVersion: CITY_VERSION, cap: Math.round(num(raw.cap, 0, 1e6, 0)), text: str(raw.text, LIMITS.text), day: Math.round(num(raw.day, 0, 1e6, 0)), build: raw.build !== false, period: Math.round(num(raw.period, 1, LIMITS.days, 7)) };
  for (const [k, read] of Object.entries(READERS)) c[k] = list(raw[k], read, k === "people" ? 1000 : LIMITS.list);
  return c;
}
export const newCity = () => readCity({ schemaVersion: CITY_VERSION });

/** A group with what it takes from its type: its own words and parts first. */
export function groupNow(city, group) {
  const kind = group.kind ? city.kinds.find((k) => k.id === group.kind) ?? null : null;
  const parts = Object.fromEntries(Object.entries({ ...(kind?.parts ?? {}), ...group.parts }).filter(([id, p]) => p.on && id !== "building"));
  return { ...group, name: group.name || kind?.name || "", img: group.img || kind?.img || "", color: group.color || kind?.color || "", text: group.text || kind?.text || "", parts, type: kind };
}
export const groupById = (city, id) => { const g = city.groups.find((x) => x.id === id); return g ? groupNow(city, g) : null; };
export const sideOf = (city, side) => city.groups.filter((g) => g.side === side).map((g) => groupNow(city, g));
export const peopleOf = (city, groupId) => city.people.filter((p) => p.group === groupId);
/** Someone who is there and doing something: not switched off, not dead, in a group that is on. */
export const isActive = (city, p) => !p.off && !p.dead && Boolean(city.groups.find((g) => g.id === p.group && !g.off));
const alive = (list2) => list2.filter((p) => !p.dead).reduce((s, p) => s + p.qty, 0);
export const headsIn = (city, groupId) => alive(peopleOf(city, groupId));

/** How many live there and how many can: the base and what the houses add. */
export function population(city) {
  const town = sideOf(city, "town");
  const counted = new Set(town.filter((g) => g.parts.people?.counts !== false).map((g) => g.id));
  return { now: alive(city.people.filter((p) => counted.has(p.group))), max: city.cap + town.reduce((s, g) => s + (g.off ? 0 : g.parts.housing?.add ?? 0), 0) };
}

/**
 * One change by the GM. op: { do: "add" | "set" | "del" | "move", in: list name, id, value | patch, to (index) } or
 * { do: "city", patch }. Everything is read again afterwards, so nothing unreadable is ever saved. → city | null (no such thing)
 */
export function editCity(city, op) {
  if (op.do === "city") return readCity({ ...city, ...op.patch });
  if (!Object.hasOwn(READERS, op.in)) return null;
  const all = city[op.in];
  const at = all.findIndex((x) => x.id === op.id);
  if (op.do === "add") return ID.test(op.value?.id ?? "") && !all.some((x) => x.id === op.value.id) ? readCity({ ...city, [op.in]: [...all, op.value] }) : null;
  if (at < 0) return null;
  if (op.do === "set") return readCity({ ...city, [op.in]: all.map((x) => (x.id === op.id ? { ...x, ...op.patch, id: x.id } : x)) });
  if (op.do === "move") { const rest = all.filter((x) => x.id !== op.id); rest.splice(Math.max(0, Math.min(rest.length, op.to)), 0, all[at]); return { ...city, [op.in]: rest }; }
  if (op.do === "del") return drop(city, op.in, op.id);
  return null;
}

/** Taking something out, and everything that pointed at it. People of a group that goes lose their place, not their life. */
function drop(city, where, id) {
  const next = { ...city, [where]: city[where].filter((x) => x.id !== id) };
  if (where === "kinds") {
    // What was built stays as it is: it takes over what its type gave it.
    next.groups = next.groups.map((g) => { if (g.kind !== id) return g; const { type: _t, ...now } = groupNow(city, g); return { ...now, kind: "", parts: { ...now.parts } }; });
    next.kinds = next.kinds.map((k) => (k.parts.building?.up === id ? { ...k, parts: { ...k.parts, building: { ...k.parts.building, up: "" } } } : k));
  }
  if (where === "groups") next.people = next.people.map((p) => (p.group === id ? { ...p, group: "" } : p));
  if (where === "rules") next.kinds = next.kinds.map((k) => (k.parts.building?.unlocks.includes(id) ? { ...k, parts: { ...k.parts, building: { ...k.parts.building, unlocks: k.parts.building.unlocks.filter((r) => r !== id) } } } : k));
  return readCity(next);
}
