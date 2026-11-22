/**
 * Things an item gives (board 65 A "Things", owner 2026-11-21): another item, a skill or an effect, made on the
 * character while the item is worn (or simply carried, "passive"), and taken back when it no longer is. Pure.
 *
 * rules.things = [{ id, kind: "item" | "skill" | "effect", uuid, activation: "equipped" | "passive" }]
 * What was given is marked on the made document: flags.<module>.granted = { schemaVersion: 1, item: <source item id>,
 * thing: <thing id> } (the same "granted" mark tree rewards use, so players cannot drop, give or delete it).
 * A given document never gives things itself (no chains, no loops).
 */
export const THING_KINDS = Object.freeze(["item", "skill", "effect"]);
export const THING_LIMIT = 12;

export const thingKey = (itemId, thingId) => `${itemId}:${thingId}`;

/** Problems with a things list, as "things.N.field: message" (empty when fine). Missing list = none. */
export function thingErrors(things, activations) {
  if (things === undefined) return [];
  if (!Array.isArray(things)) return ["things: a list"];
  const errors = [];
  if (things.length > THING_LIMIT) errors.push(`things: at most ${THING_LIMIT}`);
  things.forEach((t, i) => {
    const f = `things[${i}]`;
    if (!(typeof t?.id === "string" && t.id)) errors.push(`${f}.id: missing`);
    if (!THING_KINDS.includes(t?.kind)) errors.push(`${f}.kind: item, skill or effect`);
    if (!(typeof t?.uuid === "string" && t.uuid)) errors.push(`${f}.uuid: drop something here`);
    if (!activations.includes(t?.activation)) errors.push(`${f}.activation: worn or always`);
  });
  return errors;
}

/**
 * What should be given now. items: [{ id, things, equipped, quantity, given (this item was itself given) }]
 * → [{ key, item: id, thing }]
 */
export function wantedThings(items) {
  const out = [];
  for (const it of items) {
    if (it.given || !(it.quantity > 0) || !Array.isArray(it.things)) continue;
    for (const t of it.things) {
      if (!THING_KINDS.includes(t?.kind) || !t.uuid) continue;
      if (t.activation === "equipped" && !it.equipped) continue;
      out.push({ key: thingKey(it.id, t.id), item: it.id, thing: t });
    }
  }
  return out;
}

/**
 * wanted (above) · have: [{ key, docId, type: "Item" | "ActiveEffect" }] (documents marked as given by an item)
 * → { add: [wanted entry], remove: [have entry] }. One key can own several documents (a skill comes with its moves).
 */
export function thingsDiff(wanted, have) {
  const want = new Set(wanted.map((w) => w.key));
  const seen = new Set(have.map((h) => h.key));
  // One copy per gift: a second copy (two clients synced the same character at the same moment) goes again.
  const kept = new Set();
  const remove = have.filter((h) => {
    if (!want.has(h.key)) return true;
    if (h.move) return false; // a given branch's moves share its key; they go with their branch
    if (kept.has(h.key)) return true;
    kept.add(h.key);
    return false;
  });
  return { add: wanted.filter((w) => !seen.has(w.key)), remove };
}
