import { plusOf } from "../core/options/plus.mjs";
import { waitingEffect, isWaiting, mixFor, becomesAfter, becomesAtMax, fadedTurns, timesSeen, seenMore } from "../core/effects/special.mjs";

/**
 * Special rules that act while an effect lands or ends (owner 2026-12-22): starts later, mixes with another, turns into
 * another, lasts less each time. The effect runtime calls these inside its own queue, so they use its unqueued steps.
 * deps: { gateway, fightOf(actor) → { id } | null, seenOf(actor) → flag, waitingName(name), logger }
 * steps (from the runtime): { applyNow, removeNow, loadTemplate, announce }
 */
export const createEffectSpecial = ({ gateway, fightOf, seenOf, waitingName = (n) => n, logger = null }) => ({ applyNow, removeNow, loadTemplate, announce }) => {
  const DEEP = 3; // two effects that turn into each other can never loop

  async function give(actor, uuid, count, o, depth, from) {
    const template = await loadTemplate(uuid);
    if (!template) { logger?.warn(`"${from.name}" turns into an effect that no longer exists`); return null; }
    const res = await applyNow(actor, template, { via: "api", source: o?.source ?? from.source ?? null, by: o?.by ?? from.by, count }, depth + 1);
    if (res?.ok) announce("effectTransformed", { actor, from, to: res });
    return res;
  }

  /** Before an effect lands. → null (as usual) | { template } (land this instead) | { done: result } (already handled) */
  async function incoming(actor, template, o, current, depth) {
    if (o.via === "equipped" || template.effect.later) return null;
    if (depth < DEEP) {
      const m = mixFor(current, template.effect, template.uuid);
      if (m) {
        await removeNow(actor, m.id, { reason: "transformed", force: true, quiet: true });
        const res = await give(actor, m.into, m.count, o, depth, m.instance);
        if (res) return { done: res };
      }
    }
    const delay = plusOf(template.effect, "delay", "effect");
    if (delay && !o.woken) return { template: { ...template, name: waitingName(template.name), effect: waitingEffect(template.effect, delay.turns, o.count ?? 1) } };
    const fade = plusOf(template.effect, "fade", "effect");
    const fight = fade && template.effect.mode === "timed" ? fightOf(actor)?.id ?? null : null;
    if (!fight) return null;
    const turns = fadedTurns(template.effect.turns, fade.less, timesSeen(seenOf(actor), fight, template.uuid));
    if (turns < 1) return { refuse: "resisted" };
    await gateway.updateFlag(actor, "fxSeen", (seen) => seenMore(seen, fight, template.uuid), { context: { action: "effect-seen" } });
    return turns === template.effect.turns ? null : { template: { ...template, effect: { ...template.effect, turns } } };
  }

  /** It landed or gained a stack: at its highest count it may turn into another. */
  async function landed(actor, id, instance, o, depth) {
    const next = depth < DEEP ? becomesAtMax(instance) : null;
    if (!next) return null;
    await removeNow(actor, id, { reason: "transformed", force: true, quiet: true });
    return give(actor, next.uuid, next.count, o, depth, instance);
  }

  /** It ended: one that was waiting starts now; one that turns into another does. */
  async function ended(actor, instance, reason) {
    if (isWaiting(instance)) {
      const template = reason === "expired" ? await loadTemplate(instance.template) : null;
      if (template) await applyNow(actor, template, { via: instance.via, source: instance.source, attachment: instance.attachment, by: instance.by, count: instance.effect.later.count, woken: true });
      return;
    }
    const next = becomesAfter(instance, reason);
    if (next) await give(actor, next.uuid, next.count, null, 0, instance);
  }
  return { incoming, landed, ended };
};
