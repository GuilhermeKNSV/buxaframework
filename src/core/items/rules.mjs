import { chargeErrors, amountOk } from "./charge-rules.mjs";
import { validateThumb } from "./thumb.mjs";
import { validateRollPlan } from "./roll-plan.mjs";
import { validateGroups, upgradeGroups } from "./groups.mjs";
import { parseFormula } from "../formula/formula.mjs";
import { isRarity } from "../rarity.mjs";
import { resolveItemDisplay, resolveLineDisplay } from "./display-defaults.mjs";
import { TYPE_LABEL_MAX, validateLineStyle, validateDescription, validateDecorations, validateLayout } from "./writing.mjs";
import { isPlainObject } from "../deep.mjs";
import { validateShape } from "../inventory/geometry.mjs";
import { ON_USE_AMOUNT } from "./uses.mjs";
import { validateStackArt, validateSceneLook } from "./looks.mjs";
import { validateEquipRules } from "../equipment/item-rules.mjs";
import { validateEffect } from "../effects/template.mjs";
import { validateAttached } from "../effects/attach.mjs";
import { validateStorage } from "../storage/storage.mjs";
import { validateSkillRules } from "../skills/skills.mjs";
import { validateDnaRules } from "../dna/dna.mjs";
import { validateDnaGrants } from "../dna/grants.mjs";
import { validateCategoryTags } from "../categories/categories.mjs";
import { validateForm } from "../forms/forms.mjs";
import { validateLimits } from "./limits.mjs";
import { validatePlus } from "../options/plus.mjs";
import { thingErrors } from "./things.mjs";
import { stackRowErrors } from "./stack-rows.mjs";
import { evolutionErrors } from "./evolutions.mjs";
import { validateRoleplay } from "./roleplay.mjs";

/**
 * Item rules record (flags.buxaframework.item), schema version 1. Pure.
 * validateItemRules() checks a candidate before it is written: it never truncates, clamps
 * or substitutes; every problem names its field (spec items R2, R3).
 */
export const ITEM_RULES_VERSION = 1;

const AMOUNT = "a number, dice like 1d4, or all";
export const LIMITS = Object.freeze({ dice: 20, increases: 40, effects: 20, diceCount: 100, maxUses: 999999, text: 100000, label: 40 });
export const DISCOVERY = Object.freeze(["revealed", "locked", "hidden", "gmOnly"]);
export const ROLL_MODES = Object.freeze(["normal", "advantage", "disadvantage"]);
export const MODIFIER_KINDS = Object.freeze(["none", "attribute", "proficiency"]);
/** ADR 0018: what a dice row makes. */
export const DICE_KINDS = Object.freeze(["dice", "range", "fixed"]);
/** Owner 2026-11-29: what a roll is for (a test such as a CON test is not damage). Missing = damage. */
export const DICE_PURPOSES = Object.freeze(["damage", "healing", "check", "other"]);
export const ACTIVATIONS = Object.freeze(["equipped", "passive"]);
export const INCREASE_MODES = Object.freeze(["flat", "percent"]);
/** Per-dice override of the world "show dice ranges" setting. Missing = "default". */
export const RANGE_DISPLAY = Object.freeze(["default", "show", "hide"]);

/**
 * Per-item display overrides (ADR 0015). Every field is optional; a missing field means the world default
 * (display-defaults.mjs). weightUnit and gmTags are still accepted on old items but no longer used there
 * (weight unit is world-only, GM tags a client choice).
 */
export const DISPLAY_DEFAULTS = Object.freeze({
  rarityInSubtitle: true,
  flavor: true,
  weight: true,
  weightUnit: "lb",
  actorLevelOnRequirement: true,
  tint: "normal",
  mainDice: "first",
  rollNote: "full",
  framedArt: false,
  plainIcon: false,
  // Board 75 (1A): stat lines show what they give as an icon, or as text in the stat's colour.
  giveIcons: true,
  gmTags: true
});
export const DISPLAY_CHOICES = Object.freeze({
  weightUnit: ["lb", "kg"],
  tint: ["subtle", "normal", "strong"],
  rollNote: ["full", "tag", "hide"]
});
/** Per-line display options for increases and effects. */
export const LINE_DEFAULTS = Object.freeze({ lockedValue: "show", hiddenStyle: "placeholder", placeholder: "", condition: "auto" });
export const LINE_CHOICES = Object.freeze({ lockedValue: ["show", "mask"], hiddenStyle: ["placeholder", "invisible"] });

/** Resolved item display: built-in ← world defaults ← this item's overrides (ADR 0015). */
export const displayOf = (rules, world, client) => resolveItemDisplay(rules.display, world, client);
/** Resolved line display: built-in ← world defaults ← this line's overrides. */
export const lineDisplayOf = (entry, world) => resolveLineDisplay(entry.show, world);

export function defaultItemRules() {
  return {
    schemaVersion: ITEM_RULES_VERSION,
    rarity: "common",
    typeLabel: "",
    flavor: "",
    requirement: null,
    dice: [],
    increases: [],
    effects: [],
    uses: null
  };
}

const isInt = (v) => Number.isInteger(v);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const isText = (v, max) => typeof v === "string" && v.length <= max;

/** @returns {string[]} problems as "field: message"; empty when valid. */
export function validateItemRules(rules) {
  const errors = [];
  const err = (field, message) => errors.push(`${field}: ${message}`);
  if (!isPlainObject(rules)) return ["item: must be an object"];
  if (rules.schemaVersion !== ITEM_RULES_VERSION) err("schemaVersion", `must be ${ITEM_RULES_VERSION}`);
  if (!isRarity(rules.rarity)) err("rarity", "unknown rarity");
  if (!isText(rules.typeLabel, TYPE_LABEL_MAX)) err("typeLabel", `text up to ${TYPE_LABEL_MAX} characters`);
  if (rules.typeLabelOn !== undefined && typeof rules.typeLabelOn !== "boolean") err("typeLabelOn", "on or off");
  if (rules.mobOnly !== undefined && typeof rules.mobOnly !== "boolean") err("mobOnly", "on or off");
  // Item kind (items R62): Item, Skill (stored as "magic"), Passive, Branch (owner 2026-11-14), Effect (a template).
  // DNA (ADR 0017): a character identity kept in its own collection, active per Equippable header field.
  if (rules.kind !== undefined && !["item", "magic", "passive", "branch", "form", "effect", "dna"].includes(rules.kind)) err("kind", "item, skill, passive, branch, form, effect or DNA");
  validateDnaRules(rules, err);
  validateDnaGrants(rules, err);
  validateCategoryTags(rules, err);
  validateForm(rules, err);
  validateLimits(rules, err);
  // Owner 2026-12-22: special rules (set, durability, mastery, cast time, DNA XP…).
  validatePlus(rules.plus, rules.kind, err);
  // Skills (board 57 A): what an item teaches, a branch's moves, slots an item gives.
  validateSkillRules(rules, err);
  validateDescription(rules.description, err);
  validateDecorations(rules.decorations, err);
  validateLayout(rules.layout, err);
  // Board 90 A: how the picture is framed in the small boxes.
  validateThumb(rules.thumb, err);
  // Board 92: several rolls — how a use rolls them, and each roll's cost.
  validateRollPlan(rules, err);
  // Visual extras (items R79-R80): stack artwork by quantity, the look on the map.
  validateStackArt(rules.stackArt, err);
  validateSceneLook(rules.scene, err);
  // Equipment (M5): where it can be worn, and what it grants while worn.
  validateEquipRules(rules, err);
  // Effect template (M5-5): only an item of kind Effect carries one.
  if (rules.effect !== undefined && rules.effect !== null) validateEffect(rules.effect, err);
  validateAttached(rules, err);
  // Bags (M6): compartments (storage R12–R14, R48).
  validateStorage(rules.storage, err);
  // Roleplay (board 73 A): a picture in place of the sheet.
  validateRoleplay(rules.roleplay, err);
  if (!isText(rules.flavor, LIMITS.text)) err("flavor", `text up to ${LIMITS.text} characters`);
  if (rules.requirement !== null) {
    if (!isPlainObject(rules.requirement) || !isInt(rules.requirement.level) || rules.requirement.level < 1) {
      err("requirement.level", "whole number of at least 1, or no requirement");
    }
  }

  listCheck(rules.dice, "dice", LIMITS.dice, err, (d, f) => diceEntryErrors(d, f, err));
  // Board 119 A: dice groups (dice, equation, triggers, costs, needs, chains). An old rules.combat is ignored.
  validateGroups(rules, err);

  listCheck(rules.increases, "increases", LIMITS.increases, err, (inc, f) => {
    if (!(isPlainObject(inc.target) && typeof inc.target.kind === "string" && typeof inc.target.key === "string" && inc.target.key)) {
      err(`${f}.target`, "pick a target");
    }
    if (!INCREASE_MODES.includes(inc.mode)) err(`${f}.mode`, "flat or percent");
    if (!isNum(inc.value)) err(`${f}.value`, "a number");
    else if (inc.mode === "percent" && inc.value < -100) err(`${f}.value`, "percent cannot be below -100");
    if (!ACTIVATIONS.includes(inc.activation)) err(`${f}.activation`, "equipped or passive");
    if (!DISCOVERY.includes(inc.discovery)) err(`${f}.discovery`, "revealed, locked, hidden or GM only");
  });

  listCheck(rules.effects, "effects", LIMITS.effects, err, (e, f) => {
    if (!isText(e.text, LIMITS.text) || !e.text.trim()) err(`${f}.text`, "describe the effect");
    if (!DISCOVERY.includes(e.discovery)) err(`${f}.discovery`, "revealed, locked, hidden or GM only");
  });

  // Board 65: other items, skills and effects the item gives while worn or carried (core/items/things).
  errors.push(...thingErrors(rules.things, ACTIVATIONS));
  // Board 68 C: what the item does with stacks (core/items/stack-rows).
  errors.push(...stackRowErrors(rules.stacks));
  // Quest lines (board 70; owner 2026-12-05: quests only, an old reward is kept but never used or checked).
  errors.push(...evolutionErrors(rules.evolutions));
  if (rules.display !== undefined) validateDisplay(rules.display, rules.dice, err);
  for (const [name, list] of [["increases", rules.increases], ["effects", rules.effects]]) {
    if (!Array.isArray(list)) continue;
    list.forEach((entry, i) => entry?.show !== undefined && validateLineDisplay(entry.show, `${name}[${i}].show`, err));
  }
  // Line look (items R66): dice, bonus and ★ lines.
  for (const [name, list] of [["dice", rules.dice], ["increases", rules.increases], ["effects", rules.effects]]) {
    if (Array.isArray(list)) list.forEach((entry, i) => validateLineStyle(entry?.style, `${name}.${i}.style`, err));
  }

  if (rules.uses !== null) {
    const u = rules.uses;
    if (!isPlainObject(u)) err("uses", "object or none");
    else {
      if (!(isInt(u.max) && u.max >= 1 && u.max <= LIMITS.maxUses)) err("uses.max", `1 to ${LIMITS.maxUses}`);
      if (!["disable", "destroy", "break", "transform"].includes(u.onExhaust)) err("uses.onExhaust", "disable, destroy, break or transform");
      if (u.onExhaust === "transform" && !(typeof u.transformTo === "string" && u.transformTo)) err("uses.transformTo", "pick the item it turns into");
      chargeErrors(u, err);
      const r = u.recharge ?? {};
      if (!isPlainObject(r)) err("uses.recharge", "object");
      else {
        if (r.button !== undefined && typeof r.button !== "boolean") err("uses.recharge.button", "on or off");
        if (r.turns !== undefined && r.turns !== null) {
          if (!isPlainObject(r.turns) || !(isInt(r.turns.every) && r.turns.every >= 1 && r.turns.every <= 100)) err("uses.recharge.turns.every", "1 to 100 turns");
          else if (!["own", "any"].includes(r.turns.rule)) err("uses.recharge.turns.rule", "the owner's own turns or every turn");
        }
        if (r.rest !== undefined && !["none", "short", "long", "day"].includes(r.rest)) err("uses.recharge.rest", "none, short rest, long rest or new day");
        // Amounts and costs (items R72-R73): restore N (0 = all); button cost free / flat / % of a resource's max.
        for (const k of ["buttonRestore", "restRestore"]) if (r[k] !== undefined && !amountOk(r[k])) err(`uses.recharge.${k}`, AMOUNT);
        if (r.turns && r.turns.restore !== undefined && !amountOk(r.turns.restore)) err("uses.recharge.turns.restore", AMOUNT);
        if (r.cost !== undefined && r.cost !== null) {
          if (!isPlainObject(r.cost) || !["free", "flat", "percent"].includes(r.cost.kind)) err("uses.recharge.cost", "free, flat or percent");
          else if (r.cost.kind !== "free") {
            if (!(typeof r.cost.resource === "string" && r.cost.resource)) err("uses.recharge.cost.resource", "pick a resource");
            if (!(isInt(r.cost.amount) && r.cost.amount >= 1 && r.cost.amount <= (r.cost.kind === "percent" ? 100 : 999999))) err("uses.recharge.cost.amount", r.cost.kind === "percent" ? "1 to 100 %" : "1 or more");
          }
        }
        if (r.material !== undefined && r.material !== null) {
          if (!isPlainObject(r.material) || typeof r.material.origin !== "string") err("uses.recharge.material", "pick the material");
          else if (!amountOk(r.material.restore)) err("uses.recharge.material.restore", AMOUNT);
        }
      }
    }
  }
  // "When used" (items R75): resource changes applied on each use.
  if (rules.onUse !== undefined) {
    if (!Array.isArray(rules.onUse) || rules.onUse.length > 10) err("onUse", "up to 10 changes");
    else rules.onUse.forEach((u, i) => {
      if (!isPlainObject(u) || typeof u.id !== "string") return err(`onUse.${i}`, "change");
      if (!(typeof u.resource === "string" && u.resource)) err(`onUse.${i}.resource`, "pick a resource");
      if (!(typeof u.amount === "string" && ON_USE_AMOUNT.test(u.amount.replace(/\s+/g, "")))) err(`onUse.${i}.amount`, "a number or dice, e.g. 5, -5, 2d4");
      return undefined;
    });
  }

  // Stacking (items R43, R78, R94) and inventory shape (inventory R3, R22): optional.
  if (rules.stack !== undefined && rules.stack !== null) {
    const st = rules.stack;
    if (!isPlainObject(st)) err("stack", "object or none");
    else {
      if (typeof st.key !== "string" || !/^[A-Za-z0-9_-]{4,64}$/.test(st.key)) err("stack.key", "generated key missing");
      if (!(Number.isInteger(st.max) && st.max >= 1 && st.max <= 999999)) err("stack.max", "1 to 999999");
    }
  }
  if (rules.shape !== undefined && rules.shape !== null) {
    for (const e of validateShape(rules.shape)) errors.push(e);
  }
  // Inventory artwork transform (inventory R23, R44): scale %, turn in degrees, offset in % of the item's footprint.
  if (rules.art !== undefined && rules.art !== null) {
    const art = rules.art;
    const range = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
    if (!isPlainObject(art)) err("art", "object or none");
    else {
      if (!range(art.scale, 20, 300)) err("art.scale", "20 to 300 %");
      if (!range(art.rot, -180, 180)) err("art.rot", "-180 to 180 degrees");
      if (!range(art.x, -200, 200)) err("art.x", "-200 to 200");
      if (!range(art.y, -200, 200)) err("art.y", "-200 to 200");
    }
  }
  return errors;
}

function validateDisplay(display, dice, err) {
  if (!isPlainObject(display)) return err("display", "must be an object");
  for (const [key, value] of Object.entries(display)) {
    if (!(key in DISPLAY_DEFAULTS)) err(`display.${key}`, "unknown option");
    else if (key in DISPLAY_CHOICES) {
      if (!DISPLAY_CHOICES[key].includes(value)) err(`display.${key}`, DISPLAY_CHOICES[key].join(", "));
    } else if (key === "mainDice") {
      const ok = value === "first" || value === "none" || (Array.isArray(dice) && dice.some((d) => d?.id === value));
      if (!ok) err("display.mainDice", "first, none, or one of this item's dice");
    } else if (typeof value !== "boolean") err(`display.${key}`, "on or off");
  }
}

function validateLineDisplay(show, field, err) {
  if (!isPlainObject(show)) return err(field, "must be an object");
  for (const [key, value] of Object.entries(show)) {
    if (!(key in LINE_DEFAULTS)) err(`${field}.${key}`, "unknown option");
    else if (key in LINE_CHOICES) {
      if (!LINE_CHOICES[key].includes(value)) err(`${field}.${key}`, LINE_CHOICES[key].join(", "));
    } else if (key === "placeholder") {
      if (!isText(value, LIMITS.label)) err(`${field}.placeholder`, `text up to ${LIMITS.label} characters`);
    } else if (key === "condition") {
      if (!isText(value, LIMITS.label)) err(`${field}.condition`, `"auto", "hide" or text up to ${LIMITS.label} characters`);
    }
  }
}

function listCheck(list, name, max, err, each) {
  if (!Array.isArray(list)) return err(name, "must be a list");
  if (list.length > max) err(name, `at most ${max} entries (has ${list.length})`);
  const ids = new Set();
  list.forEach((entry, i) => {
    const f = `${name}[${i}]`;
    if (!isPlainObject(entry)) return err(f, "must be an object");
    if (typeof entry.id !== "string" || !entry.id) err(`${f}.id`, "missing id");
    else if (ids.has(entry.id)) err(`${f}.id`, "duplicate id");
    else ids.add(entry.id);
    each(entry, f);
  });
}

/** Rules from an item flag, or null when absent, unversioned or damaged (ADR 0001). */
export function readItemRules(flag) {
  if (!isPlainObject(flag) || flag.schemaVersion !== ITEM_RULES_VERSION) return null;
  return validateItemRules(flag).length ? null : upgradeGroups(flag);
}

/** One dice row's problems (items, NPC actions and combat results share this shape). err(path, message) */
export function diceEntryErrors(d, f, err) {
  if (!isText(d.name, LIMITS.label)) err(`${f}.name`, `text up to ${LIMITS.label} characters`);
  if (!["fixed", "attribute"].includes(d.mode)) err(`${f}.mode`, "fixed or attribute");
  if (d.mode === "fixed" && !(isInt(d.count) && d.count >= 0 && d.count <= LIMITS.diceCount)) err(`${f}.count`, `0 to ${LIMITS.diceCount}`);
  if (d.mode === "attribute" && !(typeof d.countFrom === "string" && d.countFrom)) err(`${f}.countFrom`, "pick an attribute");
  // Owner 2026-12-14: 1d1 is a die too (quick damages start at 1d1).
  if (!(isInt(d.faces) && d.faces >= 1 && d.faces <= 1000)) err(`${f}.faces`, "1 to 1000");
  if (!MODIFIER_KINDS.includes(d.modifier?.kind)) err(`${f}.modifier`, "none, attribute or proficiency");
  if (d.modifier?.kind !== "none" && !(typeof d.modifier?.key === "string" && d.modifier.key)) err(`${f}.modifier.key`, "pick what adds its modifier");
  // Board 109 A: one more modifier added on top ("Also add"): a Buxa proficiency, or none.
  if (d.also !== undefined && !(isPlainObject(d.also) && ["none", "proficiency"].includes(d.also.kind) && (d.also.kind === "none" || (typeof d.also.key === "string" && d.also.key)))) err(`${f}.also`, "none, or pick a proficiency");
  if (!isInt(d.bonus)) err(`${f}.bonus`, "whole number");
  // Owner 2026-12-13: one free formula the row adds (replaces Modifier, Also add and Bonus).
  if (d.adds !== undefined) {
    if (typeof d.adds !== "string") err(`${f}.adds`, "a formula");
    else if (d.adds.trim() && !parseFormula(d.adds).ok) err(`${f}.adds`, parseFormula(d.adds).message);
  }
  if (!ROLL_MODES.includes(d.rollMode)) err(`${f}.rollMode`, "normal, advantage or disadvantage");
  if (typeof d.label !== "string") err(`${f}.label`, "text (damage or effect name)");
  if (d.range !== undefined && !RANGE_DISPLAY.includes(d.range)) err(`${f}.range`, "default, show or hide");
  if (d.discovery !== undefined && !DISCOVERY.includes(d.discovery)) err(`${f}.discovery`, "revealed, locked, hidden or GM only");
  // ADR 0018: Dice (default), Range (min–max) or Fixed (a number, or a formula).
  if (d.kind !== undefined && !DICE_KINDS.includes(d.kind)) err(`${f}.kind`, "dice, range or fixed");
  if (d.purpose !== undefined && !DICE_PURPOSES.includes(d.purpose)) err(`${f}.purpose`, "damage, healing, test or other");
  if (d.kind === "range") {
    for (const k of ["min", "max"]) if (d[k] !== undefined && !(isInt(d[k]) && d[k] >= -999999 && d[k] <= 999999)) err(`${f}.${k}`, "a whole number");
    if (isInt(d.min) && isInt(d.max) && d.min > d.max) err(`${f}.max`, "at least the lowest number");
  }
  if (d.kind === "fixed") {
    if (d.amount !== undefined && !isInt(d.amount)) err(`${f}.amount`, "a whole number");
    if (d.useFormula !== undefined && typeof d.useFormula !== "boolean") err(`${f}.useFormula`, "on or off");
    if (d.useFormula) { const p = parseFormula(d.formula ?? ""); if (!p.ok) err(`${f}.formula`, p.message); else if (!p.ast) err(`${f}.formula`, "write the formula"); }
  }
}
