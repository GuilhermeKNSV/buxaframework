import { openItemMenu } from "./item-menu.mjs";
import { diceStatsOf, worldProgression } from "./formula-context.mjs";
import { resolveDice } from "../../core/items/dice.mjs";
import { rollName } from "../../core/items/roll-plan.mjs";

/**
 * "Pick one" (board 92): an item with several rolls asks which to make — or all of them. Rolls whose cost the
 * character cannot pay are greyed. Opens beside the mouse (or the middle of the screen).
 * → Promise<index | "all" | null>
 */
let lastPointer = null;
globalThis.addEventListener?.("pointerdown", (e) => { lastPointer = { x: e.clientX, y: e.clientY }; }, true);

export async function pickRoll(env, item, entries, { anchor = null } = {}) {
  const L = (k, d) => { const v = env.game?.i18n?.localize?.(k); return v && v !== k ? v : d; };
  const actor = item.actor;
  const numbers = actor ? diceStatsOf(actor) : null;
  const cfg = worldProgression();
  const resLabel = (id) => cfg?.resources?.find?.((r) => r.id === id)?.label ?? id;
  const resValue = (id) => {
    try { return actor ? (diceStatsOf(actor)?.formula?.resolve({ kind: "r", id }) ?? Infinity) : Infinity; } catch { return Infinity; }
  };
  const list = entries.map((e, i) => {
    const r = resolveDice(e, numbers);
    const cost = e.cost?.amount > 0 ? `${e.cost.amount} ${resLabel(e.cost.resource)}` : "";
    const short = e.cost?.amount > 0 && resValue(e.cost.resource) < e.cost.amount;
    return { key: String(i), label: rollName(e, i), icon: "roll", detail: [r.formula, cost, short ? L("BUXA.RollPick.Short", "not enough") : ""].filter(Boolean).join(" · "), disabled: short };
  });
  const p = lastPointer ?? { x: (env.window?.innerWidth ?? 800) / 2, y: (env.window?.innerHeight ?? 600) / 2 };
  const at = anchor ?? { left: p.x, right: p.x, top: p.y, bottom: p.y, width: 0, height: 0 };
  const key = await openItemMenu({
    doc: env.document, anchor: at, title: item.name, subtitle: L("BUXA.RollPick.Title", "Pick a roll"),
    entries: [...list, "-", { key: "all", label: L("BUXA.RollPick.All", "All of them"), icon: "roll", detail: L("BUXA.RollPick.AllHint", "each on its own") }]
  });
  if (key === null || key === undefined) return null;
  return key === "all" ? "all" : Number(key);
}
