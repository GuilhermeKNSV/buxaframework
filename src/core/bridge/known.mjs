import { isPlainObject } from "../deep.mjs";

/**
 * Ids an item's rules use that this world does not have (AI Bridge, owner 2026-12-24): an attribute, resource,
 * proficiency, category or DNA field nobody has would save and then never do anything. Pure.
 * world: { progression, categories: [{ id }] } → ["attribute \"luck\" (this world has: str, dex)"]
 */
const REF = /\{(a|r|c|p):([A-Za-z0-9_-]{1,40})(?:\.(?:mod|max))?\}/g;
const WORD = { attribute: "attribute", resource: "resource", proficiency: "proficiency", calculated: "calculated value", category: "category", field: "DNA field" };
const KIND = { a: "attribute", r: "resource", c: "calculated", p: "proficiency" };
const RES_KEYS = new Set(["resource", "over"]);
const CAT_KEYS = new Set(["categories", "cats", "offCats"]);

export function unknownIds(rules, { progression: p = {}, categories = [] } = {}) {
  const ids = (l) => new Set((l ?? []).map((x) => x.id));
  const have = { attribute: ids(p.attributes), resource: ids(p.resources), proficiency: ids(p.proficiencies?.entries), calculated: ids(p.calculated), category: ids(categories), field: ids((p.fields ?? []).filter((f) => f.type === "dna")) };
  const out = new Set();
  const need = (kind, id) => {
    if (typeof id !== "string" || !id || id.startsWith("@") || have[kind].has(id)) return;
    const list = [...have[kind]];
    out.add(`${WORD[kind]} "${id}": not in this world (${list.length ? `it has ${list.slice(0, 24).join(", ")}` : "it has none"})`);
  };
  const walk = (v, key) => {
    if (typeof v === "string") { for (const m of v.matchAll(REF)) need(KIND[m[1]], m[2]); if (RES_KEYS.has(key)) need("resource", v); return; }
    if (Array.isArray(v)) { if (CAT_KEYS.has(key)) v.forEach((x) => need("category", x)); else v.forEach((x) => walk(x, key === "resource" ? "" : key)); return; }
    if (!isPlainObject(v)) return;
    if (typeof v.key === "string" && ["attribute", "resource", "proficiency"].includes(v.kind)) need(v.kind, v.key);
    if (typeof v.key === "string" && ["category", "against"].includes(v.kind)) need("category", v.key);
    if (v.mode === "attribute" && v.countFrom) need("attribute", v.countFrom);
    if (typeof v.dna === "string" && typeof v.field === "string") need("field", v.field);
    for (const [k, x] of Object.entries(v)) if (!["description", "text", "name", "label", "flavor", "roleplay"].includes(k)) walk(x, k);
  };
  walk(rules ?? {}, "");
  if (Array.isArray(rules?.dna?.fields)) rules.dna.fields.forEach((f) => need("field", f));
  return [...out];
}
