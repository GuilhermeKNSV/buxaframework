import { MODULE_ID } from "../data/module.mjs";
import { readNpc, parseOverride, withOverride, withKind } from "../core/npc/npc.mjs";

/**
 * NPC kind and GM overrides (M7; spec sheets R16, R20–R26, R34; kinds owner 2026-11-14). GM only: the UI hides the
 * tools, this service refuses, and a pre-update guard (main) refuses other clients' writes to the flag, macros included.
 * deps: { gateway, isGM() }
 */
export function createNpc({ gateway, isGM }) {
  const flagOf = (actor) => actor._source?.flags?.[MODULE_ID]?.npc;
  const isNpc = (actor) => actor?.type === "npc";
  // Through updateFlag: a cleared override (a key removed) is sent as a deletion; a plain merge would keep the old one.
  // produce(cur) runs on the latest stored flag, so overlapping edits (kind + an override) never undo each other.
  const write = (actor, produce, action) => gateway.updateFlag(actor, "npc", produce, { context: { action } });

  return {
    isNpc,
    read: (actor) => readNpc(flagOf(actor)),
    /** "npc" | "boss" | "mob" for an NPC; null for other actors. */
    kindOf: (actor) => (isNpc(actor) ? readNpc(flagOf(actor)).kind : null),
    async setKind(actor, kind) {
      if (!isGM()) return { ok: false, reason: "not-allowed" };
      return write(actor, (cur) => withKind(cur, kind), "npc-kind");
    },
    /** One attribute's override form (strings as typed). A bad field rejects the whole save (R24). */
    async setOverride(actor, attrId, input) {
      if (!isGM()) return { ok: false, reason: "not-allowed" };
      const parsed = parseOverride(input);
      if (!parsed.ok) return { ok: false, reason: "bad-field", field: parsed.field };
      return write(actor, (cur) => withOverride(cur, attrId, parsed.value), "npc-override");
    },
    async clearOverride(actor, attrId) {
      if (!isGM()) return { ok: false, reason: "not-allowed" };
      return write(actor, (cur) => withOverride(cur, attrId, {}), "npc-override");
    },
    initialFlag: () => withKind(undefined, "npc")
  };
}
