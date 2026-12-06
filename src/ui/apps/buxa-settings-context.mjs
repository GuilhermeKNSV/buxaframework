/**
 * One Buxa settings window (M11a; design m5/SettingsWindow, approved 2026-11-12; vision pillar 2). Pure.
 * Every Buxa setting lives in one group; each row says World (GM, everyone) or Just me (this browser).
 * Row kinds: toggle (Boolean), invert (Boolean shown the other way round), choice (String with choices),
 * number (Number with min/max), range (the same as a slider), editor (opens one of Buxa's big editors; GM only).
 */
import { safeFxPath, safeSoundPath } from "../../core/media/fx-path.mjs";
import { VISION_KINDS, visionEdit, normalizeVision } from "../../core/scene/vision.mjs";
import { isPlainObject } from "../../core/deep.mjs";
import { combatRulesRow, combatRulesValue } from "./combat-defaults-row.mjs";

/** A path setting is a Sequencer video or image, or a sound when its definition says media: "sound". */
const pathOk = (def, v) => (def?.media === "sound" ? safeSoundPath(v) : safeFxPath(v));

export const SETTINGS_GROUPS = Object.freeze([
  { id: "sheet", rows: [{ kind: "editor", editor: "playerSheet" }] },
  { id: "items", rows: [{ kind: "editor", editor: "itemDisplay" }, { kind: "editor", editor: "giveIcons" }, { kind: "editor", editor: "categories" }, { kind: "editor", editor: "economy" }, { kind: "number", key: "skillSlots" }, { kind: "number", key: "passiveSlots" }, { kind: "toggle", key: "gmTags" }, { kind: "toggle", key: "dragGhost" }, { kind: "choice", key: "treeLearnChat" }, { kind: "path", key: "treeLearnSound" }] },
  { id: "equipment", rows: [{ kind: "editor", editor: "equipmentLayout" }] },
  { id: "effects", rows: [
    { kind: "invert", key: "skipEffectConfirm", label: "BUXA.Set.EffectsWaitForGm" },
    { kind: "toggle", key: "playersRemoveHarmful" },
    { kind: "toggle", key: "stackBadges" },
    { kind: "choice", key: "effectsShow" },
    { kind: "editor", editor: "effects" }
  ] },
  { id: "directories", rows: [{ kind: "toggle", key: "buxaDirectories" }] },
  { id: "mapfx", rows: [{ kind: "toggle", key: "lootBeams" }, { kind: "toggle", key: "lootNameTags" }, { kind: "toggle", key: "lootShadows" }, { kind: "toggle", key: "lootFxOn" }, { kind: "path", key: "lootFxPlaced" }, { kind: "path", key: "lootFxLooted" }, { kind: "path", key: "lootFxOpened" }] },
  { id: "combat", rows: [{ kind: "cmbRules", key: "combatDefaults" }, { kind: "toggle", key: "hpDropIsDamage" }, { kind: "choice", key: "pauseBanner" }, { kind: "vision", key: "visionDefaults" }, { kind: "toggle", key: "combatPane" }, { kind: "toggle", key: "movementRuler" }, { kind: "toggle", key: "turnMarker" }, { kind: "choice", key: "turnMarkerStyle" }, { kind: "toggle", key: "bossLook" }, { kind: "toggle", key: "bossShowcase" }, { kind: "toggle", key: "rollCards" }, { kind: "toggle", key: "tokenNumbers" }, { kind: "toggle", key: "tokenNumbersEnemies" }, { kind: "toggle", key: "deathMarks" }, { kind: "toggle", key: "tokenHudLean" }, { kind: "toggle", key: "autoKill" }, { kind: "toggle", key: "npcInventoryDrops" }, { kind: "toggle", key: "carouselOn" }, { kind: "choice", key: "carouselBars" }, { kind: "choice", key: "carouselEnemies" }, { kind: "toggle", key: "carouselEffects" }, { kind: "toggle", key: "carouselBeforeStart" }, { kind: "choice", key: "carouselDefeated" }] },
  { id: "players", rows: [{ kind: "toggle", key: "playersItemsTab" }, { kind: "toggle", key: "playersNpcSheets" }, { kind: "toggle", key: "playersRemove" }, { kind: "toggle", key: "pdCarouselShow" }, { kind: "range", key: "pdCarouselSize" }, { kind: "choice", key: "pdCarouselPosition" }, { kind: "choice", key: "pdCarouselPlate" }, { kind: "range", key: "pdHotbarSize" }, { kind: "number", key: "pdNoticeSeconds" }, { kind: "choice", key: "pdMotion" }] },
  { id: "advanced", rows: [{ kind: "toggle", key: "debug" }] }
]);

/** Keys the window owns: they leave Foundry's flat settings list. */
export const WINDOW_KEYS = Object.freeze(SETTINGS_GROUPS.flatMap((g) => g.rows.filter((r) => r.key).map((r) => r.key)));

/**
 * The view for one open group. defs: SETTING_DEFINITIONS · value(key) · o: { isGM, localize, format, group }
 * Players see only rows they may change (their own settings); a group with nothing for them is not listed.
 */
export function buildSettingsView(defs, value, { isGM, localize: L, group }) {
  const visible = (r) => (r.kind === "editor" ? isGM : (isGM || defs[r.key]?.scope !== "world"));
  const groups = SETTINGS_GROUPS.filter((g) => g.rows.some(visible));
  const active = groups.find((g) => g.id === group) ?? groups[0] ?? null;
  const rows = (active?.rows ?? []).filter(visible).map((r) => {
    if (r.kind === "editor") return { kind: "editor", editor: r.editor, name: L(`BUXA.Set.Editor.${r.editor}.Name`), hint: L(`BUXA.Set.Editor.${r.editor}.Hint`), button: L(`BUXA.Set.Editor.${r.editor}.Button`), world: true };
    if (r.kind === "cmbRules") return combatRulesRow(r.key, value(r.key), L);
    const def = defs[r.key];
    const base = def.name.replace(/\.Name$/, "");
    const row = {
      kind: r.kind, key: r.key, world: def.scope === "world", scopeText: L(def.scope === "world" ? "BUXA.Set.World" : "BUXA.Set.JustMe"),
      name: L(r.label ? `${r.label}.Name` : def.name), hint: L(r.label ? `${r.label}.Hint` : `${base}.Hint`), reload: def.requiresReload === true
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
  });
  return {
    nav: groups.map((g) => ({ id: g.id, label: L(`BUXA.Set.Group.${g.id}`), on: g === active })),
    group: active?.id ?? null, title: active ? L(`BUXA.Set.Group.${active.id}`) : "", desc: active ? L(`BUXA.Set.Desc.${active.id}`) : "",
    rows, empty: !rows.length
  };
}

/** The value a control writes. kind: toggle | invert | choice | number. Returns { ok, value } or { ok: false }. */
export function settingValue(def, kind, raw) {
  if (kind === "toggle") return { ok: true, value: raw === true };
  if (kind === "invert") return { ok: true, value: raw !== true };
  if (kind === "choice") return Object.hasOwn(def.choices ?? {}, raw) ? { ok: true, value: raw } : { ok: false };
  // A media file for Sequencer (R30): relative, no scheme, no ".."; empty means none.
  if (kind === "path") return raw === "" || pathOk(def, raw) ? { ok: true, value: String(raw).trim() } : { ok: false };
  if (kind === "cmbRules") return combatRulesValue(raw);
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
