import { createCombatFlow, COMBAT_OPS } from "../../services/combat-flow.mjs";
import { readCombatDefaults, isCombatMode, ruleOf } from "../../core/attacks/defaults.mjs";
import { attacksOf } from "../../core/attacks/attacks.mjs";
import { readSession, stageOf, SESSION_FLAG } from "../../core/attacks/session.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { readActorCategories } from "../../core/categories/categories.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { installCombatCards } from "../chat/combat-card-setup.mjs";
import { installDiceLayer } from "./dice-layer.mjs";

/**
 * Combat dice rework on Foundry (docs/spec/combat-dice.md): builds the combat flow on Foundry's documents, registers
 * its GM operations and posts / redraws the chat card that holds each use. Only does anything in Combat mode.
 * Automatic parts (house rules): the active GM rolls a defense at once when the rule says so; the attacker's client
 * rolls the results at once when "Roll the results" is "At once".
 * deps: { env, runtime: { authority, registry, logger }, progression, resources: { get, change }, effects, catBoost(item, rules)?, notify }
 * → { flow, enabled(), attacksOf(item), start(item, attackId, o) }
 */
export function setupCombatDice({ env, runtime, progression, resources, effects, catBoost = null, notify }) {
  const { game, foundry, CONFIG, Hooks } = env;
  const defaults = () => readCombatDefaults(runtime.registry.get("combatDefaults"));
  const CM = () => CONFIG.ChatMessage.documentClass;
  const rulesOf = (item) => readItemRules(item?._source?.flags?.[MODULE_ID]?.item);
  const hpOf = (actor) => { const hp = actor?.system?.attributes?.hp; return (Number(hp?.value) || 0) + (Number(hp?.temp) || 0); };

  const flow = createCombatFlow({
    roll: async (formula, o = {}) => new foundry.dice.Roll(formula).evaluate(o.maximize ? { maximize: true } : {}),
    statsOf: (actor) => (actor ? progression.diceStats(actor) : null),
    catBoost, resources, defaults, rulesOf,
    giveEffect: (actor, uuid, { count, source } = {}) => effects.apply(actor, uuid, { via: "use", source: source ?? null, count }),
    takeStacks: async (actor, uuid, n) => {
      const hit = effects.list(actor).find((x) => x.instance.template === uuid);
      return hit ? effects.takeStacks(actor, hit.id, n) : { ok: false, reason: "no-stack" };
    },
    categoriesOf: (actor) => readActorCategories(actor?._source?.flags?.[MODULE_ID]?.categories),
    userById: (id) => game.users.get(id),
    // dnd5e's applyDamage (temp HP, resistances); what was really lost is measured so Undo gives back exactly that.
    applyDamage: async (actor, amount, message) => {
      const before = hpOf(actor);
      await actor.applyDamage(amount, message ? { originatingMessage: message } : {});
      return { delta: before - hpOf(actor) };
    },
    fromUuid: (uuid) => foundry.utils.fromUuid(uuid),
    messages: {
      create: async (session, actor) => CM().create({
        speaker: CM().getSpeaker({ actor }), content: `<p>${foundry.utils.escapeHTML(`${actor.name} · ${session.name}`)}</p>`,
        flags: { [MODULE_ID]: { [SESSION_FLAG]: session } }
      }, { messageMode: game.settings.get("core", "messageMode") }),
      get: (id) => game.messages.get(id),
      // The whole session is replaced (keys removed by Undo must go too).
      update: (message, session) => message.update({ [`flags.${MODULE_ID}.${SESSION_FLAG}`]: foundry.data.operators.ForcedReplacement.create(session) })
    },
    authority: runtime.authority, user: () => game.user, logger: runtime.logger
  });
  flow.register();

  const enabled = () => isCombatMode(defaults());
  const busy = new Set();
  const once = async (key, fn) => {
    if (busy.has(key)) return;
    busy.add(key);
    try { await fn(); } catch (error) { runtime.logger?.error("combat dice: automatic step failed", error); } finally { busy.delete(key); }
  };

  /** Defenses the house rules roll at once (active GM), and results rolled at once (the attacker's client). */
  async function automatic(message) {
    const s = readSession(message.flags?.[MODULE_ID]);
    if (!s || !enabled()) return;
    const L = await flow.load(message.id);
    if (L.error) return;
    const world = defaults();
    if (game.users.activeGM?.isSelf) {
      for (const t of s.targets) {
        if (t.counter) continue;
        const actor = await foundry.utils.fromUuid(t.actor);
        const auto = actor?.hasPlayerOwner ? world.playerDefense === "auto" : world.npcDefense === "auto";
        if (auto) await once(`${message.id}|${t.actor}`, () => flow.counter(message.id, t.actor));
      }
    }
    if (s.user === game.user.id && stageOf(s, L.attack) === "results") {
      const auto = L.attack.test ? ruleOf(L.attack.test, "autoRoll", world) === "on" : true;
      if (auto) await once(`${message.id}|next`, () => flow.next(message.id));
    }
  }
  Hooks.on("createChatMessage", (m) => { automatic(m); });
  Hooks.on("updateChatMessage", (m, change) => { if (change?.flags?.[MODULE_ID]?.[SESSION_FLAG] !== undefined || foundry.utils.hasProperty(change, `flags.${MODULE_ID}`)) automatic(m); });

  const why = (r) => (game.i18n.has(`BUXA.Atk.Why.${r}`) ? game.i18n.localize(`BUXA.Atk.Why.${r}`) : game.i18n.localize("BUXA.Atk.Why.failed"));
  /** Start one attack of an item; a refusal says why. */
  async function start(item, attackId, o = {}) {
    const res = await flow.start(item, attackId, o);
    if (!res.ok) notify.warn(why(res.reason));
    return res;
  }
  installCombatCards({ env, flow, defaults, why, notify });
  installDiceLayer({ env, flow, settings: defaults, enabled, why, notify });
  return { flow, enabled, attacksOf: (item) => (enabled() ? attacksOf(rulesOf(item)) : []), start, ops: COMBAT_OPS };
}
