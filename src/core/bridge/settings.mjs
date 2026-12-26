import { isPlainObject, deepClone } from "../deep.mjs";
import { newAttribute, newResource, newProficiency, ABILITIES } from "../progression/config.mjs";
import { newCalculated } from "../progression/calculated.mjs";
import { SLOT_TYPES, SLOT_SIZES, DEFAULT_SLOT_COLOR } from "../equipment/layout.mjs";
import { CAT_COLORS } from "../categories/categories.mjs";

/**
 * World settings that travel in a Buxa file (AI Bridge, owner 2026-12-24). Pure.
 * Left out: running lists (the review journal, the music queue), and lists of pictures and scenes that only make sense
 * in the world they were made in.
 */
export const LEFT_OUT = Object.freeze(["journal", "musicQueue", "imageLibrary", "imageAlbums", "encounterPlans", "treeTemplates", "sidebarLayoutWorld"]);

const slug = (s, alt) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || alt;
const words = (id) => String(id).replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase());
/** row over its factory's defaults, nested objects (modifier, rebirth, levelUp) filled too. */
function over(base, row) {
  const out = { ...base };
  for (const [k, v] of Object.entries(row)) out[k] = isPlainObject(v) && isPlainObject(base[k]) ? over(base[k], v) : v;
  return out;
}
/** Rows with an id each (written, or made from the name), completed by make(id, row). */
function named(list, make, alt = "row") {
  if (!Array.isArray(list)) return list;
  const used = new Set();
  return list.map((given, i) => {
    const row = typeof given === "string" ? { label: given, name: given } : given;
    if (!isPlainObject(row)) return given;
    const id = row.id || slug(row.label ?? row.name, `${alt}-${i + 1}`);
    let free = id;
    for (let n = 2; !row.id && used.has(free); n++) free = `${id}-${n}`;
    used.add(free);
    return over(make(free, row), { ...row, id: free });
  });
}
const strip = (row, key) => { if (isPlainObject(row)) delete row[key]; return row; };

function progression(v, notes) {
  const out = { ...v };
  if (Array.isArray(v.attributes)) {
    // Each D&D ability is written by one attribute; a new one without `ability` takes the next free one, else none.
    const taken = new Set(v.attributes.map((a) => a?.ability).filter(Boolean));
    const free = () => { const a = ABILITIES.find((x) => !taken.has(x)); if (a) taken.add(a); return a ?? "none"; };
    out.attributes = named(v.attributes, (id, r) => {
      const label = r.label ?? words(id);
      return { ...newAttribute(id, label, r.ability ?? (ABILITIES.includes(id) && !taken.has(id) ? (taken.add(id), id) : free())), tag: label.slice(0, 3).toUpperCase() };
    }, "attribute").map((r) => strip(r, "name"));
    const known = new Set(out.attributes.map((a) => a?.id));
    const lost = [];
    if (Array.isArray(v.proficiencies?.entries)) {
      out.proficiencies = { ...v.proficiencies, entries: v.proficiencies.entries.map((e) => { if (!e?.attributeId || known.has(e.attributeId)) return e; lost.push(e.label ?? e.id); return { ...e, attributeId: "" }; }) };
    }
    const ini = v.otherStats?.initiative;
    if (ini?.attributeId && !known.has(ini.attributeId)) { out.otherStats = { ...v.otherStats, initiative: { ...ini, enabled: false, attributeId: "" } }; lost.push("Initiative"); }
    if (lost.length) notes.push(`no longer tied to an attribute: ${lost.join(", ")}`);
  }
  if (Array.isArray(v.resources)) out.resources = named(v.resources, (id, r) => newResource(id, r.label ?? words(id), r.link ?? "buxa", r.color ?? "#8c65c6", { mode: "all", actors: [] }), "resource").map((r) => strip(r, "name"));
  if (Array.isArray(out.proficiencies?.entries)) {
    out.proficiencies = { ...out.proficiencies, entries: named(out.proficiencies.entries, (id, r) => newProficiency(id, r.label ?? words(id), r.attributeId ?? ""), "proficiency").map((r) => strip(r, "name")) };
  }
  if (Array.isArray(out.proficiencies?.groups)) out.proficiencies = { ...out.proficiencies, groups: named(out.proficiencies.groups, (id, r) => ({ id, label: r.label ?? words(id) }), "group").map((r) => strip(r, "name")) };
  if (Array.isArray(v.calculated)) out.calculated = named(v.calculated, (id, r) => newCalculated(id, r.label ?? words(id)), "value").map((r) => strip(r, "name"));
  if (Array.isArray(v.fields)) out.fields = named(v.fields, (id, r) => ({ id, label: r.label ?? words(id), width: 6, locked: false }), "field").map((r) => strip(r, "name"));
  return out;
}

const box = (s) => SLOT_SIZES[s.size] ?? [1, 1];
/** Every slot complete; one without a place goes to the first free spot of its tab. */
function equipment(v) {
  const out = { ...v };
  if (Array.isArray(v.tabs)) out.tabs = named(v.tabs, (id, r) => ({ id, label: r.label ?? words(id), cols: 12, rows: 9, bg: "", dim: 40 }), "tab").map((r) => strip(r, "name"));
  if (!Array.isArray(v.slots)) return out;
  const tabs = Array.isArray(out.tabs) ? out.tabs : [];
  const counts = {};
  const used = new Set(v.slots.map((s) => s?.id).filter(Boolean));
  const slots = v.slots.map((given) => {
    const s = typeof given === "string" ? { type: given } : given;
    if (!isPlainObject(s)) return given;
    const type = SLOT_TYPES[s.type] ?? { size: "small", capacity: 1 };
    let id = s.id;
    while (!id || (!s.id && used.has(id))) id = `${s.type ?? "slot"}-${(counts[s.type] = (counts[s.type] ?? 0) + 1)}`;
    used.add(id);
    return { label: String(s.type ?? "").toUpperCase(), size: type.size, capacity: type.capacity, tab: tabs[0]?.id ?? "main", color: DEFAULT_SLOT_COLOR, bg: "", hidden: false, ...s, id };
  });
  const placed = slots.filter((s) => isPlainObject(s) && Number.isFinite(s.x) && Number.isFinite(s.y));
  const hits = (a, b) => { const [aw, ah] = box(a); const [bw, bh] = box(b); return a.tab === b.tab && a.x < b.x + bw && b.x < a.x + aw && a.y < b.y + bh && b.y < a.y + ah; };
  out.slots = slots.map((s) => {
    if (!isPlainObject(s) || placed.includes(s)) return s;
    const tab = tabs.find((t) => t.id === s.tab) ?? { cols: 12, rows: 9 };
    const [w, h] = box(s);
    for (let y = 0; y + h <= tab.rows; y++) for (let x = 0; x + w <= tab.cols; x++) {
      const at = { ...s, x, y };
      if (!placed.some((p) => hits(at, p))) { placed.push(at); return at; }
    }
    return { ...s, x: 0, y: 0 };
  });
  return out;
}

/** A setting's value with everything a short version left out. → { value, notes: [text] } */
export function completeSetting(key, given) {
  const notes = [];
  if (!isPlainObject(given)) return { value: given, notes };
  let value = deepClone(given);
  if (key === "progression") value = progression(value, notes);
  if (key === "equipment" || key === "partyEquipment") value = equipment(value);
  if (key === "categories" && Array.isArray(value.list)) value.list = named(value.list, (id, r) => ({ id, name: r.name ?? words(id), color: CAT_COLORS[value.list.indexOf(r) % CAT_COLORS.length] ?? CAT_COLORS[0] }), "cat").map((r) => strip(r, "label"));
  if (key === "economy" && Array.isArray(value.currencies)) value.currencies = named(value.currencies, (id, r) => ({ id, name: r.name ?? words(id) }), "cur").map((r) => strip(r, "label"));
  return { value, notes };
}

/** Rows and values that were asked for but did not survive Buxa's own reading: [path]. */
export function lostIn(asked, got, path = "") {
  const out = [];
  const at = (k) => (path ? `${path}.${k}` : String(k));
  if (Array.isArray(asked) && Array.isArray(got)) {
    asked.forEach((row, i) => {
      if (!isPlainObject(row) || !row.id) { if (!isPlainObject(row) && !got.includes(row)) out.push(at(i)); return; }
      const same = got.find((g) => g?.id === row.id);
      if (same) out.push(...lostIn(row, same, at(row.id))); else out.push(at(row.id));
    });
  } else if (isPlainObject(asked) && isPlainObject(got)) {
    for (const [k, v] of Object.entries(asked)) if (k !== "schemaVersion" && v !== undefined) { if (k in got) out.push(...lostIn(v, got[k], at(k))); else out.push(at(k)); }
  } else if (JSON.stringify(asked) !== JSON.stringify(got)) out.push(path);
  return out;
}
