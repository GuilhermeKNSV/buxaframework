import { MODULE_ID } from "../data/module.mjs";
import { SETTING_DEFINITIONS } from "../data/settings.mjs";
import { defaultItemRules, validateItemRules, ITEM_RULES_VERSION } from "../core/items/rules.mjs";
import { ALL_RARITIES } from "../core/rarity.mjs";
import { SLOT_TYPES } from "../core/equipment/layout.mjs";
import { isPlainObject, deepClone, deepEqual } from "../core/deep.mjs";
import { readSummonRule } from "../core/summons/summon.mjs";
import { completeRules } from "../core/bridge/complete.mjs";
import { completeSetting, lostIn, LEFT_OUT } from "../core/bridge/settings.mjs";
import { completeTree, completeQuest } from "../core/bridge/tree.mjs";
import { completePlaylist, playlistData, shortPlaylist, completeJournal, trackSource } from "../core/bridge/music.mjs";
import { unknownIds } from "../core/bridge/known.mjs";
import { creatureData, shortCreature } from "../core/bridge/creature.mjs";
import { bridgeFacts } from "../core/bridge/facts.mjs";
import { configImpact } from "../core/progression/config-edit.mjs";

/** Buxa's short messages with what would have been right, for whoever wrote the file. */
function explain(e, rules) {
  const m = /^dice\[(\d+)\]\.count:/.exec(e);
  const text = m ? rules.dice[m[1]]?.count : null;
  if (typeof text === "string") return `dice[${m[1]}]: ${text} is not dice. Write "2d6+3"; an attribute goes in "adds" or in the group's "post"`;
  if (e.includes("known slot types")) return `${e} (${Object.keys(SLOT_TYPES).join(", ")})`;
  if (e.includes("unknown rarity")) return `${e} (${ALL_RARITIES.join(", ")})`;
  return e;
}

/**
 * The door the Buxa AI Bridge add-on uses (board 74, owner 2026-11-23; version 2, owner 2026-12-24: a Buxa file can
 * change every setting and make every kind of thing). The add-on never reaches into Buxa's code: here it completes,
 * checks and previews with Buxa's own rules, and saves settings the way Buxa's own windows do.
 * Only settings are written here (GM); the add-on makes the documents itself.
 * Version 2 keeps everything of version 1. A change that breaks callers raises apiVersion.
 * deps: { cardHtml(item), registry, progression, localize(key), actors() → the world's actors, isGM(), equip(actor, itemId),
 *   copies(item, oldRules) → how many copies on characters took the item's new rules }
 */
export function createBridgeApi({ cardHtml, registry = null, progression = null, localize = (k) => k, actors = () => [], isGM = () => true, equip = async () => ({ ok: false }), copies = async () => 0 }) {
  const travels = (key) => { const d = SETTING_DEFINITIONS[key]; return d?.scope === "world" && !LEFT_OUT.includes(key); };
  const defaultOf = (d) => deepClone(typeof d.default === "function" ? d.default() : d.default);
  const TYPE = new Map([[Boolean, "boolean"], [Number, "number"], [String, "string"], [Object, "object"], [Array, "array"]]);
  const config = () => registry?.get("progression") ?? { attributes: [], resources: [] };
  const played = (cfg) => actors().filter((a) => a.type === "character" || (cfg.general?.actorTypes ?? []).includes(a.type));

  /** One new value for a setting. → { value, errors: [text], notes: [text] }; nothing is saved. */
  function check(key, asked) {
    const d = SETTING_DEFINITIONS[key];
    if (!travels(key)) return { value: undefined, errors: [`${key}: Buxa has no such setting`], notes: [] };
    if (d.choices) return { value: asked, errors: Object.hasOwn(d.choices, asked) ? [] : [`${key}: one of ${Object.keys(d.choices).join(", ")}`], notes: [] };
    const type = TYPE.get(d.type) ?? "object";
    if (type === "object" ? !isPlainObject(asked) : type === "array" ? !Array.isArray(asked) : typeof asked !== type || (type === "number" && !Number.isFinite(asked))) {
      return { value: undefined, errors: [`${key}: ${type === "object" ? "an object { }" : type === "boolean" ? "true or false" : `a ${type}`}`], notes: [] };
    }
    const range = d.range;
    if (range && !(asked >= (range.min ?? -Infinity) && asked <= (range.max ?? Infinity))) return { value: undefined, errors: [`${key}: ${range.min} to ${range.max}`], notes: [] };
    if (!d.normalize) return { value: asked, errors: [], notes: [] };
    const full = completeSetting(key, asked);
    const versioned = d.versions ? { ...full.value, schemaVersion: d.versions.at(-1) } : full.value;
    const n = d.normalize(deepClone(versioned));
    const errors = [...(n.errors ?? [])];
    // Buxa drops what it cannot read; here that is said, never silent.
    if (!errors.length) for (const p of lostIn(versioned, n.value)) errors.push(`${p}: not a value Buxa accepts`);
    return { value: n.value, errors, notes: full.notes };
  }

  /** Saves checked settings, the way the settings windows do. values: { [key]: value } → { ok, failed: [key] } */
  async function save(values) {
    if (!isGM()) return { ok: false, failed: Object.keys(values) };
    const failed = [];
    for (const [key, value] of Object.entries(values)) {
      if (!travels(key)) { failed.push(key); continue; }
      const res = await registry.set(key, deepClone(value));
      if (!res?.ok) failed.push(key);
    }
    if ("progression" in values && !failed.includes("progression") && progression) {
      for (const actor of played(config())) { await progression.recalc(actor); await progression.syncLabels(actor); }
    }
    return { ok: !failed.length, failed };
  }

  return Object.freeze({
    apiVersion: 2,
    moduleId: MODULE_ID,
    rulesVersion: ITEM_RULES_VERSION,
    rarities: Object.freeze([...ALL_RARITIES]),
    /** A fresh copy of the default item rules. */
    defaultItemRules: () => defaultItemRules(),
    /** Problems as "field: message"; empty when valid. */
    validateItemRules: (rules) => validateItemRules(rules),
    /** The Buxa hover card HTML of an item document (saved or not); empty text for something that is not an item. */
    cardHtml: async (item) => (item && typeof item === "object" ? cardHtml(item) : ""),

    /** Complete rules from short ones, and what is wrong with them. → { rules, errors } */
    completeRules: (kind, rules, o) => {
      const full = completeRules(kind, rules, o);
      const errors = validateItemRules(full).map((e) => explain(e, full));
      if (full.summon) for (const p of lostIn(full.summon, readSummonRule(full.summon) ?? {})) errors.push(`summon.${p}: not a value Buxa knows`);
      return { rules: full, errors };
    },
    /** Attributes, resources, categories… the rules use and this world does not have. world: { progression, categories } */
    unknownIds: (rules, world) => unknownIds(rules, world),
    completeTree: (tree) => completeTree(tree),
    completeQuest: (quest) => completeQuest(quest),
    completeJournal: (journal, had = null) => completeJournal(journal, had),
    completePlaylist: (list) => completePlaylist(list),
    playlistData: (value, person) => playlistData(value, person),
    shortPlaylist: (src) => shortPlaylist(src, MODULE_ID),
    /** Where a track plays from: { videoId, start } | { path } | { problem }. */
    trackSource: (raw) => trackSource(raw),
    creatureData: (c, cfg = null) => creatureData(c, cfg ?? config()),
    shortCreature: (src, cfg = null) => shortCreature(src, cfg ?? config(), MODULE_ID),
    /** Puts an item of an actor in its first free equipment slot. */
    equip: (actor, itemId) => equip(actor, itemId),
    /** After a world item changed: the copies characters carry follow it, keeping what is theirs. */
    updateCopies: (item, oldRules) => copies(item, oldRules),
    /** Ids, lists and limits, for the guide an AI reads. */
    facts: () => bridgeFacts(),

    settings: Object.freeze({
      list: () => Object.entries(SETTING_DEFINITIONS).filter(([k]) => travels(k)).map(([key, d]) => ({
        key, name: d.name ? localize(d.name) : key, hint: d.hint ? localize(d.hint) : "", type: TYPE.get(d.type) ?? "object",
        choices: d.choices ? Object.keys(d.choices) : null, reload: d.requiresReload === true
      })),
      get: (key) => (travels(key) ? deepClone(registry.get(key)) : undefined),
      defaultOf: (key) => (travels(key) ? defaultOf(SETTING_DEFINITIONS[key]) : undefined),
      isDefault: (key) => travels(key) && deepEqual(registry.get(key), defaultOf(SETTING_DEFINITIONS[key])),
      check, save,
      /** What new player sheet settings would take back from characters: [{ name, refunded, revoked }]. */
      impact: (cfg) => (progression ? configImpact(cfg, played(cfg).map((a) => progression.impactInput(a))) : [])
    })
  });
}
