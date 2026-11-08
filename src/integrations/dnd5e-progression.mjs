import { MODULE_ID } from "../data/module.mjs";
import { damageReductionOf, reduceDamageUpdates } from "../core/progression/combat-stats.mjs";

/**
 * Feeds Buxa progression into real dnd5e rolls and damage (spec progression R34, R68):
 * - damage reduction comes off each damage application made through dnd5e (not typed HP edits);
 * - the initiative attribute's modifier is added to the dnd5e initiative roll.
 * deps: { env, progression, getConfig, logger }
 */
export function createDnd5eProgression({ env, progression, getConfig, logger }) {
  function onPreApplyDamage(actor, amount, updates) {
    try {
      const cfg = getConfig();
      const dr = cfg.otherStats.damageReduction;
      if (!dr.enabled || dr.resourceId !== "hp") return true;
      const base = actor._source?.flags?.[MODULE_ID]?.otherStats?.damageReduction;
      const value = damageReductionOf(base, progression.bonusFor(actor, "stat", "damageReduction"));
      const next = reduceDamageUpdates({ amount, dr: value, hp: actor.system.attributes.hp, updates });
      if (next) Object.assign(updates, next);
    } catch (err) {
      logger.error("damage reduction failed; damage applied unchanged", err);
    }
    return true;
  }

  function onInitiative(actor, rollConfig) {
    try {
      const cfg = getConfig();
      const init = cfg.otherStats.initiative;
      if (!init.enabled || !init.attributeId) return;
      const mod = progression.state(actor).attributes[init.attributeId]?.modifier ?? 0;
      if (!mod) return;
      rollConfig.parts.push("@buxaInitiative");
      rollConfig.data.buxaInitiative = mod;
    } catch (err) {
      logger.error("initiative bonus failed; roll unchanged", err);
    }
  }

  function start() {
    env.Hooks.on("dnd5e.preApplyDamage", onPreApplyDamage);
    env.Hooks.on("dnd5e.preConfigureInitiative", onInitiative);
  }
  return { start, onPreApplyDamage, onInitiative };
}
