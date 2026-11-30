/**
 * World "Item display defaults" (ADR 0015; items R60-R61, R87-R88, R95; design m2d/WorldDefaults). Pure.
 * Every display value resolves: per-line override → per-item override → world default → built-in default.
 * An override that is missing means "use the level above". Weight unit is world-only; GM tags are a client choice.
 */
import { isPlainObject, deepClone } from "../deep.mjs";
import { RARITIES } from "../rarity.mjs";
import { DAMAGE_COLORS } from "./damage-types.mjs";
import { POWER_FORMS, DICE_PAINTS, DICE_SIZES, DICE_GLOWS } from "./writing.mjs";

export const ITEM_DISPLAY_VERSION = 1;

/** Built-in values: exactly today's look, so existing items keep it (ADR 0015 consequences). */
export const BUILTIN_ITEM = Object.freeze({
  rarityInSubtitle: true,
  flavor: true,
  weight: true,
  actorLevelOnRequirement: true,
  tint: "normal",
  mainDice: "first",
  rollNote: "full",
  ranges: true,
  framedArt: false,
  // Items R84: remove the flat dark square behind monochrome icons on Buxa surfaces.
  plainIcon: false,
  // Board 75 (1A): Gives lines with the icon of what they give, or text only.
  // Board 80 (owner: "no more icons"): rows are text; the icon stays an opt-in per world or item.
  giveIcons: false
});
export const BUILTIN_LINE = Object.freeze({ lockedValue: "show", hiddenStyle: "placeholder", placeholder: "", condition: "auto" });
export const BUILTIN_NEW_ITEM = Object.freeze({ rarity: "common", descriptionMode: "standard", stackSize: 99 });

export const ITEM_CHOICES = Object.freeze({
  tint: ["subtle", "normal", "strong"],
  mainDice: ["first", "none"],
  rollNote: ["full", "tag", "hide"]
});
export const LINE_CHOICES = Object.freeze({ lockedValue: ["show", "mask"], hiddenStyle: ["placeholder", "invisible"] });
export const DESCRIPTION_MODES = Object.freeze(["off", "standard", "modular"]);
export const WEIGHT_UNITS = Object.freeze(["lb", "kg"]);

/** Rarity look (decision D9, items R81): world switches for the fixed rarities. Percent values 0-200. */
export const BUILTIN_LOOK = Object.freeze({ animated: true, nameColor: true, background: "glint", bgOpacity: 100, bgBrightness: 100, beamOpacity: {}, damageColors: {}, powerForm: "line", dicePaint: "dice", diceSize: "normal", diceGlow: "off" });
export const LOOK_BACKGROUNDS = Object.freeze(["glint", "full"]);

export const defaultItemDisplay = () => ({
  schemaVersion: ITEM_DISPLAY_VERSION,
  item: { ...BUILTIN_ITEM },
  line: { ...BUILTIN_LINE },
  newItem: { ...BUILTIN_NEW_ITEM },
  look: { ...BUILTIN_LOOK, beamOpacity: {}, damageColors: {} },
  weightUnit: "lb",
  // Board 75: stat nodes in skill trees show the stat's icon, or what they give as short text.
  treeIcons: true
});

/** Fills missing parts with built-ins and reports bad values ("path: message"). */
export function normalizeItemDisplay(stored) {
  const d = defaultItemDisplay();
  const s = isPlainObject(stored) ? deepClone(stored) : {};
  const v = {
    schemaVersion: ITEM_DISPLAY_VERSION,
    item: { ...d.item, ...(isPlainObject(s.item) ? s.item : {}) },
    line: { ...d.line, ...(isPlainObject(s.line) ? s.line : {}) },
    newItem: { ...d.newItem, ...(isPlainObject(s.newItem) ? s.newItem : {}) },
    look: { ...d.look, ...(isPlainObject(s.look) ? s.look : {}), beamOpacity: isPlainObject(s.look?.beamOpacity) ? { ...s.look.beamOpacity } : {}, damageColors: isPlainObject(s.look?.damageColors) ? { ...s.look.damageColors } : {} },
    weightUnit: s.weightUnit ?? d.weightUnit,
    treeIcons: s.treeIcons ?? d.treeIcons
  };
  const errors = [];
  for (const key of Object.keys(v.item)) {
    if (!(key in BUILTIN_ITEM)) { errors.push(`item.${key}: unknown option`); continue; }
    if (ITEM_CHOICES[key]) { if (!ITEM_CHOICES[key].includes(v.item[key])) errors.push(`item.${key}: ${ITEM_CHOICES[key].join(", ")}`); }
    else if (typeof v.item[key] !== "boolean") errors.push(`item.${key}: on or off`);
  }
  for (const key of Object.keys(v.line)) {
    if (!(key in BUILTIN_LINE)) { errors.push(`line.${key}: unknown option`); continue; }
    if (LINE_CHOICES[key] && !LINE_CHOICES[key].includes(v.line[key])) errors.push(`line.${key}: ${LINE_CHOICES[key].join(", ")}`);
  }
  if (typeof v.line.placeholder !== "string" || v.line.placeholder.length > 80) errors.push("line.placeholder: text up to 80 characters");
  if (typeof v.line.condition !== "string" || v.line.condition.length > 120) errors.push("line.condition: auto, hide or a text up to 120 characters");
  if (!RARITIES.includes(v.newItem.rarity)) errors.push("newItem.rarity: a rarity");
  if (!DESCRIPTION_MODES.includes(v.newItem.descriptionMode)) errors.push("newItem.descriptionMode: off, standard or modular");
  if (!(Number.isInteger(v.newItem.stackSize) && v.newItem.stackSize >= 1 && v.newItem.stackSize <= 999999)) errors.push("newItem.stackSize: 1 to 999999");
  if (!WEIGHT_UNITS.includes(v.weightUnit)) errors.push("weightUnit: lb or kg");
  if (typeof v.treeIcons !== "boolean") errors.push("treeIcons: on or off");
  const pct = (n) => Number.isInteger(n) && n >= 0 && n <= 200;
  if (typeof v.look.animated !== "boolean") errors.push("look.animated: on or off");
  if (typeof v.look.nameColor !== "boolean") errors.push("look.nameColor: on or off");
  if (!LOOK_BACKGROUNDS.includes(v.look.background)) errors.push("look.background: glint or full");
  if (!POWER_FORMS.includes(v.look.powerForm)) errors.push("look.powerForm: line, marker, box, banner or glow");
  if (!DICE_PAINTS.includes(v.look.dicePaint)) errors.push("look.dicePaint: label, dice or line");
  if (!DICE_SIZES.includes(v.look.diceSize)) errors.push("look.diceSize: small, normal or big");
  if (!DICE_GLOWS.includes(v.look.diceGlow)) errors.push("look.diceGlow: off or on");
  if (!pct(v.look.bgOpacity)) errors.push("look.bgOpacity: 0 to 200 %");
  if (!pct(v.look.bgBrightness)) errors.push("look.bgBrightness: 0 to 200 %");
  // Owner 2026-11-27: damage type colours on the dice line, per world (a missing one uses the built-in colour).
  for (const [k, c] of Object.entries(v.look.damageColors)) {
    if (!(k in DAMAGE_COLORS)) errors.push(`look.damageColors.${k}: unknown damage type`);
    else if (!(typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c))) errors.push(`look.damageColors.${k}: a colour`);
  }
  for (const [k, n] of Object.entries(v.look.beamOpacity)) {
    if (!RARITIES.includes(k)) errors.push(`look.beamOpacity.${k}: unknown rarity`);
    else if (!(Number.isInteger(n) && n >= 0 && n <= 100)) errors.push(`look.beamOpacity.${k}: 0 to 100 %`);
  }
  return { value: v, errors };
}

const known = (obj, keys) => Object.fromEntries(Object.entries(obj ?? {}).filter(([k, val]) => keys.includes(k) && val !== undefined && val !== null));

/**
 * Item-level display for one item: built-in ← world ← item override. `gmTags` is the viewer's client choice.
 * Older items may carry weightUnit / gmTags on the item: those are ignored (world-only / client now).
 */
export function resolveItemDisplay(itemDisplay, world = defaultItemDisplay(), { gmTags = true } = {}) {
  const keys = Object.keys(BUILTIN_ITEM);
  return { ...BUILTIN_ITEM, ...known(world.item, keys), ...known(itemDisplay, keys), weightUnit: world.weightUnit ?? "lb", gmTags };
}

/** Line-level display: built-in ← world ← line override. */
export function resolveLineDisplay(lineShow, world = defaultItemDisplay()) {
  const keys = Object.keys(BUILTIN_LINE);
  return { ...BUILTIN_LINE, ...known(world.line, keys), ...known(lineShow, keys) };
}

/** Which items set their own value for each item option (and lines for each line option): the settings screen's counts. */
export function overrideCounts(rulesList) {
  const counts = {};
  const bump = (k) => { counts[k] = (counts[k] ?? 0) + 1; };
  for (const rules of rulesList) {
    if (!rules) continue;
    for (const key of Object.keys(rules.display ?? {})) if (key in BUILTIN_ITEM) bump(`item.${key}`);
    for (const list of [rules.increases ?? [], rules.effects ?? []]) {
      for (const entry of list) for (const key of Object.keys(entry.show ?? {})) if (key in BUILTIN_LINE) bump(`line.${key}`);
    }
    for (const dice of rules.dice ?? []) if (dice.range && dice.range !== "default") bump("item.ranges");
  }
  return counts;
}

/** Older worlds: the two M2 world switches become the starting world defaults (frame images, dice ranges). */
export function seedFromLegacySwitches({ frameItemImages, showDiceRanges }) {
  const d = defaultItemDisplay();
  if (typeof frameItemImages === "boolean") d.item.framedArt = frameItemImages;
  if (typeof showDiceRanges === "boolean") d.item.ranges = showDiceRanges;
  return d;
}

/**
 * Page-level CSS for the rarity look (applied once to <body>, so every open sheet follows):
 * classes for switches and variables for background strength and brightness.
 */
export function lookStyle(look = BUILTIN_LOOK) {
  const l = { ...BUILTIN_LOOK, ...(look ?? {}) };
  const bright = l.bgBrightness - 100;
  return {
    classes: { "bxf-look-still": !l.animated, "bxf-look-plainname": !l.nameColor, "bxf-look-full": l.background === "full" },
    vars: {
      "--bxf-look-k": String(l.bgOpacity / 100),
      "--bxf-look-light": `${Math.max(0, bright) * 0.4}%`,
      "--bxf-look-dark": `${Math.max(0, -bright) * 0.4}%`
    }
  };
}

/** Beam strength for one rarity, 0-1 (world setting; 100% when not set). */
export const beamOpacityOf = (look, rarity) => ((look?.beamOpacity?.[rarity] ?? 100) / 100);
