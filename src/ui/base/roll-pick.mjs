import { openItemMenu } from "./item-menu.mjs";
import { diceStatsOf, worldProgression } from "./formula-context.mjs";
import { resolveDice } from "../../core/items/dice.mjs";
import { rollName, costText, costsShort, costParts, paysSomething } from "../../core/items/roll-plan.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { MODULE_ID } from "../../data/module.mjs";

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
  const rules = readItemRules(item?._source?.flags?.[MODULE_ID]?.item);
  const resLabel = (id) => cfg?.resources?.find?.((r) => r.id === id)?.label ?? id;
  // Unknown values (no actor, no such resource) never grey a roll out.
  const resField = (id, field) => {
    try { return actor ? (numbers?.formula?.resolve({ kind: "r", id, field }) ?? Infinity) : Infinity; } catch { return Infinity; }
  };
  const list = entries.map((e, i) => {
    const r = resolveDice(e, numbers);
    const pays = paysSomething(e.cost);
    // Worked out like the use pays it (a number, % of now or of total, half); a roll cost never greys out.
    const cost = pays ? `${costText(e.cost, (k) => L(k, k))} ${resLabel(e.cost.resource)}` : "";
    // Added to the item's own cost (unless this roll replaces it), like the use pays them.
    const short = costsShort(costParts(rules ?? {}, [e]), (id) => ({ value: resField(id, null), max: resField(id, "max") }));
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
