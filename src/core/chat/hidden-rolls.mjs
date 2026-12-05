import { isPlainObject } from "../deep.mjs";

/**
 * Hide rolls (owner 2026-12-02): rolls and item uses the GM doesn't want players to see show to them as "???".
 * World setting `hideRolls` = { schemaVersion, kinds: ["npc" | "mob" | "boss" | "summon"], actors: [actor uuid],
 *   gm (every roll the GM posts), players (every roll a player posts) }. Pure.
 * A message is marked hidden when it is posted, so turning a switch off never reveals what was hidden before.
 */
export const HIDE_VERSION = 1;
export const HIDE_KINDS = Object.freeze(["npc", "mob", "boss", "summon"]);
export const HIDE_LIMIT = 100;

// Owner 2026-12-05: NPC, mob and boss rolls are "???" for players unless the GM switches them off.
export const defaultHideRolls = () => ({ schemaVersion: HIDE_VERSION, kinds: ["npc", "mob", "boss"], actors: [], gm: false, players: false });

export function normalizeHideRolls(raw) {
  if (!isPlainObject(raw) || raw.schemaVersion !== HIDE_VERSION) return { value: defaultHideRolls(), errors: raw == null ? [] : ["hideRolls: unknown version"] };
  const kinds = HIDE_KINDS.filter((k) => Array.isArray(raw.kinds) && raw.kinds.includes(k));
  const actors = [...new Set((Array.isArray(raw.actors) ? raw.actors : []).filter((u) => typeof u === "string" && u.length <= 200))].slice(0, HIDE_LIMIT);
  return { value: { schemaVersion: HIDE_VERSION, kinds, actors, gm: raw.gm === true, players: raw.players === true }, errors: [] };
}

/** One switch flipped: "kind:<k>", "gm", "players". */
export function toggleHide(raw, key) {
  const v = normalizeHideRolls(raw).value;
  if (key === "gm" || key === "players") return { ...v, [key]: !v[key] };
  const k = key.startsWith("kind:") ? key.slice(5) : null;
  if (!HIDE_KINDS.includes(k)) return v;
  return { ...v, kinds: v.kinds.includes(k) ? v.kinds.filter((x) => x !== k) : [...v.kinds, k] };
}
export const pickHidden = (raw, uuids) => normalizeHideRolls({ ...normalizeHideRolls(raw).value, actors: [...normalizeHideRolls(raw).value.actors, ...uuids] }).value;
export const unpickHidden = (raw, uuid) => { const v = normalizeHideRolls(raw).value; return { ...v, actors: v.actors.filter((u) => u !== uuid) }; };

/** Whether a message is a roll or an item use (spoken chat is never hidden). m: { rolls, content, flavor, dnd5e } */
/**
 * A card that asks players to act (2026-12-05): dnd5e's save button on a spell or ability card (activity card,
 * data-action="rollSave"). Hiding it would leave players without the button to roll their saving throw.
 */
export const asksPlayers = (content) => /data-action="rollSave"/.test(String(content ?? ""));

export const isRollMessage = (m) => (m.rolls ?? 0) > 0 || m.dnd5e === true || /bxf-usecard/.test(`${m.content ?? ""}${m.flavor ?? ""}`);

/**
 * Whether a new message should be hidden from players.
 * m: { authorIsGM, actorUuids: [the speaker's actor uuid, and its base actor's for a token], actorType, npcKind }
 */
export function shouldHide(raw, m) {
  const v = normalizeHideRolls(raw).value;
  if (m.authorIsGM ? v.gm : v.players) return true;
  if ((m.actorUuids ?? []).some((u) => v.actors.includes(u))) return true;
  return m.actorType === "npc" && v.kinds.includes(m.npcKind ?? "npc");
}
