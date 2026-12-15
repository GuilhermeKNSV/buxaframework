import { scopeToGroup } from "../core/items/scope.mjs";
import { chanceHits } from "../core/items/stack-rows.mjs";
import { MODULE_ID } from "../data/module.mjs";
import { canUse, spendOne, exhaustOutcome, readUsed, restoreBy, unrestoreBy, buttonCost, chargeState } from "../core/items/uses.mjs";
import { priceCosts, unmetNeed, partsOfCosts } from "../core/items/roll-plan.mjs";
import { boostCosts } from "../core/categories/categories.mjs";
import { groupsOf, starterGroups, rowsOf } from "../core/items/groups.mjs";
import { turnLimitReached } from "../core/items/group-roll.mjs";
import { createGroupRun } from "./group-use.mjs";
import { discoveryOf } from "../core/items/template.mjs";
import { runTransaction } from "./transactions.mjs";
import { readPlacements } from "../core/inventory/board.mjs";
import { readBags, contentsOf } from "../core/storage/storage.mjs";
import { createItemStacks } from "./item-stacks.mjs";

/** A bag that still holds items is never destroyed or transformed when its charges run out (uses R: holdsContents). */
function holdsContents(item) {
  const actor = item?.parent;
  if (!actor || actor.documentName !== "Actor") return false;
  const bags = readBags(readPlacements(actor._source?.flags?.buxaframework?.inventory).bags);
  return contentsOf(bags, item.id).filter((id) => actor.items?.get?.(id)).length > 0;
}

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
 * deps: { gateway, roll(formula) → Promise<{ total, formula }>, postChat(item, card) → Promise,
 *         deleteItem(item) → Promise, createTransformed(item, uuid) → Promise<created item>,
 *         transformInPlace?(item, uuid) → Promise (decision D2: same item, id, slot and contents kept),
 *         effects?: { prepareUse(item, rules) → { ok, plan } | { ok: false, reason }, runUse(item, plan) → { ok, results } }  (M5-6:
 *           attached effects land as one operation with the use; when none lands, the charge is given back, effects R19),
 *         resources?: { get(actor, id) → { value, max, label } | null, change(actor, id, delta) → Promise<{ ok }> },
 *         journal, logger }
 * The chat card follows the user's roll mode (items R76): postChat is given everything the card shows.
 */
export function createItemUse({ gateway, roll, postChat, deleteItem, createTransformed, transformInPlace = null, resources = null, effects = null, learnFrom = null, stackDocs = null, statsOf = null, pickRoll = null, catBoost = null, turnKey = null, targets = () => [], pickOnCanvas = null, journal, logger }) {
  const busy = new Set();
  const groupRun = createGroupRun({ roll, statsOf: (a) => statsOf?.(a) ?? null, resources, effects, targets, logger });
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

  async function spend(item, rules) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const current = usageOf(item);
      const check = canUse({ rules, usageFlag: current, owned: item.isOwner !== false, quantity: quantityOf(item), broken: item._source?.flags?.[MODULE_ID]?.broken === true });
      if (!check.ok) return check;
      if (!rules.uses) return { ok: true, before: current, after: null };
      const res = await gateway.updateFlag(item, "usage", (cur) => spendOne(rules, cur), { expectedRev: current?.rev ?? 0, context: { action: "item-use" } });
      // A preUpdate hook that cancelled the write spent no charge: the use must not go ahead for free.
      if (res.ok && !res.cancelled) return { ok: true, before: current, after: res.value };
      if (res.cancelled) return { ok: false, reason: "write-failed" };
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
    const outcome = exhaustOutcome(rules, usageAfter, { holdsContents: holdsContents(item) });
    if (outcome.action === "destroy-one") {
      const qty = quantityOf(item);
      if (qty > 1) {
        // The charges reset only if one of the stack really went (else a free recharge, nothing used up).
        const r = await gateway.update(item, { system: { quantity: qty - 1 } });
        if (!r.ok || r.cancelled) return { action: "disable", failed: "destroy" };
        await gateway.updateFlag(item, "usage", (cur) => ({ ...cur, used: 0, turns: 0 }));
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
                await gateway.updateFlag(item, "usage", (cur) => ({ ...cur, used: 0, turns: 0 }));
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
  /** @returns {Promise<{ok:boolean, reason?:string, result?:object, outcome?:object}>} */
  // once (board 110 A, a right-click on an NPC action): advantage, disadvantage or a bonus on the first roll only.
  // Board 119 A: a use rolls one dice group. group: a group's id (a follow-up, a hotbar slot); more: "spend more"
  // points; last: { total, raw } of the roll a follow-up came after; skipTest: roll without the "against" part.
  async function use(item, rules, { stats = null, roll: rollChoice = null, once = null, group: groupId = null, more = null, last = null, skipTest = false } = {}) {
    if (busy.has(item.uuid)) return { ok: false, reason: "already-using" };
    busy.add(item.uuid);
    try {
      // Board 95: using an active form ends it; an item or skill a form turned off can't be used.
      // Board 98: nothing is used inside a roleplay zone.
      for (const fn of gates) { const g = await fn(item, rules); if (g) return g; }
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
          const pick = pickRoll ? await pickRoll(item, starters) : { group: starters[0].id, more: 0 };
          if (!pick) return { ok: false, reason: "cancelled" };
          group = starters.find((g) => g.id === pick.group) ?? null;
          points = pick.more ?? 0;
          if (!group) return { ok: false, reason: "cancelled" };
        } else group = starters[0] ?? null;
      }
      const turn = turnKey?.() ?? null;
      if (group && turn && turnLimitReached(group, usageOf(item, "groupUse")?.[group.id], turn)) return { ok: false, reason: "turn-limit" };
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
      const need = stacks && scoped?.stacks?.length ? stacks.check(item, scoped) : { ok: true, until: Infinity };
      if (!need.ok) return { ok: false, reason: "stack-needs", row: need.row };
      // Board 121 A: the group's "Apply effect": the pointer picks who gets it, before anything is spent (Esc costs nothing).
      let picked;
      const applyTo = group?.apply ? (rules.attached ?? []).filter((a) => a.when !== "equipped" && group.apply.effects?.includes(a.id)) : [];
      if (applyTo.length) {
        picked = pickOnCanvas ? await pickOnCanvas(item, { max: group.apply.count ?? 1 }) : null;
        if (!picked?.length) return { ok: false, reason: "cancelled" };
        const own = (scoped?.attached ?? []).filter((a) => !applyTo.some((x) => x.id === a.id));
        scoped = { ...scoped, attached: [...own, ...applyTo.map(({ chance: _c, ...a }) => ({ ...a, when: "use", target: "ask", picked: true }))] };
      }
      // Attached effects: targets are settled before anything is charged (a closed picker or no target costs nothing).
      const prepared = effects ? await effects.prepareUse(item, scoped, { picked }) : { ok: true, plan: null };
      if (!prepared.ok) return prepared;
      const numbers = statsOf?.(item.actor) ?? stats;
      // Board 95 A: category bonuses of the user (things in Sword +2 damage, Magic costs 2 less…).
      const boost = item.actor && catBoost ? catBoost(item, rules) : null;
      const plan = group ? groupRun.prepare(item, rules, group, { numbers, once, more: points, last, boost }) : { ok: true, rows: [], rolls: [], costs: [] };
      if (!plan.ok) return plan;
      // Owner 2026-12-05: a cost can be a number, a % of what they have or of the total, half, or a roll.
      let priced = [];
      if (item.actor && resources) {
        const parts = partsOfCosts(plan.costs);
        const short = unmetNeed(parts, (id) => resources.get(item.actor, id));
        if (short) return { ok: false, reason: "cannot-afford", cost: short };
        try { priced = await priceCosts(parts, { have: (id) => resources.get(item.actor, id), rollTotal: async (f) => (await roll(f))?.total ?? 0 }); } catch (error) { logger?.error("cost roll failed", error); return { ok: false, reason: "roll-failed" }; }
      }
      const costs = boost ? boostCosts(priced, boost.cost) : priced;
      for (const c of costs) if ((resources.get(item.actor, c.resource)?.value ?? 0) < c.amount) return { ok: false, reason: "cannot-afford", cost: c };
      const spent = await spend(item, group?.charge === false ? { ...rules, uses: null } : rules);
      if (!spent.ok) return spent;
      const paid = [];
      // Rule 7: whatever was paid comes back if a later step fails or throws (a refund that throws is logged, the rest go on).
      const giveBack = async () => {
        for (const p of paid) { try { await resources.change(item.actor, p.resource, p.amount); } catch (error) { logger?.error("cost refund failed", error); } }
        await undoSpend(item, spent);
      };
      for (const c of costs) {
        let res;
        try { res = await resources.change(item.actor, c.resource, -c.amount); } catch (error) { logger?.error("cost payment failed", error); res = { ok: false }; }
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
        try { applied = [...applied, ...(await stacks.run(item, { ...scoped, stacks: rows }, need.until))]; } catch (error) { logger?.error("item stacks failed", error); }
      }
      // Board 119 A: what the dice triggers do (effects, resources, double dice, chat lines).
      const acted = group && rolled.fired.length ? await groupRun.act(item, rules, group, plan, rolled.fired, { picked }) : { more: [], changes: [], effects: [], notes: [] };
      more2.push(...acted.more);
      applied = [...applied, ...acted.effects];

      // "When used" (items R75): resource changes, rolled when they are dice.
      const changes = [...acted.changes];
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
        try { res = await resources.change(actor, u.resource, delta); } catch (error) { logger?.warn("when-used change failed", error); res = { ok: false }; }
        changes.push({ resource: u.resource, label: resources.get(actor, u.resource)?.label ?? u.resource, delta, ok: res?.ok !== false });
      }

      // Extensions after a successful use (ADR 0017: DNA given, lent for some turns, or evolved). Never undo the use.
      for (const fn of afterUse) { try { await fn(item, scoped, group); } catch (error) { logger?.error("after-use step failed", error); } }
      if (group?.perTurn > 0 && turn) {
        await gateway.updateFlag(item, "groupUse", (cur) => { const was = cur?.[group.id]; return { ...(cur ?? {}), [group.id]: { key: turn, count: was?.key === turn ? (was.count ?? 0) + 1 : 1 } }; }, { context: { action: "group-turn" } });
      }

      // The card tells what really happens next (a bag with items inside is disabled, not destroyed).
      const outcome = spent.after ? exhaustOutcome(rules, spent.after, { holdsContents: holdsContents(item) }) : { action: "none" };
      const charges = spent.after ? chargeState(rules, spent.after) : null;
      const vs = rolled.vs && !rolled.vs.none ? { name: rolled.vs.name, total: rolled.vs.total, won: rolled.won } : rolled.won !== null ? { name: "", total: group?.against?.value ?? 0, won: rolled.won } : null;
      try {
        await postChat(item, { roll: result, more: more2, changes, charges, outcome, dice: plan.rows[0]?.e ?? null, effects: applied, group: groups.length > 1 ? group?.name ?? "" : "", vs, notes: acted.notes });
      } catch (error) {
        logger?.warn(`chat card for "${item.name}" failed; the use still counts`, error);
      }

      const exhausted = spent.after ? await applyExhaust(item, rules, spent.after) : { action: "none" };
      // Stack rules "when it uses an item or skill" (board 68 A) on the user's own stacks.
      if (item.actor && effects?.react) { try { await effects.react(item.actor, "used", { cats: rules?.categories ?? [] }); } catch (error) { logger?.warn("used rules failed", error); } }
      // Board 119 A: follow-ups wait above the hotbar ("Force action ✕").
      if (group && offer) { try { offer(item, rolled.offers.map((o) => ({ ...o, name: groups.find((g) => g.id === o.group)?.name ?? "" })).filter((o) => o.name), { from: group, last: rolled.last }); } catch (error) { logger?.warn("follow-up offer failed", error); } }
      return { ok: true, result, outcome: exhausted, changes, effects: applied, group: group?.id ?? null, offers: rolled.offers, won: rolled.won };
    } finally {
      busy.delete(item.uuid);
    }
  }

  /** Restore some uses (0 = all) from any method; revision-checked. */
  async function restore(item, rules, amount, action) {
    const current = usageOf(item);
    const next = restoreBy(rules, current, amount);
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
    if (readUsed(usageOf(item)) === 0) return { ok: false, reason: "full" };
    const pays = cost.resource && cost.amount > 0;
    if (pays) {
      let paid;
      try { paid = await resources.change(actor, cost.resource, -cost.amount); } catch (error) { logger?.error("recharge payment failed", error); paid = { ok: false }; }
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

  return { addUseGate: (fn) => { if (typeof fn === "function") gates.push(fn); }, addGroupGate: (fn) => { if (typeof fn === "function") groupGates.push(fn); }, setOffer: (fn) => { offer = fn; }, addAfterUse: (fn) => { if (typeof fn === "function") afterUse.push(fn); }, use, recharge: rechargeItem, restore, unrestore, setTreePoint: (fn, isPoint = null) => { treePoint = fn; pointCheck = isPoint; }, usedElsewhere: (item) => { try { return pointCheck?.(item) === true; } catch { return false; } }, confirmStack, stackCheck };
}
