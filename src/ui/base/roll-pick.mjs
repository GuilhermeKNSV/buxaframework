import { openItemMenu } from "./item-menu.mjs";
import { diceStatsOf, worldProgression } from "./formula-context.mjs";
import { costsShort } from "../../core/items/roll-plan.mjs";
import { groupLine } from "../../core/items/group-view.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { MODULE_ID } from "../../data/module.mjs";

/**
 * "Pick a group" (board 119 A): the Use menu lists the item's dice groups that start a turn (follow-ups come as a pill
 * above the hotbar). A group whose cost the character cannot pay is greyed. A group with "spend more" lists each
 * amount ("+2 Mana · +2d6"). Opens beside the mouse (or the middle of the screen).
 * → Promise<{ group, more } | null>
 */
let lastPointer = null;
globalThis.addEventListener?.("pointerdown", (e) => { lastPointer = { x: e.clientX, y: e.clientY }; }, true);

export async function pickRoll(env, item, groups, { anchor = null } = {}) {
  const L = (k, d) => { const v = env.game?.i18n?.localize?.(k); return v && v !== k ? v : d ?? k; };
  const actor = item.actor;
  const numbers = actor ? diceStatsOf(actor) : null;
  const cfg = worldProgression();
  const rules = readItemRules(item?._source?.flags?.[MODULE_ID]?.item) ?? {};
  const resourceLabel = (id) => cfg?.resources?.find?.((r) => r.id === id)?.label ?? id;
  // Unknown values (no actor, no such resource) never grey a group out.
  const resField = (id, field) => {
    try { return actor ? (numbers?.formula?.resolve({ kind: "r", id, field }) ?? Infinity) : Infinity; } catch { return Infinity; }
  };
  const have = (id) => ({ value: resField(id, null), max: resField(id, "max") });
  const entries = [];
  for (const g of groups) {
    const line = groupLine(rules, g, { numbers, L: (k) => L(k), resourceLabel });
    const short = costsShort(g.costs ?? [], have);
    entries.push({ key: `${g.id}|0`, label: line.name, icon: "roll", detail: [line.dice, line.post, line.vs, line.cost, short ? L("BUXA.RollPick.Short", "not enough") : ""].filter(Boolean).join(" · "), disabled: short });
    for (let n = 1; g.upTo && n <= g.upTo.max; n++) {
      const extra = [...(g.costs ?? []), { resource: g.upTo.resource, amount: n * (g.upTo.per ?? 1) }];
      const [c, f] = String(g.upTo.dice ?? "1d6").split("d").map(Number);
      entries.push({ key: `${g.id}|${n}`, label: `   + ${n * (g.upTo.per ?? 1)} ${resourceLabel(g.upTo.resource)}`, detail: `+${c * n}d${f}`, disabled: costsShort(extra, have) });
    }
  }
  const p = lastPointer ?? { x: (env.window?.innerWidth ?? 800) / 2, y: (env.window?.innerHeight ?? 600) / 2 };
  const at = anchor ?? { left: p.x, right: p.x, top: p.y, bottom: p.y, width: 0, height: 0 };
  const key = await openItemMenu({ doc: env.document, anchor: at, title: item.name, subtitle: L("BUXA.RollPick.Title", "Pick a roll"), entries });
  if (key === null || key === undefined) return null;
  const [group, more] = String(key).split("|");
  return { group, more: Number(more) || 0 };
}
