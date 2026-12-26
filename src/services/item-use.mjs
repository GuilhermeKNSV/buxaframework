import { scopeToGroup } from "../core/items/scope.mjs";
import { chanceHits } from "../core/items/stack-rows.mjs";
import { MODULE_ID } from "../data/module.mjs";
import { canUse, spendBy, exhaustOutcome, readUsed, freshUsed, restoreBy, unrestoreBy, buttonCost, chargeState } from "../core/items/uses.mjs";
import { tollOf, tollCheck, eventDelta, moveCharges, amountNow } from "../core/items/charge-rules.mjs";
import { aimsAt, moreDice, remembers } from "../core/items/flows.mjs";
import { createRollFlows } from "./roll-flows.mjs";
import { priceCosts, unmetNeed, partsOfCosts } from "../core/items/roll-plan.mjs";
import { boostCosts } from "../core/categories/categories.mjs";
import { groupsOf, starterGroups, rowsOf } from "../core/items/groups.mjs";
import { turnLimitReached, fires } from "../core/items/group-roll.mjs";
import { createGroupRun } from "./group-use.mjs";
import { discoveryOf } from "../core/items/template.mjs";
import { runTransaction } from "./transactions.mjs";
import { readPlacements } from "../core/inventory/board.mjs";
import { readBags, contentsOf } from "../core/storage/storage.mjs";
import { createItemStacks } from "./item-stacks.mjs";
import { foldLines } from "../core/effects/waiting.mjs";

/** A bag that still holds items is never destroyed or transformed when its charges run out (uses R: holdsContents). */
function holdsContents(item) {
  const actor = item?.parent;
  if (!actor || actor.documentName !== "Actor") return false;
  const bags = readBags(readPlacements(actor._source?.flags?.buxaframework?.inventory).bags);
  return contentsOf(bags, item.id).filter((id) => actor.items?.get?.(id)).length > 0;
}

/**
 * The one item-use pipeline (ADR 0012, spec R19–R26):
 *   preflight → spend its charges (revision-checked) → roll → post to chat → on-empty action.
 * - A roll says how many charges it takes and when (core/items/charge-rules): before it, or once it won or lost.
 * - One click counts once: a second use of the same item on this client waits for the first.
 * - Before every write the item is re-read; a write based on old data retries once, then gives up.
 * - If the roll fails after spending, only our own spend is undone, and only if nobody changed it since.
 * - A failed chat post only warns; it never takes the use back (R22).
 * Known limit (docs/KNOWN_PITFALLS.md): two different users pressing Use on the same shared item in the
 * same instant can both pass, because Foundry has no cross-client compare-and-swap.
 *
 * deps: { gateway, roll(formula) → Promise<{ total, formula }>, postChat(item, card) → Promise,
 *         deleteItem(item) → Promise, createTransformed(item, uuid) → Promise<created item>,
 *         transformInPlace?(item, uuid) → Promise (decision D2: same item, id, slot and contents kept),
 *         effects?: { prepareUse(item, rules) → { ok, plan } | { ok: false, reason }, runUse(item, plan) → { ok, results } }  (M5-6:
 *           attached effects land as one operation with the use; when none lands, the charge is given back, effects R19),
 *         resources?: { get(actor, id) → { value, max, label } | null, change(actor, id, delta) → Promise<{ ok }> },
 *         journal, logger }
 * The chat card follows the user's roll mode (items R76): postChat is given everything the card shows.
 */
export function createItemUse({ gateway, roll, adjust = null, postChat, deleteItem, createTransformed, transformInPlace = null, resources = null, effects = null, learnFrom = null, stackDocs = null, statsOf = null, pickRoll = null, catBoost = null, turnKey = null, targets = () => [], pickOnCanvas = null, random = Math.random, journal, logger }) {
  const busy = new Set();
  const groupRun = createGroupRun({ roll, statsOf: (a) => statsOf?.(a) ?? null, resources, effects, targets, logger, adjust });
  const flowRun = createRollFlows({ resources, roll, equation: groupRun.equation, random, logger });
  // A group is in the Use menu when it has no dice, or at least one of its dice rows is revealed (items R90).
  const isRollable = (rules, g) => !g.dice.length || rowsOf(rules, g).some((e) => discoveryOf(e) === "revealed");
  let offer = null;
  const groupGates = [];
  // Board 68 C: what the item does with stacks (needs, use up, give, if), around the use below.
  const stacks = effects?.list && stackDocs ? createItemStacks({ effects, docs: stackDocs, roll }) : null;
  // Board 59: an item that gives a skill tree point (set by the trees once they exist). fn(item) → result | null
  let treePoint = null;
  let pointCheck = null;

  const usageOf = (item, key = "usage") => item._source?.flags?.[MODULE_ID]?.[key];
  const quantityOf = (item) => item._source?.system?.quantity ?? 1;

  // n: how many charges; 0 still asks whether the item may be used at all.
  async function spend(item, rules, n = 1) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const current = usageOf(item);
      const check = canUse({ rules, usageFlag: current, owned: item.isOwner !== false, quantity: quantityOf(item), broken: item._source?.flags?.[MODULE_ID]?.broken === true, charges: false });
      if (!check.ok) return check;
      const may = tollCheck(rules, current, n);
      if (!may.ok) return may;
      if (!rules.uses || !n) return { ok: true, before: current, after: null };
      const res = await gateway.updateFlag(item, "usage", (cur) => spendBy(rules, cur, n), { expectedRev: current?.rev ?? 0, context: { action: "item-use" } });
      // A preUpdate hook that cancelled the write spent no charge: the use must not go ahead for free.
      if (res.ok && !res.cancelled) return { ok: true, before: current, after: res.value, n };
      if (res.cancelled) return { ok: false, reason: "write-failed" };
      if (res.reason !== "stale") return { ok: false, reason: "write-failed" };
    }
    return { ok: false, reason: "busy" };
  }

  async function undoSpend(item, spent) {
    if (!spent.after) return true;
    const res = await gateway.updateFlag(
      item, "usage",
      (cur) => ({ ...cur, used: Math.max(0, readUsed(cur) - (spent.n ?? 1)) }),
      { expectedRev: spent.after.rev, context: { action: "item-use-undo" } }
    );
    if (!res.ok) logger?.userError(`Could not give back the charge on "${item.name}": it changed meanwhile.`);
    return res.ok;
  }

  /** What the last charge does to the item. luck: 0..100, rolled once so the card and the item agree. */
  async function applyExhaust(item, rules, usageAfter, luck = random() * 100) {
    const outcome = exhaustOutcome(rules, usageAfter, { holdsContents: holdsContents(item), luck });
    if (outcome.action === "break") {
      const r = await gateway.update(item, { flags: { [MODULE_ID]: { broken: true } } }, { context: { action: "item-charges-broke" } });
      return r.ok && !r.cancelled ? outcome : { action: "disable", failed: "break" };
    }
    if (outcome.action === "destroy-one") {
      const qty = quantityOf(item);
      if (qty > 1) {
        // The charges reset only if one of the stack really went (else a free recharge, nothing used up).
        const r = await gateway.update(item, { system: { quantity: qty - 1 } });
        if (!r.ok || r.cancelled) return { action: "disable", failed: "destroy" };
        await gateway.updateFlag(item, "usage", (cur) => ({ ...cur, used: freshUsed(rules), turns: 0 }));
      } else {
        await deleteItem(item);
      }
    }
    if (outcome.action === "transform" && quantityOf(item) <= 1 && transformInPlace) {
      // Decision D2: the same item is rewritten (id, inventory spot and contents kept), its origin recorded, usage reset.
      let replace = false;
      try {
        await transformInPlace(item, outcome.to);
      } catch (error) {
        // A different item type cannot be rewritten in place: it is replaced below (new item, this one removed).
        if (error?.code !== "type") {
          logger?.userError(`"${item.name}" could not turn into its new form; it stays as it is.`, error);
          return { action: "disable", failed: "transform" };
        }
        replace = true;
      }
      if (!replace) return outcome;
    }
    if (outcome.action === "transform") {
      // A stack: one of them turns into a new item; the new one is created first, then the stack reduced.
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
                if (!res.ok || res.cancelled) throw new Error("could not reduce the stack");
                await gateway.updateFlag(item, "usage", (cur) => ({ ...cur, used: freshUsed(rules), turns: 0 }));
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

  const afterUse = [];
  const gates = [];
  const looks = [];
  let special = null;
  /** @returns {Promise<{ok:boolean, reason?:string, result?:object, outcome?:object}>} */
  // once (board 110 A, a right-click on an NPC action): advantage, disadvantage or a bonus on the first roll only.
  // Board 119 A: a use rolls one dice group. group: a group's id (a follow-up, a hotbar slot); more: "spend more"
  // points; from: where it was pressed (the "Pick a roll" menu opens there); last: { total, raw } of the roll a follow-up came after; skipTest: roll without the "against" part.
  async function use(item, rules, { stats = null, roll: rollChoice = null, once = null, group: groupId = null, more = null, last = null, skipTest = false, act = null, from = null } = {}) {
    if (busy.has(item.uuid)) return { ok: false, reason: "already-using" };
    busy.add(item.uuid);
    try {
      // Special rules (owner 2026-12-22): the rules this copy plays with (upgraded, grown, mastered).
      // act: what this use is part of (a cast or a held charge going off, a channel's next turn; services/skill-live).
      act ??= last === null ? special?.resume?.(item) ?? null : null;
      if (act?.part) { groupId ??= act.group; more ??= act.more; }
      const again = act?.kind === "repeat";
      const followUp = last !== null || again;
      rules = special?.rules?.(item, rules, act) ?? rules;
      // Board 95: using an active form ends it; an item or skill a form turned off can't be used.
      // Board 98: nothing is used inside a roleplay zone.
      for (const fn of gates) { const g = await fn(item, rules, { followUp, act }); if (g) return g; }
      // Learn skill (board 57 A): using the item teaches its skill (asks first); nothing else of the item runs.
      if (rules?.learn?.uuid && learnFrom && (rules.kind ?? "item") === "item") return await learnFrom(item);
      // A skill tree point: the player picks which tree gets it, and one item is used up.
      if (treePoint) { const r = await treePoint(item); if (r) return r; }
      // A passive is always on; a branch is used through its moves (board 57 A).
      if (rules?.kind === "passive" || rules?.kind === "branch") return { ok: false, reason: "not-usable" };
      // Board 119 A: which group. The Use menu lists the groups nothing leads to (follow-ups come as a pill).
      const groups = groupsOf(rules);
      let group = groupId ? groups.find((g) => g.id === groupId) ?? null : null;
      let points = Number.isInteger(more) ? more : 0;
      if (groupId && !group) return { ok: false, reason: "not-usable" };
      if (!group) {
        const starters = starterGroups(groups).filter((g) => isRollable(rules, g));
        if (Number.isInteger(rollChoice) && starters[rollChoice]) group = starters[rollChoice];
        else if (starters.length > 1 || starters[0]?.upTo) {
          const pick = pickRoll ? await pickRoll(item, starters, { anchor: from }) : { group: starters[0].id, more: 0 };
          if (!pick) return { ok: false, reason: "cancelled" };
          group = starters.find((g) => g.id === pick.group) ?? null;
          points = pick.more ?? 0;
          if (pick.rollMode || pick.bonus) once = { rollMode: pick.rollMode ?? "normal", bonus: pick.bonus ?? 0 };
          if (!group) return { ok: false, reason: "cancelled" };
        } else group = starters[0] ?? null;
      }
      const turn = turnKey?.() ?? null;
      if (group && turn && !again && turnLimitReached(group, usageOf(item, "groupUse")?.[group.id], turn)) return { ok: false, reason: "turn-limit" };
      for (const fn of groupGates) { const g = await fn(item, rules, group); if (g) return g; }
      // 2026-12-12: effects, stack rows and DNA "only for" other dice groups sit this use out; an effect with a chance
      // is rolled for now, before anything is spent (a miss asks for no target).
      let scoped = scopeToGroup(rules, group?.id ?? null);
      if ((scoped?.attached ?? []).some((a) => a.when === "use" && a.chance < 100)) {
        const keep = [];
        for (const a of scoped.attached) { if (a.when !== "use" || !(a.chance < 100) || chanceHits(a.chance, (await roll("1d100"))?.total ?? 100)) keep.push(a); }
        scoped = { ...scoped, attached: keep };
      }
      // Stack needs (board 68 C): an unmet "can't be used" need stops here, before anything is spent.
      // A need on the target waits for the pointer when this use has one (2026-12-23), still before anything is spent.
      const aims = Boolean(group?.apply) || (scoped?.attached ?? []).some((a) => a.when === "use" && a.target !== "self");
      const early = !stacks || !scoped?.stacks?.length ? { ok: true } : aims ? stackCheck(item, scoped) : stacks.check(item, scoped);
      if (!early.ok) return { ok: false, reason: "stack-needs", row: early.row };
      // Board 121 A: the group's "Apply effect": the pointer picks who gets it, before anything is spent (Esc costs nothing).
      const pre = special?.before ? await special.before(item, rules, group, { act, more: points, followUp: last !== null }) : null;
      if (pre?.stop) return pre.stop;
      let picked = pre?.picked;
      const applyTo = group?.apply ? (rules.attached ?? []).filter((a) => a.when !== "equipped" && group.apply.effects?.includes(a.id)) : [];
      if (applyTo.length) {
        picked ??= pickOnCanvas ? await pickOnCanvas(item, { max: group.apply.count ?? 1 }) : null;
        if (!picked?.length) return { ok: false, reason: "cancelled" };
        const own = (scoped?.attached ?? []).filter((a) => !applyTo.some((x) => x.id === a.id));
        scoped = { ...scoped, attached: [...own, ...applyTo.map(({ chance: _c, ...a }) => ({ ...a, when: "use", target: "ask", picked: true }))] };
      }
      // Attached effects: targets are settled before anything is charged (a closed picker or no target costs nothing).
      const prepared = effects ? await effects.prepareUse(item, scoped, { picked }) : { ok: true, plan: null };
      if (!prepared.ok) return prepared;
      const hit = picked ?? [...new Set((Array.isArray(prepared.plan) ? prepared.plan : []).flatMap((p) => p.targets))].filter((u) => u !== item.actor?.uuid);
      const need = stacks && scoped?.stacks?.length ? stacks.check(item, scoped, { hit: (await stacks.landedOn?.(hit))?.[0] }) : { ok: true, until: Infinity };
      if (!need.ok) return { ok: false, reason: "stack-needs", row: need.row };
      // Whom its resources move with, and whom "more dice when" looks at: the ones just picked, the targeted ones, or
      // the ones the roll before this one was for. A roll that takes from someone asks who, before anything is spent.
      const found = async (list) => (await Promise.all((list ?? []).map((u) => stackDocs?.fromUuid?.(u)))).filter(Boolean);
      let aimed = hit.length ? await found(hit) : targets?.() ?? [];
      if (!aimed.length) aimed = await found(last?.aim);
      if (!aimed.length && pickOnCanvas && aimsAt(group)) {
        const who = await pickOnCanvas(item, { max: 1 });
        if (!who?.length) return { ok: false, reason: "cancelled" };
        aimed = await found(who);
      }
      const bounce = special?.spread?.(item, rules, prepared.plan) ?? { plan: prepared.plan, jumps: [] };
      prepared.plan = bounce.plan;
      const numbers = statsOf?.(item.actor) ?? stats;
      // Board 95 A: category bonuses of the user (things in Sword +2 damage, Magic costs 2 less…).
      const boost = item.actor && catBoost ? catBoost(item, rules) : null;
      // Charges (owner 2026-12-24): what this roll takes, now or once it won or lost; luck can let it keep them.
      const before = chargeState(rules, usageOf(item));
      const toll = again ? { n: 0, when: "rolls" } : tollOf(rules, group, points);
      const may = item._source?.flags?.[MODULE_ID]?.broken === true ? { ok: false, reason: "broken" } : tollCheck(rules, usageOf(item), toll.n);
      if (!may.ok) return may;
      const kept = toll.n > 0 && random() * 100 < (rules.uses?.keep ?? 0);
      const now = kept || toll.when !== "rolls" ? 0 : may.take;
      const was = usageOf(item, "groupUse")?.[group?.id];
      const auto = group?.more?.length ? moreDice(group, {
        self: (id) => (item.actor ? resources?.get(item.actor, id) : null), their: (id) => (aimed[0] ? resources?.get(aimed[0], id) : null),
        fx: (id) => (aimed[0] ? stacks?.countOn?.(aimed[0], (rules.attached ?? []).find((a) => a.id === id)?.uuid) : 0),
        first: Boolean(turn) && was?.fight !== turn.split(".")[0], missed: was?.missed === true, round: Number(turn?.split(".")[1]) || 0
      }) : "";
      const plan = group ? groupRun.prepare(item, rules, group, { auto, numbers, once, more: points, last: { ...(last ?? {}), charges: before.remaining ?? 0, spent: toll.n }, boost }) : { ok: true, rows: [], rolls: [], costs: [] };
      if (!plan.ok) return plan;
      // Too few charges, and the item takes something else for the missing ones.
      const instead = may.pay && !kept ? { resource: may.pay.resource, kind: "flat", amount: may.pay.amount } : null;
      if (instead && toll.when === "rolls") plan.costs = [...plan.costs, instead];
      else if (instead && (!resources || !item.actor || (resources.get(item.actor, instead.resource)?.value ?? 0) < instead.amount)) return { ok: false, reason: "cannot-afford", cost: instead };
      // Owner 2026-12-05: a cost can be a number, a % of what they have or of the total, half, or a roll.
      let priced = [];
      if (item.actor && resources) {
        const parts = partsOfCosts(special?.price?.(item, rules, plan.costs, { act }) ?? plan.costs);
        const short = unmetNeed(parts, (id) => resources.get(item.actor, id));
        if (short) return { ok: false, reason: "cannot-afford", cost: short };
        try { priced = await priceCosts(parts, { have: (id) => resources.get(item.actor, id), rollTotal: async (f) => (await roll(f))?.total ?? 0 }); } catch (error) { logger?.error("cost roll failed", error); return { ok: false, reason: "roll-failed" }; }
      }
      let costs = boost && !again ? boostCosts(priced, boost.cost) : priced;
      if (special?.settle && costs.length) {
        const s = await special.settle(item, rules, costs, { act, have: (id) => resources.get(item.actor, id)?.value ?? 0 });
        if (s.stop) return s.stop;
        costs = s.costs;
      }
      for (const c of costs) if ((resources.get(item.actor, c.resource)?.value ?? 0) < c.amount) return { ok: false, reason: "cannot-afford", cost: c };
      const spent = await spend(item, again ? { ...rules, uses: null } : rules, now);
      if (!spent.ok) return spent;
      const paid = [];
      // Rule 7: whatever was paid comes back if a later step fails or throws (a refund that throws is logged, the rest go on).
      const giveBack = async () => {
        for (const p of paid) { try { await resources.change(item.actor, p.resource, p.amount); } catch (error) { logger?.error("cost refund failed", error); } }
        await undoSpend(item, spent);
      };
      for (const c of costs) {
        let res;
        try { res = await resources.change(item.actor, c.resource, -c.amount, { price: true }); } catch (error) { logger?.error("cost payment failed", error); res = { ok: false }; }
        if (res?.ok === false) { await giveBack(); return { ok: false, reason: "cannot-afford", cost: c }; }
        paid.push(c);
      }

      let rolled = { results: [], fired: [], offers: [], won: null, vs: null, last: null };
      if (group) {
        try { rolled = await groupRun.rollPrepared(group, plan, { skipTest }); } catch (error) {
          logger?.error("item roll failed", error);
          await giveBack();
          return { ok: false, reason: "roll-failed" };
        }
      }
      const result = rolled.results[0]?.roll ?? null;
      const more2 = rolled.results.slice(1).map((x) => ({ roll: x.roll, label: x.label, purpose: plan.rows[0]?.e.purpose }));
      if (rolled.vs?.roll) more2.push({ roll: rolled.vs.roll, label: rolled.vs.name, purpose: "check" });
      if (bounce.jumps.length) more2.push(...await special.extra(bounce.jumps, { total: rolled.results.reduce((n, x) => n + x.total, 0), purpose: plan.rows[0]?.e.purpose ?? "damage", won: rolled.won }));

      let applied = [];
      // 2026-12-12: "only on a win" effects land only when the dice group won its test.
      const landing = Array.isArray(prepared.plan) ? prepared.plan.filter((p) => p.attachment?.win !== true || rolled.won === true) : prepared.plan ?? null;
      if (Array.isArray(landing) ? landing.length : landing) {
        let fx;
        try { fx = await effects.runUse(item, landing); } catch (error) { logger?.error("item effects failed", error); fx = { ok: false, results: [] }; }
        if (!fx.ok) {
          await giveBack();
          return { ok: false, reason: "effect-failed", effects: fx.results };
        }
        applied = fx.results;
      }
      // Board 68 C: stacks given, used up and checked, in the order the GM listed them (some wait for the GM's Apply).
      if (stacks && scoped?.stacks?.length) {
        // A give "on a win" runs like "on use" when the group won, else it sits this one out (row order kept).
        const rows = scoped.stacks.map((r) => (r.kind === "give" && r.on === "win" ? (rolled.won === true ? { ...r, on: "use" } : { ...r, showOnly: true }) : r));
        try { applied = [...applied, ...(await stacks.run(item, { ...scoped, stacks: rows }, need.until, { hit }))]; } catch (error) { logger?.error("item stacks failed", error); }
      }
      // Board 119 A: what the dice triggers do (effects, resources, double dice, chat lines).
      const acted = group && rolled.fired.length ? await groupRun.act(item, rules, group, plan, rolled.fired, { picked }) : { more: [], changes: [], effects: [], notes: [] };
      more2.push(...acted.more);
      applied = [...applied, ...acted.effects];

      // "When used" (items R75): resource changes, rolled when they are dice.
      const changes = [...acted.changes];
      const span = (r) => ({ total: r.open ?? r.total, raw: r.raw, rawMin: r.span.rawMin, rawMax: r.span.rawMax, flat: r.span.flat });
      const landed = (on) => rolled.results.some((r) => fires({ on, basis: "raw" }, span(r)));
      // Resources it steals, restores, takes away, gives or refunds (2026-12-24).
      if (group?.flows?.length) {
        const total = [...rolled.results, ...acted.more.map((m) => ({ total: m.roll?.total ?? 0 }))].reduce((n, r) => n + r.total, 0);
        try { changes.push(...(await flowRun.run(item, group, { total, won: rolled.won, maxed: landed("max"), mined: landed("min"), paid, targets: aimed, numbers, last: { ...(last ?? {}), ...(rolled.last ?? {}) } })).changes); } catch (error) { logger?.error("roll resources failed", error); }
      }
      // Charges taken because it won or lost, and the ones this roll gives back or costs on top (gains, drains).
      const moves = { kept, taken: now, moved: 0 };
      let usage = spent.after;
      if (rules.uses && !again) {
        const late = !kept && toll.when !== "rolls" && toll.n > 0 && rolled.won === (toll.when === "wins");
        if (late && instead) {
          const res = await resources.change(item.actor, instead.resource, -instead.amount, { price: true }).catch(() => ({ ok: false }));
          changes.push({ resource: instead.resource, label: resources.get(item.actor, instead.resource)?.label ?? instead.resource, delta: -instead.amount, ok: res?.ok !== false });
        }
        const on = [rolled.won === true && "wins", rolled.won === false && "loses", ...(["max", "min"].filter((k) => rolled.results.some((r) => fires({ on: k, basis: "raw" }, { total: r.total, raw: r.raw, rawMin: r.span.rawMin, rawMax: r.span.rawMax, flat: r.span.flat }))))].filter(Boolean);
        try {
          const more3 = await eventDelta(rules, on, { roll, random });
          const step = { delta: more3.delta - (late ? may.take : 0), all: more3.all };
          if (step.delta || step.all) {
            const was = chargeState(rules, usageOf(item)).remaining;
            const res = await gateway.updateFlag(item, "usage", (cur) => moveCharges(rules, cur, step).usage, { context: { action: "item-charges" } });
            if (res.ok && !res.cancelled) { usage = res.value; moves.taken += late ? may.take : 0; moves.moved = chargeState(rules, usage).remaining - was + (late ? may.take : 0); }
          }
        } catch (error) { logger?.warn("charges of this roll failed", error); }
      }
      // Did this use take charges? Only then can the last one be gone.
      const luck = random() * 100;
      const gone = usage && (moves.taken > 0 || moves.moved < 0) ? usage : null;
      for (const u of rules.onUse ?? []) {
        const actor = item.actor;
        if (!actor || !resources) break;
        const text = u.amount.replace(/\s+/g, "");
        const sign = text.startsWith("-") ? -1 : 1;
        const body = text.replace(/^[+-]/, "");
        let amount = Number(body);
        if (!Number.isFinite(amount)) {
          try { amount = (await roll(body)).total; } catch (error) { logger?.warn("when-used roll failed", error); continue; }
        }
        const delta = sign * amount;
        let res;
        try { res = await resources.change(actor, u.resource, delta, { price: true }); } catch (error) { logger?.warn("when-used change failed", error); res = { ok: false }; }
        changes.push({ resource: u.resource, label: resources.get(actor, u.resource)?.label ?? u.resource, delta, ok: res?.ok !== false });
      }

      // Extensions after a successful use (ADR 0017: DNA given, lent for some turns, or evolved). Never undo the use.
      for (const fn of afterUse) { try { await fn(item, scoped, group, { act, more: points, picked }); } catch (error) { logger?.error("after-use step failed", error); } }
      if ((group?.perTurn > 0 && turn) || remembers(group)) {
        await gateway.updateFlag(item, "groupUse", (cur) => { const was = cur?.[group.id]; return { ...(cur ?? {}), [group.id]: { key: turn, count: was?.key === turn ? (was.count ?? 0) + 1 : 1, ...(remembers(group) ? { fight: turn ? turn.split(".")[0] : null, missed: rolled.won === false } : {}) } }; }, { context: { action: "group-turn" } });
      }

      // The card tells what really happens next (a bag with items inside is disabled, not destroyed).
      const outcome = gone ? exhaustOutcome(rules, gone, { holdsContents: holdsContents(item), luck }) : { action: "none" };
      const charges = usage ? chargeState(rules, usage) : kept ? before : null;
      const vs = rolled.vs && !rolled.vs.none ? { name: rolled.vs.name, total: rolled.vs.total, won: rolled.won } : rolled.won !== null ? { name: "", total: group?.against?.value ?? 0, won: rolled.won } : null;
      try {
        await postChat(item, { roll: result, more: more2, changes, charges, moves, outcome, dice: plan.rows[0]?.e ?? null, effects: foldLines(applied), group: groups.length > 1 ? group?.name ?? "" : "", vs, notes: acted.notes });
      } catch (error) {
        logger?.warn(`chat card for "${item.name}" failed; the use still counts`, error);
      }

      const exhausted = gone ? await applyExhaust(item, rules, gone, luck) : { action: "none" };
      // Stack rules "when it uses an item or skill" (board 68 A) on the user's own stacks.
      if (item.actor && effects?.react) { try { await effects.react(item.actor, "used", { cats: rules?.categories ?? [] }); } catch (error) { logger?.warn("used rules failed", error); } }
      // Board 119 A: follow-ups wait above the hotbar ("Force action ✕").
      if (group && offer) { try { offer(item, rolled.offers.map((o) => ({ ...o, name: groups.find((g) => g.id === o.group)?.name ?? "" })).filter((o) => o.name), { from: group, last: rolled.last && { ...rolled.last, aim: aimed.map((a) => a.uuid) } }); } catch (error) { logger?.warn("follow-up offer failed", error); } }
      return { ok: true, result, outcome: exhausted, changes, effects: applied, group: group?.id ?? null, offers: rolled.offers, won: rolled.won };
    } finally {
      busy.delete(item.uuid);
    }
  }

  /** Restore some uses (0 = all) from any method; revision-checked. */
  async function restore(item, rules, amount, action) {
    const back = await amountNow(amount, roll);
    const current = usageOf(item);
    const next = restoreBy(rules, current, back);
    if (!next.ok) return next;
    const res = await gateway.updateFlag(item, "usage", () => next.usage, { expectedRev: current?.rev ?? 0, context: { action } });
    return res.ok && !res.cancelled ? { ok: true, restored: next.restored } : { ok: false, reason: res.reason === "stale" ? "busy" : "write-failed" };
  }

  /** Undo a restore by its delta (uses taken back on top of the current value), so a newer change is kept. */
  async function unrestore(item, rules, restored, action = "item-restore-undo") {
    const res = await gateway.updateFlag(item, "usage", (cur) => unrestoreBy(rules, cur, restored), { context: { action } });
    return res.ok ? { ok: true } : { ok: false, reason: "write-failed" };
  }

  /**
   * The recharge button (items R72): restores its amount and pays its cost (flat or % of a resource's max).
   * Payment comes first; if the restore then fails, the payment is given back.
   */
  async function rechargeItem(item, rules) {
    const rc = rules.uses?.recharge ?? {};
    const actor = item.actor;
    const cost = buttonCost(rules, rc.cost?.resource && actor && resources ? resources.get(actor, rc.cost.resource) : null);
    if (cost.resource && !cost.canPay) return { ok: false, reason: "cannot-afford", cost };
    if (chargeState(rules, usageOf(item)).used === 0) return { ok: false, reason: "full" };
    const pays = cost.resource && cost.amount > 0;
    if (pays) {
      let paid;
      try { paid = await resources.change(actor, cost.resource, -cost.amount, { price: true }); } catch (error) { logger?.error("recharge payment failed", error); paid = { ok: false }; }
      if (paid?.ok === false) return { ok: false, reason: "cannot-afford", cost };
    }
    // Rule 7: a restore that fails or throws gives the payment back (a refund that throws is logged).
    let res;
    try { res = await restore(item, rules, rc.buttonRestore ?? 0, "item-recharge"); } catch (error) { logger?.error("recharge failed", error); res = { ok: false, reason: "write-failed" }; }
    if (!res.ok && pays) { try { await resources.change(actor, cost.resource, cost.amount); } catch (error) { logger?.error("recharge refund failed", error); } }
    return res.ok ? { ...res, cost } : res;
  }

  /** GM: Apply on a stack row that waited in a use card (ui/chat/effect-confirm). */
  const confirmStack = (entry) => (stacks ? stacks.confirm(entry) : Promise.resolve({ ok: false, reason: "missing-effect" }));
  /** Can this item be used now, as far as stacks on its user go (the lock on its button)? → { ok } | { ok: false, row } */
  const stackCheck = (item, rules) => (stacks && rules?.stacks?.length ? stacks.check(item, { ...rules, stacks: rules.stacks.filter((r) => r.who === "user") }) : { ok: true });

  /**
   * What stands in the way of using it now, without using it (the hotbar's slots): the gates that only read, then
   * stacks. → { rules: as this copy plays, block: { reason… } | null }
   */
  function look(item, rules) {
    const now = special?.rules?.(item, rules, null) ?? rules;
    for (const fn of looks) { const g = fn(item, now, {}); if (g?.ok === false) return { rules: now, block: g }; }
    const s = stackCheck(item, now);
    return { rules: now, block: s.ok ? null : { ok: false, reason: "stack-needs" } };
  }

  /** The rules this copy plays with (raised, a max that follows who holds it). */
  const rulesNow = (item, rules) => special?.rules?.(item, rules, null) ?? rules;

  return { look, rulesNow, shift: flowRun.shift, setReach: flowRun.setReach, exhaust: applyExhaust, setSpecial: (s) => { special = { ...special, ...s }; }, addUseGate: (fn, { look: reads = null } = {}) => { if (typeof fn !== "function") return; gates.push(fn); if (reads) looks.push(typeof reads === "function" ? reads : fn); }, addGroupGate: (fn) => { if (typeof fn === "function") groupGates.push(fn); }, setOffer: (fn) => { offer = fn; }, addAfterUse: (fn) => { if (typeof fn === "function") afterUse.push(fn); }, use, recharge: rechargeItem, restore, unrestore, setTreePoint: (fn, isPoint = null) => { treePoint = fn; pointCheck = isPoint; }, usedElsewhere: (item) => { try { return pointCheck?.(item) === true; } catch { return false; } }, confirmStack, stackCheck };
}
