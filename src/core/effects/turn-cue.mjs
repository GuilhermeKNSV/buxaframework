import { tickOf } from "../combat/turns.mjs";
import { triggerSteps, resourceDelta } from "./instances.mjs";
import { rulesFor } from "./rules.mjs";
import { payloadScale } from "./stacks.mjs";

/**
 * What an effect is about to do at a point of the turn, so it can be shown before it lands (owner 2026-12-24).
 * READ_MS: time to read the number before the camera leaves. PAN_MS: the longest a turn camera move takes.
 */
export const READ_MS = 700;
export const PAN_MS = 700;

/** One action of a stack rule as steps to run. */
export function actionSteps(a, stacks) {
  if (a.kind === "roll") return [{ kind: "roll", formula: a.formula, label: "" }];
  const sc = payloadScale(a, stacks, false);
  return [{ kind: "resource", resource: a.resource, sign: a.op === "fill" ? 1 : -1, mode: a.amount.mode, value: sc.formula ?? a.amount.value, times: sc.factor, label: "" }];
}

/** Its steps at this point of the turn, in the order they run. An action that is neither a change nor a roll: { kind }. */
export function stepsAt(instance, phase, own) {
  const steps = [];
  if (own) {
    for (const { rule, undo } of rulesFor(instance.effect.rules, { kind: phase === "start" ? "turnStart" : "turnEnd" }, instance.fired ?? [])) {
      if (!undo) for (const a of rule.do ?? []) steps.push(...(a.kind === "resource" || a.kind === "roll" ? actionSteps(a, instance.stacks) : [{ kind: a.kind }]));
    }
  }
  const t = tickOf(instance, phase, own);
  if (t?.run) steps.push(...triggerSteps(instance, phase));
  if (t?.expires) steps.push(...triggerSteps(instance, "remove"));
  return steps;
}

/**
 * Whether it will really change a value. Healing at full, or damage at zero, changes nothing: nothing to show, so
 * nothing to wait for. resOf(id) → { value, max } | null.
 */
export const firesAt = (instance, phase, own, resOf) => stepsAt(instance, phase, own).some((s) => {
  const res = s.kind === "resource" ? resOf(s.resource) : null;
  return !!res && resourceDelta(s, 1, res).delta !== 0;
});
