import { MODULE_ID } from "../data/module.mjs";
import { turnSteps, turnKey, isDown } from "../core/combat/turns.mjs";

/**
 * The combat lifecycle stream (M10-1; combat-death R10, R11, R29, R37, R38) on Foundry's own Combat.
 * - `combatTurnChange` fires on every client after the combat update; only the active GM turns it into events,
 *   once per real change (a state already seen is ignored).
 * - Subscribers: applied effects tick (start/end of turn, durations), item recharge, automatic defeat.
 * - Automatic defeat: any combatant at 0 HP is marked defeated the way Foundry's tracker does it (combatant
 *   `defeated` + the defeated status). Healing above 0 revives only combatants Buxa itself marked.
 * Verified: client/documents/combat.mjs `_manageTurnEvents` → `Hooks.callAll("combatTurnChange", this, previous, current)`,
 * applications/sidebar/tabs/combat-tracker.mjs `_onToggleDefeatedStatus`.
 *
 * deps: { env, events, effects: { tick(actor, phase, own, passed?) }, logger }
 * Emits on `events`: "combat:turn" { combat, end, start, passed, passedAll }, "combat:defeated" { combat, combatant, defeated }.
 */
export function createCombatTurns({ env, events, effects, logger }) {
  const seen = new Map();
  const hpOf = (actor) => actor?.system?.attributes?.hp ?? null;
  const isGM = () => env.game.user.isActiveGM === true;

  /** Each actor once, with the combatants it has (a linked character can be in a combat twice). */
  function actorsOf(combat) {
    const map = new Map();
    for (const c of combat.combatants.contents) {
      if (!c.actor) continue;
      const k = c.actor.uuid;
      if (!map.has(k)) map.set(k, { actor: c.actor, ids: [] });
      map.get(k).ids.push(c.id);
    }
    return [...map.values()];
  }

  async function onTurn(combat, previous, current) {
    if (!isGM() || !combat?.started) return;
    const key = turnKey(combat.id, current);
    if (seen.get(combat.id) === key) return;
    seen.set(combat.id, key);
    const step = turnSteps(previous, current, combat.turns.map((t) => t.id));
    if (!step) return;
    const actors = actorsOf(combat);
    const run = async (phase, id) => {
      if (!id) return;
      for (const a of actors) await effects.tick(a.actor, phase, a.ids.includes(id));
    };
    try {
      await run("end", step.end);
      if (step.passedAll > 0) {
        for (const a of actors) {
          const n = a.ids.reduce((s, id) => s + (step.passed[id] ?? 0), 0);
          await effects.tick(a.actor, "pass", false, { n, all: step.passedAll });
        }
      }
      await run("start", step.start);
    } catch (error) {
      logger.error("combat turn could not be processed", error);
    }
    events?.emit("combat:turn", { combat, ...step });
    if (previous?.round < 1) await sweep(combat);
  }

  /** Marks or revives one combatant from its HP (R29, R37). */
  async function check(combat, c) {
    const down = isDown(hpOf(c.actor));
    const ours = c.flags?.[MODULE_ID]?.autoDefeated === true;
    if (down === c.isDefeated || (!down && !ours)) return;
    const status = env.CONFIG.specialStatusEffects.DEFEATED;
    await c.update({ defeated: down, [`flags.${MODULE_ID}.autoDefeated`]: down });
    await c.actor.toggleStatusEffect?.(status, { overlay: true, active: down });
    events?.emit("combat:defeated", { combat, combatant: c, defeated: down });
  }

  async function sweep(combat) {
    for (const c of combat.combatants.contents) {
      try { await check(combat, c); } catch (error) { logger.error(`defeat check failed for ${c.name}`, error); }
    }
  }

  function onActorUpdate(actor, changes) {
    if (!isGM() || changes?.system?.attributes?.hp === undefined) return;
    for (const combat of env.game.combats?.contents ?? []) {
      if (!combat.started) continue;
      for (const c of combat.combatants.contents) if (c.actor === actor) check(combat, c).catch((e) => logger.error("defeat check failed", e));
    }
  }

  function start() {
    env.Hooks.on("combatTurnChange", (combat, previous, current) => { onTurn(combat, previous, current); });
    // An unlinked token's HP lives on its synthetic actor; Foundry reports it as an update of that actor.
    env.Hooks.on("updateActor", (actor, changes) => onActorUpdate(actor, changes));
    env.Hooks.on("deleteCombat", (combat) => seen.delete(combat.id));
  }

  return { start, onTurn, sweep, check };
}
