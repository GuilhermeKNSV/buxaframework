/**
 * Effects attached to an item (M5-6; spec effects R3, R19; owner answers 2026-11-09). Pure.
 * rules.attached = [{ id, uuid (the effect's world item), when: "use" | "equipped", target: "self" | "targeted" | "ask" }]
 * "equipped" effects are on while the item is worn and always affect the wearer.
 */
import { isPlainObject } from "../deep.mjs";

// Owner 2026-11-29: "show" = listed on the item only, never applied by Buxa (the table applies it by hand).
export const ATTACH_WHEN = Object.freeze(["use", "equipped", "show"]);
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
    if (!ATTACH_WHEN.includes(a.when)) err(`${f}.when`, "on use, while equipped or show only");
    if (!ATTACH_TARGET.includes(a.target)) err(`${f}.target`, "self, targeted tokens or ask");
  });
}

export const attachedOf = (rules, when) => (Array.isArray(rules?.attached) ? rules.attached.filter((a) => a.when === when) : []);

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
