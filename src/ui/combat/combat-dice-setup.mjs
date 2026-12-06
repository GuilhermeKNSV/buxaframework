import { createCombatFlow, COMBAT_OPS } from "../../services/combat-flow.mjs";
import { readCombatDefaults, isCombatMode, ruleOf } from "../../core/attacks/defaults.mjs";
import { attacksOf } from "../../core/attacks/attacks.mjs";
import { readSession, stageOf, SESSION_FLAG } from "../../core/attacks/session.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { readCategories, rollModeSources } from "../../core/categories/categories.mjs";
import { createCategoryBoost } from "../../services/category-boost.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { installCombatCards } from "../chat/combat-card-setup.mjs";
import { installIniPrompt } from "./ini-prompt.mjs";
import { installDiceLayer } from "./dice-layer.mjs";
import { openModeStrip } from "../hotbar/attack-ring.mjs";

/**
 * Combat dice rework on Foundry (docs/spec/combat-dice.md): builds the combat flow on Foundry's documents, registers
 * its GM operations and posts / redraws the chat card that holds each use. Only does anything in Combat mode.
 * Automatic parts (house rules): the active GM rolls a defense at once when the rule says so; the attacker's client
 * rolls the results at once when "Roll the results" is "At once".
 * In Combat mode, using an item that has attacks (sheet, inventory, token card, GM Shortcut...) starts its first attack.
 * deps: { env, runtime: { authority, registry, logger }, progression, resources: { get, change }, effects, catBoost(item, rules)?, itemUse?, notify }
 * → { flow, enabled(), attacksOf(item), start(item, attackId, o), invMenu }
 */
export function setupCombatDice({ env, runtime, progression, resources, effects, catBoost = null, itemUse = null, notify }) {
  const { game, foundry, CONFIG, Hooks } = env;
  const defaults = () => readCombatDefaults(runtime.registry.get("combatDefaults"));
  const CM = () => CONFIG.ChatMessage.documentClass;
  const rulesOf = (item) => readItemRules(item?._source?.flags?.[MODULE_ID]?.item);
  // Step 9: what a creature counts as (own, DNA, forms, summon) and the categories every targeted token shares.
  const cats = createCategoryBoost({ progression, targets: () => [...(game.user.targets ?? [])].map((t) => t.actor).filter(Boolean) });
  const catName = (id) => readCategories(runtime.registry.get("categories")).list.find((c) => c.id === id)?.name ?? id;
  const hpOf = (actor) => { const hp = actor?.system?.attributes?.hp; return { value: Number(hp?.value) || 0, temp: Number(hp?.temp) || 0, max: Number(hp?.max) || 0 }; };

  const flow = createCombatFlow({
    roll: async (formula, o = {}) => new foundry.dice.Roll(formula).evaluate(o.maximize ? { maximize: true } : {}),
    statsOf: (actor) => (actor ? progression.diceStats(actor) : null),
    catBoost, resources, defaults, rulesOf,
    giveEffect: (actor, uuid, { count, source } = {}) => effects.apply(actor, uuid, { via: "use", source: source ?? null, count }),
    takeStacks: async (actor, uuid, n) => {
      const hit = effects.list(actor).find((x) => x.instance.template === uuid);
      return hit ? effects.takeStacks(actor, hit.id, n) : { ok: false, reason: "no-stack" };
    },
    categoriesOf: (actor) => (actor ? cats.actorTags(actor) : []),
    // Roll modes against the targeted creatures' categories: from what the attacker's gear gives, and the attack's own rows.
    catModes: (item) => {
      const against = cats.sharedTargetTags();
      return { against, catName, sources: against.length && item.actor ? rollModeSources(progression.categoryIncs(item.actor), against, catName) : [] };
    },
    userById: (id) => game.users.get(id),
    // dnd5e's applyDamage (temp HP, resistances); what was really lost is measured so Undo gives back exactly that.
    // Measured after Buxa's HP sync (an empty NPC gets its numbers first), per part, so Undo puts value and temp back.
    applyDamage: async (actor, amount, message) => {
      try { await progression.syncHp?.(actor); } catch (err) { runtime.logger?.error("HP sync before damage failed", err); }
      const b = hpOf(actor);
      await actor.applyDamage(amount, message ? { originatingMessage: message } : {});
      const a = hpOf(actor);
      return { delta: b.value + b.temp - (a.value + a.temp), lost: { value: b.value - a.value, temp: b.temp - a.temp } };
    },
    hp: { get: hpOf, set: (actor, { value, temp }) => actor.update({ "system.attributes.hp.value": value, "system.attributes.hp.temp": temp }) },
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
  // Owner 2026-12-05: a player whose character joins a fight without initiative gets "Roll initiative" in chat.
  installIniPrompt({ env });
  installCombatCards({ env, flow, defaults, why, notify, resourceLabel: (id) => (runtime.registry.get("progression")?.resources ?? []).find((r) => r.id === id)?.label ?? id });
  installDiceLayer({ env, flow, settings: defaults, enabled, why, notify });
  const attacksFor = (item) => (enabled() ? attacksOf(rulesOf(item)) : []);
  // Every "use" of an item goes through itemUse.use; in Combat mode an item with attacks starts its first one instead.
  if (itemUse?.use) {
    const plainUse = itemUse.use.bind(itemUse);
    itemUse.use = async (item, rules, o = {}) => {
      const list = attacksFor(item);
      if (!list.length) return plainUse(item, rules, o);
      const res = await start(item, list[0].id, {});
      // start() already said why it failed; "cancelled" keeps callers quiet.
      return res.ok ? { ok: true, quiet: true } : { ok: false, reason: "cancelled" };
    };
  }
  const L = (k) => game.i18n.localize(k);
  /** Inventory right-click (board 113 A): each attack (then its roll modes) and Roll dice only, at the top. */
  const invMenu = {
    entries: (sheet, doc) => {
      const list = sheet.actor?.isOwner ? attacksFor(doc) : [];
      if (!list.length) return [];
      return [...list.map((a) => ({ key: `atk:${a.id}`, label: `${a.name} ▸`, detail: L("BUXA.Atk.MenuDetail"), top: true })),
        ...(list.some((a) => a.test) ? [{ key: "atk-dice", label: L("BUXA.Atk.DiceOnly"), detail: L("BUXA.Atk.DiceOnlyDetail"), top: true }] : [])];
    },
    run: async (sheet, key, doc) => {
      const list = attacksFor(doc);
      if (key === "atk-dice" && list.length) return start(doc, list[0].id, { skipTest: true });
      if (!key.startsWith("atk:")) return undefined;
      const attack = list.find((a) => a.id === key.slice(4));
      if (!attack) return undefined;
      const anchor = sheet.element?.querySelector?.(`[data-item-id="${doc.id}"]`) ?? sheet.element;
      const pick = attack.test ? await openModeStrip({ doc: env.document, anchor, lit: attack.test.rollMode ?? "normal", L }) : { mode: "normal", bonus: 0 };
      return pick ? start(doc, attack.id, { rollMode: pick.mode, bonus: pick.bonus }) : undefined;
    }
  };
  return { flow, enabled, attacksOf: attacksFor, start, ops: COMBAT_OPS, invMenu };
}
