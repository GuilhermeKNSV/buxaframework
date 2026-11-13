import { MODULE_ID } from "../data/module.mjs";
import { readNpc, parseOverride, withOverride, withMode } from "../core/npc/npc.mjs";

/**
 * NPC mode and GM overrides (M7; spec sheets R16, R20–R26, R34). GM only: the UI hides the tools, this service
 * refuses, and a pre-update guard (main) refuses other clients' writes to the flag, macros included.
 * deps: { gateway, isGM(), defaultMode() }
 */
export function createNpc({ gateway, isGM, defaultMode = () => "quick" }) {
  const flagOf = (actor) => actor._source?.flags?.[MODULE_ID]?.npc;
  const isNpc = (actor) => actor?.type === "npc";
  // Through updateFlag: a cleared override (a key removed) is sent as a deletion; a plain merge would keep the old one.
  const write = (actor, next, action) => gateway.updateFlag(actor, "npc", () => next, { context: { action } });

  return {
    isNpc,
    read: (actor) => readNpc(flagOf(actor), defaultMode()),
    /** "quick" | "visual" for an NPC; null for other actors (always the full sheet). */
    modeOf: (actor) => (isNpc(actor) ? readNpc(flagOf(actor), defaultMode()).mode : null),
    async setMode(actor, mode) {
      if (!isGM()) return { ok: false, reason: "not-allowed" };
      return write(actor, withMode(flagOf(actor), mode, defaultMode()), "npc-mode");
    },
    /** One attribute's override form (strings as typed). A bad field rejects the whole save (R24). */
    async setOverride(actor, attrId, input) {
      if (!isGM()) return { ok: false, reason: "not-allowed" };
      const parsed = parseOverride(input);
      if (!parsed.ok) return { ok: false, reason: "bad-field", field: parsed.field };
      return write(actor, withOverride(flagOf(actor), attrId, parsed.value, defaultMode()), "npc-override");
    },
    async clearOverride(actor, attrId) {
      if (!isGM()) return { ok: false, reason: "not-allowed" };
      return write(actor, withOverride(flagOf(actor), attrId, {}, defaultMode()), "npc-override");
    },
    /** New NPCs start in the world's default mode (owner Q2). */
    initialFlag: () => withMode(undefined, defaultMode(), defaultMode())
  };
}
