import { RARITIES } from "../rarity.mjs";
import { isPlainObject } from "../deep.mjs";

/**
 * Item rules record (flags.buxaframework.item), schema version 1. Pure.
 * validateItemRules() checks a candidate before it is written: it never truncates, clamps
 * or substitutes; every problem names its field (spec items R2, R3).
 */
export const ITEM_RULES_VERSION = 1;

export const LIMITS = Object.freeze({ dice: 20, increases: 40, effects: 20, diceCount: 100, maxUses: 999999, text: 2000, label: 40 });
export const DISCOVERY = Object.freeze(["revealed", "locked", "hidden", "gmOnly"]);
export const ROLL_MODES = Object.freeze(["normal", "advantage", "disadvantage"]);
export const MODIFIER_KINDS = Object.freeze(["none", "attribute", "proficiency"]);
export const ACTIVATIONS = Object.freeze(["equipped", "passive"]);
export const INCREASE_MODES = Object.freeze(["flat", "percent"]);
/** Per-dice override of the world "show dice ranges" setting. Missing = "default". */
export const RANGE_DISPLAY = Object.freeze(["default", "show", "hide"]);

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
  if (!RARITIES.includes(rules.rarity)) err("rarity", "unknown rarity");
  if (!isText(rules.typeLabel, LIMITS.label)) err("typeLabel", `text up to ${LIMITS.label} characters`);
  if (!isText(rules.flavor, LIMITS.text)) err("flavor", `text up to ${LIMITS.text} characters`);
  if (rules.requirement !== null) {
    if (!isPlainObject(rules.requirement) || !isInt(rules.requirement.level) || rules.requirement.level < 1) {
      err("requirement.level", "whole number of at least 1, or no requirement");
    }
  }

  listCheck(rules.dice, "dice", LIMITS.dice, err, (d, f) => {
    if (!isText(d.name, LIMITS.label)) err(`${f}.name`, `text up to ${LIMITS.label} characters`);
    if (!["fixed", "attribute"].includes(d.mode)) err(`${f}.mode`, "fixed or attribute");
    if (d.mode === "fixed" && !(isInt(d.count) && d.count >= 1 && d.count <= LIMITS.diceCount)) err(`${f}.count`, `1 to ${LIMITS.diceCount}`);
    if (d.mode === "attribute" && !(typeof d.countFrom === "string" && d.countFrom)) err(`${f}.countFrom`, "pick an attribute");
    if (!(isInt(d.faces) && d.faces >= 2 && d.faces <= 1000)) err(`${f}.faces`, "2 to 1000");
    if (!MODIFIER_KINDS.includes(d.modifier?.kind)) err(`${f}.modifier`, "none, attribute or proficiency");
    if (d.modifier?.kind !== "none" && !(typeof d.modifier?.key === "string" && d.modifier.key)) err(`${f}.modifier.key`, "pick what adds its modifier");
    if (!isInt(d.bonus)) err(`${f}.bonus`, "whole number");
    if (!ROLL_MODES.includes(d.rollMode)) err(`${f}.rollMode`, "normal, advantage or disadvantage");
    if (typeof d.label !== "string") err(`${f}.label`, "text (damage or effect name)");
    if (d.range !== undefined && !RANGE_DISPLAY.includes(d.range)) err(`${f}.range`, "default, show or hide");
  });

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

  if (rules.uses !== null) {
    const u = rules.uses;
    if (!isPlainObject(u)) err("uses", "object or none");
    else {
      if (!(isInt(u.max) && u.max >= 1 && u.max <= LIMITS.maxUses)) err("uses.max", `1 to ${LIMITS.maxUses}`);
      if (!["disable", "destroy", "transform"].includes(u.onExhaust)) err("uses.onExhaust", "disable, destroy or transform");
    }
  }
  return errors;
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
