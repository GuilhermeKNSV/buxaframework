import { MODULE_ID } from "../data/module.mjs";
import { readItemRules } from "../core/items/rules.mjs";

/**
 * An Effect dragged onto the map (M5-6; effects R34): on a token the user owns it becomes a condition on that
 * character; it is never placed on the ground as loot. deps: { env, effects: { dropCondition }, notify(kind, text) }
 */
export function createEffectDrops({ env, effects, notify }) {
  const L = (k) => env.game.i18n.localize(k);

  /** → true when the dropped data was an effect (handled here, whatever the outcome). */
  function onCanvasDrop(data) {
    if (data?.type !== "Item" || typeof data.uuid !== "string") return false;
    let item;
    try { item = env.foundry.utils.fromUuidSync(data.uuid); } catch { return false; }
    if (readItemRules(item?._source?.flags?.[MODULE_ID]?.item)?.kind !== "effect") return false;
    const tokens = (env.canvas?.tokens?.placeables ?? []).filter((t) => t.actor && t.bounds.contains(data.x, data.y));
    // Owner 2026-12-05: only the GM puts an effect on by dropping it.
    if (env.game.user?.isGM !== true) { notify("warn", L("BUXA.FxChip.Why.gm-drops")); return true; }
    const token = tokens.find((t) => t.actor.isOwner) ?? null;
    if (!token) {
      notify("warn", L(tokens.length ? "BUXA.FxChip.Why.not-allowed" : "BUXA.FxChip.DropOnToken"));
      return true;
    }
    effects.dropCondition(token.actor, data.uuid).then((res) => { if (!res.ok) notify("warn", L(`BUXA.FxChip.Why.${res.reason}`)); });
    return true;
  }

  return { onCanvasDrop };
}
