import { readForms, FORMS_VERSION, isFormKind, formOf, isOn, startPlan, endPlan, withLent, tickEnd, upkeepPlan, belowEnded, blockedBy, formTags, lostPlan } from "../core/forms/forms.mjs";
import { readPlayedRules } from "../core/items/played.mjs";

/**
 * Forms at play time (board 95 A). The form's own bonuses, effects and DNA follow the actor flag (progression,
 * effect-instances, dna services read it); this service writes that flag and does the rest by hand: the look,
 * the skills it lends, the keep-up cost, the end conditions and the "after it ends" effects.
 * deps: {
 *   gateway, moduleId,
 *   resources: { get(actor, id) → { value, max, label } | null, change(actor, id, delta) },
 *   effects: { apply(actor, uuid, o) } | null, skills: { teach(actor, uuid, { extra }) } | null,
 *   paint(actor, { token, art, anim }), cardOf(actor, id, rules) → the look this form puts on | null (looks service), removeItems(actor, ids), announce(actor, kind, data), logger
 * }
 * Every change for one actor runs in order (one queue per actor).
 */
export function createForms({ gateway, moduleId, resources, effects = null, skills = null, paint, removeItems, cardOf = () => null, announce = () => {}, isGM = () => true, logger }) {
  const flagOf = (actor) => readForms(actor?._source?.flags?.[moduleId]?.forms);
  const rulesOfItem = (item) => readPlayedRules(item?._source?.flags?.[moduleId]);
  // A form that puts on one of the character's looks (ui/looks) brings no pictures of its own: look-auto changes the look.
  const own = (actor, id, rules) => (rules && cardOf(actor, id, rules) ? { ...rules, form: { ...formOf(rules), look: {} } } : rules);
  const rulesOf = (actor) => (id) => own(actor, id, rulesOfItem(actor.items?.get?.(id)));
  const write = (actor, produce, action) => gateway.updateFlag(actor, "forms", (cur) => ({ ...produce(readForms(cur)), schemaVersion: FORMS_VERSION }), { context: { action } });

  const queues = new Map();
  const serial = (key, task) => {
    const run = (queues.get(key) ?? Promise.resolve()).then(task, task);
    const tail = run.catch(() => {});
    queues.set(key, tail);
    tail.then(() => { if (queues.get(key) === tail) queues.delete(key); });
    return run;
  };

  // An unlinked token's actor: its own token is the look to remember.
  const lookNow = (actor) => ({ token: (actor.isToken ? actor.token?.texture?.src : null) ?? actor.prototypeToken?.texture?.src ?? actor._source?.prototypeToken?.texture?.src ?? "", art: actor.img ?? actor._source?.img ?? "" });

  // Told when a form ended (its cooldown starts then): fn(actor, item, rules)
  let ended = null;

  /** End one form (inside the actor's queue). */
  async function endNow(actor, id, reason) {
    const state = flagOf(actor);
    if (!isOn(state, id)) return { ok: false, reason: "not-on" };
    const item = actor.items?.get?.(id);
    const plan = endPlan(state, id, { rulesOf: rulesOf(actor) });
    const res = await write(actor, () => plan.state, "form-end");
    if (!res.ok) return { ok: false, reason: res.reason ?? "failed" };
    if (plan.paint) { try { await paint(actor, plan.paint); } catch (error) { logger?.warn("form look could not be put back", error); } }
    const lent = plan.lent.filter((x) => actor.items?.get?.(x));
    if (lent.length) { try { await removeItems(actor, lent); } catch (error) { logger?.warn("lent skills could not be taken back", error); } }
    // Owner 2026-11-29: a buff or debuff after it ends (exhaustion, a weak effect…).
    const after = [];
    if (item && effects) {
      for (const uuid of formOf(rulesOfItem(item)).after) {
        try { const r = await effects.apply(actor, uuid, { via: "form", source: { item: item.uuid, name: item.name } }); if (r?.ok !== false) after.push(r?.name ?? uuid); } catch (error) { logger?.warn("after-form effect failed", error); }
      }
    }
    if (item) { try { await ended?.(actor, item, rulesOfItem(item)); } catch (error) { logger?.warn("form end step failed", error); } }
    announce(actor, "end", { name: item?.name ?? "?", reason, after: after.length });
    return { ok: true, reason };
  }

  /** Start a form (after the use paid its cost). Non-stacking forms end the others first. */
  function start(item) {
    const actor = item?.actor;
    if (!actor || !isFormKind(rulesOfItem(item)?.kind)) return Promise.resolve({ ok: false, reason: "not-form" });
    return serial(actor.uuid, async () => {
      // Already on (two uses that both passed the gate): starting it again would forget the skills it lent.
      if (isOn(flagOf(actor), item.id)) return { ok: true, already: true };
      const rules = own(actor, item.id, rulesOfItem(item));
      const plan = startPlan(flagOf(actor), item.id, rules, { rulesOf: rulesOf(actor), current: lookNow(actor) });
      for (const id of plan.replaced) await endNow(actor, id, "replaced");
      // Re-plan on the state after the replaced forms ended (their look may have been put back meanwhile).
      const fresh = startPlan(flagOf(actor), item.id, rules, { rulesOf: rulesOf(actor), current: lookNow(actor) });
      const res = await write(actor, () => fresh.state, "form-start");
      if (!res.ok) return { ok: false, reason: res.reason ?? "failed" };
      if (fresh.paint) { try { await paint(actor, fresh.paint); } catch (error) { logger?.warn("form look failed", error); } }
      const lent = [];
      if (skills) {
        for (const uuid of formOf(rules).on) {
          const r = await skills.teach(actor, uuid, { extra: { formGrant: item.id } }).catch(() => null);
          if (r?.ok) lent.push(...(r.ids ?? []));
        }
      }
      if (lent.length) await write(actor, (s) => withLent(s, item.id, lent), "form-lent");
      announce(actor, "start", { name: item.name, left: fresh.state.active.at(-1)?.left ?? null });
      return { ok: true };
    });
  }

  /** End a form by hand (the End button, or using the form again). */
  const end = (actor, id, reason = "manual") => {
    // A locked form runs its course: only the GM ends it early.
    if (reason === "manual" && !isGM() && formOf(rulesOfItem(actor.items?.get?.(id))).locked) return Promise.resolve({ ok: false, reason: "form-locked" });
    return serial(actor.uuid, () => endNow(actor, id, reason));
  };

  /** The character's fight is over: forms that end with it. */
  async function fightOver(actor) {
    const ids = flagOf(actor).active.filter((a) => formOf(rulesOfItem(actor.items?.get?.(a.id))).fight).map((a) => a.id);
    for (const id of ids) await end(actor, id, "fight");
    return { ended: ids };
  }

  /** The start of the character's turn: keep-up costs, then "ends when below". */
  function turnStart(actor) {
    return serial(actor.uuid, async () => {
      const state = flagOf(actor);
      if (!state.active.length) return { ended: [] };
      const plan = upkeepPlan(state, { rulesOf: rulesOf(actor), resource: (id) => resources.get(actor, id) });
      for (const p of plan.pay) await resources.change(actor, p.resource, -p.amount, { price: true });
      for (const e of plan.ended) await endNow(actor, e.id, e.reason);
      return { ended: plan.ended };
    });
  }

  /** The end of the character's turn: timed forms count down. */
  function turnEnd(actor) {
    return serial(actor.uuid, async () => {
      const state = flagOf(actor);
      if (!state.active.some((a) => a.left !== null)) return { ended: [] };
      const t = tickEnd(state);
      const res = await write(actor, (s) => tickEnd(s).state, "form-tick");
      if (!res.ok) return { ended: [] };
      for (const id of t.ended) await endNow(actor, id, "turns");
      return { ended: t.ended };
    });
  }

  /** A resource changed: forms that end below a share of it. Also forms whose item is gone. */
  function check(actor) {
    const state = flagOf(actor);
    if (!state.active.length) return Promise.resolve({ ended: [] });
    return serial(actor.uuid, async () => {
      const now = flagOf(actor);
      const lost = now.active.filter((a) => !actor.items?.get?.(a.id)).map((a) => a.id);
      // A form item deleted while on: its look and the skills it lent go back too (not left on the character for good).
      if (lost.length) {
        const plan = lostPlan(now, lost, { rulesOf: rulesOf(actor) });
        const res = await write(actor, () => plan.state, "form-lost");
        if (res.ok && plan.paint) { try { await paint(actor, plan.paint); } catch (error) { logger?.warn("form look could not be put back", error); } }
        const lent = res.ok ? plan.lent.filter((x) => actor.items?.get?.(x)) : [];
        if (lent.length) { try { await removeItems(actor, lent); } catch (error) { logger?.warn("lent skills could not be taken back", error); } }
      }
      // A timed form already at 0 turns (its end write failed or was cut off): end it now.
      const expired = flagOf(actor).active.filter((a) => a.left === 0).map((a) => a.id);
      for (const id of expired) await endNow(actor, id, "turns");
      const ids = belowEnded(flagOf(actor), { rulesOf: rulesOf(actor), resource: (id) => resources.get(actor, id) });
      for (const id of ids) await endNow(actor, id, "below");
      return { ended: [...lost, ...expired, ...ids] };
    });
  }

  /**
   * For item use (before anything is paid): using an active form ends it; an item or skill a form turned off is refused.
   * → result | null (go on with the use)
   */
  async function gate(item, rules) {
    const actor = item?.actor;
    if (!actor) return null;
    const state = flagOf(actor);
    if (isFormKind(rules?.kind) && isOn(state, item.id)) {
      const r = await end(actor, item.id, "manual");
      return r.ok ? { ok: true, formEnded: true } : r;
    }
    return refused(item, rules);
  }

  /** The same without ending anything (also what a hotbar slot shows). → { ok: false, reason } | null */
  function refused(item, rules) {
    const actor = item?.actor;
    if (!actor) return null;
    const state = flagOf(actor);
    if (isFormKind(rules?.kind) && isOn(state, item.id)) return null;
    // It would end at once: refused before anything is paid.
    if (isFormKind(rules?.kind) && belowEnded({ active: [{ id: item.id }] }, { rulesOf: () => rules, resource: (id) => resources.get(actor, id) }).length) return { ok: false, reason: "form-below" };
    const by = blockedBy(state, { rulesOf: rulesOf(actor), itemId: item.id, itemRules: rules, origin: item._source?.flags?.[moduleId]?.skill?.source ?? item._source?.flags?.[moduleId]?.origin ?? item._stats?.compendiumSource ?? null });
    return by ? { ok: false, reason: "form-blocked", form: actor.items.get(by)?.name ?? "" } : null;
  }

  /** The active forms, for the sheet bar. */
  function view(actor) {
    const state = flagOf(actor);
    return state.active.map((a) => {
      const item = actor.items?.get?.(a.id);
      const f = formOf(rulesOfItem(item));
      const up = f.upkeep ? resources.get(actor, f.upkeep.resource) : null;
      return { id: a.id, name: item?.name ?? "?", img: item?.img ?? "", rarity: rulesOfItem(item)?.rarity ?? "common", left: a.left, total: f.lasts === "turns" ? f.turns : null, locked: f.locked === true, upkeep: f.upkeep ? { amount: f.upkeep.amount, label: up?.label ?? f.upkeep.resource } : null };
    });
  }

  return { start, end, gate, refused, turnStart, turnEnd, check, view, fightOver, onEnded: (fn) => { ended = fn; }, isOn: (item) => isOn(flagOf(item?.actor), item?.id), tags: (actor) => formTags(flagOf(actor), rulesOf(actor)) };
}
