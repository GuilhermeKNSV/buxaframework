/**
 * Applied effects (M5-6; spec effects R19–R27, R34; ADR 0009). Pure.
 * An applied effect is an ActiveEffect on the affected actor; everything Buxa needs lives in its
 * `flags.buxaframework.effect` (versioned, ADR 0001). It carries a snapshot of the template, so a running effect
 * keeps working when its template or source item is changed or deleted (R26).
 *
 * instance = {
 *   schemaVersion, key,                      key decides what "the same effect again" means
 *   template: uuid | null, name, img, rarity, description, effect (template snapshot),
 *   source: { item: uuid | null, name } | null, via: "use" | "equipped" | "condition" | "api",
 *   attachment: id | null, by: user id, at: ms, stacks: 1.., remaining: turns | null
 * }
 */
import { isPlainObject, deepClone } from "../deep.mjs";
import { EFFECT_LIMITS, TRIGGERS, validateEffect } from "./template.mjs";
import { RARITIES, cleanRarity } from "../rarity.mjs";
import { rampFactor } from "./special.mjs";
import { isStack, maxOf, doesSomething, timersFor, addStacks, payloadScale, modifierValue } from "./stacks.mjs";

export const INSTANCE_VERSION = 1;
export const MAX_EFFECTS_PER_ACTOR = 40;

/** A stored instance, or null when it is not ours or not readable (never misread, ADR 0001). */
export function readInstance(flag) {
  if (!isPlainObject(flag) || flag.schemaVersion !== INSTANCE_VERSION) return null;
  if (typeof flag.key !== "string" || !isPlainObject(flag.effect) || !Number.isInteger(flag.stacks) || flag.stacks < 1) return null;
  const problems = [];
  validateEffect(flag.effect, (f, m) => problems.push(`${f}: ${m}`));
  return problems.length ? null : flag;
}

/** Same template on the same actor is "the same effect"; an equipped item's effect belongs to that item. */
export const instanceKey = ({ via, template, sourceItemId, attachment, from = null }) => (via === "equipped" ? `eq:${sourceItemId}:${attachment}` : `t:${template}${from ? `:${from}` : ""}`);
/** extras: per-attacker stacks keep one pile per source actor (read from the source item's uuid, else who applied it). */
const sourceActor = (o) => /^(?:Scene\.[^.]+\.Token\.[^.]+\.)?Actor\.[^.]+/.exec(o.source?.item ?? "")?.[0] ?? o.by ?? null;

/** t: { uuid, name, img, rarity, description, effect } · o: { source, via, attachment, sourceItemId, by, at } */
export function makeInstance(t, o) {
  return {
    schemaVersion: INSTANCE_VERSION,
    key: instanceKey({ via: o.via, template: t.uuid, sourceItemId: o.sourceItemId, attachment: o.attachment, from: t.effect?.counter?.perSource && isStack(t.effect) ? sourceActor(o) : null }) + (t.effect?.later ? ":later" : ""),
    template: t.uuid ?? null, name: t.name, img: t.img, rarity: cleanRarity(t.rarity, RARITIES[0]),
    description: t.description ?? "", effect: deepClone(t.effect),
    source: o.source ?? null, via: o.via, attachment: o.attachment ?? null,
    by: o.by ?? null, at: o.at ?? 0,
    // Board 68: a stack can arrive several at once (GM Shortcut, items giving 3); its timers follow its settings.
    stacks: isStack(t.effect) ? firstCount(t.effect, o.count) : 1,
    ...(isStack(t.effect) ? timersFor(t.effect, firstCount(t.effect, o.count)) : { remaining: t.effect.mode === "timed" ? t.effect.turns : null })
  };
}

/**
 * What applying `next` does, given the actor's current instances [{ id, instance }] (R21, R22, R27).
 * → { action: "create", instance }
 *   { action: "update", id, instance, capped }      refresh, or one more stack (capped = already at the maximum)
 *   { action: "replace", id, old, instance }        the old one ends (its "when it ends" fires), the new one starts
 *   { action: "refuse", reason: "limit" }
 */
export function planApply(current, next, count = 1) {
  const same = current.find((c) => c.instance.key === next.key);
  if (!same) {
    if (current.length >= MAX_EFFECTS_PER_ACTOR) return { action: "refuse", reason: "limit" };
    // A stack given more than its max at once: the extra ones follow its "at the max" rule (turn into…).
    const c = next.effect.counter;
    const over = isStack(next.effect) && count > maxOf(next.effect) && c?.atMax === "turn" && c.into?.uuid;
    return { action: "create", instance: next, ...(over ? { turn: { into: { ...c.into }, consume: c.consume !== false } } : {}) };
  }
  // Board 68: stacks add `count` and follow their timer and "at the max" settings.
  if (isStack(next.effect)) {
    const r = addStacks(same.instance, next, Math.max(1, count));
    if (r.action === "same") return { action: "same", id: same.id, instance: same.instance, capped: true };
    if (r.action === "turn") return { action: "update", id: same.id, instance: r.instance, capped: true, turn: { into: r.into, consume: r.consume } };
    return { action: "update", id: same.id, instance: r.instance, capped: r.capped, added: r.added };
  }
  const rule = next.effect.stack.rule;
  if (rule === "replace") return { action: "replace", id: same.id, old: same.instance, instance: next };
  const max = Math.min(next.effect.stack.max, EFFECT_LIMITS.stacks);
  const stacks = rule === "stack" ? Math.min(max, same.instance.stacks + 1) : Math.min(max, same.instance.stacks);
  return {
    action: "update", id: same.id,
    capped: rule === "stack" && same.instance.stacks >= max,
    // The newest application decides how it reads from now on; the time starts again (R21).
    instance: { ...next, stacks, at: same.instance.at, by: same.instance.by }
  };
}

/** Modifiers as item-increase entries, scaled by stacks (R9, R10, I6). Applied effects always count. */
export function instanceIncreases(instance) {
  // A stack with "Does something" off is only a counter (board 68).
  if (!doesSomething(instance.effect)) return [];
  const ramp = rampFactor(instance);
  return (instance.effect.modifiers ?? []).map((m) => ({
    target: { ...m.target }, mode: m.mode, value: ramp === 1 ? modifierValue(m, instance.stacks) : Math.round(modifierValue(m, instance.stacks) * ramp * 100) / 100, activation: "passive", discovery: "revealed"
  }));
}

/**
 * One trigger's payloads as steps to run. Dice are rolled by the caller; amounts of turn ticks grow with stacks (R21).
 * → [{ kind: "resource", resource, sign: 1 | -1, mode, value, times, label } | { kind: "roll", formula, label }]
 */
export function triggerSteps(instance, trigger) {
  if (!TRIGGERS.includes(trigger)) return [];
  // Owner 2026-11-12: an effect that is on because an item is worn keeps only its lasting part. Its one-time
  // triggers would fire on every equip and loadout switch (a free, repeatable heal or hit).
  if (instance.via === "equipped" && (trigger === "apply" || trigger === "remove")) return [];
  const tr = instance.effect.triggers?.[trigger];
  if (!tr?.on || !doesSomething(instance.effect)) return [];
  // Turn ticks grow x stacks unless the payload says how it scales (board 68: once, x stacks, +1 die, bigger die, +%).
  const legacy = trigger === "start" || trigger === "end";
  const ramp = rampFactor(instance);
  return tr.payloads.map((p) => {
    if (p.kind === "cleanse") return { kind: "cleanse", tag: p.tag, label: p.label ?? "" };
    if (p.kind === "roll") {
      const f = p.scale === "dice" || p.scale === "die" ? payloadScale({ ...p, amount: { mode: "dice", value: p.formula } }, instance.stacks, false).formula : p.formula;
      return { kind: "roll", formula: f, label: p.label ?? "" };
    }
    const sc = payloadScale(p, instance.stacks, legacy);
    return { kind: "resource", resource: p.resource, sign: p.op === "fill" ? 1 : -1, mode: p.amount.mode, value: sc.formula ?? p.amount.value, times: sc.factor * ramp, label: p.label ?? "", ...(p.dtype ? { dtype: p.dtype } : {}) };
  });
}

/**
 * The change a resource step really makes (I8: reported = applied): a gain stops at max (a value already above max
 * stays as it is), a drain stops at 0 (it never takes more than its amount, even from a value above max).
 */
export function resourceDelta(step, rolled, res) {
  const raw = step.mode === "dice" ? rolled : step.mode === "percent" ? Math.round((res.max * step.value) / 100) : step.value;
  const wanted = step.sign * Math.round(Math.max(0, raw) * step.times);
  const next = wanted >= 0 ? Math.max(res.value, Math.min(res.max, res.value + wanted)) : Math.max(0, res.value + wanted);
  return { wanted, delta: next - res.value };
}

/** Who may remove an applied effect (R24; owner answer 2026-11-09). */
export function canRemove({ isGM, isOwner, nature, playersRemoveHarmful }) {
  if (isGM) return true;
  if (!isOwner) return false;
  return nature !== "harmful" || playersRemoveHarmful === true;
}

/**
 * Effects that are on while an item is equipped: which to start and which to end.
 * worn: [{ itemId, itemUuid, itemName, attachment: { id, uuid } }] · current: [{ id, instance }]
 */
export function planEquipped(worn, current) {
  const wanted = new Map(worn.map((w) => [instanceKey({ via: "equipped", sourceItemId: w.itemId, attachment: w.attachment.id }), w]));
  const have = new Set();
  const remove = [];
  for (const c of current) {
    if (c.instance.via !== "equipped") continue;
    if (wanted.has(c.instance.key) && !have.has(c.instance.key)) have.add(c.instance.key);
    else remove.push(c.id);
  }
  return { add: [...wanted].filter(([key]) => !have.has(key)).map(([, w]) => w), remove };
}

/** How many stacks a new stack starts with (at least 1, at most its max). */
function firstCount(e, count) {
  return Math.max(1, Math.min(maxOf(e), Number.isInteger(count) ? count : 1));
}
