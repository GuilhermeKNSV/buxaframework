/**
 * One Buxa settings window (M11a; reworked 2026-12-26, docs/settings-rework-plan.md: one list of pages, each a stack
 * of folding sections, settings-pages.mjs). Pure.
 * Row kinds: toggle (Boolean), invert (Boolean shown the other way round), choice (String with choices),
 * number (Number with min/max), range (the same as a slider), path, vision, tokenGroups, action (a button).
 */
import { safeFxPath, safeSoundPath } from "../../core/media/fx-path.mjs";
import { VISION_KINDS, visionEdit, normalizeVision } from "../../core/scene/vision.mjs";
import { isPlainObject } from "../../core/deep.mjs";
import { tokenGroupsRow, tokenGroupsValue } from "./token-groups-row.mjs";
import { SETTINGS_PAGES, WINDOW_KEYS, findPlace } from "./settings-pages.mjs";

export { SETTINGS_PAGES, WINDOW_KEYS };

/** A path setting is a Sequencer video or image, or a sound when its definition says media: "sound". */
const pathOk = (def, v) => (def?.media === "sound" ? safeSoundPath(v) : safeFxPath(v));

/** Kinds with one plain default to go back to. */
const PLAIN_VALUE = new Set(["toggle", "invert", "choice", "number", "range", "path"]);
export const hasDefault = (def, kind) => PLAIN_VALUE.has(kind) && def?.default !== undefined;

const wordsOf = (defs, r, L) => {
  if (r.kind === "tokenGroups") return { name: L("BUXA.Settings.TokenGroups.Name"), hint: L("BUXA.Settings.TokenGroups.Hint") };
  if (r.kind === "action") return { name: L(`BUXA.Set.Action.${r.key}.Name`), hint: L(`BUXA.Set.Action.${r.key}.Hint`) };
  const def = defs[r.key];
  return { name: L(r.label ? `${r.label}.Name` : def.name), hint: L(r.label ? `${r.label}.Hint` : `${def.name.replace(/.Name$/, "")}.Hint`) };
};

/** One setting row's view. */
function rowView(defs, value, r, L) {
  if (r.kind === "tokenGroups") return tokenGroupsRow(r.key, value(r.key), L);
  if (r.kind === "action") return { kind: "action", key: r.key, open: r.open === true, ...wordsOf(defs, r, L), button: L(`BUXA.Set.Action.${r.key}.Button`) };
  const def = defs[r.key];
  const w = wordsOf(defs, r, L);
  const v = value(r.key);
  const row = { kind: r.kind, key: r.key, name: w.name, hint: w.hint, reload: def.requiresReload === true, changed: hasDefault(def, r.kind) && v !== undefined && v !== def.default };
  if (r.kind === "toggle") row.on = v === true;
  if (r.kind === "invert") row.on = v !== true;
  row.beside = r.kind === "toggle" || r.kind === "invert";
  if (r.kind === "choice") row.options = Object.entries(def.choices ?? {}).map(([id, label]) => ({ id, label: L(label), on: v === id }));
  if (r.kind === "path") Object.assign(row, { value: v ?? "", bad: Boolean(v) && !pathOk(def, v), sound: def.media === "sound" });
  if (r.kind === "range") Object.assign(row, { value: v, min: def.range?.min ?? 0, max: def.range?.max ?? 100, step: def.range?.step ?? 1 });
  // Owner 2026-11-30: one small table, a row per kind (blank = Foundry's own).
  if (r.kind === "vision") { const vk = normalizeVision(v).value.kinds; row.kinds = VISION_KINDS.map((k) => ({ id: k, label: L(`BUXA.Vision.Kind.${k}`), range: vk[k]?.range ?? "", angle: vk[k]?.angle ?? "" })); }
  if (r.kind === "number") Object.assign(row, { value: v, min: def.range?.min ?? 0, max: def.range?.max ?? 999, step: def.range?.step ?? 1 });
  return row;
}

/**
 * The window's view. defs: SETTING_DEFINITIONS · value(key) · o: { isGM, localize, format, page (a page or section name,
 * old names too), open: Map section → true/false (what was folded or opened) }.
 * The GM sees every page; a player only the settings kept on their own computer.
 * → { pages: [{ id, label, on, gap, subs }], page, title, solo, reset, blocks, index }
 * blocks, in order: { rows: true, sec, items } or { editor, solo, sections: [ids] } (editor sections that follow each
 * other share one block). index: everything search can find: [{ page, sec, key?, text?, name, hint, crumb }].
 */
export function buildSettingsView(defs, value, { isGM, localize: L, format: F = (k) => L(k), page = null, open = new Map() }) {
  const rowOk = (r) => isGM || r.anyone === true || (r.kind !== "action" && defs[r.key]?.scope !== "world");
  const secOk = (s) => (s.editor ? isGM : s.rows.some(rowOk));
  const seen = SETTINGS_PAGES.map((p) => ({ ...p, sections: p.sections.filter(secOk) })).filter((p) => p.sections.length);
  const at = seen.find((p) => p.id === findPlace(page)?.page) ?? seen[0] ?? null;
  const secName = (p, s) => (p.solo ? L(`BUXA.Set.Page.${p.id}`) : L(`BUXA.Set.Sec.${s.id}`));

  const blocks = [];
  for (const s of at?.sections ?? []) {
    if (s.editor) {
      const last = blocks.at(-1);
      if (last?.editor === s.editor) last.sections.push(s.id);
      else blocks.push({ editor: s.editor, solo: at.solo === true, sections: [s.id] });
      continue;
    }
    const items = s.rows.filter(rowOk).map((r) => rowView(defs, value, r, L));
    const n = items.filter((r) => r.changed).length;
    blocks.push({ rows: true, sec: { id: s.id, label: secName(at, s), bare: s.bare === true, note: s.note ? L(s.note) : "", sub: n ? F("BUXA.Set.Changed", { n }) : "", open: open.get(s.id) ?? s.closed !== true }, items });
  }

  const index = [];
  for (const p of seen) {
    const pl = L(`BUXA.Set.Page.${p.id}`);
    index.push({ page: p.id, sec: null, name: pl, hint: p.solo ? L(`BUXA.Set.Find.${p.id}`) : "", crumb: "" });
    for (const s of p.sections) {
      const sl = secName(p, s);
      const crumb = `${pl} › ${sl}`;
      if (!p.solo) index.push({ page: p.id, sec: s.id, name: sl, hint: "", crumb: pl });
      for (const k of s.find ?? []) index.push({ page: p.id, sec: s.id, text: L(k), name: L(k), hint: "", crumb });
      for (const r of (s.rows ?? []).filter(rowOk)) index.push({ page: p.id, sec: s.id, key: r.key, ...wordsOf(defs, r, L), crumb });
    }
  }
  return {
    pages: seen.map((p) => ({ id: p.id, label: L(`BUXA.Set.Page.${p.id}`), on: p === at, gap: p.gap === true, subs: p === at && p.sections.length > 1 ? p.sections.map((s) => ({ id: s.id, label: secName(p, s) })) : [] })),
    page: at?.id ?? null, title: at ? L(`BUXA.Set.Page.${at.id}`) : "", solo: at?.solo === true, reset: Boolean(at) && !at.solo, blocks, index
  };
}

/** The plain settings of a page (or of one section), with their kinds: what "Reset" puts back. */
export function resettable(defs, pageId, { isGM }) {
  const p = SETTINGS_PAGES.find((x) => x.id === pageId);
  const rows = (p?.sections ?? []).flatMap((s) => s.rows ?? []).filter((r) => hasDefault(defs[r.key], r.kind) && (isGM || defs[r.key].scope !== "world"));
  const editors = isGM ? [...new Set((p?.sections ?? []).map((s) => s.editor).filter(Boolean))].map((id) => ({ id, sections: p.sections.filter((s) => s.editor === id).map((s) => s.id) })) : [];
  return { rows, editors };
}

/** The value a control writes. kind: toggle | invert | choice | number. Returns { ok, value } or { ok: false }. */
export function settingValue(def, kind, raw) {
  if (kind === "toggle") return { ok: true, value: raw === true };
  if (kind === "invert") return { ok: true, value: raw !== true };
  if (kind === "choice") return Object.hasOwn(def.choices ?? {}, raw) ? { ok: true, value: raw } : { ok: false };
  // A media file for Sequencer (R30): relative, no scheme, no ".."; empty means none.
  if (kind === "path") return raw === "" || pathOk(def, raw) ? { ok: true, value: String(raw).trim() } : { ok: false };
  if (kind === "tokenGroups") return tokenGroupsValue(raw);
  if (kind === "vision") return isPlainObject(raw) ? { ok: true, value: visionEdit(raw.current, raw.kind, raw.field, raw.value) } : { ok: false };
  if (kind === "number" || kind === "range") {
    if (String(raw ?? "").trim() === "") return { ok: false }; // blank is not 0
    const n = Number(raw);
    const min = def.range?.min ?? -Infinity;
    const max = def.range?.max ?? Infinity;
    if (!(Number.isFinite(n) && n >= min && n <= max)) return { ok: false };
    const step = def.range?.step;
    if (Number.isInteger(step) && step > 0) {
      const k = (n - (Number.isFinite(min) ? min : 0)) / step;
      if (Math.abs(k - Math.round(k)) > 1e-9) return { ok: false };
    }
    return { ok: true, value: n };
  }
  return { ok: false };
}
