/**
 * Effects attached to an item (M5-6; spec effects R3, R19; owner answers 2026-11-09). Pure.
 * rules.attached = [{ id, uuid (the effect's world item), when: "use" | "equipped" | "trigger" | "show", target: "self" | "targeted" | "ask",
 *   chance?: 1..100 (on use: rolled before anything is spent), groups?: [groupId] (on use: only when one of these dice groups is used) }]
 * "equipped" effects are on while the item is worn and always affect the wearer.
 * "trigger" (2026-12-12): applied only by a dice group's trigger ("When the dice… → Apply effect").
 */
import { isPlainObject } from "../deep.mjs";
import { scopeErrors } from "../items/scope.mjs";

// Owner 2026-11-29: "show" = listed on the item only, never applied by Buxa (the table applies it by hand).
export const ATTACH_WHEN = Object.freeze(["use", "equipped", "trigger", "show"]);
export const ATTACH_TARGET = Object.freeze(["self", "targeted", "ask"]);
export const ATTACH_LIMIT = 12;

export const newAttachment = (id, uuid) => ({ id, uuid, when: "use", target: "self" });

export function validateAttached(rules, err) {
  const list = rules.attached;
  if (list === undefined || list === null) return;
  if (!Array.isArray(list)) return err("attached", "a list of effects");
  if (list.length > ATTACH_LIMIT) err("attached", `up to ${ATTACH_LIMIT} effects`);
  const seen = new Set();
  list.forEach((a, i) => {
    const f = `attached.${i}`;
    if (!isPlainObject(a)) return err(f, "an attached effect");
    if (typeof a.id !== "string" || !a.id) err(`${f}.id`, "an id");
    else if (seen.has(a.id)) err(`${f}.id`, "used twice");
    else seen.add(a.id);
    if (typeof a.uuid !== "string" || !a.uuid) err(`${f}.uuid`, "pick an effect");
    if (!ATTACH_WHEN.includes(a.when)) err(`${f}.when`, "on use, while equipped, from dice or show only");
    if (!ATTACH_TARGET.includes(a.target)) err(`${f}.target`, "self, targeted tokens or ask");
    if (a.chance !== undefined && !(Number.isInteger(a.chance) && a.chance >= 1 && a.chance <= 100)) err(`${f}.chance`, "1 to 100 %");
    if (a.win !== undefined && typeof a.win !== "boolean") err(`${f}.win`, "on or off");
    scopeErrors(a, f, err);
  });
}

export const attachedOf = (rules, when) => (Array.isArray(rules?.attached) ? rules.attached.filter((a) => a.when === when) : []);

/** Attachments a use or a dice trigger may land (a card waiting for the GM's Apply looks them up by id). */
export const landableOf = (rules) => (Array.isArray(rules?.attached) ? rules.attached.filter((a) => a.when === "use" || a.when === "trigger" || a.when === "show") : []);

/**
 * Who an on-use effect lands on. user: the acting actor's uuid; targeted: actor uuids of the user's targeted tokens;
 * picked: answer of the picker for "ask" (null = closed without choosing).
 * → { ok, targets: [uuid] } | { ok: false, reason: "no-target" | "cancelled" }
 */
export function resolveTargets(attachment, { self, targeted = [], picked = undefined }) {
  if (attachment.target === "self") return { ok: true, targets: [self] };
  if (attachment.target === "targeted") {
    const targets = [...new Set(targeted)];
    return targets.length ? { ok: true, targets } : { ok: false, reason: "no-target" };
  }
  if (picked === null) return { ok: false, reason: "cancelled" };
  const targets = [...new Set(picked ?? [])];
  return targets.length ? { ok: true, targets } : { ok: false, reason: "no-target" };
}

/**
 * Owner 2026-12-14: an effect picked right in a dice group's "Apply effect" — attached to the item as "show only" when it
 * is not on the item yet (worn effects never land from a use, so a worn one gets its own show-only copy), then added to
 * that group's list. → { draft, reason } (reason: "full" | "already" | "no-group" when nothing changed)
 */
export function attachForApply(draft, groupIndex, uuid, newId, { maxApply = 4 } = {}) {
  const groups = Array.isArray(draft.groups) ? draft.groups : [];
  const g = groups[groupIndex];
  if (!g) return { draft, reason: "no-group" };
  const attached = Array.isArray(draft.attached) ? draft.attached : [];
  const have = g.apply?.effects ?? [];
  let att = attached.find((a) => a.uuid === uuid && a.when !== "equipped");
  if (att && have.includes(att.id)) return { draft, reason: "already" };
  if (have.length >= maxApply) return { draft, reason: "full" };
  let nextAttached = attached;
  if (!att) {
    if (attached.length >= ATTACH_LIMIT) return { draft, reason: "full" };
    att = { ...newAttachment(newId(), uuid), when: "show" };
    nextAttached = [...attached, att];
  }
  const apply = { count: g.apply?.count ?? 1, effects: [...have, att.id] };
  return { draft: { ...draft, attached: nextAttached, groups: groups.map((x, i) => (i === groupIndex ? { ...x, apply } : x)) }, reason: null };
}
