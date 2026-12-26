import { isPlainObject } from "../deep.mjs";

/**
 * What Buxa keeps on a playlist (owner 2026-12-22, board 124 A). Pure. flags.buxaframework.list:
 *   { schemaVersion, cover (picture path), gain (0–1, on top of each track's volume), ends: "again" | "one" (this song
 *     over and over) | "stop", combat (starts when a fight starts),
 *     effects (a soundboard: its sounds play over the music and over each other) }
 */
export const LIST_VERSION = 1;

export function readList(flag) {
  const f = isPlainObject(flag) && flag.schemaVersion === LIST_VERSION ? flag : {};
  return {
    cover: typeof f.cover === "string" ? f.cover : "",
    gain: Number.isFinite(f.gain) ? Math.max(0, Math.min(1, f.gain)) : 1,
    ends: ["stop", "one"].includes(f.ends) ? f.ends : "again",
    combat: f.combat === true,
    effects: f.effects === true
  };
}
export const withList = (flag, changes) => ({ schemaVersion: LIST_VERSION, ...readList(flag), ...changes });

const I = "icons/";
/** A picture that fits the name (English and Portuguese), for a playlist without one of its own. */
const GUESS = [
  [/boss|chefe|dragon|drag[aã]o|demon/i, ["creatures/unholy/demon-fire-horned-mask", "creatures/unholy/demon-fire-horned-winged-roar", "creatures/unholy/demon-horned-black-yellow"]],
  [/combat|battle|batalha|fight|luta|siege|\bwar\b|guerra/i, ["skills/melee/strike-sword-blood-red", "environment/people/charge", "environment/people/infantry-army", "skills/melee/hand-grip-sword-strike-orange", "environment/people/cavalry-heavy"]],
  [/tavern|taverna|\binn\b|\bbar\b|feast|festa/i, ["consumables/drinks/alcohol-beer-stein-wooden-metal-brown", "consumables/drinks/alcohol-beer-mug-yellow"]],
  [/forest|floresta|woods|nature|natureza/i, ["environment/wilderness/tree-oak", "environment/wilderness/terrain-forest-gray", "environment/wilderness/tree-spruce-green"]],
  [/\bcave|caverna|dungeon|masmorra|crypt|cripta/i, ["environment/wilderness/cave-entrance", "environment/wilderness/cave-entrance-mountain-blue", "environment/wilderness/mine-interior-dungeon-door"]],
  [/\bcity|cidade|town|\bvila|village|market|mercado/i, ["environment/settlement/city-entrance", "environment/settlement/city-night", "environment/settlement/castle"]],
  [/horror|terror|\bdark|sombri|death|morte|undead/i, ["magic/death/hand-withered-gray", "environment/settlement/graveyard-tombstone-night"]],
  [/\bsad|triste|calm|\brest\b|descanso|peace/i, ["tools/instruments/harp-lap-brown", "tools/instruments/harp-white"]]
];
const PLAIN = ["lute-gold-brown", "drum-brown-red", "harp-gold-glowing", "horn-red-brown", "flute-simple-wood", "bell-gold", "chimes-wood-brown"].map((x) => `tools/instruments/${x}`);
export function guessCover(name, id = "") {
  const set = GUESS.find(([re]) => re.test(String(name)))?.[1] ?? PLAIN;
  return `${I}${set[[...String(id)].reduce((n, c) => n + c.charCodeAt(0), 0) % set.length]}.webp`;
}

const AUDIO = /\.(mp3|ogg|oga|wav|webm|flac|m4a|aac|opus)$/i;
export const isAudio = (path) => AUDIO.test(String(path).split("?")[0]);

/** "music/02_-_gates-fall.ogg" → "Gates fall" (track numbers go away). */
export function nameOfFile(path) {
  let file = String(path).split(/[\\/]/).pop().replace(/\.[^.]+$/, "");
  try { file = decodeURIComponent(file); } catch { /* a stray % */ }
  const text = file.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\d{1,3}[ .)]+(?=\D)/, "");
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : String(path);
}

/** Where a dragged track lands: before another one, or last. → the new order, or null when nothing moved */
export function moveId(ids, id, before) {
  if (id === before) return null;
  const rest = ids.filter((x) => x !== id);
  const at = before === null ? rest.length : rest.indexOf(before);
  if (at < 0) return null;
  rest.splice(at, 0, id);
  return rest.every((x, i) => x === ids[i]) ? null : rest;
}
