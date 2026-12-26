import { MODULE_ID } from "../data/module.mjs";
import { turnSteps, turnKey, countFrom, isDown } from "../core/combat/turns.mjs";

/**
 * The combat lifecycle stream (M10-1; combat-death R10, R11, R29, R37, R38) on Foundry's own Combat.
 * - `combatTurnChange` fires on every client after the combat update; only the active GM turns it into events,
 *   once per real change (a state already seen is ignored) and never twice for a replayed turn (high-water mark
 *   `flags.buxaframework.turnMark` on the combat, I1).
 * - Subscribers: applied effects tick (start/end of turn, durations), item recharge, automatic defeat.
 * - Automatic defeat: any non-player combatant at 0 HP is marked defeated the way Foundry's tracker does it (combatant
 *   `defeated` + the defeated status). Healing above 0 revives only combatants Buxa itself marked.
 * Verified: client/documents/combat.mjs `_manageTurnEvents` → `Hooks.callAll("combatTurnChange", this, previous, current)`,
 * applications/sidebar/tabs/combat-tracker.mjs `_onToggleDefeatedStatus`.
 *
 * deps: { env, events, effects: { tick(actor, phase, own, passed?), foresee?(actor, phase, own) }, logger,
 *   cue?(list, phase): shows what is about to go off on the map; its damage or healing waits for it }
 * Emits on `events`: "combat:turn" { combat, end, start, passed, passedAll }, "combat:defeated" { combat, combatant, defeated }.
 * Public (R33): hooks "buxaframework.combatTurn", "buxaframework.combatantDefeated", "buxaframework.combatantRevived";
 * api.combat.snapshot(combat?) and api.combat.history() (active GM's client).
 */
export const HISTORY_SIZE = 50;

export function createCombatTurns({ env, events, effects, logger, marks = () => true, cue = null }) {
  const seen = new Map();
  const queues = new Map();
  const inTurn = new Set();
  const history = [];
  // R33: a public hook for macros and other modules, and a short history (this session, the GM's client).
  function publish(name, data) {
    history.push({ event: name, at: Date.now(), combatId: data.combat?.id ?? null, ...plain(data) });
    if (history.length > HISTORY_SIZE) history.shift();
    try { env.Hooks.callAll(`buxaframework.${name}`, data); } catch (error) { logger.error(`hook buxaframework.${name} failed`, error); }
  }
  const plain = (d) => ({ round: d.combat?.round, end: d.end ?? null, start: d.start ?? null, passedAll: d.passedAll ?? 0, combatant: d.combatant?.id ?? null, defeated: d.defeated ?? null });

  /** R33: what a combat looks like now, as plain data. */
  function snapshot(combat = env.game.combat) {
    if (!combat) return null;
    return {
      id: combat.id, name: combat.name, started: combat.started, round: combat.round, turn: combat.turn, current: combat.combatant?.id ?? null,
      combatants: combat.turns.map((c) => ({ id: c.id, name: c.name, actorUuid: c.actor?.uuid ?? null, tokenId: c.tokenId ?? null, initiative: c.initiative, defeated: c.isDefeated, hidden: c.hidden }))
    };
  }
  const hpOf = (actor) => actor?.system?.attributes?.hp ?? null;
  const isGM = () => env.game.user.isActiveGM === true;

  /** Each actor once, with the combatants it has (a linked character can be in a combat twice). */
  function actorsOf(combat) {
    const map = new Map();
    for (const c of combat.combatants.contents) {
      // A row whose token is gone falls back to the world actor: its effects are not this fight's.
      if (!c.actor || (c.tokenId && c.sceneId && !c.token)) continue;
      const k = c.actor.uuid;
      if (!map.has(k)) map.set(k, { actor: c.actor, ids: [], tokens: [] });
      map.get(k).ids.push(c.id);
      if (c.token) map.get(k).tokens.push(c.token);
    }
    return [...map.values()];
  }

  async function onTurn(combat, previous, current) {
    if (!isGM() || !combat?.started) return;
    const key = turnKey(combat.id, current);
    if (seen.get(combat.id) === key) return;
    seen.set(combat.id, key);
    // I1: the furthest turn already counted lives on the combat, so a rewind and replay (or a reload) never counts twice.
    let mark = combat.flags?.[MODULE_ID]?.turnMark ?? null;
    // A combatant deleted before the mark moves everyone up one index without a turn event: re-anchor the mark on
    // its combatant so the next real turn is not taken for a replay.
    const at = mark ? combat.turns.findIndex((t) => t.id === mark.combatantId) : -1;
    if (mark && at >= 0) mark = { ...mark, turn: at };
    const from = countFrom(previous, current, mark);
    const step = from ? turnSteps(from, current, combat.turns.map((t) => t.id), new Set(combat.turns.filter((t) => t.isDefeated && t.id !== current.combatantId).map((t) => t.id))) : null;
    if (!step) return;
    try { await combat.update({ [`flags.${MODULE_ID}.turnMark`]: { round: current.round, turn: current.turn, combatantId: current.combatantId } }); } catch (error) { logger.error("turn mark could not be saved", error); return; }
    const actors = actorsOf(combat);
    const run = async (phase, id) => {
      if (!id) return;
      if (cue) {
        try {
          const list = [];
          for (const a of actors) {
            const coming = await effects.foresee(a.actor, phase, a.ids.includes(id));
            if (coming.length) list.push(...a.tokens.map((token) => ({ token, effects: coming })));
          }
          if (list.length) await cue(list, phase);
        } catch (error) { logger.error(`turn ${phase} could not be shown`, error); }
      }
      // Each actor on its own: one that fails (a broken effect, a token gone) never stops the others' turn.
      for (const a of actors) {
        try { await effects.tick(a.actor, phase, a.ids.includes(id)); } catch (error) { logger.error(`turn ${phase} failed for ${a.actor?.name}`, error); }
      }
    };
    try {
      await run("end", step.end);
      if (step.passedAll > 0) {
        for (const a of actors) {
          const n = a.ids.reduce((s, id) => s + (step.passed[id] ?? 0), 0);
          try { await effects.tick(a.actor, "pass", false, { n, all: step.passedAll }); } catch (error) { logger.error(`turns passed failed for ${a.actor?.name}`, error); }
        }
      }
      await run("start", step.start);
    } catch (error) {
      logger.error("combat turn could not be processed", error);
    }
    events?.emit("combat:turn", { combat, ...step });
    publish("combatTurn", { combat, ...step });
    // Owner 2026-12-13 ("still giving turns to dead actors"): every turn re-checks who is down (a creature left at
    // 0 HP before is caught too), and a defeated creature's turn is passed on at once.
    await sweep(combat);
    await skipDead(combat);
  }

  /** Whoever acts falls on its own turn (or the GM marks it): the turn goes on. During a turn change, its end does it. */
  function onDefeated(c, changes) {
    const combat = c.parent;
    if (changes?.defeated !== true || !isGM() || !combat?.started || inTurn.has(combat.id) || combat.combatant?.id !== c.id) return;
    skipDead(combat);
  }

  /** The current combatant is defeated: next turn (only when someone is still standing). */
  async function skipDead(combat) {
    const c = combat.combatant;
    if (!c?.isDefeated || !combat.turns.some((t) => !t.isDefeated)) return;
    try { await combat.nextTurn(); } catch (error) { logger.error("could not pass a defeated creature's turn", error); }
  }

  /** Marks or revives one combatant from its HP (R29, R37). */
  async function check(combat, c) {
    // A killed NPC stays dead whatever its HP does later (a corpse is not revived by an aura).
    if (c.token?._source?.flags?.[MODULE_ID]?.kill) return;
    // Owner 2026-12-05: player characters never fall to Buxa at 0 HP (death saves, other rules); one marked before
    // this change is revived. Only the GM marks a player character defeated, by hand.
    const down = c.actor?.type !== "character" && isDown(hpOf(c.actor));
    const ours = c.flags?.[MODULE_ID]?.autoDefeated === true;
    if (down === c.isDefeated || (!down && !ours)) return;
    const status = env.CONFIG.specialStatusEffects.DEFEATED;
    await c.update({ defeated: down, [`flags.${MODULE_ID}.autoDefeated`]: down });
    // The skull overlay only when the world wants Foundry's death marks (owner 2026-11-14).
    if (marks() || !down) await c.actor.toggleStatusEffect?.(status, { overlay: true, active: down });
    events?.emit("combat:defeated", { combat, combatant: c, defeated: down });
    publish(down ? "combatantDefeated" : "combatantRevived", { combat, combatant: c, defeated: down });
  }

  // One defeat check at a time per combatant: two fast HP updates must not both see "not defeated yet" and fire the
  // event and public hook twice. Each check reads the combatant fresh once the one before has finished.
  const checks = new Map();
  function queuedCheck(combat, c) {
    const key = `${combat.id}.${c.id}`;
    const run = (checks.get(key) ?? Promise.resolve()).then(() => check(combat, c));
    const settled = run.catch(() => {});
    checks.set(key, settled);
    settled.then(() => { if (checks.get(key) === settled) checks.delete(key); });
    return run;
  }

  async function sweep(combat) {
    for (const c of combat.combatants.contents) {
      try { await queuedCheck(combat, c); } catch (error) { logger.error(`defeat check failed for ${c.name}`, error); }
    }
  }

  function onActorUpdate(actor, changes) {
    if (!isGM() || changes?.system?.attributes?.hp === undefined) return;
    for (const combat of env.game.combats?.contents ?? []) {
      if (!combat.started) continue;
      for (const c of combat.combatants.contents) if (c.actor === actor) queuedCheck(combat, c).catch((e) => logger.error("defeat check failed", e));
    }
  }

  function start() {
    // One turn at a time per combat: a fast double "Next" must not interleave ticks. Foundry mutates its previous /
    // current objects in place, so copies are taken now.
    env.Hooks.on("combatTurnChange", (combat, previous, current) => {
      const p = { ...previous };
      const c = { ...current };
      const run = (queues.get(combat.id) ?? Promise.resolve()).then(async () => { inTurn.add(combat.id); try { await onTurn(combat, p, c); } finally { inTurn.delete(combat.id); } }).catch((error) => logger.error("combat turn failed", error));
      queues.set(combat.id, run);
    });
    // An unlinked token's HP lives on its synthetic actor; Foundry reports it as an update of that actor.
    env.Hooks.on("updateActor", (actor, changes) => onActorUpdate(actor, changes));
    env.Hooks.on("updateCombatant", onDefeated);
    env.Hooks.on("deleteCombat", (combat) => { seen.delete(combat.id); queues.delete(combat.id); });
  }

  return { start, onTurn, sweep, check, snapshot, history: () => history.map((h) => ({ ...h })) };
}
