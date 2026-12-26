/**
 * One Buxa settings window (M11a; reworked 2026-12-12 into tabs and pages, settings-pages.mjs; vision pillar 2). Pure.
 * Every Buxa setting lives on one page; each row says World (GM, everyone) or Just me (this browser).
 * Row kinds: toggle (Boolean), invert (Boolean shown the other way round), choice (String with choices),
 * number (Number with min/max), range (the same as a slider). An editor page shows one of Buxa's editors (GM only).
 */
import { safeFxPath, safeSoundPath } from "../../core/media/fx-path.mjs";
import { VISION_KINDS, visionEdit, normalizeVision } from "../../core/scene/vision.mjs";
import { isPlainObject } from "../../core/deep.mjs";
import { tokenGroupsRow, tokenGroupsValue } from "./token-groups-row.mjs";
import { SETTINGS_TABS, WINDOW_KEYS } from "./settings-pages.mjs";

export { SETTINGS_TABS, WINDOW_KEYS };

/** A path setting is a Sequencer video or image, or a sound when its definition says media: "sound". */
const pathOk = (def, v) => (def?.media === "sound" ? safeSoundPath(v) : safeFxPath(v));

/** Settings whose name already says it: their words only help the search (owner 2026-12-22: no filler text). */
const PLAIN = new Set(["lootShadows", "carouselDefeated", "turnMarkerStyle", "menuHideExport", "menuSceneExtras"]);

/** One setting row's view. */
function rowView(defs, value, r, L) {
  if (r.kind === "tokenGroups") return tokenGroupsRow(r.key, value(r.key), L);
  // Owner 2026-12-13: a button that runs a job (ui/apps/settings-runs), GM only.
  if (r.kind === "action") return { kind: "action", key: r.key, world: true, scopeText: L("BUXA.Set.World"), name: L(`BUXA.Set.Action.${r.key}.Name`), hint: L(`BUXA.Set.Action.${r.key}.Hint`), button: L(`BUXA.Set.Action.${r.key}.Button`) };
  const def = defs[r.key];
  const base = def.name.replace(/.Name$/, "");
  const row = {
    kind: r.kind, key: r.key, world: def.scope === "world", scopeText: L(def.scope === "world" ? "BUXA.Set.World" : "BUXA.Set.JustMe"),
    name: L(r.label ? `${r.label}.Name` : def.name), hint: PLAIN.has(r.key) ? "" : L(r.label ? `${r.label}.Hint` : `${base}.Hint`), reload: def.requiresReload === true
  };
  const v = value(r.key);
  if (r.kind === "toggle") row.on = v === true;
  if (r.kind === "invert") row.on = v !== true;
  if (r.kind === "choice") row.options = Object.entries(def.choices ?? {}).map(([id, label]) => ({ id, label: L(label), on: v === id }));
  if (r.kind === "path") Object.assign(row, { value: v ?? "", bad: Boolean(v) && !pathOk(def, v), sound: def.media === "sound" });
  if (r.kind === "range") Object.assign(row, { value: v, min: def.range?.min ?? 0, max: def.range?.max ?? 100, step: def.range?.step ?? 1 });
  // Owner 2026-11-30: one small table, a row per kind (blank = Foundry's own).
  if (r.kind === "vision") { const vk = normalizeVision(v).value.kinds; row.kinds = VISION_KINDS.map((k) => ({ id: k, label: L(`BUXA.Vision.Kind.${k}`), range: vk[k]?.range ?? "", angle: vk[k]?.angle ?? "" })); }
  if (r.kind === "number") Object.assign(row, { value: v, min: def.range?.min ?? 0, max: def.range?.max ?? 999, step: def.range?.step ?? 1 });
  return row;
}

/** Name and hint of a row, for search, without building its controls. */
function rowWords(defs, r, L) {
  if (r.kind === "tokenGroups") return { name: L("BUXA.Settings.TokenGroups.Name"), hint: L("BUXA.Settings.TokenGroups.Hint") };
  if (r.kind === "action") return { name: L(`BUXA.Set.Action.${r.key}.Name`), hint: L(`BUXA.Set.Action.${r.key}.Hint`) };
  const def = defs[r.key];
  const base = def.name.replace(/.Name$/, "");
  return { name: L(r.label ? `${r.label}.Name` : def.name), hint: L(r.label ? `${r.label}.Hint` : `${base}.Hint`) };
}

/**
 * The window's view. defs: SETTING_DEFINITIONS · value(key) · o: { isGM, localize, tab, page } (page may also name a
 * tab: its first page; "group" is the old name of page).
 * Players see only pages with rows they may change (their own settings); editors are the GM's.
 * → { tabs, pages, tab, page, group (= page), title, desc, editor: { id, section, tabGroup } | null, rows, empty, index }
 * index: everything search can find: [{ tab, page, key?, name, hint, crumb }].
 */
export function buildSettingsView(defs, value, { isGM, localize: L, tab = null, page = null, group = null }) {
  const rowOk = (r) => isGM || (r.kind !== "action" && defs[r.key]?.scope !== "world");
  const pageOk = (p) => (p.editor ? isGM : p.rows.some(rowOk));
  const tabs = SETTINGS_TABS.map((t) => ({ id: t.id, pages: t.pages.filter(pageOk) })).filter((t) => t.pages.length);
  const want = page ?? group;
  let at = tabs.find((t) => t.pages.some((p) => p.id === want)) ?? tabs.find((t) => t.id === want) ?? tabs.find((t) => t.id === tab) ?? tabs[0] ?? null;
  const active = at?.pages.find((p) => p.id === want) ?? at?.pages[0] ?? null;
  const rows = active?.rows ? active.rows.filter(rowOk).map((r) => rowView(defs, value, r, L)) : [];
  const index = [];
  for (const t of tabs) {
    const tl = L(`BUXA.Set.Tab.${t.id}`);
    for (const p of t.pages) {
      const pl = L(p.label);
      index.push({ tab: t.id, page: p.id, name: pl, hint: L(p.desc), crumb: tl });
      for (const r of (p.rows ?? []).filter(rowOk)) index.push({ tab: t.id, page: p.id, key: r.key, ...rowWords(defs, r, L), crumb: `${tl} › ${pl}` });
    }
  }
  return {
    tabs: tabs.map((t) => ({ id: t.id, label: L(`BUXA.Set.Tab.${t.id}`), on: t === at })),
    pages: (at?.pages ?? []).map((p) => ({ id: p.id, label: L(p.label), on: p === active })),
    tab: at?.id ?? null, page: active?.id ?? null, group: active?.id ?? null,
    title: active ? L(active.label) : "", note: active?.note ? L(active.note) : "", crumb: at ? L(`BUXA.Set.Tab.${at.id}`) : "",
    editor: active?.editor ? { id: active.editor, section: active.section ?? null, tabGroup: active.tabGroup ?? null } : null,
    rows, empty: Boolean(active && !active.editor && !rows.length), index
  };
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
