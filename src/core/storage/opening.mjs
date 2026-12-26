/**
 * Opening rules for containers (M6; owner board 27, Q4: reusable for any container, not only bags). Pure.
 *
 * Item rules: storage.opening = { who, players, key, then, turnInto, once }
 *   who:      "reach" (anyone in reach) | "owner" (the bag's owners) | "players" (chosen users) | "gm"
 *   players:  user ids (only read with who "players")
 *   key:      null | { uuid, name, match: "item" (that item or a copy of it) | "name" (any item with that name) }
 *   then:     what happens to the key: "stays" | "charge" | "break" | "turn" | "consume"
 *   turnInto: null | { uuid, name } (then "turn")
 *   once:     true → the key is needed the first time only; after that the container stays unlocked
 * Players other than the GM always need to be in reach (the loot pickup distance). The GM always opens it. Whoever
 * carries it opens it without the "who" rule, but a key is still needed (owner 2026-12-22, services/carried-lock).
 * Missing opening = anyone in reach, no key (bags made before board 27 keep working).
 */
import { isPlainObject } from "../deep.mjs";

export const OPEN_WHO = Object.freeze(["reach", "owner", "players", "gm"]);
export const KEY_THEN = Object.freeze(["stays", "charge", "break", "turn", "consume"]);
export const KEY_MATCH = Object.freeze(["item", "name"]);

export const defaultOpening = () => ({ who: "reach", players: [], key: null, then: "stays", turnInto: null, once: true });

/** The opening rules of a storage block, filled with defaults (never throws). */
export function openingOf(storage) {
  const o = storage?.opening;
  return isPlainObject(o) ? { ...defaultOpening(), ...o, players: Array.isArray(o.players) ? o.players : [] } : defaultOpening();
}

const ref = (r) => isPlainObject(r) && typeof r.uuid === "string" && r.uuid.length > 0 && r.uuid.length <= 200 && typeof r.name === "string" && r.name.length <= 200;

export function validateOpening(opening, err, f = "storage.opening") {
  if (opening === undefined || opening === null) return;
  if (!isPlainObject(opening)) return err(f, "opening rules");
  if (!OPEN_WHO.includes(opening.who)) err(`${f}.who`, "anyone in reach, its owner, chosen players or GM only");
  if (!Array.isArray(opening.players) || opening.players.length > 100 || !opening.players.every((p) => typeof p === "string" && p.length <= 64)) err(`${f}.players`, "a list of users");
  if (opening.key !== null && (!ref(opening.key) || !KEY_MATCH.includes(opening.key.match))) err(`${f}.key`, "an item, matched by item or by name");
  if (!KEY_THEN.includes(opening.then)) err(`${f}.then`, "stays, loses a charge, breaks, turns into an item or is used up");
  if (opening.then === "turn" && !ref(opening.turnInto)) err(`${f}.turnInto`, "the item the key turns into");
  if (typeof opening.once !== "boolean") err(`${f}.once`, "true or false");
}

/** Does this container still ask for its key? (needed every time, or not unlocked yet) */
export function keyedShut(storage, unlocked) {
  const o = openingOf(storage);
  return Boolean(o.key) && !(o.once && unlocked === true);
}

/**
 * May this user open the container? → { ok: true, needKey } | { ok: false, reason }
 * ctx: { isGM, isHolder, userId, isOwner, inReach, unlocked }
 */
export function decideOpen(opening, ctx) {
  if (ctx.isGM || ctx.isHolder) return { ok: true, needKey: false };
  const o = opening ?? defaultOpening();
  if (o.who === "gm") return { ok: false, reason: "gm-only" };
  if (o.who === "owner" && !ctx.isOwner) return { ok: false, reason: "not-owner" };
  if (o.who === "players" && !o.players.includes(ctx.userId)) return { ok: false, reason: "not-chosen" };
  if (!ctx.inReach) return { ok: false, reason: "too-far" };
  const needKey = Boolean(o.key) && !(o.once && ctx.unlocked);
  return { ok: true, needKey };
}

/**
 * The key among the opener's items. items: [{ id, name, origin, uuid, broken, charges: { limited, remaining } }]
 * A broken key never opens anything; a key that must spend a charge needs one left.
 * → { ok: true, item } | { ok: false, reason: "no-key" | "key-broken" | "key-empty" }
 */
export function findKey(opening, items) {
  const key = opening?.key;
  if (!key) return { ok: true, item: null };
  const norm = (s) => String(s ?? "").trim().toLowerCase();
  const matches = items.filter((i) => (key.match === "name" ? norm(i.name) === norm(key.name) : i.origin === key.uuid || i.uuid === key.uuid));
  if (!matches.length) return { ok: false, reason: "no-key" };
  const usable = matches.filter((i) => !i.broken);
  if (!usable.length) return { ok: false, reason: "key-broken" };
  if (opening.then === "charge") {
    const charged = usable.find((i) => !i.charges?.limited || i.charges.remaining > 0);
    return charged ? { ok: true, item: charged } : { ok: false, reason: "key-empty" };
  }
  return { ok: true, item: usable[0] };
}

/**
 * What happens to the key after opening. → { kind: "none" | "charge" | "break" | "turn" | "consume", into? }
 * A key on an unlimited item has no charge to lose: "charge" then does nothing.
 */
export function keyOutcome(opening, keyItem) {
  if (!keyItem) return { kind: "none" };
  switch (opening.then) {
    case "charge": return keyItem.charges?.limited ? { kind: "charge" } : { kind: "none" };
    case "break": return { kind: "break" };
    case "turn": return { kind: "turn", into: opening.turnInto };
    case "consume": return { kind: "consume" };
    default: return { kind: "none" };
  }
}
