import { MODULE_ID } from "../../data/module.mjs";
import { readWallet, walletFlag } from "../../core/economy/economy.mjs";
import { useUpItem } from "../../services/tree-item-point.mjs";

/**
 * What a skill tree takes from, or counts in, the world (board 134): one item used up, money paid, quests finished.
 * → { takeItem(actor, uuids) → undo | false, chargeRefund(actor, refundCost) → undo | null, questsDone(uuids) → n,
 *     addMoney(actor, cur, n) }
 */
export function createTreeCosts({ env }) {
  const walletOf = (actor) => readWallet(actor._source?.flags?.[MODULE_ID]?.wallet);
  const addMoney = (actor, cur, n) => { const w = walletOf(actor); return actor.update({ [`flags.${MODULE_ID}.wallet`]: walletFlag({ ...w, [cur]: Math.max(0, (w[cur] ?? 0) + n) }) }); };

  /** Use up one item of the character that is one of these (or a copy of one). → the undo that gives it back */
  async function takeItem(actor, uuids) {
    const item = [...actor.items].find((x) => [x.uuid, x._source.flags?.[MODULE_ID]?.origin, x._source._stats?.compendiumSource].some((u) => u && uuids.includes(u)));
    if (!item) return false;
    try { return await useUpItem(actor, item); } catch (error) { console.error("Buxa | the item could not be used up", error); return false; }
  }

  async function chargeRefund(actor, cost) {
    if (cost.kind === "item") return (await takeItem(actor, [cost.uuid])) || null;
    if ((walletOf(actor)[cost.cur] ?? 0) < cost.amount) return null;
    await addMoney(actor, cost.cur, -cost.amount);
    return () => addMoney(actor, cost.cur, cost.amount);
  }

  const questOf = (doc) => { const j = doc?._source?.flags?.[MODULE_ID]?.journal; return j?.type === "quest" ? j.quest : null; };
  const questsDone = (uuids = []) => [...(env.game.journal ?? [])].filter((d) => questOf(d)?.status === "done" && (!uuids.length || uuids.includes(d.uuid))).length;

  return { takeItem, chargeRefund, questsDone, addMoney };
}
