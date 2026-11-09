import { MODULE_ID } from "../data/module.mjs";
import { canUse, spendOne, recharge as rechargeUsage, exhaustOutcome, readUsed } from "../core/items/uses.mjs";
import { resolveDice } from "../core/items/dice.mjs";
import { rollableDice } from "../core/items/template.mjs";
import { runTransaction } from "./transactions.mjs";

/**
 * The one item-use pipeline (ADR 0012, spec R19–R26):
 *   preflight → spend one charge (revision-checked) → roll → post to chat → on-empty action.
 * - One click counts once: a second use of the same item on this client waits for the first.
 * - Before every write the item is re-read; a write based on old data retries once, then gives up.
 * - If the roll fails after spending, only our own spend is undone, and only if nobody changed it since.
 * - A failed chat post only warns; it never takes the use back (R22).
 * Known limit (docs/KNOWN_PITFALLS.md): two different users pressing Use on the same shared item in the
 * same instant can both pass, because Foundry has no cross-client compare-and-swap.
 *
 * deps: { gateway, roll(formula) → Promise<{ total, formula }>, postChat(item, result) → Promise,
 *         deleteItem(item) → Promise, createTransformed(item, uuid) → Promise<created item>, journal, logger }
 */
export function createItemUse({ gateway, roll, postChat, deleteItem, createTransformed, journal, logger }) {
  const busy = new Set();

  const usageOf = (item) => item._source?.flags?.[MODULE_ID]?.usage;
  const quantityOf = (item) => item._source?.system?.quantity ?? 1;

  async function spend(item, rules) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const current = usageOf(item);
      const check = canUse({ rules, usageFlag: current, owned: item.isOwner !== false, quantity: quantityOf(item) });
      if (!check.ok) return check;
      if (!rules.uses) return { ok: true, before: current, after: null };
      const res = await gateway.updateFlag(item, "usage", (cur) => spendOne(rules, cur), { expectedRev: current?.rev ?? 0, context: { action: "item-use" } });
      if (res.ok) return { ok: true, before: current, after: res.value };
      if (res.reason !== "stale") return { ok: false, reason: "write-failed" };
    }
    return { ok: false, reason: "busy" };
  }

  async function undoSpend(item, spent) {
    if (!spent.after) return true;
    const res = await gateway.updateFlag(
      item, "usage",
      (cur) => ({ ...cur, used: Math.max(0, readUsed(cur) - 1) }),
      { expectedRev: spent.after.rev, context: { action: "item-use-undo" } }
    );
    if (!res.ok) logger?.userError(`Could not give back the charge on "${item.name}": it changed meanwhile.`);
    return res.ok;
  }

  async function applyExhaust(item, rules, usageAfter) {
    const outcome = exhaustOutcome(rules, usageAfter, { holdsContents: false });
    if (outcome.action === "destroy-one") {
      const qty = quantityOf(item);
      if (qty > 1) {
        await gateway.update(item, { system: { quantity: qty - 1 } });
        await gateway.updateFlag(item, "usage", (cur) => ({ ...cur, used: 0 }));
      } else {
        await deleteItem(item);
      }
    }
    if (outcome.action === "transform") {
      // Create the new item first; only then remove (or reduce) the old one. Any failure undoes what was done.
      const qty = quantityOf(item);
      const result = await runTransaction("item-transform", [
        {
          name: "create replacement",
          run: () => createTransformed(item, outcome.to),
          undo: (_ctx, created) => deleteItem(created)
        },
        qty > 1
          ? {
              name: "reduce stack",
              run: async () => {
                const res = await gateway.update(item, { system: { quantity: qty - 1 } });
                if (!res.ok) throw new Error("could not reduce the stack");
                await gateway.updateFlag(item, "usage", (cur) => ({ ...cur, used: 0 }));
              },
              undo: () => gateway.update(item, { system: { quantity: qty } })
            }
          : { name: "remove original", run: () => deleteItem(item) }
      ], { journal, logger });
      if (!result.ok) {
        logger?.userError(`"${item.name}" could not turn into its new form; it stays as it is.`);
        return { action: "disable", failed: "transform" };
      }
    }
    return outcome;
  }

  /** @returns {Promise<{ok:boolean, reason?:string, result?:object, outcome?:object}>} */
  async function use(item, rules, { stats = null } = {}) {
    if (busy.has(item.uuid)) return { ok: false, reason: "already-using" };
    busy.add(item.uuid);
    try {
      const spent = await spend(item, rules);
      if (!spent.ok) return spent;

      let result = null;
      // Only Revealed dice can be rolled, from any path (items R90).
      const entry = rollableDice(rules)[0];
      if (entry) {
        const r = resolveDice(entry, stats);
        if (!r.known) {
          await undoSpend(item, spent);
          return { ok: false, reason: "dice-unresolved" };
        }
        const one = `${r.count}d${r.faces}${r.flat ? (r.flat > 0 ? `+${r.flat}` : `${r.flat}`) : ""}`;
        const formula = entry.rollMode === "advantage" ? `{${one},${one}}kh` : entry.rollMode === "disadvantage" ? `{${one},${one}}kl` : one;
        try {
          result = await roll(formula);
        } catch (error) {
          logger?.error("item roll failed", error);
          await undoSpend(item, spent);
          return { ok: false, reason: "roll-failed" };
        }
      }

      try {
        await postChat(item, result);
      } catch (error) {
        logger?.warn(`chat card for "${item.name}" failed; the use still counts`, error);
      }

      const outcome = spent.after ? await applyExhaust(item, rules, spent.after) : { action: "none" };
      return { ok: true, result, outcome };
    } finally {
      busy.delete(item.uuid);
    }
  }

  /** Free recharge (button). Paying a resource arrives with resources (M3). */
  async function rechargeItem(item, rules) {
    const current = usageOf(item);
    const next = rechargeUsage(rules, current);
    if (!next.ok) return next;
    const res = await gateway.updateFlag(item, "usage", () => next.usage, { expectedRev: current?.rev ?? 0, context: { action: "item-recharge" } });
    return res.ok ? { ok: true } : { ok: false, reason: res.reason === "stale" ? "busy" : "write-failed" };
  }

  return { use, recharge: rechargeItem };
}
