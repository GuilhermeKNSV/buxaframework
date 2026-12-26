import { firesAt, stepsAt } from "../core/effects/turn-cue.mjs";
import { turnsAfter } from "../core/effects/token-effects.mjs";
import { resourceDelta } from "../core/effects/instances.mjs";

/**
 * Rolls a turn's effects before they land, so the number on the map is the one that is then taken (owner 2026-12-24).
 * The dice wait here until the tick asks for them (same dice, same unit, same order); whatever is left is thrown away.
 * deps: { list(actor), roll(formula), resources: { get }, typedAmount?(actor, n, type) → what is left after resistances }
 */
export function createRollsAhead({ list, roll, resources, typedAmount = null }) {
  const held = new Map(); // actor uuid → [{ formula, total }]

  /** → [{ id, turns (left after this, or null), hits: [{ n, res, label }] }] for the effects that change something. */
  async function foresee(actor, phase, own) {
    const out = [];
    const dice = [];
    const now = new Map();
    const resOf = (id) => now.get(id) ?? resources.get(actor, id);
    for (const { id, instance } of list(actor)) {
      if (!firesAt(instance, phase, own, resOf)) continue;
      const hits = [];
      for (const s of stepsAt(instance, phase, own)) {
        const res = s.kind === "resource" ? resOf(s.resource) : null;
        if (!res) continue;
        let rolled = 0;
        if (s.mode === "dice") {
          rolled = (await roll(String(s.value))).total;
          dice.push({ formula: String(s.value), total: rolled });
        }
        const { wanted, delta } = resourceDelta(s, rolled, res);
        if (!delta) continue;
        now.set(s.resource, { ...res, value: res.value + delta });
        const typed = wanted < 0 && s.dtype && s.resource === "hp" && typedAmount ? typedAmount(actor, -wanted, s.dtype) : null;
        // The whole hit, even past zero; a heal only for what it gives back.
        const n = typed === null ? (wanted < 0 ? wanted : delta) : -typed;
        if (n) hits.push({ n: Math.round(n), res: s.resource, label: res.label ?? s.resource });
      }
      out.push({ id, turns: turnsAfter(instance, phase, own), hits });
    }
    held.set(actor.uuid, dice);
    return out;
  }

  /** The total already rolled for these dice, once; null: roll them now. */
  function take(actor, formula) {
    const dice = held.get(actor.uuid);
    const i = dice?.findIndex((d) => d.formula === formula) ?? -1;
    return i < 0 ? null : dice.splice(i, 1)[0].total;
  }

  return { foresee, take, clear: (actor) => held.delete(actor.uuid) };
}
