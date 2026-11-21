import { readItemRules } from "../core/items/rules.mjs";
import { readLoadout, slottedSkillIds } from "../core/skills/skills.mjs";
import { descriptionOf } from "../core/items/writing.mjs";
import { effectOf } from "../core/effects/template.mjs";
import { attachedOf, resolveTargets } from "../core/effects/attach.mjs";
import { readInstance, makeInstance, planApply, planEquipped, triggerSteps, resourceDelta, canRemove } from "../core/effects/instances.mjs";
import { tickOf, passOf } from "../core/combat/turns.mjs";
import { runTransaction } from "./transactions.mjs";
import { AuthorityRejection } from "./authority.mjs";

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
 *   pickTargets?(item, attachment, template) → [uuid] | null, announce?(name, payload), events? }
 */
export const APPLY_OPERATION = "effects.apply";

export function createEffectRuntime({ moduleId, authority, gateway, journal, logger, docs, resources, roll, getUser, hasActiveGM, playersRemoveHarmful, confirmOthers = () => true, now = () => Date.now(), pickTargets = null, announce = () => {}, events = null }) {
  const flagOf = (ae) => ae._source?.flags?.[moduleId]?.effect ?? ae.flags?.[moduleId]?.effect;
  const list = (actor) => docs.effectsOf(actor).flatMap((ae) => {
    const instance = readInstance(flagOf(ae));
    return instance ? [{ id: ae.id, ae, instance }] : [];
  });
  const aeData = (instance) => ({
    name: instance.name, img: instance.img, description: instance.description ?? "", origin: instance.source?.item ?? null,
    transfer: false, disabled: false, flags: { [moduleId]: { effect: instance } }
  });
  const changed = (actor) => events?.emit?.("effects:changed", { actor });

  /** The template behind an effect item, read fresh; null when it is gone or not an effect. */
  async function loadTemplate(uuid) {
    const item = await docs.fromUuid(uuid);
    const rules = readItemRules(item?._source?.flags?.[moduleId]?.item);
    const effect = effectOf(rules);
    return effect ? { uuid, name: item.name, img: item.img, rarity: rules.rarity, description: descriptionOf(rules).text, effect } : null;
  }

  /** Runs one trigger's payloads on an actor. → { lines, undo() }; throws when a change cannot be written. */
  async function runTrigger(actor, instance, trigger) {
    const lines = [];
    const done = [];
    const undo = async () => { for (const d of done.reverse()) await resources.change(actor, d.resource, -d.delta); };
    try {
      for (const step of triggerSteps(instance, trigger)) {
        if (step.kind === "roll") {
          const r = await roll(step.formula);
          lines.push({ kind: "roll", formula: step.formula, total: r.total, label: step.label });
          continue;
        }
        const res = resources.get(actor, step.resource);
        if (!res) { lines.push({ kind: "missing", resource: step.resource }); continue; }
        const rolled = step.mode === "dice" ? (await roll(String(step.value))).total : 0;
        const { delta } = resourceDelta(step, rolled, res);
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

  /** Applies a template on an actor this client may write. o: { via, source, attachment, sourceItemId, by } */
  /** One apply at a time per actor: two at once would plan from the same stacks (lost stack or a double effect). */
  function applyLocal(actor, template, o) { return queued(`apply:${actor.uuid}`, () => applyNow(actor, template, o)); }
  async function applyNow(actor, template, o, depth = 0) {
    const count = Math.max(1, Math.min(9999, Number.isInteger(o.count) ? o.count : 1));
    const next = makeInstance(template, { ...o, count, by: o.by ?? getUser().id, at: now() });
    const current = list(actor);
    const plan = planApply(current, next, count);
    if (plan.action === "refuse") return { ok: false, reason: plan.reason };
    // Board 68: a stack already at its max that ignores more: nothing is written, the caller still hears about it.
    if (plan.action === "same") {
      announce("effectApplied", { actor, id: plan.id, instance: plan.instance, action: "same", capped: true, added: 0, lines: [] });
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
    // Board 68: one more at the max turns the stack into another (Bleed → Severe Blood Loss). Never deeper than 3
    // steps, so two stacks that turn into each other cannot loop.
    if (plan.turn && depth < 3) result.turned = await turnInto(actor, tx.ctx.id, plan.instance, plan.turn, o, depth);
    changed(actor);
    return result;
  }

  async function turnInto(actor, id, instance, turn, o, depth) {
    const template = await loadTemplate(turn.into.uuid);
    if (!template) { logger.warn(`"${instance.name}" turns into an effect that no longer exists`); return null; }
    if (turn.consume) await removeNow(actor, id, { reason: "transformed", force: true });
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
    const att = attachedOf(readItemRules(item?._source?.flags?.[moduleId]?.item), "use").find((a) => a.id === entry?.attachment);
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
    const att = attachedOf(readItemRules(item._source?.flags?.[moduleId]?.item), "use").find((a) => a.id === payload.attachment);
    if (!att || att.target === "self") throw new AuthorityRejection("not-allowed");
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
  const removing = new Set();
  async function remove(actor, id, o = {}) {
    const key = `${actor.uuid}:${id}`;
    if (removing.has(key)) return { ok: false, reason: "busy" };
    removing.add(key);
    try { return await removeNow(actor, id, o); } finally { removing.delete(key); }
  }
  async function removeNow(actor, id, { reason = "manual", force = false } = {}) {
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
    const items = [...(actor?.items ?? [])].map((item) => ({ id: item.id, branchOf: item._source?.flags?.[mod]?.skill?.branchOf }));
    return slottedSkillIds(readLoadout(actor?._source?.flags?.[mod]?.skills), items);
  }

  /** Effects that are on while an item is worn follow the actor's worn items (owner answer 2026-11-09). */
  function syncEquipped(actor) {
    if (actor?.isOwner !== true) return Promise.resolve({ ok: true, added: 0, removed: 0 });
    return queued(actor.uuid, async () => {
      const worn = [];
      const slotted = equippedSkillIds(actor, moduleId);
      for (const item of actor.items ?? []) {
        const on = slotted.has(item.id) || (item._source?.system?.equipped === true && (item._source?.system?.quantity ?? 1) > 0);
        if (!on) continue;
        for (const attachment of attachedOf(readItemRules(item._source?.flags?.[moduleId]?.item), "equipped")) {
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
  async function prepareUse(item, rules) {
    const attached = attachedOf(rules, "use");
    const actor = item.actor;
    if (!attached.length || !actor) return { ok: true, plan: null };
    const plan = [];
    for (const attachment of attached) {
      const template = await loadTemplate(attachment.uuid);
      if (!template) { logger.warn(`"${item.name}" has an attached effect that no longer exists; skipped`); continue; }
      const picked = attachment.target === "ask" ? (pickTargets ? await pickTargets(item, attachment, template) : docs.targetedActors()) : undefined;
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
          results.push({ ok: true, pending: true, id: `p${now().toString(36)}${results.length}`, name, rarity, target: uuid, targetName: actor.name, item: item.uuid, attachment: attachment.id, by: getUser().id });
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
  async function tick(actor, phase, own, passed = null) {
    const out = [];
    for (const { id, ae, instance } of list(actor)) {
      const t = passed ? passOf(instance, passed.n, passed.all) : tickOf(instance, phase, own);
      if (!t) continue;
      let ran = null;
      try {
        ran = t.run ? await runTrigger(actor, instance, phase) : { lines: [] };
        if (t.expires) {
          const r = await remove(actor, id, { reason: "expired", force: true });
          if (!r.ok) throw new Error(`could not expire (${r.reason})`);
        } else if (Array.isArray(t.timers)) {
          // Board 68: each stack's own timer; the ones that ran out fall off.
          await docs.update(ae, { [`flags.${moduleId}.effect.remaining`]: t.remaining, [`flags.${moduleId}.effect.timers`]: t.timers, [`flags.${moduleId}.effect.stacks`]: t.stacks }, { buxa: { via: "effects" } });
          if (t.stacks < instance.stacks) announce("stacksLost", { actor, id, instance, lost: instance.stacks - t.stacks });
        } else if (t.remaining !== instance.remaining) await docs.update(ae, { [`flags.${moduleId}.effect.remaining`]: t.remaining }, { buxa: { via: "effects" } });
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
  async function takeStacks(actor, id, n = 1, o = {}) {
    return queued(`apply:${actor.uuid}`, async () => {
      const found = list(actor).find((c) => c.id === id);
      if (!found) return { ok: false, reason: "missing" };
      const left = Math.max(0, found.instance.stacks - Math.max(1, n));
      if (left === 0) { const r = await removeNow(actor, id, { reason: o.reason ?? "used", force: o.force === true }); return r.ok ? { ok: true, stacks: 0 } : r; }
      const timers = Array.isArray(found.instance.timers) ? [...found.instance.timers].sort((a, b) => b - a).slice(0, left) : null;
      const res = await gateway.updateFlag(found.ae, "effect", (cur) => ({ ...cur, stacks: left, ...(timers ? { timers, remaining: Math.max(...timers) } : {}) }), { context: { action: "effect-stacks-taken" } });
      if (!res.ok) return { ok: false, reason: "failed" };
      announce("stacksLost", { actor, id, instance: found.instance, lost: found.instance.stacks - left });
      changed(actor);
      return { ok: true, stacks: left };
    });
  }

  return { register, confirm, list: (actor) => list(actor).map(({ id, instance }) => ({ id, instance })), apply, remove, takeStacks, syncEquipped, prepareUse, runUse, dropCondition, onNativeDelete, loadTemplate, tick };
}
