import { resolveDice } from "../core/items/dice.mjs";
import { discoveryOf } from "../core/items/template.mjs";
import { parseFormula, evaluate, describe, lastName } from "../core/formula/formula.mjs";
import { rowsOf } from "../core/items/groups.mjs";
import { CHARGES } from "../core/items/charge-rules.mjs";
import { rowText, groupRolls, outcomeOf, fires, rawOf, nextOffers, extraDice, chosenActions, marginOf } from "../core/items/group-roll.mjs";
import { heldTotal, matchOf } from "../core/items/flows.mjs";
import { paysSomething, rollName } from "../core/items/roll-plan.mjs";
import { applyOnce, bonusText } from "../core/items/actions.mjs";
import { boostFormula } from "../core/categories/categories.mjs";

/**
 * One use of a dice group (board 119 A), for services/item-use. Nothing is paid here; item-use pays, then rolls.
 * deps: { roll(formula) → Roll, statsOf(actor), resources?, effects?: { prepareUse, runUse }, targets() → [actor], logger }
 */
export function createGroupRun({ roll, statsOf = () => null, resources = null, effects = null, targets = () => [], logger = null, random = Math.random, adjust = null }) {
  /** The number of an equation for this actor; last: { total, raw } of the roll a follow-up came after. */
  function equation(text, numbers, last) {
    const p = parseFormula(text ?? "");
    if (!p.ok || !p.ast) return { value: 0, steps: "" };
    const resolve = (r) => (r.kind === "l" ? Number(last?.[r.id] ?? 0) : numbers?.formula?.resolve?.(r) ?? 0);
    const v = evaluate(p.ast, resolve);
    const nameOf = (r) => (r.kind === "l" ? lastName(r.id) : numbers?.formula?.nameOf?.(r) ?? r.id);
    return { value: Number.isFinite(v) ? Math.floor(v + 1e-9) : 0, steps: describe(p.ast, nameOf, resolve) };
  }

  /**
   * What a use of this group will roll and pay. o: { numbers, once, more (spend-more points), last, boost }
   * → { ok, rows, rolls, costs: [cost], label } | { ok: false, reason }
   */
  function prepare(item, rules, group, { numbers = null, once = null, more = 0, last = null, boost = null, auto = "" } = {}) {
    let entries = rowsOf(rules, group).filter((e) => discoveryOf(e) === "revealed");
    if (once) entries = applyOnce(entries, once);
    const hitOn = group.combine === "hits" ? group.hitOn ?? 5 : null;
    const up = (e, t) => (boost ? boostFormula(t, boost.forPurpose(e.purpose ?? "damage")) : t);
    const rows = [];
    for (const [i, e] of entries.entries()) {
      const r = resolveDice(e, numbers);
      if (!r.known) return { ok: false, reason: "dice-unresolved" };
      rows.push({ e, r, text: up(e, rowText(e, r, hitOn, entries.length > 1 || group.combine === "each", group.combine === "keep" ? group.keepN ?? 1 : null)) + (i === 0 ? bonusText(once) : ""), label: rollName(e, i) });
    }
    const post = group.post ? { ...equation(group.post, numbers, last), label: group.name } : { value: 0, label: "" };
    const n = group.upTo ? Math.max(0, Math.min(group.upTo.max ?? 1, Math.floor(more) || 0)) : 0;
    const g = once?.rollMode && !entries.length ? { ...group, rollMode: once.rollMode } : group;
    const rolls = groupRolls(g, rows, { post, extra: [extraDice(group.upTo, n), auto].filter(Boolean).join(" + ") });
    const costs = [...(group.costs ?? []).filter(paysSomething), ...(n && group.upTo.resource !== CHARGES ? [{ resource: group.upTo.resource, kind: "flat", amount: n * (group.upTo.per ?? 1) }] : [])];
    return { ok: true, rows, rolls, costs, post, more: n };
  }

  /** The target's counter roll (against: target): its dice plus its equation, with the target's own numbers. */
  async function counter(group) {
    const a = group.against;
    if (a?.kind !== "target") return null;
    const target = targets()[0] ?? null;
    if (!target) return { none: true };
    const eq = a.post ? equation(a.post, statsOf(target), null) : { value: 0 };
    const formula = `${a.count ?? 1}d${a.faces ?? 20}${eq.value ? (eq.value > 0 ? ` + ${eq.value}` : ` - ${-eq.value}`) : ""}`;
    const r = await roll(formula);
    return { roll: r, total: r?.total ?? 0, name: target.name ?? "" };
  }

  /**
   * Rolls the prepared group. → { results: [{ roll, total, raw, label }], won, fired: [trigger], against, offers }
   */
  async function rollPrepared(group, plan, { skipTest = false } = {}) {
    const results = [];
    for (const r of plan.rolls) {
      let rolled = await roll(r.formula);
      const open = rolled?.total ?? 0;
      // A lowest or highest total: the difference is added to the roll, so the card shows it.
      const total = heldTotal(group, open);
      if (total !== open) rolled = adjust ? adjust(rolled, total - open) : { ...rolled, total };
      results.push({ roll: rolled, total, open, raw: rawOf(open, r), match: matchOf(rolled), label: r.label, span: r });
    }
    const vs = skipTest ? null : await counter(group);
    const against = skipTest ? { kind: "none" } : group.against;
    const won = results.length ? outcomeOf(results[0].total, against, vs?.total ?? null) : null;
    const margin = results.length ? marginOf(results[0].total, against, vs?.total ?? null) : null;
    const fired = [];
    for (const res of results) {
      for (const t of group.triggers ?? []) {
        if (fires(t, { total: t.on === "max" || t.on === "min" ? res.open : res.total, margin, match: res.match, raw: res.raw, rawMin: res.span.rawMin, rawMax: res.span.rawMax, flat: res.span.flat, won })) fired.push(t);
      }
    }
    const offers = nextOffers(group, { won, fired });
    return { results, won, vs, fired, offers, last: results[0] ? { total: results[0].total, raw: results[0].raw, margin: Math.max(0, margin ?? 0) } : null };
  }

  /**
   * What fired triggers do (besides offering a group): effects (an attached effect of the item, on its own target),
   * resources (the user's), double (the dice again, without modifiers), chat lines.
   * → { more: [{ roll, label }], changes: [{ resource, label, delta, ok }], effects: [result], notes: [text] }
   */
  async function act(item, rules, group, plan, fired, o = {}) {
    const out = { more: [], changes: [], effects: [], notes: [] };
    for (const t of fired) {
      for (const a of chosenActions(t, random)) {
        try {
          if (a.kind === "chat" && a.text) out.notes.push(a.text);
          else if (a.kind === "double") {
            const dice = plan.rows.filter((x) => (x.e.kind ?? "dice") === "dice").map((x) => `${x.r.count}d${x.r.faces}`).join(" + ");
            if (dice) out.more.push({ roll: await roll(dice), label: `${group.name} ×2`, purpose: plan.rows[0]?.e.purpose });
          } else if (a.kind === "resource" && item.actor && resources) {
            const res = await resources.change(item.actor, a.resource, a.amount);
            out.changes.push({ resource: a.resource, label: resources.get(item.actor, a.resource)?.label ?? a.resource, delta: a.amount, ok: res?.ok !== false });
          } else if (a.kind === "effect" && effects) {
            const att = (rules.attached ?? []).find((x) => x.id === a.attachment);
            if (!att) continue;
            // Owner 2026-12-13: it lands on whoever the group's pointer picked; with no pointer, on the tokens the user
            // targeted (a "Show only" effect has no target of its own, and must never land on the user by mistake).
            // `self` (2026-12-23): the user gets it, wherever the group points.
            const target = a.self === true ? { target: "self" } : o.picked?.length ? { target: "ask", picked: true } : att.when === "show" ? { target: "targeted" } : {};
            const prep = await effects.prepareUse(item, { ...rules, attached: [{ ...att, when: "use", ...target }] }, { picked: o.picked });
            if (prep.ok && prep.plan) out.effects.push(...((await effects.runUse(item, prep.plan)).results ?? []));
          }
        } catch (error) { logger?.warn("dice group trigger failed", error); }
      }
    }
    return out;
  }

  return { prepare, rollPrepared, act, equation };
}
