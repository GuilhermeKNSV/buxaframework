import { ORIGINAL_LOOK } from "../../core/looks/looks.mjs";
import { autoLook, autoPlan, watches } from "../../core/looks/worn.mjs";
import { isEquippedSource } from "../../core/equipment/equip-mark.mjs";

/**
 * Looks that change by themselves (owner 2026-12-27): a form that is on, low health, something worn, a fight. When it is
 * over, the look from before comes back; one picked by hand meanwhile stays until then. New unlinked tokens may start
 * with one of the looks marked for it.
 * One client decides: the active GM's, or without a GM the first player online who owns the creature.
 * deps: { env, looks (services/looks), progression (state(actor).resources), logger }
 */
export function setupLookAuto({ env, looks, progression, logger = console }) {
  const decides = (actor) => {
    const gm = env.game.users?.activeGM;
    if (gm) return gm.isSelf;
    return actor.isOwner && env.game.users.find((u) => u.active && !u.isGM && actor.testUserPermission(u, "OWNER"))?.isSelf === true;
  };
  const inFight = (actor) => [...(env.game.combats ?? [])].some((c) => c.started && c.combatants.some((x) => x.actor?.uuid === actor.uuid));

  function facts(actor) {
    let list = null;
    return {
      forms: looks.formsOn(actor),
      pct: (id) => {
        try { list ??= progression.state(actor).resources ?? []; } catch { list = []; }
        const r = list.find((x) => x.id === id);
        return r && r.max > 0 ? (r.value / r.max) * 100 : null;
      },
      worn: (id) => isEquippedSource(actor.items.get(id)?._source),
      fight: inFight(actor)
    };
  }

  async function check(actor) {
    const l = looks.read(actor);
    const f = facts(actor);
    // A form can name a look without a link in the Looks window, so the forms count too.
    if (!l.auto && !watches(l.cards) && !(l.cards.length && f.forms.some((x) => x.look))) return;
    const plan = autoPlan({ worn: l.worn, auto: l.auto, want: autoLook(l.cards, f) });
    if (!plan) return;
    if (plan.wear === undefined) return void (await looks.act(actor, { type: "auto", auto: plan.auto }));
    const r = await looks.wearOnActor(actor, plan.wear ?? ORIGINAL_LOOK, { auto: plan.auto });
    // Nothing to put back (the look was deleted meanwhile): the note goes, so this does not try forever.
    if (!r.ok && plan.auto === null) await looks.act(actor, { type: "auto", auto: null });
  }

  // One creature at a time, once per burst of changes.
  const waiting = new Map(), lines = new Map();
  function soon(actor) {
    if (!actor?.uuid || !looks.read(actor).cards.length || !decides(actor)) return;
    env.clearTimeout(waiting.get(actor.uuid));
    waiting.set(actor.uuid, env.setTimeout(() => {
      waiting.delete(actor.uuid);
      const run = (lines.get(actor.uuid) ?? Promise.resolve()).then(() => check(actor)).catch((error) => logger.warn("Buxa | look could not change by itself", error));
      lines.set(actor.uuid, run);
      run.then(() => { if (lines.get(actor.uuid) === run) lines.delete(actor.uuid); });
    }, 80));
  }

  const on = (names, fn) => { for (const n of names) env.Hooks.on(n, fn); };
  on(["updateActor"], (actor, _changes, options) => { if (options?.buxa?.action !== "looks-wear" && options?.buxa?.action !== "looks-base") soon(actor); });
  on(["createItem", "updateItem", "deleteItem"], (item) => { if (item.actor) soon(item.actor); });
  on(["createCombatant", "deleteCombatant"], (c) => soon(c.actor));
  on(["updateCombat"], (combat, changed) => { if ("round" in (changed ?? {}) || "started" in (changed ?? {})) for (const c of combat.combatants) soon(c.actor); });
  on(["deleteCombat"], (combat) => { for (const c of combat.combatants) soon(c.actor); });
  on(["createToken"], (doc, options, userId) => {
    if (userId !== env.game.user.id || doc.actorLink) return;
    looks.dress(doc).catch((error) => logger.warn("Buxa | look of a new token", error));
  });
  return { check, soon };
}
