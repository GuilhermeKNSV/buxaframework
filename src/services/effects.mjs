import { readPlayedRules } from "../core/items/played.mjs";
import { ITEM_RULES_VERSION, defaultItemRules, validateItemRules } from "../core/items/rules.mjs";
import { defaultEffect, effectOf } from "../core/effects/template.mjs";

/**
 * Effect templates as world items (M5-5; effects R33, items R62; ADR 0009). An effect is an Item of kind "effect"
 * in the "Buxa Effects" folder, so it can live in compendiums and be dragged onto sheets (M5-6).
 * docs: { items() → world items, folder(name) → folder id (created when missing), create(data), remove(item) }
 */
export const EFFECT_FOLDER = "Buxa Effects";
export const EFFECT_ITEM_TYPE = "loot";
export const EFFECT_IMG = "icons/svg/aura.svg";

export function createEffects({ moduleId, gateway, docs, logger }) {
  const rulesOf = (item) => readPlayedRules(item._source?.flags?.[moduleId]);

  function list() {
    return docs.items().flatMap((item) => {
      const rules = rulesOf(item);
      const effect = effectOf(rules);
      return effect ? [{ id: item.id, uuid: item.uuid, name: item.name, img: item.img, rarity: rules.rarity, effect, rules, item }] : [];
    });
  }

  /** o: { folder, img, rarity, effect } — a starting setup from the New effect window (board 23), else the defaults. */
  async function create(name, { folder: into = undefined, img = null, rarity = null, effect = null } = {}) {
    const folder = into !== undefined ? into : await docs.folder(EFFECT_FOLDER);
    const rules = { ...defaultItemRules(), kind: "effect", effect: effect ?? defaultEffect(), schemaVersion: ITEM_RULES_VERSION };
    if (rarity) rules.rarity = rarity;
    const problems = validateItemRules(rules);
    if (problems.length) { logger.error("new effect is invalid", problems); return null; }
    return docs.create({ name, type: EFFECT_ITEM_TYPE, img: img || EFFECT_IMG, folder, flags: { [moduleId]: { item: rules } } });
  }

  /** Saves the editor draft: rules through the gateway (validated first), then name / picture. */
  async function save(item, { name, img, rarity, effect, description }) {
    const current = rulesOf(item) ?? defaultItemRules();
    const rules = { ...current, kind: "effect", rarity, effect, description: { mode: "standard", text: description, pieces: [] }, schemaVersion: ITEM_RULES_VERSION };
    const problems = validateItemRules(rules);
    if (!name.trim()) problems.push("name: the effect needs a name");
    if (problems.length) return { ok: false, problems };
    const res = await gateway.updateFlag(item, "item", () => rules, { context: { action: "effect-editor" } });
    if (!res.ok) return { ok: false, problems: [] };
    const changes = {};
    if (name.trim() !== item.name) changes.name = name.trim();
    if (img && img !== item.img) changes.img = img;
    if (Object.keys(changes).length) {
      const r = await gateway.update(item, changes, { context: { action: "effect-editor" } });
      if (!r.ok) return { ok: false, problems: [] };
    }
    return { ok: true };
  }

  return { list, create, save, remove: (item) => docs.remove(item), rulesOf };
}
