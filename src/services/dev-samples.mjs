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
  { name: "Duelist's Signet", img: `${I}/commodities/gems/gem-faceted-cushion-teal.webp`, rarity: "superior", typeLabel: "Ring", increases: [inc("a", "dex", 1), inc("b", "cha", 1)], requirement: { level: 3 }, flavor: "Every line on it was cut by the same steady hand." },
  { name: "Moonsteel Dagger", img: `${I}/weapons/daggers/dagger-blue.webp`, rarity: "rare", typeLabel: "Dagger", dice: [dice("Piercing Damage", 1, 4, { bonus: 1, modifier: { kind: "attribute", key: "dex" } })], increases: [inc("a", "dex", 1)], requirement: { level: 4 }, flavor: "Cold even in the forge. The smith never worked metal again." },
  { name: "Stormcaller's Gauntlet", img: `${I}/equipment/hand/gauntlet-armored-blue.webp`, rarity: "epic", typeLabel: "Gauntlet", dice: [dice("Lightning Damage", 2, 6, { modifier: { kind: "attribute", key: "dex" }, rollMode: "advantage" })], increases: [inc("a", "dex", 1, { field: "mod" }), inc("b", "int", 10, { mode: "percent", activation: "passive" }), inc("c", "con", 2, { discovery: "locked" }), inc("d", "wis", 1, { discovery: "hidden" })], effects: [fx("e", "Strikes against wet targets arc to one more enemy within 10 ft.")], uses: { max: 3, onExhaust: "disable", recharge: { button: true, turns: { every: 3, rule: "own" } } }, requirement: { level: 8 }, flavor: "Forged in the eye of a dying storm. When you strike, the air smells of rain." },
  { name: "Coil of the Sun Viper", img: `${I}/creatures/reptiles/snake-fangs-bite-green-yellow.webp`, rarity: "exotic", typeLabel: "Whip", dice: [dice("Poison Damage", 2, 6, { bonus: 2 })], increases: [inc("a", "dex", 2)], requirement: { level: 9 }, flavor: "It sheds its skin twice a year. Keep the skin." },
  { name: "Crown of Ash", img: `${I}/equipment/head/crown-gold-red.webp`, rarity: "legendary", typeLabel: "Circlet", increases: [inc("a", "wis", 2), inc("b", "cha", -1, { discovery: "gmOnly" })], effects: [fx("e", "Once per rest, rise from 0 HP with 1d10 + 5 Hit Points.")], requirement: { level: 14 }, flavor: "Warm to the touch, though it was pulled from a cold hearth." },
  { name: "Regent's Circlet", img: `${I}/commodities/treasure/crown-gold-satin-gems-red.webp`, rarity: "royal", typeLabel: "Crown", increases: [inc("a", "cha", 3)], effects: [fx("e", "Guards let you pass once before they ask questions.")], requirement: { level: 12 }, flavor: "It has never been worn by anyone who asked for it." },
  { name: "Tablet of Uruk", img: `${I}/equipment/neck/amulet-carved-stone-spiral.webp`, rarity: "ancient", typeLabel: "Artifact", increases: [inc("a", "int", 2)], effects: [fx("e", "Read any language spoken by the dead.")], requirement: { level: 11 }, flavor: "Older than the word for old." },
  { name: "Aegis Prism", img: `${I}/equipment/shield/buckler-iron-cross-gray.webp`, rarity: "mythical", typeLabel: "Relic Shield", increases: [inc("a", "con", 2, { field: "mod" })], effects: [fx("e", "Reflect the next spell aimed at you back at its caster.")], uses: { max: 2, onExhaust: "disable", recharge: { rest: "long" } }, requirement: { level: 16 }, flavor: "Light bends around it the way water bends around stone." },
  { name: "Saint's Reliquary", img: `${I}/equipment/neck/amulet-carved-stone-cross.webp`, rarity: "relic", typeLabel: "Holy Symbol", increases: [inc("a", "wis", 1)], effects: [fx("e", "Undead within 10 ft have disadvantage on attacks.")], requirement: { level: 12 }, flavor: "The bone inside hums when the dead are near." },
  { name: "Forgemaster's Hammer", img: `${I}/weapons/hammers/hammer-double-engraved-gold.webp`, rarity: "masterwork", typeLabel: "Warhammer", dice: [dice("Bludgeoning Damage", 1, 8, { bonus: 4, modifier: { kind: "attribute", key: "str" } })], increases: [inc("a", "str", 2)], effects: [fx("e", "Repairs one broken item per long rest.")], requirement: { level: 10 }, flavor: "Each strike rings like the first blow on a new anvil." },
  { name: "The Grasping Hand", img: `${I}/magic/unholy/hand-claw-fog-green.webp`, rarity: "cursed", typeLabel: "Totem", dice: [dice("Necrotic Damage", 3, 6, { bonus: 2 })], increases: [inc("a", "str", 3), inc("b", "con", -2)], effects: [fx("e", "It cannot be taken off.")], requirement: { level: 9 }, flavor: "You did not pick it up. It let go of the last one." },
  { name: "Lantern of the Drowned", img: `${I}/magic/death/skeleton-skull-soul-blue.webp`, rarity: "spectral", typeLabel: "Lantern", dice: [dice("Cold Damage", 2, 8)], effects: [fx("e", "Its light passes through walls. So do the ones who follow it.")], requirement: { level: 13 }, flavor: "It burns with nobody's breath." },
  { name: "Unmarked Vial", img: `${I}/consumables/potions/bottle-bulb-corked-glowing-red.webp`, rarity: "secret", typeLabel: "Curiosity", increases: [inc("a", "con", 1, { discovery: "hidden" }), inc("b", "wis", 1, { discovery: "hidden" })], effects: [fx("e", "The drinker sees through illusions for one hour.", "locked")], flavor: "The liquid inside moves before you tilt it." },
  { name: "Wild Rune", img: `${I}/magic/symbols/rune-sigil-black-pink.webp`, rarity: "chaotic", typeLabel: "Focus", dice: [dice("Any Damage", 1, 100)], effects: [fx("e", "On a use, roll once on the wild magic table.")], requirement: { level: 13 }, flavor: "It says something else every time you look." },
  { name: "The Hungry Dark", img: `${I}/magic/air/wind-vortex-swirl-purple.webp`, rarity: "void", typeLabel: "Orb", dice: [dice("Force Damage", 4, 10)], effects: [fx("e", "Whatever it kills was never there.")], requirement: { level: 17 }, flavor: "Do not hold it up to a window." },
  { name: "Compass of the Far Sky", img: `${I}/tools/navigation/compass-chain-blue.webp`, rarity: "astral", typeLabel: "Instrument", increases: [inc("a", "wis", 2), inc("b", "int", 2)], effects: [fx("e", "Point it at a star. You know the way there.")], requirement: { level: 17 }, flavor: "North is only where it starts." },
  { name: "Halo of Dawn", img: `${I}/equipment/neck/necklace-astrology-sun-gold.webp`, rarity: "divine", typeLabel: "Circlet", increases: [inc("a", "cha", 3)], effects: [fx("e", "At dawn, allies within 30 ft regain 2d8 Hit Points.")], requirement: { level: 18 }, flavor: "It was never made. It was granted." },
  { name: "Heart of the Wyrm", img: `${I}/commodities/biological/organ-heart-black.webp`, rarity: "special", typeLabel: "Artifact", increases: [inc("a", "str", 6), inc("b", "con", 50, { mode: "percent" })], effects: [fx("e", "Breathe fire for 10d6 once per day.")], requirement: { level: 20 }, flavor: "It still beats. It is still angry." },
  { name: "The Last Hour", img: `${I}/magic/time/hourglass-tilted-glowing-gold.webp`, rarity: "eternal", typeLabel: "Hourglass", increases: [inc("a", "wis", 5), inc("b", "con", 5)], effects: [fx("e", "Once, ever: take back the last minute.")], requirement: { level: 20 }, flavor: "The sand has been falling since before there was a floor." }
];

/**
 * Board 70: an item with evolutions to try the quests before the GM editor exists (owner's example A):
 * Awakened Blade (one quest), Divine Awakening (four quests, all needed), and a secret one.
 */
const quest = (id, name, type, need, rarity, text, icon) => ({ id, name, text, img: `icons/svg/${icon}.svg`, rarity, look: {}, type, need: type === "counter" ? need : 1, start: 0, optional: false });
const evolution = (id, name, rarity, extra) => ({ id, name, text: "", img: "", rarity, look: {}, show: "all", needs: { mode: "all", n: 1 }, inOrder: false, after: "", excludes: [], quests: [], ...extra });
export const EVOLUTION_SAMPLE = {
  name: "Ancient Sword", img: `${I}/weapons/swords/greatsword-guard-gold-worn.webp`, rarity: "rare", typeLabel: "Longsword",
  dice: [dice("Slashing Damage", 1, 8)],
  evolutions: [
    evolution("awk", "Awakened Blade", "uncommon", { img: "icons/svg/sword.svg", quests: [quest("first", "First Blood", "check", 1, "common", "Draw blood with this blade in a real fight.", "blood")] }),
    evolution("div", "Divine Awakening", "divine", { img: "icons/svg/sun.svg", after: "awk", text: "The weapon has absorbed the power of countless battles. Its true form is almost ready to awaken.",
      quests: [
        quest("gob", "Goblin Slayer", "counter", 20, "rare", "Your weapon has tasted the blood of countless enemies, but it still hasn't reached its true potential. Defeat 20 goblins with it.", "skull"),
        quest("frag", "Ancient Fragments", "counter", 10, "epic", "Collect 10 fragments of the shattered hilt from the Ashen Vaults.", "aura"),
        quest("unb", "Unbreakable", "check", 1, "legendary", "Survive the Warden's onslaught without falling.", "shield"),
        quest("trial", "The Final Trial", "check", 1, "divine", "Kneel before the Dawn Altar and offer the blade.", "sun")
      ] }),
    evolution("blood", "Bloodthirst", "mythical", { show: "secret", quests: [quest("feed", "Feed the Blade", "counter", 3, "mythical", "Let the blade drink three times.", "blood")] })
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
    // Checked before anything is written; a failed create takes its folder away again (nothing half made).
    const data = [...SAMPLES, EVOLUTION_SAMPLE].map((s) => {
      const rules = sampleRules(s);
      const errors = validateItemRules(rules);
      if (errors.length) throw new Error(`sample "${s.name}" is invalid: ${errors.join("; ")}`);
      return {
        name: s.name,
        type: "loot",
        img: s.img,
        flags: { core: { sheetClass: `${MODULE_ID}.BuxaItemSheet` }, [MODULE_ID]: { item: { ...rules, rev: 1 } } }
      };
    });
    const folder = await CONFIG.Folder.documentClass.create({ name: "Buxa Samples", type: "Item" });
    let created;
    try { created = await CONFIG.Item.documentClass.createDocuments(data.map((d) => ({ ...d, folder: folder.id }))); } catch (err) { await folder.delete().catch(() => {}); throw err; }
    return `Created ${created.length} sample items in the "Buxa Samples" folder (the last, Ancient Sword, has Evolution Quests).`;
  }
  return { createSampleItems };
}
