import { isHex, list, num, str } from "../city/fields.mjs";

/**
 * An NPC's card (docs/CITY_PLAN.md): what players see when they double-click someone. It is the actor's own flag, so the
 * same card opens from a city, the map or anywhere else. Its proficiencies come from the world's own list (Buxa settings);
 * the NPC keeps only the ones it has, each with a level.
 */
export const CARD_VERSION = 1;
export const WORK_VERSION = 1;
/** The parts a card can show, in the order it shows them. */
export const CARD_PARTS = Object.freeze(["work", "resources", "attributes", "profs", "facts", "city"]);
const ON = { work: true, resources: true, attributes: true, profs: false, facts: true, city: true };

export function readCard(raw) {
  const c = raw && typeof raw === "object" ? raw : {};
  return {
    schemaVersion: CARD_VERSION,
    subtitle: str(c.subtitle, 80), color: isHex(c.color) ? c.color : "",
    text: str(c.text, 8000), hover: str(c.hover, 4000),
    shows: Object.fromEntries(CARD_PARTS.map((k) => [k, typeof c.shows?.[k] === "boolean" ? c.shows[k] : ON[k]])),
    // Single attributes and resources left out of the card: "a:<id>", "r:<id>", "p:<id>".
    hide: [...new Set((Array.isArray(c.hide) ? c.hide : []).filter((x) => typeof x === "string" && /^[arp]:[\w-]{1,64}$/.test(x)))].slice(0, 200),
    work: list(c.work, (w) => ({ level: num(w.level, 0, 9999, 1) }), 100),
    facts: list(c.facts, (f) => ({ label: str(f.label, 60), value: str(f.value, 200) }), 40)
  };
}
/** How good this NPC is at one thing; 0 when it does not have the proficiency at all. */
export const workLevel = (raw, id) => (Array.isArray(raw?.work) ? readCard(raw).work.find((w) => w.id === id)?.level ?? 0 : 0);

/** The world's list of NPC proficiencies. */
export function readWork(raw) {
  return { schemaVersion: WORK_VERSION, list: list(raw?.list, (w) => ({ name: str(w.name, 60) || "?", img: str(w.img, 500) })) };
}
export function addWork(raw, id, name) {
  const s = readWork(raw);
  const n = str(name, 60).trim();
  if (!n) return { error: "empty" };
  if (s.list.some((w) => w.name.toLowerCase() === n.toLowerCase())) return { error: "taken" };
  return { setting: { ...s, list: [...s.list, { id, name: n, img: "" }] } };
}
export const editWork = (raw, id, patch) => { const s = readWork(raw); return readWork({ ...s, list: s.list.map((w) => (w.id === id ? { ...w, ...patch, id } : w)) }); };
export const removeWork = (raw, id) => { const s = readWork(raw); return { ...s, list: s.list.filter((w) => w.id !== id) }; };
export const orderWork = (raw, ids) => { const s = readWork(raw); return { ...s, list: [...ids.map((id) => s.list.find((w) => w.id === id)).filter(Boolean), ...s.list.filter((w) => !ids.includes(w.id))] }; };
