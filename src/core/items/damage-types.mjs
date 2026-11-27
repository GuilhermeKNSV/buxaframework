/**
 * Damage type colours for the dice line (physical types warm, owner 2026-11-24: grey read as "not coloured") (board 80: the damage type written under the roll, in its colour). Pure.
 * A dice line stores free text ("Piercing Damage", "Perfurante"); the type is recognised from that text by dnd5e's
 * type keys and the type names the caller passes (localized), so any language works.
 */
export const DAMAGE_COLORS = Object.freeze({
  acid: "#b5e04a", bludgeoning: "#c8a27a", cold: "#9fe3ff", fire: "#ff8a4c", force: "#d27cff", lightning: "#7cc8ff",
  necrotic: "#a68cff", piercing: "#e0b25a", poison: "#8fd14f", psychic: "#ff8ad8", radiant: "#ffd36a", slashing: "#e08a7a",
  thunder: "#a0b4ff", healing: "#5fd08a", temphp: "#7cc8ff"
});

/**
 * Common names in other languages (owner 2026-11-24: a Portuguese item in an English Foundry stayed white). Written
 * without accents; the text is compared without accents too. Foundry's own names for the current language are added.
 */
const ALIASES = Object.freeze({
  acid: ["acido"], bludgeoning: ["contundente", "concusion", "contundencia"], cold: ["frio"], fire: ["fogo", "fuego"],
  force: ["energia", "fuerza"], lightning: ["eletrico", "relampago", "eletricidade", "electrico"], necrotic: ["necrotico"],
  piercing: ["perfurante", "perforante"], poison: ["veneno"], psychic: ["psiquico"], radiant: ["radiante"],
  slashing: ["cortante"], thunder: ["trovejante", "trovao", "trueno"], healing: ["cura", "curacao"]
});

const norm = (s) => String(s ?? "").toLocaleLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

/**
 * label: the dice line's text · names: { [typeKey]: localized name } (may be empty)
 * → the dnd5e type key the text names, or null. The first whole word that matches wins.
 */
export function damageTypeOf(label, names = {}) {
  const words = norm(label).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!words.length) return null;
  const byWord = new Map();
  for (const key of Object.keys(DAMAGE_COLORS)) {
    byWord.set(key, key);
    for (const w of ALIASES[key] ?? []) if (!byWord.has(w)) byWord.set(w, key);
    for (const w of norm(names[key]).split(/[^\p{L}\p{N}]+/u).filter((x) => x.length > 2)) if (!byWord.has(w)) byWord.set(w, key);
  }
  for (const w of words) if (byWord.has(w)) return byWord.get(w);
  return null;
}

/** The colour for a dice line's text, or "" when it names no known type (owner 2026-11-27: changeable per world). */
// The world's own colours (Item display → Rarity look → Damage types) win over the built-in ones.
export const damageColorOf = (label, names, own = {}) => { const k = damageTypeOf(label, names); return (k && own?.[k]) || DAMAGE_COLORS[k] || ""; };
