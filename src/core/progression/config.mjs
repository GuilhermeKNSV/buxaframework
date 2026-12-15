/**
 * Player Sheet / progression world config (spec progression R44-R75, sheets R39-R41). Pure.
 * Stored as one versioned world setting; `normalizeProgressionConfig` fills defaults and
 * reports problems by path, never silently fixing a value it does not understand.
 */
import { validateHolders } from "./holders.mjs";
import { isPlainObject, deepClone } from "../deep.mjs";
import { RARITIES } from "../rarity.mjs";

export const PROGRESSION_CONFIG_VERSION = 1;
export const ABILITIES = Object.freeze(["str", "dex", "con", "int", "wis", "cha"]);
export const RESOURCE_LINKS = Object.freeze(["hp", "primary", "secondary", "tertiary", "buxa"]);
export const RESTORE_MODES = Object.freeze(["none", "flat", "percent", "full"]);
export const NUMBER_DISPLAY = Object.freeze(["truncate", "ceil", "floor", "full"]);
import { FIELD_TYPES, SWITCH_RIGHTS, TAB_VISIBILITY } from "../dna/dna.mjs";
import { validateCalculated, validateFormulaFields } from "./calculated.mjs";

export const LIMITS = Object.freeze({ fields: 24, attributes: 24, proficiencies: 60, profGroups: 12, resources: 12, tiers: 100, label: 40, tag: 10 });

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX"];
const ABILITY_LABELS = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };

export const newAttribute = (id, label, ability = "str") => ({
  id, label, ability, tag: ability.toUpperCase(), icon: { enabled: false, path: "" }, accent: "", decoration: "◆",
  modifier: { enabled: true, every: 5 },
  maxValue: 0,
  rebirth: { enabled: false, maxPoints: 20, dieEvery: 1, baseCap: 2, capPer: 1, lockModifier: false }
});

export const newResource = (id, label, link = "buxa", color = "#8c65c6", holders = { mode: "none", actors: [] }) => ({
  id, label, color, link, startMax: 0, refillOnMax: true, icon: { enabled: false, path: "" }, holders,
  levelUp: { maxGain: 0, maxEvery: 1, restore: "none", restoreAmount: 0, restoreEvery: 1 }
});

export const newProficiency = (id, label, attributeId = "") => ({
  id, label, enabled: true, attributeId, icon: { enabled: false, path: "" }, accent: "", modEvery: 2,
  features: { dice: true, rollModes: true, number: true, modifier: true }
});

const pointsDefaults = (enabled, label) => ({ enabled, label, starting: 0, grant: 1, every: 1, playersCanRefund: false, directEntry: true, allowNegative: false });

/** Tier n (1-based) uses rarity uncommon, rare, … up the ladder; the last one repeats (R53, R61). */
export const defaultTiers = () => Array.from({ length: 20 }, (_, i) => ({
  rarity: RARITIES[Math.min(2 + i, RARITIES.length - 1)], tag: ROMAN[i]
}));

export function defaultProgressionConfig() {
  return {
    schemaVersion: PROGRESSION_CONFIG_VERSION,
    general: { tabLabel: "Basic", numberDisplay: "truncate", actorTypes: [], svgIcons: true, dnaTab: "everyone" },
    fields: [{ id: "name", label: "Name", width: 12, locked: true }],
    level: { enabled: true, label: "Level", startingLevel: 1, permission: "gm",
      // ADR 0018: a progression of the world's own (Power Level, Rank…) shown instead of the Level; set by the GM or a formula.
      custom: { enabled: false, label: "Power Level", source: "gm", formula: "" } },
    attributePoints: { ...pointsDefaults(true, "Points"), starting: 10, grant: 2 },
    attributes: ABILITIES.map((a) => newAttribute(a, ABILITY_LABELS[a], a)),
    collapse: true,
    proficiencies: { enabled: false, label: "Proficiencies", mode: "attribute", points: pointsDefaults(true, "Proficiency points"), entries: [], groups: [], groupsAs: "fold" },
    resources: [newResource("hp", "Health", "hp", "#b84d5b", { mode: "all", actors: [] }), newResource("mp", "Mana", "primary", "#4f7fdb", { mode: "all", actors: [] })],
    otherStats: { damageReduction: { enabled: false, resourceId: "hp" }, initiative: { enabled: false, attributeId: "" } },
    rebirthTiers: defaultTiers(),
    calculated: [],
    fx: { levelUp: true, rebirth: true, pulses: true }
  };
}

const isInt = (v) => Number.isInteger(v);
const isStr = (v) => typeof v === "string";
const inRange = (v, lo, hi) => isInt(v) && v >= lo && v <= hi;

/** Merge `stored` over defaults one level deep per section; lists are taken whole. */
function mergeDefaults(stored) {
  const d = defaultProgressionConfig();
  const out = deepClone(d);
  for (const key of Object.keys(d)) {
    if (!(key in stored)) continue;
    const v = stored[key];
    if (isPlainObject(d[key]) && isPlainObject(v)) out[key] = { ...d[key], ...deepClone(v) };
    else out[key] = deepClone(v);
  }
  out.schemaVersion = PROGRESSION_CONFIG_VERSION;
  return out;
}

function checkPoints(p, path, err) {
  if (!isPlainObject(p)) return err(path, "object");
  for (const k of ["starting", "grant"]) if (!inRange(p[k], 0, 9999)) err(`${path}.${k}`, "0 to 9999");
  if (!inRange(p.every, 1, 999)) err(`${path}.every`, "1 to 999");
}

function checkIds(list, path, err) {
  const seen = new Set();
  list.forEach((e, i) => {
    if (!isPlainObject(e) || !isStr(e.id) || !e.id) return err(`${path}[${i}].id`, "missing id");
    if (seen.has(e.id)) err(`${path}[${i}].id`, "duplicate id");
    seen.add(e.id);
    if (!isStr(e.label) || !e.label.trim() || e.label.length > LIMITS.label) err(`${path}[${i}].label`, `1 to ${LIMITS.label} characters`);
  });
  return seen;
}

/** @returns {{ value: object, errors: string[] }} errors as "path: message". */
export function normalizeProgressionConfig(stored) {
  const errors = [];
  const err = (path, msg) => errors.push(`${path}: ${msg}`);
  const cfg = mergeDefaults(isPlainObject(stored) ? stored : {});
  if (isPlainObject(cfg.level.custom)) cfg.level.custom = { ...defaultProgressionConfig().level.custom, ...cfg.level.custom };

  if (!NUMBER_DISPLAY.includes(cfg.general.numberDisplay)) err("general.numberDisplay", NUMBER_DISPLAY.join(", "));
  if (cfg.general.dnaTab !== undefined && !TAB_VISIBILITY.includes(cfg.general.dnaTab)) err("general.dnaTab", "everyone or GM only");
  if (!Array.isArray(cfg.fields) || cfg.fields.length > LIMITS.fields) err("fields", `list of at most ${LIMITS.fields}`);
  else {
    checkIds(cfg.fields, "fields", err);
    cfg.fields.forEach((f, i) => {
      if (!inRange(f.width, 2, 12)) err(`fields[${i}].width`, "2 to 12");
      // ADR 0017: a field is Text (missing = text) or DNA; a DNA field says who may change it from the sheet.
      if (f.type !== undefined && !FIELD_TYPES.includes(f.type)) err(`fields[${i}].type`, "text or DNA");
      if (f.type === "dna" && f.id === "name") err(`fields[${i}].type`, "the name is always text");
      if (f.switch !== undefined && !SWITCH_RIGHTS.includes(f.switch)) err(`fields[${i}].switch`, "player, GM, or items & skills");
    });
    if (!cfg.fields.some((f) => f.id === "name")) err("fields", "the name field cannot be removed");
  }
  if (!inRange(cfg.level.startingLevel, 0, 9999)) err("level.startingLevel", "0 to 9999");
  if (!["gm", "owner"].includes(cfg.level.permission)) err("level.permission", "gm or owner");
  checkPoints(cfg.attributePoints, "attributePoints", err);
  checkPoints(cfg.proficiencies.points, "proficiencies.points", err);

  let attrIds = new Set();
  if (!Array.isArray(cfg.attributes) || cfg.attributes.length > LIMITS.attributes) err("attributes", `list of at most ${LIMITS.attributes}`);
  else {
    attrIds = checkIds(cfg.attributes, "attributes", err);
    cfg.attributes.forEach((a, i) => {
      const p = `attributes[${i}]`;
      // ADR 0018: "none" = a Buxa-only attribute (nothing written to dnd5e).
      if (!ABILITIES.includes(a.ability) && a.ability !== "none") err(`${p}.ability`, "a D&D ability or Buxa only");
      if (!isStr(a.tag) || a.tag.length > LIMITS.tag) err(`${p}.tag`, `up to ${LIMITS.tag} characters`);
      if (!inRange(a.modifier?.every, 1, 999)) err(`${p}.modifier.every`, "1 to 999");
      if (!inRange(a.maxValue, 0, 999999)) err(`${p}.maxValue`, "0 (no cap) to 999999");
      const r = a.rebirth;
      if (!isPlainObject(r)) err(`${p}.rebirth`, "object");
      else {
        if (!inRange(r.maxPoints, 1, 99999)) err(`${p}.rebirth.maxPoints`, "1 to 99999");
        if (!inRange(r.dieEvery, 1, 999)) err(`${p}.rebirth.dieEvery`, "1 to 999");
        if (!inRange(r.baseCap, 0, 9999)) err(`${p}.rebirth.baseCap`, "0 to 9999");
        if (!inRange(r.capPer, 0, 9999)) err(`${p}.rebirth.capPer`, "0 to 9999");
      }
    });
  }

  const prof = cfg.proficiencies;
  if (!["attribute", "modifier"].includes(prof.mode)) err("proficiencies.mode", "attribute or modifier");
  // Board 118 A: groups (Combat, Knowledge…) shown as folding lists or tabs; a proficiency names its group.
  if (!["fold", "tabs"].includes(prof.groupsAs)) err("proficiencies.groupsAs", "folding lists or tabs");
  const groupIds = new Set();
  if (!Array.isArray(prof.groups) || prof.groups.length > LIMITS.profGroups) err("proficiencies.groups", `list of at most ${LIMITS.profGroups}`);
  else {
    for (const id of checkIds(prof.groups, "proficiencies.groups", err)) groupIds.add(id);
  }
  if (!Array.isArray(prof.entries) || prof.entries.length > LIMITS.proficiencies) err("proficiencies.entries", `list of at most ${LIMITS.proficiencies}`);
  else {
    checkIds(prof.entries, "proficiencies.entries", err);
    prof.entries.forEach((e, i) => {
      if (e.attributeId && !attrIds.has(e.attributeId)) err(`proficiencies.entries[${i}].attributeId`, "unknown attribute");
      if (!inRange(e.modEvery, 1, 999)) err(`proficiencies.entries[${i}].modEvery`, "1 to 999");
      if (e.group !== undefined && e.group !== "" && !groupIds.has(e.group)) err(`proficiencies.entries[${i}].group`, "unknown group");
      if (e.accent !== undefined && e.accent !== "" && !/^#[0-9a-fA-F]{6}$/.test(e.accent)) err(`proficiencies.entries[${i}].accent`, "a colour like #d9b25a");
    });
  }

  if (!Array.isArray(cfg.resources) || cfg.resources.length > LIMITS.resources) err("resources", `list of at most ${LIMITS.resources}`);
  else {
    const resIds = checkIds(cfg.resources, "resources", err);
    for (const fixed of ["hp", "mp"]) if (!resIds.has(fixed)) err("resources", `${fixed} is built in and cannot be removed`);
    const links = new Set();
    cfg.resources.forEach((r, i) => {
      const p = `resources[${i}]`;
      if (!RESOURCE_LINKS.includes(r.link)) err(`${p}.link`, RESOURCE_LINKS.join(", "));
      else if (r.link !== "buxa") {
        if (links.has(r.link)) err(`${p}.link`, "already used by another resource");
        links.add(r.link);
      }
      if (r.id === "hp" && r.link !== "hp") err(`${p}.link`, "Health is always linked to dnd5e HP");
      if (r.id === "mp" && r.link !== "primary") err(`${p}.link`, "Mana is always linked to dnd5e Primary");
      if (!inRange(r.startMax, 0, 999999)) err(`${p}.startMax`, "0 to 999999");
      validateHolders(r, p, err);
      const l = r.levelUp ?? {};
      if (!inRange(l.maxGain, 0, 99999)) err(`${p}.levelUp.maxGain`, "0 to 99999");
      if (!inRange(l.maxEvery, 1, 999)) err(`${p}.levelUp.maxEvery`, "1 to 999");
      if (!RESTORE_MODES.includes(l.restore)) err(`${p}.levelUp.restore`, RESTORE_MODES.join(", "));
      if (!inRange(l.restoreAmount, 0, 999999)) err(`${p}.levelUp.restoreAmount`, "0 to 999999");
      if (!inRange(l.restoreEvery, 1, 999)) err(`${p}.levelUp.restoreEvery`, "1 to 999");
    });
    if (!resIds.has(cfg.otherStats.damageReduction.resourceId)) err("otherStats.damageReduction.resourceId", "unknown resource");
  }
  const initAttr = cfg.otherStats.initiative.attributeId;
  if (initAttr && !attrIds.has(initAttr)) err("otherStats.initiative.attributeId", "unknown attribute");

  if (!Array.isArray(cfg.rebirthTiers) || cfg.rebirthTiers.length < 1 || cfg.rebirthTiers.length > LIMITS.tiers) {
    err("rebirthTiers", `1 to ${LIMITS.tiers} tiers`);
  } else {
    cfg.rebirthTiers.forEach((t, i) => {
      if (!RARITIES.includes(t?.rarity)) err(`rebirthTiers[${i}].rarity`, "one of the 12 rarities");
      if (!isStr(t?.tag) || t.tag.length > LIMITS.tag) err(`rebirthTiers[${i}].tag`, `up to ${LIMITS.tag} characters`);
    });
  }
  validateCalculated(cfg, err);
  validateFormulaFields(cfg, err);
  return { value: cfg, errors };
}

/** Style of rebirth tier n (1-based); 0 = no tier; beyond the list the last style repeats. */
export function tierStyle(cfg, n) {
  if (!(n > 0)) return null;
  const list = cfg.rebirthTiers;
  return { n, ...list[Math.min(n, list.length) - 1] };
}

export const findAttribute = (cfg, id) => cfg.attributes.find((a) => a.id === id) ?? null;
export const findProficiency = (cfg, id) => cfg.proficiencies.entries.find((p) => p.id === id) ?? null;
