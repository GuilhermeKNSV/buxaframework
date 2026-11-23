/**
 * Who has a resource (owner 2026-11-23). Pure.
 * resource.holders = { mode: "all" | "some" | "none", actors: [actor id] }
 *   all: every character and NPC. some: the chosen actors. none: no one by default.
 *   In "some" and "none", an item or skill that "enables" the resource (rules.things, kind "resource") gives it to
 *   whoever wears it (or always carries it). Health is everyone's, always.
 * A resource saved before this existed has no holders: it stays everyone's (nothing disappears from a sheet).
 * New resources start with no one, so the GM picks on purpose; Health and Mana start with everyone.
 */
import { isPlainObject } from "../deep.mjs";

export const HOLDER_MODES = Object.freeze(["all", "some", "none"]);
export const HOLDER_LIMIT = 200;

export function holdersOf(res) {
  const h = res?.holders;
  if (!isPlainObject(h) || !HOLDER_MODES.includes(h.mode)) return { mode: "all", actors: [] };
  return { mode: h.mode, actors: Array.isArray(h.actors) ? h.actors.filter((a) => typeof a === "string" && a) : [] };
}

export function validateHolders(res, path, err) {
  if (res.holders === undefined) return;
  const h = res.holders;
  if (!isPlainObject(h) || !HOLDER_MODES.includes(h.mode)) return err(`${path}.holders.mode`, "everyone, chosen or no one");
  if (!Array.isArray(h.actors) || h.actors.length > HOLDER_LIMIT || h.actors.some((a) => typeof a !== "string" || !a)) err(`${path}.holders.actors`, `up to ${HOLDER_LIMIT} actors`);
  if (res.id === "hp" && h.mode !== "all") err(`${path}.holders.mode`, "Health is everyone's");
}

/** Does this actor have the resource? enabled: resource ids its worn items and skills enable. */
export function hasResource(res, actorId, enabled = new Set()) {
  if (res.id === "hp") return true;
  const h = holdersOf(res);
  if (h.mode === "all") return true;
  if (enabled.has(res.id)) return true;
  return h.mode === "some" && h.actors.includes(actorId);
}
