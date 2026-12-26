import { isPlainObject } from "../deep.mjs";
import { PLUS, settingsFor } from "./schema.mjs";

/** Special rules: read, check and edit the block described by schema.mjs. Pure. */

const SHOWN = (field, block) => !field.if || field.if(block) === true;
/** The fields of a setting that count for this block (a hidden one does not). → [[key, field]] */
export const shownFields = (fields, block) => Object.entries(fields).filter(([, f]) => SHOWN(f, block));

const fresh = (field) => (field.t === "list" ? Array.from({ length: field.min }, () => blockDefaults(field.fields)) : field.t === "bonuses" ? [] : field.def);
export const blockDefaults = (fields) => Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, fresh(f)]));

/** One setting of an item or effect, always complete; null when it is off. */
export function plusOf(holder, id, kind = holder?.modifiers ? "effect" : holder?.kind) {
  const raw = holder?.plus?.[id];
  if (!isPlainObject(raw)) return null;
  const fields = settingsFor(kind)[id];
  return fields ? { ...blockDefaults(fields), ...raw } : null;
}
export const hasPlus = (holder) => isPlainObject(holder?.plus) && Object.keys(holder.plus).length > 0;
/** The settings that are on, in the table's order. */
export const plusOn = (holder, kind) => Object.keys(settingsFor(kind)).filter((id) => isPlainObject(holder?.plus?.[id]));

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const MODES = ["flat", "percent"];

function checkField(field, v, at, err) {
  switch (field.t) {
    case "int": if (!isInt(v, field.min, field.max)) err(at, `${field.min} to ${field.max}`); break;
    case "pick": if (!field.of.includes(v)) err(at, "pick one"); break;
    case "flag": if (typeof v !== "boolean") err(at, "on or off"); break;
    case "text": if (typeof v !== "string" || v.length > field.max || (field.need && !v.trim())) err(at, `write up to ${field.max} characters`); break;
    case "ref": case "res": case "cat": if (typeof v !== "string" || (!field.opt && !v)) err(at, "pick one"); break;
    case "bonuses":
      if (!Array.isArray(v) || v.length > 20) err(at, "up to 20 bonuses");
      else v.forEach((b, i) => {
        if (!isPlainObject(b?.target) || typeof b.target.kind !== "string" || !b.target.key) err(`${at}.${i}.target`, "pick a target");
        else if (!MODES.includes(b.mode)) err(`${at}.${i}.mode`, "flat or percent");
        else if (!(typeof b.value === "number" && Number.isFinite(b.value))) err(`${at}.${i}.value`, "a number");
      });
      break;
    case "list":
      if (!Array.isArray(v) || v.length < field.min || v.length > field.max) err(at, `${field.min} to ${field.max} lines`);
      else v.forEach((row, i) => checkBlock(field.fields, row, `${at}.${i}`, err));
      break;
  }
}
function checkBlock(fields, block, at, err) {
  if (!isPlainObject(block)) return err(at, "settings");
  const full = { ...blockDefaults(fields), ...block };
  for (const [k, f] of shownFields(fields, full)) checkField(f, full[k], `${at}.${k}`, err);
}

const KNOWN = new Set(Object.values(PLUS).flatMap((t) => Object.keys(t)));
/** Problems through err. A setting of another kind (the item was a skill before) is left alone: nothing reads it. */
export function validatePlus(plus, kind, err, at = "plus") {
  if (plus === undefined || plus === null) return;
  if (!isPlainObject(plus)) { err(at, "settings"); return; }
  const table = settingsFor(kind);
  for (const [id, block] of Object.entries(plus)) {
    if (!KNOWN.has(id)) err(`${at}.${id}`, "unknown rule");
    else if (table[id]) checkBlock(table[id], block, `${at}.${id}`, err);
  }
}

const clampInt = (raw, f, old) => {
  const n = Number.parseInt(String(raw), 10);
  return Number.isFinite(n) ? Math.min(f.max, Math.max(f.min, n)) : (Number.isInteger(old) ? old : f.def);
};
const truthy = (raw) => raw === true || raw === "true";

function editField(field, old, rest, raw) {
  if (field.t === "list") {
    const rows = Array.isArray(old) ? old : [];
    if (rest[0] === "add") return rows.length < field.max ? [...rows, blockDefaults(field.fields)] : rows;
    const i = Number(rest[0]);
    if (!rows[i]) return rows;
    if (rest[1] === "del") return rows.length > field.min ? rows.filter((_, j) => j !== i) : rows;
    const sub = field.fields[rest[1]];
    return sub ? rows.map((r, j) => (j === i ? { ...r, [rest[1]]: editField(sub, r[rest[1]] ?? fresh(sub), rest.slice(2), raw) } : r)) : rows;
  }
  if (field.t === "bonuses") {
    const rows = Array.isArray(old) ? old : [];
    if (rest[0] === "add") return rows.length < 20 ? [...rows, { target: raw.target, mode: "flat", value: 1 }] : rows;
    const i = Number(rest[0]);
    if (!rows[i]) return rows;
    if (rest[1] === "del") return rows.filter((_, j) => j !== i);
    const patch = rest[1] === "target" ? { target: raw.target, ...(raw.flatOnly ? { mode: "flat" } : {}), ...(raw.noAmount ? { value: 1 } : {}) }
      : rest[1] === "mode" && MODES.includes(raw) ? { mode: raw }
      : rest[1] === "value" && Number.isFinite(Number.parseFloat(String(raw))) ? { value: Number.parseFloat(String(raw)) } : {};
    return rows.map((r, j) => (j === i ? { ...r, ...patch } : r));
  }
  if (field.t === "int") return clampInt(raw, field, old);
  if (field.t === "flag") return truthy(raw);
  if (field.t === "pick") return field.of.includes(raw) ? raw : old;
  return String(raw ?? "").slice(0, field.max ?? 400);
}

/**
 * One edit. path: "plus.<setting>.on" (switch) or "plus.<setting>.<field>…" (lists: ".add", ".<i>.del", ".<i>.<field>").
 * → the next holder, or null when the path is not a special rule. Turning the last one off drops the block.
 */
export function plusEdit(holder, path, raw, kind = holder.kind) {
  if (!path.startsWith("plus.")) return null;
  const [, id, key, ...rest] = path.split(".");
  const fields = settingsFor(kind)[id];
  if (!fields) return null;
  const { plus: old, ...bare } = holder;
  const all = isPlainObject(old) ? old : {};
  if (key === "on") {
    if (truthy(raw)) return { ...bare, plus: { ...all, [id]: all[id] ?? blockDefaults(fields) } };
    const { [id]: _gone, ...left } = all;
    return Object.keys(left).length ? { ...bare, plus: left } : bare;
  }
  if (!all[id] || !fields[key]) return holder;
  const block = { ...blockDefaults(fields), ...all[id] };
  return { ...bare, plus: { ...all, [id]: { ...block, [key]: editField(fields[key], block[key], rest, raw) } } };
}

const round2 = (n) => Math.round(n * 100) / 100;
/**
 * An item's rules with its numbers raised: "10 % more, one more die" times a level. by = { pct, dice, add }.
 * Percent raises bonuses and fixed numbers; dice adds dice; add is a flat amount on every roll.
 */
export function scaleRules(rules, by) {
  const pct = by?.pct ?? 0, dice = by?.dice ?? 0, add = by?.add ?? 0;
  if (!pct && !dice && !add) return rules;
  const up = (n) => round2(n * (1 + pct / 100));
  return {
    ...rules,
    increases: (rules.increases ?? []).map((i) => (typeof i.value === "number" && pct ? { ...i, value: up(i.value) } : i)),
    dice: (rules.dice ?? []).map((d) => raiseRow(d, { pct, dice, add }))
  };
}
/** A dice row raised (core/items/dice reads `raise`). Tests ("CON test") are not damage: they keep their numbers. */
export function raiseRow(d, by) {
  if (!d || d.purpose === "check") return d;
  return { ...d, raise: addScale(d.raise, by) };
}
export const timesScale = (b, n) => ({ pct: (b?.pct ?? 0) * n, dice: (b?.dice ?? 0) * n, add: (b?.add ?? 0) * n });
export const addScale = (...all) => all.filter(Boolean).reduce((s, b) => ({ pct: s.pct + (b.pct ?? 0), dice: s.dice + (b.dice ?? 0), add: s.add + (b.add ?? 0) }), { pct: 0, dice: 0, add: 0 });

/** Points a level needs: `need` for the first, `harder` % more for each one after. → { level, into, next } (next null at the top) */
export function levelFrom(points, need, harder, max) {
  let left = Math.max(0, points || 0), level = 0, step = need;
  while (level < max && left >= step) { left -= step; level += 1; step = Math.ceil(step * (1 + harder / 100)); }
  return { level, into: level >= max ? 0 : left, next: level >= max ? null : step };
}
