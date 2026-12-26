import { MODULE_ID } from "../../data/module.mjs";
import { readPlayedRules } from "../../core/items/played.mjs";
import { canUse, chargeState } from "../../core/items/uses.mjs";
import { costsShort, costText, paysSomething } from "../../core/items/roll-plan.mjs";
import { itemPlus } from "../../core/items/live.mjs";
import { groupLine } from "../../core/items/group-view.mjs";
import { groupsOf, starterGroups } from "../../core/items/groups.mjs";
import { whyText } from "../base/use-why.mjs";
import { formulaSays } from "../base/formula-context.mjs";
import { tollOf, tollCheck, lockedOut } from "../../core/items/charge-rules.mjs";

/**
 * What a hotbar slot says about its item right now (board 127 A): turns to wait, what it costs, whether it can be paid,
 * and why it can't be used. Read only: the use itself still decides (services/item-use).
 * deps: { look(item, rules) → { rules, block } (services/item-use), limits() → the limits service | null, numbersOf(actor) → dice numbers | null, L(key) }
 */
export function createSlotState({ look = (_item, rules) => ({ rules, block: null }), limits = () => null, numbersOf = () => null, L = (k) => k }) {
  const flagsOf = (item) => item?._source?.flags?.[MODULE_ID];
  // These change the price as it is paid, so the bar never calls such an item too expensive.
  const priceMoves = (rules) => ["overcast", "combo", "mastery"].some((k) => itemPlus(rules, k));

  /** Every roll that starts a turn: [{ id, name, dice, cost, costColor, short, lit, test }]. resources: progression.state(actor).resources */
  function rollsOf(item, rules, resources) {
    const usage = flagsOf(item)?.usage;
    const res = (id) => resources.find((r) => r.id === id) ?? null;
    const have = (id) => ({ value: res(id)?.value ?? Infinity, max: res(id)?.max ?? Infinity });
    const numbers = item.actor ? numbersOf(item.actor) : null;
    return starterGroups(groupsOf(rules)).map((g) => {
      const line = groupLine(rules, g, { numbers, L, resourceLabel: (id) => res(id)?.label ?? id, postWords: formulaSays });
      const pay = (g.costs ?? []).filter(paysSomething);
      return {
        id: g.id, name: line.name, dice: [line.dice, line.post, line.vs].filter(Boolean).join(" "), cost: line.cost, price: pay.length ? costText(pay[0], L) : "",
        costColor: pay.length ? res(pay[0].resource)?.color ?? "" : "", short: (!priceMoves(rules) && costsShort(pay, have)) || !tollCheck(rules, usage, tollOf(rules, g).n).ok, toll: rules.uses ? tollOf(rules, g).n : 0, rolls: g.dice.length > 0, lit: g.rollMode ?? "normal", test: Boolean(g.against) && g.against.kind !== "none"
      };
    });
  }

  /** → { wait, active, charges, rolls, price, block: { kind: "wait" | "empty" | "cost" | "off", text } | null } */
  function stateOf(item, { group = null, resources = [] } = {}) {
    const flags = flagsOf(item);
    const own = readPlayedRules(flags);
    if (!own) return { wait: 0, active: false, charges: null, rolls: [], price: null, block: null };
    // As this copy plays: upgraded, grown, mastered.
    const { rules, block: stop } = look(item, own);
    const lim = limits();
    const rolls = rollsOf(item, rules, resources);
    const mine = group ? rolls.filter((r) => r.id === group) : rolls;
    const active = lim?.isOn?.(item) === true;
    const wait = lim?.wait(item, rules) ?? 0;
    const cs = chargeState(rules, flags?.usage);
    const say = (res, kind) => ({ kind, text: whyText(res, L) });
    const block = () => {
      if (active) return null;
      const may = canUse({ rules, usageFlag: flags?.usage, owned: item.isOwner !== false, quantity: item._source?.system?.quantity ?? 1, broken: flags?.broken === true, charges: false });
      const out = may.ok ? lockedOut(rules, flags?.usage, groupsOf(rules).filter((g) => (group ? g.id === group : mine.some((r) => r.id === g.id)))) : null;
      if (out) return say(out, "empty");
      if (!may.ok) return say(may, "off");
      if (stop) return say(stop, wait > 0 ? "wait" : "off");
      if (mine.length && mine.every((r) => r.short)) return { kind: "cost", text: L("BUXA.Hotbar.Short").replace("{cost}", mine[0].cost) };
      return null;
    };
    const paid = mine.length === 1 && mine[0].price ? { text: mine[0].price, color: mine[0].costColor } : null;
    return { wait, active, charges: cs.limited ? { remaining: cs.remaining, max: cs.max } : null, rolls, price: paid, block: block() };
  }
  return { stateOf };
}
