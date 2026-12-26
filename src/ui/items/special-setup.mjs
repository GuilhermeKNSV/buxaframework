import { groupsOf } from "../../core/items/groups.mjs";
import { allowedMove } from "../../core/items/flows.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { fightOf as fightIn } from "../../core/combat/fight.mjs";
import { readForms, activeFormIds } from "../../core/forms/forms.mjs";
import { readEconomy, activeCurrencies } from "../../core/economy/economy.mjs";
import { readPlayedRules } from "../../core/items/played.mjs";
import { isEquippedSource } from "../../core/equipment/equip-mark.mjs";
import { hasPlus } from "../../core/options/plus.mjs";
import {
  itemPlus, wearOf, masteryOf, raiseOf, nextUpgrade, setCount, maskFor, isMasked, isCursed, whileHolds, gemBonuses, hasLive
} from "../../core/items/live.mjs";
import { dnaLevel, synergyOn, penaltyOn, awakeLeft } from "../../core/dna/special.mjs";
import { activeDna } from "../../services/dna-live.mjs";
import { bonusWords, one } from "../../core/options/words.mjs";
import { giveLabel } from "../base/gives.mjs";
import { notices } from "../base/notices.mjs";
import { createItemLive } from "../../services/item-live.mjs";

/**
 * Special rules of items at the table (owner 2026-12-22): wires services/item-live to bonuses, use, equipping,
 * dropping, damage, the end of a fight, and the item's right-click menu; and says what each copy is at on its card.
 * deps: { env, gateway, authority, itemUse, progression, inventory, equipment, loot, logger }
 * → { live, view(item, rules) (the card), rules(item, rules, more) }
 */
const CURE = "items.special";
const FLOW = "items.flow";

export function setupItemSpecial({ env, gateway, authority, itemUse, progression, inventory, equipment, loot, logger = console }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const flags = (doc) => doc?._source?.flags?.[MODULE_ID] ?? {};
  const nameOf = (uuid) => env.foundry.utils.fromUuidSync?.(uuid)?.name ?? "?";
  const mine = (userId) => userId === env.game.user.id;
  const isGM = () => env.game.user?.isActiveGM === true;
  const templateOf = (item) => [flags(item).origin, flags(item).skill?.source, item._stats?.compendiumSource, item._stats?.duplicateSource].filter(Boolean);
  const tokenOf = (actor) => (actor?.isToken ? actor.token : env.canvas?.scene?.tokens?.find((t) => t.actorLink && t.actorId === actor?.id)) ?? null;
  const say = (actor, key, data) => env.ChatMessage?.create?.({ speaker: env.ChatMessage.getSpeaker?.({ actor }), content: `<p class="bxf-fx-chat">${env.foundry.utils.escapeHTML(F(`BUXA.Plus.Chat.${key}`, data))}</p>` })?.catch?.(() => null);

  /** What "bonuses only while…" looks at. */
  function stateOf(actor) {
    const token = tokenOf(actor);
    const on = [...activeFormIds(readForms(flags(actor).forms))];
    const hp = actor?.system?.attributes?.hp;
    return {
      hp: { value: hp?.value ?? 0, max: hp?.effectiveMax ?? hp?.max ?? 0 },
      dark: (token?.parent ?? env.canvas?.scene)?.environment?.darknessLevel ?? 0,
      zones: [...(token?.regions ?? [])].map((r) => r?.name),
      forms: on.flatMap((id) => { const i = actor.items.get(id); return i ? [id, i.uuid, ...templateOf(i)] : []; }),
      fight: Boolean(fightIn(env.game.combats, actor))
    };
  }
  const coin = () => activeCurrencies(readEconomy(env.game.settings.get(MODULE_ID, "economy")))[0] ?? null;
  const pay = (actor, rule) => {
    if (rule.pay === "coins" && !(rule.price > 0)) return async () => {};
    const price = rule.pay === "item" ? { mode: "item", uuid: rule.item, amount: rule.amount } : { mode: "economy", coin: coin()?.id, amount: rule.price };
    return loot.shop.inLine(() => loot.shop.pay(actor, price));
  };

  const live = createItemLive({
    gateway, moduleId: MODULE_ID, inventory, levelOf: (a) => (a ? progression.playedLevel(a) : null), stateOf, numbersOf: (a) => progression.diceStats(a), pay, templateOf,
    fightOf: (a) => fightIn(env.game.combats, a), say, logger
  });

  progression.setLive?.((item, rules) => live.rules(item, rules, null, { numbers: false }));
  progression.addBonusSource?.((actor) => live.source(actor));
  inventory.setHold?.((doc) => live.holds(doc));
  equipment?.setKeep?.((item) => live.cursed(item));
  itemUse.setSpecial?.({ rules: (item, rules) => live.rules(item, rules) });
  itemUse.addUseGate((item, rules, o) => { if (o?.followUp) return null; const g = live.ammoGate(item, rules); return g ? { ...g, name: nameOf(g.name) } : null; }, { look: true });
  itemUse.addAfterUse(async (item, _rules, _group, ctx) => {
    // What it cures or identifies: on the user, or on who is targeted (the GM's client writes on someone else's).
    const targets = [...(env.game.user.targets ?? [])].map((t) => t.actor).filter(Boolean);
    if (ctx?.act?.kind !== "repeat") for (const actor of new Set([item.actor, ...targets].filter(Boolean))) {
      if (!live.curesOn(actor, item)) continue;
      if (actor.isOwner) await live.useOn(actor, item);
      else await authority.request(CURE, { actor: actor.uuid, item: item.uuid });
    }
    await live.used(item, ctx);
  });
  authority.register(CURE, async ({ payload, senderId }) => {
    const [actor, item] = await Promise.all([env.foundry.utils.fromUuid(payload?.actor), env.foundry.utils.fromUuid(payload?.item)]);
    const user = env.game.users.get(senderId);
    // Only with an item the sender really carries (it is still there: uses are counted after this).
    if (!user || actor?.documentName !== "Actor" || item?.documentName !== "Item" || item.actor?.testUserPermission(user, "OWNER") !== true) return { ok: false };
    return { ok: true, n: await live.useOn(actor, item) };
  });

  // What a roll steals, takes or gives on someone the user does not own (2026-12-24): the GM's client moves it, and only
  // what the item's own row can ask for.
  itemUse.setReach?.(async ({ actor, item, group, row, resource, delta }) => {
    const r = await authority.request(FLOW, { actor: actor.uuid, item: item.uuid, group: group.id, row: row.id, resource, delta, once: env.foundry.utils.randomID() });
    return r?.ok ? r.result : null;
  });
  authority.register(FLOW, async ({ payload, senderId }) => {
    const [actor, item] = await Promise.all([env.foundry.utils.fromUuid(payload?.actor), env.foundry.utils.fromUuid(payload?.item)]);
    const user = env.game.users.get(senderId);
    if (!user || actor?.documentName !== "Actor" || item?.documentName !== "Item" || item.actor?.testUserPermission(user, "OWNER") !== true) return { ok: false };
    const row = groupsOf(readPlayedRules(flags(item)) ?? {}).find((g) => g.id === payload.group)?.flows?.find((f) => f.id === payload.row);
    const base = row ? progression.state(row.kind === "give" ? item.actor : actor).resources.find((r) => r.id === row.resource) : null;
    const delta = allowedMove(row, payload.resource, payload.delta, base?.max ?? 0);
    if (!delta) return { ok: false };
    const moved = await itemUse.shift(actor, payload.resource, delta);
    return { ok: moved !== null, moved };
  });

  // ── Hooks ─────────────────────────────────────────────────────────────────────────────────────────────────────
  env.Hooks.on("preCreateItem", (item) => {
    const f = flags(item);
    if (item.parent?.documentName === "Actor") {
      const fake = f.item ? maskFor(readPlayedRules(f), f) : null;
      if (fake) item.updateSource({ name: fake, flags: { [MODULE_ID]: { masked: item.name } } });
    } else if (!item.parent && isMasked(f)) item.updateSource({ name: f.masked, flags: { [MODULE_ID]: { masked: null } } });
  });
  env.Hooks.on("updateItem", (item, changes, _o, userId) => {
    if (!mine(userId) || item.parent?.documentName !== "Actor" || !hasPlus(flags(item).item)) return;
    const turned = changes?.system?.equipped === true || changes?.flags?.[MODULE_ID]?.equipMark?.on === true;
    if (turned) live.onEquipped(item).catch((e) => logger.warn("bound item could not be marked", e));
  });
  env.Hooks.on("preDeleteItem", (item, options) => {
    if (env.game.user.isGM || options?.buxa || item.parent?.documentName !== "Actor" || !live.cursed(item)) return true;
    notices.warn(L("BUXA.Plus.Cant.cursed"));
    return false;
  });
  env.Hooks.on("dnd5e.applyDamage", (actor, amount) => { if (amount > 0 && actor.isOwner) live.wasHit(actor).catch((e) => logger.warn("wear from a hit failed", e)); });
  env.Hooks.on("deleteCombat", async (combat) => {
    if (!isGM()) return;
    for (const actor of new Set([...(combat.combatants ?? [])].map((c) => c.actor).filter(Boolean))) await live.gather(actor, combat.id).catch((e) => logger.warn("ammo could not come back", e));
  });

  // "Bonuses only while…": nothing is written when it changes; the numbers are worked out again and redrawn.
  const seen = new Map();
  function look() {
    const actors = new Set([...(env.game.actors ?? []), ...[...(env.canvas?.scene?.tokens ?? [])].map((t) => t.actor).filter(Boolean)]);
    for (const actor of actors) {
      const mineToo = [...(actor.items ?? [])].filter((i) => flags(i).item?.plus?.while);
      if (!mineToo.length) { seen.delete(actor.uuid); continue; }
      const now = stateOf(actor);
      const key = mineToo.map((i) => `${i.id}${whileHolds(itemPlus(live.rulesOf(i), "while"), now) ? 1 : 0}`).join();
      const was = seen.get(actor.uuid);
      seen.set(actor.uuid, key);
      if (was === undefined || was === key) continue;
      actor.reset();
      actor.render(false);
      for (const t of actor.getActiveTokens?.() ?? []) t.drawBars?.();
      if (isGM()) Promise.resolve(progression.syncHp(actor)).catch((e) => logger.warn("health could not follow a bonus", e));
    }
  }
  let timer = null;
  const soon = () => { clearTimeout(timer); timer = setTimeout(() => { try { look(); } catch (e) { logger.warn("conditional bonuses failed", e); } }, 150); };
  for (const h of ["updateActor", "moveToken", "updateToken", "updateScene", "canvasReady", "createCombat", "updateCombat", "deleteCombat", "createItem", "updateItem", "updateRegion"]) env.Hooks.on(h, soon);

  // ── The right-click menu ──────────────────────────────────────────────────────────────────────────────────────
  const cost = (r) => (r.pay === "coins" ? (r.price > 0 ? `${r.price.toLocaleString()} ${coin()?.name ?? ""}`.trim() : "") : r.pay === "item" ? `${r.amount} × ${nameOf(r.item)}` : "");
  const M = (k, d) => (d ? F(`BUXA.Plus.Menu.${k}`, d) : L(`BUXA.Plus.Menu.${k}`));
  const gives = (rows) => bonusWords(rows, { give: giveLabel });
  const menu = {
    entries(_sheet, doc) {
      const rules = live.rulesOf(doc);
      const gm = env.game.user.isGM;
      const f = flags(doc);
      const out = [];
      if (f.broken === true && gm) out.push({ key: "repair", label: L("BUXA.Open.Repair"), detail: L("BUXA.Open.RepairDetail") });
      if (!hasPlus(rules) || !doc.actor?.isOwner) return out;
      const l = live.liveOf(doc);
      const w = wearOf(rules, l);
      if (w && l.wear > 0 && w.rule.pay !== "none") out.push({ key: "sp:mend", label: M("mend"), detail: [`${w.left} / ${w.max}`, cost(w.rule)].filter(Boolean).join(" · ") });
      const up = nextUpgrade(rules, l);
      if (up) out.push({ key: "sp:up", label: M("upgrade", { n: up.next }), detail: [cost(up.rule), up.chance < 100 && `${up.chance}%`, up.chance < 100 && up.rule.fail !== "keep" && M(`fail_${up.rule.fail}`)].filter(Boolean).join(" · "), disabled: f.broken === true });
      if (live.freeHoles(doc)) for (const g of live.gemsFor(doc.actor).filter((x) => x.id !== doc.id).slice(0, 8)) out.push({ key: `sp:in:${g.id}`, label: M("socket", { name: g.name }), detail: gives(live.rulesOf(g)?.increases) });
      l.gems.forEach((g, i) => out.push({ key: `sp:out:${i}`, label: M("unsocket", { name: g.name }), detail: gives(gemBonuses(g)) }));
      if (gm && isMasked(f)) out.push({ key: "sp:identify", label: M("identify"), detail: f.masked });
      if (gm && isCursed(rules, f)) out.push({ key: "sp:lift", label: M("lift"), detail: "" });
      if (gm && itemPlus(rules, "bound") && !l.unbound) out.push({ key: "sp:unbind", label: M("unbind"), detail: "" });
      return out;
    },
    async run(_sheet, key, doc) {
      const [head, act, arg] = String(key).split(":");
      if (key !== "repair" && head !== "sp") return;
      const res = key === "repair" ? await live.repair(doc, { free: true })
        : act === "mend" ? await live.repair(doc) : act === "up" ? await live.upgrade(doc)
          : act === "in" ? await live.socket(doc, doc.actor.items.get(arg)) : act === "out" ? await live.unsocket(doc, Number(arg))
            : act === "identify" ? await live.identify(doc) : act === "lift" ? await live.lift(doc) : act === "unbind" ? await live.unbind(doc) : { ok: true };
      if (res?.ok) return;
      const own = `BUXA.Plus.Cant.${res?.reason}`;
      notices.warn(L(own) === own ? L("BUXA.Plus.Cant.write-failed") : L(own));
    }
  };

  // ── The card ──────────────────────────────────────────────────────────────────────────────────────────────────
  const N = (k, d) => one(F(`BUXA.Plus.Now.${k}`, d));
  /** → { state: { [setting]: text }, worn, raise, suffix, veiled } | null */
  function view(item, rules) {
    if (!item?.actor || !hasPlus(rules)) return null;
    const f = flags(item);
    const l = live.liveOf(item);
    const state = {};
    const w = wearOf(rules, l);
    const parts = (...p) => ({ whole: p.filter(Boolean).join(" · ") });
    if (w) state.durability = parts(N("durability", { n: w.left, max: w.max }), w.rule.pay !== "none" && cost(w.rule) && F("BUXA.Plus.Say.repair", { cost: cost(w.rule) }));
    const up = itemPlus(rules, "upgrade");
    const next = nextUpgrade(rules, l);
    if (up) state.upgrade = parts(N("upgrade", { n: Math.min(l.up, up.max), max: up.max }), next && cost(up), next && next.chance < 100 && F("BUXA.Plus.Say.upgradeChance", { n: next.chance }));
    const holes = itemPlus(rules, "sockets");
    if (holes) state.sockets = parts(N("sockets", { list: Array.from({ length: holes.n }, (_, i) => l.gems[i]?.name ?? L("BUXA.Plus.Now.empty")).join(", ") }));
    const m = masteryOf(rules, l);
    if (m) state.mastery = m.next ? N("mastery", { n: m.level, into: m.into, next: m.next }) : N("masteryTop", { n: m.level });
    const grown = rules.kind === "dna" ? dnaLevel(rules, f) : null;
    if (grown) state.xp = grown.next ? N("mastery", { n: grown.level, into: grown.into, next: grown.next }) : N("masteryTop", { n: grown.level });
    if (rules.kind === "dna") {
      const on = activeDna(item.actor, MODULE_ID);
      const me = on.find((d) => d.id === item.id);
      const is = (yes) => L(yes ? "BUXA.Plus.Now.on" : "BUXA.Plus.Now.off");
      if (itemPlus(rules, "synergy")) state.synergy = is(me && synergyOn(me, on));
      if (itemPlus(rules, "clash")?.how === "penalty") state.clash = is(me && penaltyOn(me, on));
      if (itemPlus(rules, "awaken")) state.awaken = me && awakeLeft(me) ? N("awake", { n: awakeLeft(me) }) : is(false);
    }
    if (itemPlus(rules, "set")) state.set = N("set", { n: setCount(rules, live.wornList(item.actor)) });
    const only = itemPlus(rules, "while");
    if (only) state.while = L(whileHolds(only, stateOf(item.actor)) ? "BUXA.Plus.Now.on" : "BUXA.Plus.Now.off");
    const a = itemPlus(rules, "ammo");
    if (a) state.ammo = N("ammo", { n: [...item.actor.items].filter((i) => live.isCopy(i, a.item)).reduce((n, i) => n + (i._source?.system?.quantity ?? 1), 0) });
    if (itemPlus(rules, "cursed") && l.lifted) state.cursed = L("BUXA.Plus.Now.lifted");
    if (itemPlus(rules, "bound") && l.unbound) state.bound = L("BUXA.Plus.Now.unbound");
    if (isMasked(f)) state.unidentified = f.masked;
    return { state, worn: isEquippedSource(item._source), raise: raiseOf(rules, l, { level: progression.playedLevel(item.actor) }), suffix: l.up && itemPlus(rules, "upgrade") ? ` +${l.up}` : "", veiled: isMasked(f) };
  }
  return { live, menu, view, hasLive };
}
