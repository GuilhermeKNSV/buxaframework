import { MODULE_ID } from "../data/module.mjs";
import { damageReductionOf, reduceDamageUpdates, damageAfter } from "../core/progression/combat-stats.mjs";
import { parseFormula, evaluate } from "../core/formula/formula.mjs";

/**
 * Feeds Buxa progression into real dnd5e rolls and damage (spec progression R34, R68):
 * - damage dealt % (the attacker: the speaker of the damage card it was applied from) and damage taken % (the target),
 *   then damage reduction, change each damage application made through dnd5e (a lower HP typed by hand too: ui/base/hp-drop.mjs);
 * - the initiative attribute's modifier is added to the dnd5e initiative roll.
 * deps: { env, progression, getConfig, logger }
 */
export function createDnd5eProgression({ env, progression, getConfig, logger }) {
  /** A world formula for one character, rounded down (0 when it cannot be read). */
  function formulaOf(actor, text) {
    const parsed = parseFormula(text ?? "");
    const scope = progression.diceStats?.(actor)?.formula;
    if (!parsed.ok || !parsed.ast || !scope) return 0;
    // A result that is not finite (an overflow) counts as 0, same as a division by 0.
    const v = evaluate(parsed.ast, scope.resolve);
    return Number.isFinite(v) ? Math.floor(v + 1e-9) : 0;
  }

  function onPreApplyDamage(actor, amount, updates, options) {
    try {
      if (!(amount > 0)) return true;
      const cfg = getConfig();
      const drCfg = cfg.otherStats.damageReduction;
      const base = actor._source?.flags?.[MODULE_ID]?.otherStats?.damageReduction;
      // ADR 0018: DR can be a formula (instead of the number set per character); item bonuses still add.
      const drBase = drCfg.source === "formula" ? formulaOf(actor, drCfg.formula) : base;
      const dr = drCfg.enabled && drCfg.resourceId === "hp" ? damageReductionOf(drBase, progression.bonusFor(actor, "stat", "damageReduction")) : 0;
      // dnd5e passes the damage card as options.originatingMessage; its speaker is the one who dealt it.
      const by = options?.originatingMessage?.speakerActor ?? null;
      const dealtPct = by ? flatOf(progression.bonusFor(by, "stat", "damageDealt")) : 0;
      const takenPct = flatOf(progression.bonusFor(actor, "stat", "damageTaken"));
      const final = damageAfter({ amount, dealtPct, takenPct, dr });
      const next = reduceDamageUpdates({ amount, dr: amount - final, hp: actor.system.attributes.hp, updates });
      if (next) Object.assign(updates, next);
    } catch (err) {
      logger.error("damage changes failed; damage applied unchanged", err);
    }
    return true;
  }

  function onInitiative(actor, rollConfig) {
    try {
      const cfg = getConfig();
      const init = cfg.otherStats.initiative;
      // ADR 0018: initiative can be a formula (Iniciativa = VEL) instead of one attribute's modifier.
      const mod = !init.enabled ? 0 : init.source === "formula" ? formulaOf(actor, init.formula)
        : init.attributeId ? progression.state(actor).attributes[init.attributeId]?.modifier ?? 0 : 0;
      // Board 65: items, skills and tree nodes can give initiative directly (flat).
      const total = mod + flatOf(progression.bonusFor(actor, "stat", "initiative"));
      // Owner 2026-12-05: with Buxa initiative on, its stat is THE bonus (1d20 + initiative), not on top of dnd5e's
      // ability modifier (a projected 25 Dex would add +7 more).
      if (init.enabled) rollConfig.parts = rollConfig.parts.filter((p) => p !== "@mod");
      if (!total) return;
      rollConfig.parts.push("@buxaInitiative");
      rollConfig.data.buxaInitiative = total;
    } catch (err) {
      logger.error("initiative bonus failed; roll unchanged", err);
    }
  }

  /**
   * Board 65: speed given by items, skills and tree nodes (armor class was retired 2026-12-05; it gives damage
   * reduction now). dnd5e reads `attributes.movement.bonus` (a formula) when it prepares derived data, which runs after the "initial" active effect
   * phase (Foundry Actor#prepareEmbeddedDocuments → applyActiveEffects("initial"), then prepareDerivedData). So the
   * Buxa amount is added to that bonus right after that phase, every preparation; nothing is written.
   */
  function addDerivedBonuses(actor) {
    const attr = actor.system?.attributes;
    if (!attr?.movement) return;
    const { bonusFor } = progression.impactInput(actor);
    const speed = flatOf(bonusFor("stat", "speed"));
    if (speed) attr.movement.bonus = plus(attr.movement.bonus, speed);
  }

  function patchActors() {
    const proto = env.CONFIG?.Actor?.documentClass?.prototype;
    if (!proto) return;
    // Each wrap is checked on its own: one already in place (or missing) never skips the other.
    if (proto.applyActiveEffects && !proto.applyActiveEffects.bxfWrapped) {
      const original = proto.applyActiveEffects;
      const wrapped = function (phase, ...rest) {
        const out = original.call(this, phase, ...rest);
        if (phase === "initial") {
          try { addDerivedBonuses(this); } catch (err) { logger.error("AC/speed bonus failed; actor unchanged", err); }
        }
        return out;
      };
      wrapped.bxfWrapped = true;
      proto.applyActiveEffects = wrapped;
    }
    // Owner 2026-12-05: an NPC whose dnd5e HP is empty (Buxa shows its start max) gets Buxa's numbers written first,
    // else dnd5e sees 0 / 0 and every damage or heal lands on 0. Covers the token card, chat buttons and roll drags.
    if (proto.applyDamage && !proto.applyDamage.bxfWrapped && progression.syncHp) {
      const applyDamage = proto.applyDamage;
      const synced = async function (...args) {
        try { await progression.syncHp(this); } catch (err) { logger.error("HP sync before damage failed; damage applied unchanged", err); }
        return applyDamage.apply(this, args);
      };
      synced.bxfWrapped = true;
      proto.applyDamage = synced;
    }
  }

  function start() {
    env.Hooks.on("dnd5e.preApplyDamage", onPreApplyDamage);
    env.Hooks.on("dnd5e.preConfigureInitiative", onInitiative);
  }
  return { start, patchActors, addDerivedBonuses, onPreApplyDamage, onInitiative };
}

/** Flat amounts only (percent of AC, speed or initiative has no clear base). */
function flatOf(incs) {
  let n = 0;
  for (const i of incs ?? []) if (i.mode === "flat" && Number.isFinite(i.value) && ["revealed", "locked"].includes(i.discovery ?? "revealed")) n += i.value;
  return n;
}

/** A dnd5e bonus formula plus a number ("" + 2 → 2; "1d4" + 2 → "1d4 + 2"; 1 + 2 → 3). */
function plus(bonus, n) {
  if (typeof bonus === "number") return bonus + n;
  const b = String(bonus ?? "").trim();
  return b ? `${b} + ${n}` : n;
}
