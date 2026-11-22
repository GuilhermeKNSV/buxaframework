import { MODULE_ID } from "../data/module.mjs";
import { ITEM_RULES_VERSION, validateItemRules } from "../core/items/rules.mjs";

/**
 * Dev tool: creates one sample world item per rarity, in a "Buxa Samples" folder, opened with the
 * Buxa item sheet. Run by the GM from the console:  game.modules.get("buxaframework").api.dev.createSampleItems()
 * Writes only new documents in the folder it creates; never touches existing items.
 */
const I = "icons";
const inc = (id, key, value, extra = {}) => ({ id, target: { kind: "attribute", key, field: extra.field ?? "" }, mode: extra.mode ?? "flat", value, activation: extra.activation ?? "equipped", discovery: extra.discovery ?? "revealed" });
const dice = (label, count, faces, extra = {}) => ({ id: "d1", name: label, label, mode: "fixed", count, faces, modifier: extra.modifier ?? { kind: "none" }, bonus: extra.bonus ?? 0, rollMode: extra.rollMode ?? "normal" });
const fx = (id, text, discovery = "revealed") => ({ id, text, discovery });

export const SAMPLES = [
  { name: "Bent Nail", img: `${I}/tools/fasteners/nail-steel-grey.webp`, rarity: "junk", typeLabel: "Scrap", flavor: "Someone pulled this out of a coffin lid. Nobody asked why." },
  { name: "Rope", img: `${I}/sundries/survival/rope-brown.webp`, rarity: "common", typeLabel: "Gear", flavor: "Every adventure starts with someone saying: did anyone bring rope?" },
  { name: "Herbal Draught", img: `${I}/consumables/potions/bottle-bulb-corked-green.webp`, rarity: "uncommon", typeLabel: "Potion", dice: [dice("Healing", 2, 4, { bonus: 2 })], flavor: "Tastes like a meadow after rain, if the meadow were angry." },
  { name: "Moonsteel Dagger", img: `${I}/weapons/daggers/dagger-blue.webp`, rarity: "rare", typeLabel: "Dagger", dice: [dice("Piercing Damage", 1, 4, { bonus: 1, modifier: { kind: "attribute", key: "dex" } })], increases: [inc("a", "dex", 1)], requirement: { level: 4 }, flavor: "Cold even in the forge. The smith never worked metal again." },
  { name: "Stormcaller's Gauntlet", img: `${I}/equipment/hand/gauntlet-armored-blue.webp`, rarity: "epic", typeLabel: "Gauntlet", dice: [dice("Lightning Damage", 2, 6, { modifier: { kind: "attribute", key: "dex" }, rollMode: "advantage" })], increases: [inc("a", "dex", 1, { field: "mod" }), inc("b", "int", 10, { mode: "percent", activation: "passive" }), inc("c", "con", 2, { discovery: "locked" }), inc("d", "wis", 1, { discovery: "hidden" })], effects: [fx("e", "Strikes against wet targets arc to one more enemy within 10 ft.")], uses: { max: 3, onExhaust: "disable", recharge: { button: true, turns: { every: 3, rule: "own" } } }, requirement: { level: 8 }, flavor: "Forged in the eye of a dying storm. When you strike, the air smells of rain." },
  { name: "Crown of Ash", img: `${I}/equipment/head/crown-gold-red.webp`, rarity: "legendary", typeLabel: "Circlet", increases: [inc("a", "wis", 2), inc("b", "cha", -1, { discovery: "gmOnly" })], effects: [fx("e", "Once per rest, rise from 0 HP with 1d10 + 5 Hit Points.")], requirement: { level: 14 }, flavor: "Warm to the touch, though it was pulled from a cold hearth." },
  { name: "Aegis Prism", img: `${I}/equipment/shield/buckler-iron-cross-gray.webp`, rarity: "mythical", typeLabel: "Relic Shield", increases: [inc("a", "con", 2, { field: "mod" })], effects: [fx("e", "Reflect the next spell aimed at you back at its caster.")], uses: { max: 2, onExhaust: "disable", recharge: { rest: "long" } }, requirement: { level: 16 }, flavor: "Light bends around it the way water bends around stone." },
  { name: "Saint's Reliquary", img: `${I}/equipment/neck/amulet-carved-stone-cross.webp`, rarity: "relic", typeLabel: "Holy Symbol", increases: [inc("a", "wis", 1)], effects: [fx("e", "Undead within 10 ft have disadvantage on attacks.")], requirement: { level: 12 }, flavor: "The bone inside hums when the dead are near." },
  { name: "Forgemaster's Hammer", img: `${I}/weapons/hammers/hammer-double-engraved-gold.webp`, rarity: "masterwork", typeLabel: "Warhammer", dice: [dice("Bludgeoning Damage", 1, 8, { bonus: 4, modifier: { kind: "attribute", key: "str" } })], increases: [inc("a", "str", 2)], effects: [fx("e", "Repairs one broken item per long rest.")], requirement: { level: 10 }, flavor: "Each strike rings like the first blow on a new anvil." },
  { name: "Unmarked Vial", img: `${I}/consumables/potions/bottle-bulb-corked-glowing-red.webp`, rarity: "secret", typeLabel: "Curiosity", increases: [inc("a", "con", 1, { discovery: "hidden" }), inc("b", "wis", 1, { discovery: "hidden" })], effects: [fx("e", "The drinker sees through illusions for one hour.", "locked")], flavor: "The liquid inside moves before you tilt it." },
  { name: "Halo of Dawn", img: `${I}/equipment/neck/necklace-astrology-sun-gold.webp`, rarity: "divine", typeLabel: "Circlet", increases: [inc("a", "cha", 3)], effects: [fx("e", "At dawn, allies within 30 ft regain 2d8 Hit Points.")], requirement: { level: 18 }, flavor: "It was never made. It was granted." },
  { name: "Heart of the Wyrm", img: `${I}/commodities/biological/organ-heart-black.webp`, rarity: "special", typeLabel: "Artifact", increases: [inc("a", "str", 6), inc("b", "con", 50, { mode: "percent" })], effects: [fx("e", "Breathe fire for 10d6 once per day.")], requirement: { level: 20 }, flavor: "It still beats. It is still angry." }
];

/**
 * Board 70: an item with evolutions to try the quests before the GM editor exists (owner's example A):
 * Awakened Blade (one quest), Divine Awakening (+20% Health max, four quests, all needed), and a secret one.
 */
const quest = (id, name, type, need, rarity, text, icon) => ({ id, name, text, img: `icons/svg/${icon}.svg`, rarity, look: {}, type, need: type === "counter" ? need : 1, start: 0, optional: false });
const evolution = (id, name, rarity, extra) => ({ id, name, text: "", img: "", rarity, look: {}, show: "all", needs: { mode: "all", n: 1 }, inOrder: false, after: "", excludes: [], reward: {}, quests: [], ...extra });
export const EVOLUTION_SAMPLE = {
  name: "Ancient Sword", img: `${I}/weapons/swords/greatsword-guard-gold-worn.webp`, rarity: "rare", typeLabel: "Longsword",
  dice: [dice("Slashing Damage", 1, 8)],
  evolutions: [
    evolution("awk", "Awakened Blade", "uncommon", { img: "icons/svg/sword.svg", quests: [quest("first", "First Blood", "check", 1, "common", "Draw blood with this blade in a real fight.", "blood")],
      reward: { increases: [{ id: "dd", target: { kind: "stat", key: "damageDealt", field: "value" }, mode: "flat", value: 2, activation: "equipped", discovery: "revealed" }] } }),
    evolution("div", "Divine Awakening", "divine", { img: "icons/svg/sun.svg", after: "awk", text: "The weapon has absorbed the power of countless battles. Its true form is almost ready to awaken.",
      quests: [
        quest("gob", "Goblin Slayer", "counter", 20, "rare", "Your weapon has tasted the blood of countless enemies, but it still hasn't reached its true potential. Defeat 20 goblins with it.", "skull"),
        quest("frag", "Ancient Fragments", "counter", 10, "epic", "Collect 10 fragments of the shattered hilt from the Ashen Vaults.", "aura"),
        quest("unb", "Unbreakable", "check", 1, "legendary", "Survive the Warden's onslaught without falling.", "shield"),
        quest("trial", "The Final Trial", "check", 1, "divine", "Kneel before the Dawn Altar and offer the blade.", "sun")
      ],
      reward: { increases: [{ id: "hp", target: { kind: "resource", key: "hp", field: "value" }, mode: "percent", value: 20, activation: "equipped", discovery: "revealed" }] } }),
    evolution("blood", "Bloodthirst", "mythical", { show: "secret", quests: [quest("feed", "Feed the Blade", "counter", 3, "mythical", "Let the blade drink three times.", "blood")],
      reward: { effects: [{ id: "bt", text: "Heals you for 1d4 when it drops a creature to 0 HP.", discovery: "revealed" }] } })
  ]
};

export function sampleRules(sample) {
  return {
    schemaVersion: ITEM_RULES_VERSION,
    rarity: sample.rarity,
    typeLabel: sample.typeLabel,
    flavor: sample.flavor ?? "",
    requirement: sample.requirement ?? null,
    dice: sample.dice ?? [],
    increases: sample.increases ?? [],
    effects: sample.effects ?? [],
    uses: sample.uses ?? null,
    ...(sample.evolutions ? { evolutions: sample.evolutions } : {})
  };
}

export function createDevTools({ game, CONFIG }) {
  async function createSampleItems() {
    if (!game.user.isGM) return "Run this as the GM.";
    const folder = await CONFIG.Folder.documentClass.create({ name: "Buxa Samples", type: "Item" });
    const data = [...SAMPLES, EVOLUTION_SAMPLE].map((s) => {
      const rules = sampleRules(s);
      const errors = validateItemRules(rules);
      if (errors.length) throw new Error(`sample "${s.name}" is invalid: ${errors.join("; ")}`);
      return {
        name: s.name,
        type: "loot",
        img: s.img,
        folder: folder.id,
        flags: { core: { sheetClass: `${MODULE_ID}.BuxaItemSheet` }, [MODULE_ID]: { item: { ...rules, rev: 1 } } }
      };
    });
    const created = await CONFIG.Item.documentClass.createDocuments(data);
    return `Created ${created.length} sample items in the "Buxa Samples" folder (the last, Ancient Sword, has Evolution Quests).`;
  }
  return { createSampleItems };
}
