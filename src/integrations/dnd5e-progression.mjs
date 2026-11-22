import { MODULE_ID } from "../data/module.mjs";
import { damageReductionOf, reduceDamageUpdates, damageAfter } from "../core/progression/combat-stats.mjs";

/**
 * Feeds Buxa progression into real dnd5e rolls and damage (spec progression R34, R68):
 * - damage dealt % (the attacker: the speaker of the damage card it was applied from) and damage taken % (the target),
 *   then damage reduction, change each damage application made through dnd5e (not typed HP edits);
 * - the initiative attribute's modifier is added to the dnd5e initiative roll.
 * deps: { env, progression, getConfig, logger }
 */
export function createDnd5eProgression({ env, progression, getConfig, logger }) {
  function onPreApplyDamage(actor, amount, updates, options) {
    try {
      if (!(amount > 0)) return true;
      const cfg = getConfig();
      const drCfg = cfg.otherStats.damageReduction;
      const base = actor._source?.flags?.[MODULE_ID]?.otherStats?.damageReduction;
      const dr = drCfg.enabled && drCfg.resourceId === "hp" ? damageReductionOf(base, progression.bonusFor(actor, "stat", "damageReduction")) : 0;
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
      const mod = init.enabled && init.attributeId ? progression.state(actor).attributes[init.attributeId]?.modifier ?? 0 : 0;
      // Board 65: items, skills and tree nodes can give initiative directly (flat).
      const total = mod + flatOf(progression.bonusFor(actor, "stat", "initiative"));
      if (!total) return;
      rollConfig.parts.push("@buxaInitiative");
      rollConfig.data.buxaInitiative = total;
    } catch (err) {
      logger.error("initiative bonus failed; roll unchanged", err);
    }
  }

  /**
   * Board 65: AC and speed given by items, skills and tree nodes. dnd5e reads `attributes.ac.bonus` and
   * `attributes.movement.bonus` (formulas) when it prepares derived data, which runs after the "initial" active effect
   * phase (Foundry Actor#prepareEmbeddedDocuments → applyActiveEffects("initial"), then prepareDerivedData). So the
   * Buxa amounts are added to those two bonuses right after that phase, every preparation; nothing is written.
   */
  function addDerivedBonuses(actor) {
    const attr = actor.system?.attributes;
    if (!attr?.ac || !attr?.movement) return;
    const { bonusFor } = progression.impactInput(actor);
    const ac = flatOf(bonusFor("stat", "ac"));
    const speed = flatOf(bonusFor("stat", "speed"));
    if (ac) attr.ac.bonus = plus(attr.ac.bonus, ac);
    if (speed) attr.movement.bonus = plus(attr.movement.bonus, speed);
  }

  function patchActors() {
    const proto = env.CONFIG?.Actor?.documentClass?.prototype;
    if (!proto?.applyActiveEffects || proto.applyActiveEffects.bxfWrapped) return;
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
