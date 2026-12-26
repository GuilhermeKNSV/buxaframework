import { traitChanges, cleansed, resisted } from "../core/effects/extras.mjs";
import { isEquippedSource } from "../core/equipment/equip-mark.mjs";
import { readPlayedRules } from "../core/items/played.mjs";
import { readForms, activeFormIds, isFormKind } from "../core/forms/forms.mjs";
import { readLoadout, slottedSkillIds, skillFacts } from "../core/skills/skills.mjs";
import { readDna, activeIds } from "../core/dna/dna.mjs";
import { descriptionOf } from "../core/items/writing.mjs";
import { effectOf } from "../core/effects/template.mjs";
import { attachedOf, resolveTargets, landableOf } from "../core/effects/attach.mjs";
import { readInstance, makeInstance, planApply, planEquipped, triggerSteps, resourceDelta, canRemove } from "../core/effects/instances.mjs";
import { tickOf, passOf } from "../core/combat/turns.mjs";
import { runTransaction } from "./transactions.mjs";
import { AuthorityRejection } from "./authority.mjs";
import { createRuleRunner } from "./effect-rules.mjs";
import { isStack } from "../core/effects/stacks.mjs";
import { firesAt } from "../core/effects/turn-cue.mjs";
import { createRollsAhead } from "./effect-ahead.mjs";
import { nextAge } from "../core/effects/special.mjs";

/**
 * Applied effects (M5-6; spec effects R19–R27, R30, R34, R39; ADR 0009): apply, stack, replace, remove, effects that
 * are on while an item is worn, and effects applied when an item is used.
 * - An applied effect is an ActiveEffect on the affected actor (no second store).
 * - The effect is written first and its "when applied" payload runs second, in one transaction: a failed payload
 *   takes the effect back, a failed write runs nothing (legacy bug: flag written before its payload ran).
 * - A user writes on actors they own; anything else is asked of the active GM (authority channel), who checks that
 *   the sender owns the item and that the item really carries that effect (R20).
 *
 * deps: { moduleId, authority, gateway, journal, logger,
 *   docs: { fromUuid(uuid), effectsOf(actor) → ActiveEffect[], create(actor, data) → ActiveEffect, remove(ae, options), update(ae, data, options),
 *           user(id), targetedActors() → [uuid] },
 *   resources: { get(actor, id) → { value, max, label } | null, change(actor, id, delta) → { ok } },
 *   roll(formula) → { total }, getUser() → { id, isGM }, hasActiveGM(), playersRemoveHarmful(), now(),
 *   pickTargets?(item, attachment, template) → [uuid] | null, pointTargets?(item, { max, fromTargets }) → [uuid] | null, announce?(name, payload), events? }
 */
export const APPLY_OPERATION = "effects.apply";

export function createEffectRuntime({ moduleId, authority, gateway, journal, logger, resistChance = () => 0, random = Math.random, typedDamage = null, typedAmount = null, docs, resources, roll, getUser, hasActiveGM, playersRemoveHarmful, confirmOthers = () => true, now = () => Date.now(), pickTargets = null, pointTargets = null, announce = () => {}, events = null }) {
  const flagOf = (ae) => ae._source?.flags?.[moduleId]?.effect ?? ae.flags?.[moduleId]?.effect;
  const list = (actor) => docs.effectsOf(actor).flatMap((ae) => {
    const instance = readInstance(flagOf(ae));
    return instance ? [{ id: ae.id, ae, instance }] : [];
  });
  // core/effects/extras: resistances ride on the ActiveEffect as dnd5e trait changes.
  const aeData = (instance) => ({
    name: instance.name, img: instance.img, description: instance.description ?? "", origin: instance.source?.item ?? null,
    transfer: false, disabled: false, changes: traitChanges(instance.effect), flags: { [moduleId]: { effect: instance } }
  });
  const changed = (actor) => events?.emit?.("effects:changed", { actor });

  /** The template behind an effect item, read fresh; null when it is gone or not an effect. */
  async function loadTemplate(uuid) {
    const item = await docs.fromUuid(uuid);
    const rules = readPlayedRules(item?._source?.flags?.[moduleId]);
    const effect = effectOf(rules);
    return effect ? { uuid, name: item.name, img: item.img, rarity: rules.rarity, description: descriptionOf(rules).text, effect } : null;
  }

  const ahead = createRollsAhead({ list: (a) => list(a), roll, resources, typedAmount });
  /** Runs one trigger's payloads on an actor. → { lines, undo() }; throws when a change cannot be written. */
  const runTrigger = (actor, instance, trigger) => runSteps(actor, triggerSteps(instance, trigger), instance.key);

  /** Runs resource and roll steps on an actor (triggers, stack rules). → { lines, undo() } */
  async function runSteps(actor, steps, self = null) {
    const lines = [];
    const done = [];
    const undo = async () => { for (const d of done.reverse()) await resources.change(actor, d.resource, -d.delta); };
    try {
      for (const step of steps) {
        // extras: a cleanse ends every other effect with that tag (Antidote → Poison).
        if (step.kind === "cleanse") {
          for (const id of cleansed(list(actor), step.tag)) if (list(actor).find((c) => c.id === id)?.instance.key !== self) await removeNow(actor, id, { reason: "cleansed", force: true });
          lines.push({ kind: "cleanse", tag: step.tag });
          continue;
        }
        if (step.kind === "roll") {
          const r = await roll(step.formula);
          lines.push({ kind: "roll", formula: step.formula, total: r.total, label: step.label });
          continue;
        }
        const res = resources.get(actor, step.resource);
        if (!res) { lines.push({ kind: "missing", resource: step.resource }); continue; }
        const rolled = step.mode === "dice" ? ahead.take(actor, String(step.value)) ?? (await roll(String(step.value))).total : 0;
        const { delta } = resourceDelta(step, rolled, res);
        // extras: typed damage on hit points goes through dnd5e, so resistances and immunities count.
        if (delta < 0 && step.dtype && step.resource === "hp" && typedDamage) {
          await typedDamage(actor, -delta, step.dtype);
          const real = (resources.get(actor, "hp")?.value ?? res.value) - res.value;
          if (real) done.push({ resource: "hp", delta: real });
          lines.push({ kind: "resource", resource: "hp", name: res.label ?? "hp", delta: real, label: step.label });
          continue;
        }
        if (delta !== 0) {
          const w = await resources.change(actor, step.resource, delta);
          if (w?.ok === false) throw new Error(`could not change ${step.resource}`);
          done.push({ resource: step.resource, delta });
        }
        lines.push({ kind: "resource", resource: step.resource, name: res.label ?? step.resource, delta, label: step.label });
      }
    } catch (error) {
      await undo();
      throw error;
    }
    return { lines, undo };
  }

  // Board 68: stack rules ("When … → Do …"). They run inside the actor's apply queue, so they call the unqueued steps.
  const byTemplate = (actor, uuid) => list(actor).find((c) => c.instance.template === uuid) ?? null;
  const rules = createRuleRunner({
    moduleId, docs, runSteps, now, logger,
    announce: (name, payload) => announce(name, payload),
    give: async (actor, uuid, count, depth) => { const t = await loadTemplate(uuid); if (t) await applyNow(actor, t, { via: "api", count }, depth); },
    takeOff: async (actor, uuid, n) => { const f = byTemplate(actor, uuid); if (!f) return; if (isStack(f.instance.effect)) await takeNow(actor, f.id, n, { force: true, reason: "rule" }, 3); else await removeNow(actor, f.id, { reason: "rule", force: true, quiet: true }); },
    take: (actor, id, n, depth) => takeNow(actor, id, n, { force: true, reason: "used" }, depth),
    removeByTemplate: async (actor, uuid) => { const f = byTemplate(actor, uuid); if (f) await removeNow(actor, f.id, { reason: "rule", force: true }); },
    cleanse: (actor, tag) => runSteps(actor, [{ kind: "cleanse", tag }])
  });
  const aeOf = (actor, id) => docs.effectsOf(actor).find((x) => x.id === id) ?? null;
  const counterMax = (e) => (e?.counter?.max > 0 ? e.counter.max : 0);

  /** Applies a template on an actor this client may write. o: { via, source, attachment, sourceItemId, by } */
  /** One apply at a time per actor: two at once would plan from the same stacks (lost stack or a double effect). */
  function applyLocal(actor, template, o) { return queued(`apply:${actor.uuid}`, () => applyNow(actor, template, o)); }
  // Effects that can't land again for some turns (services/use-limits): { blocked(actor, uuid), start(actor, instance) }
  let guard = null;
  // Special rules (services/effect-special): { incoming, landed, ended }
  let special = null;
  async function applyNow(actor, template, o, depth = 0) {
    const count = Math.max(1, Math.min(9999, Number.isInteger(o.count) ? o.count : 1));
    let next = makeInstance(template, { ...o, count, by: o.by ?? getUser().id, at: now() });
    const current = list(actor);
    // extras: a harmful effect that may be resisted rolls against the holder's Effect resist (from items, skills…).
    if (resisted(template.effect, resistChance(actor), Math.ceil(random() * 100))) {
      announce("effectResisted", { actor, instance: next });
      return { ok: false, reason: "resisted", name: next.name };
    }
    // extras: it ended a moment ago and can't land again yet (no endless stun).
    if (guard?.blocked(actor, template.uuid ?? next.template)) {
      announce("effectResisted", { actor, instance: next, guarded: true });
      return { ok: false, reason: "guarded", name: next.name };
    }
    const pre = await special?.incoming(actor, template, o, current, depth);
    if (pre?.done) return pre.done;
    if (pre?.refuse) { announce("effectResisted", { actor, instance: next }); return { ok: false, reason: pre.refuse, name: next.name }; }
    if (pre?.template) next = makeInstance(pre.template, { ...o, count, by: o.by ?? getUser().id, at: now() });
    const plan = planApply(current, next, count);
    if (plan.action === "refuse") return { ok: false, reason: plan.reason };
    // Board 68: a stack already at its max that ignores more: nothing is written, the caller still hears about it.
    if (plan.action === "same") {
      announce("effectApplied", { actor, id: plan.id, instance: plan.instance, action: "same", capped: true, added: 0, lines: [] });
      await rules.run(actor, { id: plan.id, ae: aeOf(actor, plan.id), instance: plan.instance }, [{ kind: "overMax" }], depth);
      return { ok: true, action: "same", id: plan.id, name: plan.instance.name, img: plan.instance.img, rarity: plan.instance.rarity, stacks: plan.instance.stacks, turns: plan.instance.remaining, capped: true, added: 0, lines: [] };
    }
    const old = plan.id ? current.find((c) => c.id === plan.id) : null;
    const lines = [];
    const steps = [];
    if (plan.action === "replace") {
      steps.push({
        name: "old effect ends",
        run: async () => { const ended = await runTrigger(actor, old.instance, "remove"); lines.push(...ended.lines); return ended; },
        undo: (_ctx, ended) => ended.undo()
      }, {
        name: "remove old effect",
        run: () => docs.remove(old.ae, { buxa: { via: "effects", reason: "replaced" } }),
        undo: () => docs.create(actor, aeData(old.instance))
      });
    }
    const tx = await runTransaction("effect-apply", [
      ...steps,
      {
        name: "write effect",
        run: async (ctx) => {
          if (plan.action === "update") {
            const res = await gateway.updateFlag(old.ae, "effect", () => plan.instance, { context: { action: "effect-apply" } });
            if (!res.ok) throw new Error("could not update the effect");
            ctx.id = old.id;
            return null;
          }
          const created = await docs.create(actor, aeData(plan.instance));
          if (!created) throw new Error("could not create the effect");
          ctx.id = created.id;
          return created;
        },
        undo: async (_ctx, created) => {
          if (plan.action === "update") await gateway.updateFlag(old.ae, "effect", () => old.instance, { context: { action: "effect-apply-undo" } });
          else await docs.remove(created, { buxa: { via: "effects", reason: "undo" } });
        }
      },
      {
        name: "when applied",
        run: async (ctx) => { ctx.applied = await runTrigger(actor, plan.instance, "apply"); lines.push(...ctx.applied.lines); }
      }
    ], { journal, logger });
    if (!tx.ok) return { ok: false, reason: "failed" };
    const added = plan.action === "create" ? plan.instance.stacks : plan.added ?? (plan.action === "update" ? plan.instance.stacks - (old?.instance.stacks ?? 0) : 1);
    const result = { ok: true, action: plan.action, id: tx.ctx.id, name: plan.instance.name, img: plan.instance.img, rarity: plan.instance.rarity, stacks: plan.instance.stacks, turns: plan.instance.remaining, capped: plan.capped === true, added, lines };
    if (plan.action === "replace") announce("effectRemoved", { actor, id: old.id, instance: old.instance, reason: "replaced" });
    announce("effectApplied", { actor, id: result.id, instance: plan.instance, action: plan.action, capped: result.capped, added, lines });
    // Board 68: the stack's rules for this change (reached 3, at its max, one more at the max…).
    if (isStack(plan.instance.effect)) {
      const before = plan.action === "create" ? 0 : old?.instance.stacks ?? 0;
      const over = plan.capped && before >= counterMax(plan.instance.effect) ? [{ kind: "overMax" }] : [];
      await rules.run(actor, { id: tx.ctx.id, ae: aeOf(actor, tx.ctx.id), instance: plan.instance }, rules.countEvents(before, plan.instance.stacks, counterMax(plan.instance.effect), over), depth);
    } else if (plan.action === "create" || plan.action === "replace") {
      // Effects and stacks are one thing (owner 2026-12-12): a plain effect's rules run when it lands too.
      await rules.run(actor, { id: tx.ctx.id, ae: aeOf(actor, tx.ctx.id), instance: plan.instance }, [{ kind: "applied" }], depth);
    }
    // Board 68: one more at the max turns the stack into another (Bleed → Severe Blood Loss). Never deeper than 3
    // steps, so two stacks that turn into each other cannot loop.
    if (plan.turn && depth < 3) result.turned = await turnInto(actor, tx.ctx.id, plan.instance, plan.turn, o, depth);
    else if (special) { const t = await special.landed(actor, tx.ctx.id, plan.instance, o, depth); if (t?.ok) result.turned = { name: t.name, stacks: t.stacks }; }
    changed(actor);
    return result;
  }

  async function turnInto(actor, id, instance, turn, o, depth) {
    const template = await loadTemplate(turn.into.uuid);
    if (!template) { logger.warn(`"${instance.name}" turns into an effect that no longer exists`); return null; }
    if (turn.consume) await removeNow(actor, id, { reason: "transformed", force: true, quiet: true });
    const res = await applyNow(actor, template, { via: o.via ?? "api", source: o.source ?? null, count: turn.into.count, by: o.by }, depth + 1);
    if (res?.ok) announce("effectTransformed", { actor, from: instance, to: res });
    return res?.ok ? { name: res.name, stacks: res.stacks } : null;
  }

  /**
   * Applies an effect template to an actor. On an actor this user cannot write, only an effect attached to an item
   * they own can be applied, through the GM (o.item + o.attachment).
   */
  async function apply(actor, templateUuid, o = {}) {
    if (actor.isOwner === true) {
      const template = withOverrides(await loadTemplate(templateUuid), o);
      if (!template) return { ok: false, reason: "missing-effect" };
      return applyLocal(actor, template, { via: o.via ?? "api", source: o.source ?? null, attachment: o.attachment ?? null, sourceItemId: o.sourceItemId ?? null, count: o.count });
    }
    if (!o.item || !o.attachment) return { ok: false, reason: "not-allowed" };
    const res = await authority.request(APPLY_OPERATION, { actor: actor.uuid, item: o.item, attachment: o.attachment });
    if (!res.ok) return { ok: false, reason: res.error === "rejected" ? (res.message || "not-allowed") : res.error };
    // The GM's client announced it there; this client only tells its own user.
    announce("effectAppliedElsewhere", { actor, result: res.result });
    return res.result;
  }

  /**
   * Board 67: the GM may change one application (GM Shortcut, right-click a tile): how long it lasts and what the
   * timers already running do. The template itself is not changed. o: { turns?, again? }
   */
  function withOverrides(template, o) {
    if (!template) return null;
    const e = { ...template.effect };
    if (Number.isInteger(o.turns) && o.turns >= 1 && e.mode === "timed") e.turns = Math.min(100000, o.turns);
    if (["keep", "refresh", "extend"].includes(o.again) && e.kind === "stack" && e.counter) e.counter = { ...e.counter, again: o.again === "extend" && e.counter.timers === "each" ? "keep" : o.again };
    return { ...template, effect: e };
  }

  /**
   * GM: apply an effect that waited in a use card (owner 2026-11-12). entry: { target, item, attachment, by }.
   * The item must still carry that effect on use; the GM's click is the authority.
   */
  async function confirm(entry) {
    if (getUser().isGM !== true) return { ok: false, reason: "not-allowed" };
    const item = await docs.fromUuid(entry?.item);
    const att = landableOf(readPlayedRules(item?._source?.flags?.[moduleId])).find((a) => a.id === entry?.attachment);
    if (!item || !att) return { ok: false, reason: "missing-effect" };
    // The card's data could have been written by anyone: the user named in it must own the item.
    const by = docs.user(entry.by);
    if (!by || item.testUserPermission?.(by, "OWNER") !== true) return { ok: false, reason: "not-allowed" };
    const actor = await docs.fromUuid(entry.target);
    if (!actor || actor.documentName !== "Actor") return { ok: false, reason: "no-target" };
    const template = await loadTemplate(att.uuid);
    if (!template) return { ok: false, reason: "missing-effect" };
    return applyLocal(actor, template, { via: "use", source: { item: item.uuid, name: item.name }, attachment: att.id, by: entry.by });
  }

  /** GM side of apply-on-others: the sender must own the item and the item must carry that effect, on use. */
  async function onApplyRequest({ payload, senderId }) {
    // While the GM confirms effects on others, a player can never apply one directly (end check 2026-11-12).
    if (confirmOthers()) throw new AuthorityRejection("not-allowed");
    const sender = docs.user(senderId);
    const item = await docs.fromUuid(payload?.item);
    if (!sender || !item || item.testUserPermission?.(sender, "OWNER") !== true) throw new AuthorityRejection("not-allowed");
    const played = readPlayedRules(item._source?.flags?.[moduleId]);
    const att = landableOf(played).find((a) => a.id === payload.attachment);
    // Board 121 A: an effect a dice group applies goes to whoever the pointer picked, whatever its own target says.
    // Owner 2026-12-13: an effect a dice trigger applies ("When the dice…") goes there too.
    const byGroup = (played?.groups ?? []).some((g) => g?.apply?.effects?.includes?.(att?.id)
      || (g?.triggers ?? []).some((t) => (t?.do ?? []).some((a) => a?.kind === "effect" && a.attachment === att?.id)));
    if (!att || (att.target === "self" && !byGroup)) throw new AuthorityRejection("not-allowed");
    const actor = await docs.fromUuid(payload.actor);
    if (!actor || actor.documentName !== "Actor") throw new AuthorityRejection("no-target");
    // A "targeted" effect lands only on an actor the sender has targeted (Foundry syncs User#targets).
    if (att.target === "targeted" && !sender.isGM && sender.targets) {
      const targeted = [...sender.targets].some((t) => (t.actor?.uuid ?? t.document?.actor?.uuid) === actor.uuid);
      if (!targeted) throw new AuthorityRejection("no-target");
    }
    const template = await loadTemplate(att.uuid);
    if (!template) throw new AuthorityRejection("missing-effect");
    const res = await applyLocal(actor, template, { via: "use", source: { item: item.uuid, name: item.name }, attachment: att.id, by: senderId });
    if (!res.ok) throw new AuthorityRejection(res.reason);
    return res;
  }

  /** Ends an applied effect: its "when it ends" payload fires once, then it is deleted (R25). */
  // Same per-actor queue as apply/tick/take: a remove must not interleave with an apply that planned an update on it.
  // Code already inside that queue (tick) calls removeOnce directly, or it would wait on itself.
  const removing = new Set();
  const remove = (actor, id, o = {}) => queued(`apply:${actor.uuid}`, () => removeOnce(actor, id, o));
  async function removeOnce(actor, id, o = {}) {
    const key = `${actor.uuid}:${id}`;
    if (removing.has(key)) return { ok: false, reason: "busy" };
    removing.add(key);
    try { return await removeNow(actor, id, o); } finally { removing.delete(key); }
  }
  async function removeNow(actor, id, { reason = "manual", force = false, quiet = false } = {}) {
    const found = list(actor).find((c) => c.id === id);
    if (!found) return { ok: false, reason: "missing" };
    const user = getUser();
    const allowed = force || canRemove({ isGM: user.isGM === true, isOwner: actor.isOwner === true, nature: found.instance.effect.nature, playersRemoveHarmful: playersRemoveHarmful() === true });
    if (!allowed) return { ok: false, reason: "not-allowed" };
    let ended;
    try {
      ended = await runTrigger(actor, found.instance, "remove");
      await docs.remove(found.ae, { buxa: { via: "effects", reason } });
    } catch (error) {
      await ended?.undo();
      logger.error("effect could not be removed", error);
      return { ok: false, reason: "failed" };
    }
    announce("effectRemoved", { actor, id, instance: found.instance, reason, lines: ended.lines });
    await guard?.start(actor, found.instance)?.catch?.(() => {});
    // Board 68: a stack that ends runs its "expires" / "drops below" / "reaches zero" rules (not when it turned into another).
    if (!quiet && isStack(found.instance.effect)) await rules.run(actor, { id, ae: null, instance: found.instance }, rules.countEvents(found.instance.stacks, 0, counterMax(found.instance.effect), reason === "expired" ? [{ kind: "expires" }] : []));
    else if (!quiet) await rules.run(actor, { id, ae: null, instance: found.instance }, [{ kind: "removed" }, ...(reason === "expired" ? [{ kind: "expires" }] : [])]);
    await special?.ended(actor, found.instance, reason);
    changed(actor);
    return { ok: true, name: found.instance.name, lines: ended.lines };
  }

  /** An effect deleted outside Buxa (dnd5e's own list) still fires "when it ends", on the client that deleted it. */
  async function onNativeDelete(ae, options, userId) {
    if (options?.buxa?.via === "effects" || userId !== getUser().id) return;
    const instance = readInstance(flagOf(ae));
    const actor = ae.parent;
    if (!instance || actor?.documentName !== "Actor") return;
    try {
      const ended = await runTrigger(actor, instance, "remove");
      announce("effectRemoved", { actor, id: ae.id, instance, reason: "manual", lines: ended.lines });
      await guard?.start(actor, instance)?.catch?.(() => {});
    } catch (error) {
      logger.error("an effect's ending could not run", error);
    }
    changed(actor);
  }

  // One sync per actor at a time: two item updates in a row must not start the same effect twice.
  const queues = new Map();
  function queued(key, task) {
    const run = (queues.get(key) ?? Promise.resolve()).then(task, task);
    const tail = run.catch(() => {});
    queues.set(key, tail);
    tail.then(() => { if (queues.get(key) === tail) queues.delete(key); });
    return run;
  }

  /** Skills in the Skills panel count as equipped (board 57 A): equipped, passive, and the moves of an equipped branch. */
  function equippedSkillIds(actor, mod) {
    const items = [...(actor?.items ?? [])].map((item) => skillFacts(item.id, item._source?.flags?.[mod]));
    const ids = slottedSkillIds(readLoadout(actor?._source?.flags?.[mod]?.skills), items);
    // DNA (ADR 0017): its "while equipped" effects are on while it is active in a header field.
    for (const id of activeIds(readDna(actor?._source?.flags?.[mod]?.dna), items.map((i) => i.id))) ids.add(id);
    // Board 95: a form's "while equipped" effects are on while the form is on (slotted or not).
    const formsOn = activeFormIds(readForms(actor?._source?.flags?.[mod]?.forms));
    for (const it of actor?.items ?? []) if (isFormKind(readPlayedRules(it._source?.flags?.[mod])?.kind)) { if (formsOn.has(it.id)) ids.add(it.id); else ids.delete(it.id); }
    return ids;
  }

  /** Effects that are on while an item is worn follow the actor's worn items (owner answer 2026-11-09). */
  function syncEquipped(actor) {
    if (actor?.isOwner !== true) return Promise.resolve({ ok: true, added: 0, removed: 0 });
    return queued(actor.uuid, async () => {
      const worn = [];
      const slotted = equippedSkillIds(actor, moduleId);
      for (const item of actor.items ?? []) {
        const on = slotted.has(item.id) || (isEquippedSource(item._source) && (item._source?.system?.quantity ?? 1) > 0);
        if (!on) continue;
        for (const attachment of attachedOf(readPlayedRules(item._source?.flags?.[moduleId]), "equipped")) {
          worn.push({ itemId: item.id, itemUuid: item.uuid, itemName: item.name, attachment });
        }
      }
      const plan = planEquipped(worn, list(actor));
      let added = 0;
      let removed = 0;
      for (const id of plan.remove) if ((await remove(actor, id, { reason: "unequipped", force: true })).ok) removed += 1;
      for (const w of plan.add) {
        const template = await loadTemplate(w.attachment.uuid);
        if (!template) { logger.warn(`"${w.itemName}" has an attached effect that no longer exists; skipped`); continue; }
        const res = await applyLocal(actor, template, { via: "equipped", source: { item: w.itemUuid, name: w.itemName }, attachment: w.attachment.id, sourceItemId: w.itemId });
        if (res.ok) added += 1;
      }
      return { ok: true, added, removed };
    });
  }

  /**
   * Before an item's use is charged: who each on-use effect lands on. Nothing is written here.
   * → { ok: true, plan: null | [{ attachment, targets: [uuid] }] } | { ok: false, reason }
   */
  // o.picked: who the pointer picked for a dice group's "Apply effect" (board 121 A); only those attachments use it.
  async function prepareUse(item, rules, o = {}) {
    const attached = attachedOf(rules, "use");
    const actor = item.actor;
    if (!attached.length || !actor) return { ok: true, plan: null };
    const plan = [];
    // Owner 2026-12-13: every effect on others ("the tokens you pick" or "you have targeted") is pointed at on the map,
    // once per use; a dice group's pointer picks (o.picked) serve them all.
    const onOthers = (a) => a.target === "ask" || a.target === "targeted";
    let pointed = o.picked ?? null;
    if (!pointed && pointTargets && attached.some(onOthers)) {
      pointed = await pointTargets(item, { max: Infinity, fromTargets: true });
      if (!pointed?.length) return { ok: false, reason: "cancelled" };
    }
    for (const raw of attached) {
      const attachment = pointed && onOthers(raw) ? { ...raw, target: "ask", picked: true } : raw;
      const template = await loadTemplate(attachment.uuid);
      if (!template) { logger.warn(`"${item.name}" has an attached effect that no longer exists; skipped`); continue; }
      const picked = attachment.target !== "ask" ? undefined : attachment.picked === true && pointed ? pointed : attachment.picked === true && o.picked ? o.picked : pickTargets ? await pickTargets(item, attachment, template) : docs.targetedActors();
      const t = resolveTargets(attachment, { self: actor.uuid, targeted: docs.targetedActors(), picked });
      if (!t.ok) return { ok: false, reason: t.reason };
      plan.push({ attachment, targets: t.targets, name: template.name, rarity: template.rarity });
    }
    const others = plan.some((p) => p.targets.some((uuid) => uuid !== actor.uuid));
    if (others && !getUser().isGM && !hasActiveGM()) return { ok: false, reason: "no-gm" };
    return { ok: true, plan: plan.length ? plan : null };
  }

  /** Applies a prepared use. → { ok, results: [{ target, name, ...apply result }] }; ok is false when nothing landed. */
  async function runUse(item, plan) {
    if (!plan) return { ok: true, results: [] };
    const results = [];
    const me = item.actor?.uuid;
    for (const { attachment, targets, name, rarity } of plan) {
      for (const uuid of targets) {
        const actor = await docs.fromUuid(uuid);
        // Owner 2026-11-12 (vision pillar 3): on anyone else the effect waits in the chat card until the GM confirms
        // it (the table plays out the hit first). On yourself it lands at once. A world setting skips the wait.
        if (actor && uuid !== me && confirmOthers()) {
          results.push({ ok: true, pending: true, id: `p${now().toString(36)}${results.length}`, uuid: attachment.uuid, name, rarity, target: uuid, targetName: actor.name, item: item.uuid, attachment: attachment.id, by: getUser().id });
          continue;
        }
        const res = actor
          ? await apply(actor, attachment.uuid, { via: "use", source: { item: item.uuid, name: item.name }, item: item.uuid, attachment: attachment.id })
          : { ok: false, reason: "no-target" };
        results.push({ ...res, target: uuid, targetName: actor?.name ?? "" });
      }
    }
    return { ok: results.some((r) => r.ok), results };
  }

  /** An Effect item dropped on a sheet becomes a condition on that actor (R34); dropping it again follows its stacking. */
  async function dropCondition(actor, itemUuid) {
    if (actor.isOwner !== true) return { ok: false, reason: "not-allowed" };
    const template = await loadTemplate(itemUuid);
    if (!template) return { ok: false, reason: "missing-effect" };
    return applyLocal(actor, template, { via: "condition" });
  }

  /**
   * One turn passes for an actor (M10-1, active GM only): "start/end of turn" payloads run, durations count down,
   * expired effects end through remove (their "when it ends" fires once). phase: "start" | "end" · own: its own turn.
   * passed: { n, all } for turns jumped over (time only). → [{ name, lines, expired }]
   */
  // Same per-actor queue as apply/take: a tick must not interleave with an apply or take on the same actor.
  const tick = (actor, phase, own, passed = null) => queued(`apply:${actor.uuid}`, () => tickNow(actor, phase, own, passed).finally(() => ahead.clear(actor)));
  /** Ids of the effects that will change something at this point of the turn. Any client may ask; nothing is written. */
  const due = (actor, phase, own) => list(actor).filter(({ instance }) => firesAt(instance, phase, own, (id) => resources.get(actor, id))).map((c) => c.id);
  async function tickNow(actor, phase, own, passed = null) {
    const out = [];
    for (const { id } of list(actor)) {
      // Read it fresh: a rule of an effect ticked before may have changed or removed it.
      const cur = list(actor).find((c) => c.id === id);
      if (!cur) continue;
      let { ae, instance } = cur;
      // Board 68: "at the start / end of its turn" rules (its own turns, played turns only).
      // A rule that fails is logged and the countdown still runs (one broken rule must not stop the turn).
      if (!passed && own && Array.isArray(instance.effect.rules) && instance.effect.rules.length) {
        try { await rules.run(actor, { id, ae, instance }, [{ kind: phase === "start" ? "turnStart" : "turnEnd" }]); } catch (error) { logger.error(`effect ${instance.name}: turn rule failed`, error); }
        // The rule may have taken or given stacks, or ended the effect: count down what is there now, not the old copy.
        const fresh = list(actor).find((c) => c.id === id);
        if (!fresh) continue;
        ({ ae, instance } = fresh);
      }
      const t = passed ? passOf(instance, passed.n, passed.all) : tickOf(instance, phase, own);
      // Special rules: how long it has been on ("grows each turn", "shows itself after 2 turns").
      const age = nextAge(instance, phase, own, passed);
      const grow = () => (age === null ? null : docs.update(ae, { [`flags.${moduleId}.effect.age`]: age }, { buxa: { via: "effects" } }));
      if (!t) { await grow(); continue; }
      let ran = null;
      try {
        ran = t.run ? await runTrigger(actor, instance, phase) : { lines: [] };
        if (t.expires) {
          const r = await removeOnce(actor, id, { reason: "expired", force: true });
          if (!r.ok) throw new Error(`could not expire (${r.reason})`);
        } else if (Array.isArray(t.timers)) {
          // Board 68: each stack's own timer; the ones that ran out fall off.
          await docs.update(ae, { [`flags.${moduleId}.effect.remaining`]: t.remaining, [`flags.${moduleId}.effect.timers`]: t.timers, [`flags.${moduleId}.effect.stacks`]: t.stacks }, { buxa: { via: "effects" } });
          if (t.stacks < instance.stacks) {
            announce("stacksLost", { actor, id, instance, lost: instance.stacks - t.stacks });
            await rules.run(actor, { id, ae, instance: { ...instance, stacks: t.stacks, timers: t.timers } }, rules.countEvents(instance.stacks, t.stacks, counterMax(instance.effect), [{ kind: "expires" }]));
          }
        } else if (t.remaining !== instance.remaining) await docs.update(ae, { [`flags.${moduleId}.effect.remaining`]: t.remaining }, { buxa: { via: "effects" } });
        if (!t.expires) await grow();
        if (ran.lines.length) announce("effectTicked", { actor, id, instance, phase, lines: ran.lines });
        out.push({ name: instance.name, lines: ran.lines, expired: t.expires });
      } catch (error) {
        // The countdown was not saved: take this turn's damage or healing back, or it would run again next turn.
        await ran?.undo?.().catch?.(() => {});
        logger.error(`effect ${instance.name} could not tick`, error);
      }
    }
    if (out.length) changed(actor);
    return out;
  }

  function register() {
    authority.register(APPLY_OPERATION, onApplyRequest);
  }

  /**
   * Board 68: take stacks off (GM Shortcut, items using them up). At zero the effect ends (its "when it ends" fires).
   * → { ok, stacks (left) }
   */
  const takeStacks = (actor, id, n = 1, o = {}) => queued(`apply:${actor.uuid}`, () => takeNow(actor, id, n, o));
  async function takeNow(actor, id, n = 1, o = {}, depth = 0) {
    const found = list(actor).find((c) => c.id === id);
    if (!found) return { ok: false, reason: "missing" };
    const before = found.instance.stacks;
    const left = Math.max(0, before - Math.max(1, n));
    if (left === 0) {
      const r = await removeNow(actor, id, { reason: o.reason ?? "used", force: o.force === true, quiet: true });
      if (r.ok) await rules.run(actor, { id, ae: null, instance: found.instance }, rules.countEvents(before, 0, counterMax(found.instance.effect)), depth);
      return r.ok ? { ok: true, stacks: 0 } : r;
    }
    const timers = Array.isArray(found.instance.timers) ? [...found.instance.timers].sort((a, b) => b - a).slice(0, left) : null;
    const res = await gateway.updateFlag(found.ae, "effect", (cur) => ({ ...cur, stacks: left, ...(timers ? { timers, remaining: Math.max(...timers) } : {}) }), { context: { action: "effect-stacks-taken" } });
    if (!res.ok) return { ok: false, reason: "failed" };
    announce("stacksLost", { actor, id, instance: found.instance, lost: before - left });
    await rules.run(actor, { id, ae: found.ae, instance: { ...found.instance, stacks: left, ...(timers ? { timers } : {}) } }, rules.countEvents(before, left, counterMax(found.instance.effect)), depth);
    changed(actor);
    return { ok: true, stacks: left };
  }

  /**
   * Board 68: damage or healing landed on an actor through dnd5e (the client that applied it, owning the actor):
   * the stacks' "takes damage" / "is healed" rules. kind: "damaged" | "healed"
   */
  function react(actor, kind, extra = {}) {
    if (actor?.isOwner !== true) return Promise.resolve([]);
    return queued(`apply:${actor.uuid}`, async () => {
      const out = [];
      for (const found of list(actor)) {
        if (!(found.instance.effect.rules ?? []).length) continue;
        out.push(...(await rules.run(actor, found, [{ ...extra, kind }])));
      }
      return out;
    });
  }

  /** extras: change a running effect's own bookkeeping (hits counted, shield given…). fn(instance) → instance */
  const patch = (actor, id, fn) => queued(`apply:${actor.uuid}`, async () => {
    const f = list(actor).find((c) => c.id === id);
    if (f) await gateway.updateFlag(f.ae, "effect", (cur) => fn(cur), { context: { action: "effect-patch" } });
  });

  return { register, due, foresee: ahead.foresee, setGuard: (g) => { guard = g; }, setSpecial: (make) => { special = make({ applyNow, removeNow, loadTemplate, announce }); }, confirm, list: (actor) => list(actor).map(({ id, instance }) => ({ id, instance })), apply, remove, takeStacks, react, patch, syncEquipped, prepareUse, runUse, dropCondition, onNativeDelete, loadTemplate, tick };
}
