import { rulesFor } from "../core/effects/rules.mjs";
import { payloadScale } from "../core/effects/stacks.mjs";

/**
 * Runs a stack's rules (board 68 A; core/effects/rules): when something happened to a stack, do what the GM set up.
 * Rules only ever follow a change Buxa made (given, taken, a timer, a turn, damage dealt through dnd5e); never a guess.
 * A rule that gives something can set off more rules; that chain stops after 3 steps.
 * deps: { moduleId, docs: { update(ae, data, options) }, runSteps(actor, steps) → { lines },
 *   give(actor, uuid, count, depth), takeOff(actor, uuid, n) (the "while" undo), take(actor, aeId, n, depth),
 *   removeByTemplate(actor, uuid), now(), announce(name, payload), logger }
 */
export function createRuleRunner({ moduleId, docs, runSteps, give, takeOff, take, removeByTemplate, cleanse = async () => {}, now = () => Date.now(), announce = () => {}, logger }) {
  /** The steps of one "resource" or "roll" action, grown with the count like the stack's own amounts. */
  function stepsOf(a, stacks) {
    if (a.kind === "roll") return [{ kind: "roll", formula: a.formula, label: "" }];
    const sc = payloadScale(a, stacks, false);
    return [{ kind: "resource", resource: a.resource, sign: a.op === "fill" ? 1 : -1, mode: a.amount.mode, value: sc.formula ?? a.amount.value, times: sc.factor, label: "" }];
  }

  /**
   * One change of a stack. found: { id, ae, instance } (the stack after the change; ae may be gone at zero).
   * events: [{ kind, before, after }] · depth: how deep in a chain of rules this is.
   */
  async function run(actor, found, events, depth = 0) {
    const rules = found?.instance?.effect?.rules;
    if (!Array.isArray(rules) || !rules.length || depth >= 3) return [];
    const fired = Array.isArray(found.instance.fired) ? [...found.instance.fired] : [];
    const ran = [];
    for (const ev of events) {
      for (const { rule, undo } of rulesFor(rules, ev, fired)) {
        if (rule.when.kind === "reaches" && rule.when.mode === "once") fired.push(rule.id);
        const lines = [];
        try {
          for (const a of rule.do ?? []) {
            if (undo) { if (a.kind === "give" && a.uuid) await takeOff(actor, a.uuid, a.count ?? 1); continue; }
            if (a.kind === "resource" || a.kind === "roll") lines.push(...(await runSteps(actor, stepsOf(a, found.instance.stacks))).lines);
            else if (a.kind === "give" && a.uuid) await give(actor, a.uuid, a.count ?? 1, depth + 1);
            else if (a.kind === "remove" && a.uuid) await removeByTemplate(actor, a.uuid);
            else if (a.kind === "cleanse" && a.tag) await cleanse(actor, a.tag);
            else if (a.kind === "take" && found.ae) await take(actor, found.id, a.n || found.instance.stacks, depth + 1);
            else if (a.kind === "burst" && found.ae) await docs.update(found.ae, { [`flags.${moduleId}.effect.burst`]: now() }, { buxa: { via: "effects" } }).catch(() => null);
          }
        } catch (error) {
          logger?.error?.(`a rule of ${found.instance.name} could not run`, error);
        }
        if (!undo) { announce("effectRule", { actor, instance: found.instance, rule, lines, what: ev.kind }); ran.push({ rule: rule.id, lines }); }
      }
    }
    // "Only the first time": remembered on the stack (a stack that is gone starts again).
    if (found.ae && fired.length !== (found.instance.fired ?? []).length) {
      await docs.update(found.ae, { [`flags.${moduleId}.effect.fired`]: fired }, { buxa: { via: "effects" } }).catch(() => null);
    }
    return ran;
  }

  /** The events of a count change (before → after) with what else happened. */
  function countEvents(before, after, max, extra = []) {
    const out = [...extra];
    if (after !== before) out.push({ kind: "count", before, after });
    if (after > before) {
      if (before === 0) out.push({ kind: "applied", before, after });
      out.push({ kind: "added", before, after });
      if (max > 0 && after >= max && before < max) out.push({ kind: "atMax", before, after });
    }
    if (after < before) {
      out.push({ kind: "removed", before, after });
      if (after === 0) out.push({ kind: "zero", before, after });
    }
    // "reaches" rules read the count change; the others read their kind.
    return out.map((e) => (e.kind === "count" ? { ...e, kind: "reaches" } : e));
  }

  return { run, countEvents };
}
