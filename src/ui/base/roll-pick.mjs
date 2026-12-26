import { openItemMenu, readPick, modWords } from "./item-menu.mjs";
import { diceStatsOf, worldProgression } from "./formula-context.mjs";
import { costsShort } from "../../core/items/roll-plan.mjs";
import { itemPlus } from "../../core/items/live.mjs";
import { groupLine } from "../../core/items/group-view.mjs";
import { formulaSays } from "./formula-context.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { CHARGES, tollOf, tollCheck } from "../../core/items/charge-rules.mjs";
import { tollWords } from "../sheets/charge-says.mjs";

/**
 * "Pick a group" (board 119 A): the Use menu lists the item's dice groups that start a turn (follow-ups come as a pill
 * above the hotbar). A group whose cost the character cannot pay is greyed. A group with "spend more" lists each
 * amount ("+2 Mana · +2d6"). Opens beside the mouse (or the middle of the screen).
 * Each roll has Adv · Dis · + beside it, as in the right-click menu (board 127).
 * → Promise<{ group, more, rollMode, bonus } | null>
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
  // Overcast, a free combo and mastery change what it costs: the use itself decides then (services/skill-live).
  const open = ["overcast", "combo", "mastery"].some((k) => itemPlus(rules, k));
  // Charges (2026-12-24): what the roll takes is written beside it when rolls differ, and greyed when there are too few.
  const usage = item?._source?.flags?.[MODULE_ID]?.usage;
  const noCharge = (g, n = 0) => !tollCheck(rules, usage, tollOf(rules, g, n).n).ok;
  const isShort = (costs) => !open && costsShort(costs, have);
  const words = modWords((k) => L(k));
  const entries = [];
  for (const g of groups) {
    const line = groupLine(rules, g, { numbers, L: (k) => L(k), resourceLabel, postWords: formulaSays });
    const short = isShort(g.costs ?? []) || noCharge(g);
    const toll = tollWords(rules, g, { localize: (k) => L(k), format: (k, d) => env.game.i18n.format(k, d) });
    entries.push({ key: `${g.id}|0`, label: line.name, detail: [[line.dice, line.post, line.vs].filter(Boolean).join(" "), line.cost, toll].filter(Boolean).join(" · "), short: short ? L("BUXA.RollPick.Short", "not enough") : "", disabled: short, mods: g.dice?.length ? { lit: g.rollMode ?? "normal", words } : null });
    for (let n = 1; g.upTo && n <= g.upTo.max; n++) {
      const own = g.upTo.resource === CHARGES;
      const extra = [...(g.costs ?? []), ...(own ? [] : [{ resource: g.upTo.resource, amount: n * (g.upTo.per ?? 1) }])];
      const [c, f] = String(g.upTo.dice ?? "1d6").split("d").map(Number);
      entries.push({ key: `${g.id}|${n}`, label: `   + ${n * (g.upTo.per ?? 1)} ${own ? L(n === 1 ? "BUXA.Charges.WordOne" : "BUXA.Charges.Word") : resourceLabel(g.upTo.resource)}`, detail: `+${c * n}d${f}`, disabled: isShort(extra) || noCharge(g, n) });
    }
  }
  const p = lastPointer ?? { x: (env.window?.innerWidth ?? 800) / 2, y: (env.window?.innerHeight ?? 600) / 2 };
  const at = anchor ?? { left: p.x, right: p.x, top: p.y, bottom: p.y, width: 0, height: 0 };
  const key = await openItemMenu({ doc: env.document, anchor: at, title: item.name, subtitle: L("BUXA.RollPick.Title", "Pick a roll"), entries, wide: true });
  if (key === null || key === undefined) return null;
  const pick = readPick(String(key));
  const [group, more] = pick.key.split("|");
  return { group, more: Number(more) || 0, rollMode: pick.rollMode, bonus: pick.bonus };
}
