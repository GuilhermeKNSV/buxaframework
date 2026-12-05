/**
 * Edit many actors at once (board 108, part 3; owner 2026-12-05: "5 bandit mobs, all with base health 20 and +2 in an
 * attribute"). Pure.
 *
 * Rows come in pages (Basics, Resources, Attributes, Token, Vision). A number row is Set (one value for every actor)
 * or Add (moves each actor's own value by that much). An empty box is no change. Attributes are NPC overrides (the
 * quick sheet's numbers): players' attributes come from their points and are left alone.
 *
 * actor snapshot: { id, name, img, type, source, kind, attributes: { [id]: { value, modifier } }, resources: { [id]: max },
 *   cats: [category id] }  (board 109 A: Basics has one Add / Remove row per category)
 */
import { FIELDS } from "../editor/doc-edit.mjs";
import { NPC_KINDS, OVERRIDE_LIMITS } from "../npc/npc.mjs";

export const MANY_PAGES = Object.freeze(["basics", "resources", "attributes", "token", "vision"]);
const DOC_PAGE = { token: "token", vision: "vision", light: "vision" };
const DOC_IDS = ["size", "scale", "disposition", "displayName", "displayBars", "lockRotation", "sight", "sightRange", "lightDim", "lightBright"];

const getPath = (o, path) => path.split(".").reduce((x, k) => (x == null ? undefined : x[k]), o);
const range = (list) => {
  const nums = list.filter((v) => Number.isFinite(v));
  if (!nums.length) return "";
  const lo = Math.min(...nums), hi = Math.max(...nums);
  return lo === hi ? String(lo) : `${lo}–${hi}`;
};

/**
 * The rows for these actors. cfg: { attributes: [{ id, label }], resources: [{ id, label }], categories?: [{ id, name }] }.
 * → [{ key, page, kind: "number" | "choice" | "bool", label?, labelKey?, choices?, now, npcOnly?, step? }]
 */
export function manyActorRows(actors, cfg) {
  const npcs = actors.filter((a) => a.type === "npc");
  const rows = [];
  if (npcs.length) rows.push({ key: "kind", page: "basics", kind: "choice", labelKey: "BUXA.ManyA.Kind", choices: NPC_KINDS, now: [...new Set(npcs.map((a) => a.kind))].join(", "), npcOnly: true });
  for (const c of cfg.categories ?? []) {
    const n = actors.filter((a) => a.cats?.includes(c.id)).length;
    rows.push({ key: `cat:${c.id}`, page: "basics", kind: "choice", label: c.name, choices: ["add", "remove"], now: `${n} / ${actors.length}`, count: true });
  }
  for (const r of cfg.resources ?? []) {
    const has = actors.filter((a) => Number.isFinite(a.resources?.[r.id]));
    if (has.length) rows.push({ key: `res:${r.id}`, page: "resources", kind: "number", label: r.label, now: range(has.map((a) => a.resources[r.id])), step: 1 });
  }
  if (npcs.length) {
    for (const at of cfg.attributes ?? []) {
      rows.push({ key: `attr:${at.id}:value`, page: "attributes", kind: "number", label: at.label, part: "value", now: range(npcs.map((a) => a.attributes?.[at.id]?.value)), npcOnly: true, step: 1 });
      rows.push({ key: `attr:${at.id}:modifier`, page: "attributes", kind: "number", label: at.label, part: "modifier", now: range(npcs.map((a) => a.attributes?.[at.id]?.modifier)), npcOnly: true, step: 1 });
    }
  }
  for (const f of FIELDS.Actor.filter((x) => DOC_IDS.includes(x.id))) {
    const vals = actors.map((a) => getPath(a.source, f.path));
    const same = vals.every((v) => v === vals[0]);
    rows.push({ key: `doc:${f.id}`, page: DOC_PAGE[f.section], kind: f.kind, labelKey: `BUXA.Doc.Field.${f.id}`, choices: f.choices, step: f.step, now: f.kind === "number" ? range(vals) : same ? String(vals[0] ?? "") : null });
  }
  return rows;
}

const asInt = (raw) => { const s = String(raw ?? "").trim().replace("−", "-"); return /^[+-]?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN; };

/**
 * What the user entered, checked. draft: { [key]: { mode: "set" | "add", value } } (an empty value is no change).
 * → { ops: [{ key, mode, value }], errors: { [key]: true } }
 */
export function readManyDraft(draft, rows) {
  const ops = [], errors = {};
  for (const row of rows) {
    const d = draft?.[row.key];
    if (!d || d.value === "" || d.value === undefined || d.value === null) continue;
    if (row.kind === "number") {
      const n = asInt(d.value);
      if (!Number.isFinite(n) || (row.key.startsWith("attr:") && !Number.isInteger(n))) { errors[row.key] = true; continue; }
      ops.push({ key: row.key, mode: d.mode === "add" ? "add" : "set", value: n });
    } else if (row.kind === "bool") ops.push({ key: row.key, mode: "set", value: d.value === true || d.value === "true" });
    else {
      const c = (row.choices ?? []).find((x) => String(x) === String(d.value));
      if (c === undefined) errors[row.key] = true; else ops.push({ key: row.key, mode: "set", value: c });
    }
  }
  return { ops, errors };
}

const clamp = (n, [lo, hi]) => Math.min(hi, Math.max(lo, Math.round(n)));

/**
 * One actor's writes. → { doc: { path: value }, kind: string | null, overrides: { [attrId]: { value?, modifier? } },
 * resources: { [id]: max }, cats: { [categoryId]: true (put on) | false (taken off) } }  (an NPC-only change skips players; Add starts from the actor's own number)
 */
export function planManyActor(actor, ops) {
  const out = { doc: {}, kind: null, overrides: {}, resources: {}, cats: {} };
  const npc = actor.type === "npc";
  const fieldOf = (id) => FIELDS.Actor.find((f) => f.id === id);
  for (const op of ops) {
    const [what, id, part] = op.key.split(":");
    if (what === "kind") { if (npc) out.kind = op.value; continue; }
    if (what === "cat") { const on = op.value === "add"; if (Boolean(actor.cats?.includes(id)) !== on) out.cats[id] = on; continue; }
    if (what === "res") {
      const cur = actor.resources?.[id];
      if (!Number.isFinite(cur)) continue;
      out.resources[id] = Math.max(0, Math.round(op.mode === "add" ? cur + op.value : op.value));
      continue;
    }
    if (what === "attr") {
      if (!npc) continue;
      const cur = actor.attributes?.[id]?.[part] ?? 0;
      out.overrides[id] = { ...(out.overrides[id] ?? {}), [part]: clamp(op.mode === "add" ? cur + op.value : op.value, OVERRIDE_LIMITS[part]) };
      continue;
    }
    if (what === "doc") {
      const f = fieldOf(id);
      if (!f) continue;
      let v = op.value;
      if (f.kind === "number") {
        const cur = Number(getPath(actor.source, f.path)) || 0;
        const n = op.mode === "add" ? cur + op.value : op.value;
        v = f.parse(String(n));
        if (v === undefined) continue;
      }
      for (const p of [f.path, ...(f.also ?? [])]) out.doc[p] = v;
    }
  }
  return out;
}

export const planIsEmpty = (p) => !Object.keys(p.doc).length && !p.kind && !Object.keys(p.overrides).length && !Object.keys(p.resources).length && !Object.keys(p.cats ?? {}).length;
