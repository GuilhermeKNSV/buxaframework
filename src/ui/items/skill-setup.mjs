import { isPicture } from "../../core/summons/summon.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { esc } from "../../core/html.mjs";
import { fightOf as fightIn } from "../../core/combat/fight.mjs";
import { readLoadout, skillFacts, skillUseBlock } from "../../core/skills/skills.mjs";
import { itemPlus } from "../../core/items/live.mjs";
import { cameNear, COMBO_MS } from "../../core/items/play.mjs";
import { one } from "../../core/options/words.mjs";
import { createSkillLive } from "../../services/skill-live.mjs";
import { createAreaPointer } from "../dice/area-pointer.mjs";
import { linkOf } from "../base/links.mjs";
import { explainUse } from "../base/use-why.mjs";

/**
 * Special rules of skills at the table (owner 2026-12-22): wires services/skill-live to item use, turns, damage and
 * movement. What goes on (a cast, a held charge, a channel), a combo that is open and a reaction that just became possible
 * stand as pills above the hotbar, on the client of whoever plays that actor.
 * deps: { env, gateway, itemUse, progression, items (services/item-live), limits, follow (the pills), logger }
 */
export function setupSkillSpecial({ env, gateway, itemUse, progression, items, limits, follow, logger = console }) {
  const { game, Hooks } = env;
  const L = (k) => game.i18n.localize(k);
  const F = (k, d) => game.i18n.format(k, d);
  const flags = (doc) => doc?._source?.flags?.[MODULE_ID] ?? {};
  const fightOf = (actor) => (actor ? fightIn(game.combats, actor) : null);
  const say = (actor, key, data) => env.ChatMessage?.create?.({ speaker: env.ChatMessage.getSpeaker?.({ actor }), content: `<p class="bxf-fx-chat">${esc(F(`BUXA.Plus.Chat.${key}`, data))}</p>` })?.catch?.(() => null);
  const isCopy = Object.assign((item, uuid) => items.isCopy(item, uuid), { sources: (item) => items.sourcesOf(item) });
  const resourcesOf = (actor) => progression.state(actor).resources ?? [];
  const tokenDoc = (uuid) => env.foundry.utils.fromUuidSync?.(uuid);
  const targets = () => [...(game.user.targets ?? [])].map((t) => t.document.uuid);
  const aim = (uuids) => { const ids = uuids.map(tokenDoc).filter((t) => t?.parent === env.canvas?.scene && (t.actor?.system?.attributes?.hp?.value ?? 1) > 0).map((t) => t.id); env.canvas?.tokens?.setTargets?.(ids); };

  /** Tokens around an actor's own: their centres. A hidden one counts only for the GM. */
  function around(actor, scene = env.canvas?.scene) {
    const g = scene?.grid?.size;
    if (!g) return null;
    const all = [...scene.tokens].filter((t) => t.actor && (game.user.isGM || !t.hidden) && (t.actor.system?.attributes?.hp?.value ?? 1) > 0)
      .map((t) => ({ id: t.id, uuid: t.uuid, actor: t.actor, name: t.name, disposition: t.disposition, x: t.x + (t.width * g) / 2, y: t.y + (t.height * g) / 2 }));
    return { from: all.find((t) => t.actor.uuid === actor.uuid) ?? null, all, grid: g };
  }
  const confirm = async (item, { short, n, label }) => {
    const yes = await env.foundry.applications.api.DialogV2.wait({
      window: { title: L("BUXA.Plus.Overcast.Title") }, classes: ["bxf", "bxf-dialog"], rejectClose: false,
      content: `<p>${esc(F("BUXA.Plus.Overcast.Ask", { short, item: item.name, n, label }))}</p>`,
      buttons: [{ action: "yes", label: F("BUXA.Plus.Overcast.Pay", { n, label }), default: true }, { action: "no", label: L("BUXA.Common.Cancel") }]
    }).catch(() => null);
    return yes === "yes";
  };

  const live = createSkillLive({
    gateway, moduleId: MODULE_ID, fightOf, isCopy, rulesOf: items.rulesOf, flagsOf: flags,
    roll: async (f) => new env.Roll(f).evaluate(),
    hpId: () => (game.settings.get(MODULE_ID, "progression")?.resources ?? []).find((r) => r.link === "hp")?.id ?? null,
    labelOf: (actor, id) => resourcesOf(actor).find((r) => r.id === id)?.label ?? id,
    confirm, place: createAreaPointer({ env }), around, targets, aim, say, refuse: (...a) => linkOf("taunt")?.(...a) ?? null
  });
  itemUse.setSpecial({
    rules: (item, rules, act) => items.rules(item, rules, live.raise(item, rules, act)),
    resume: live.resume, before: live.before, price: live.price, settle: live.settle, spread: live.spread, extra: live.extra
  });
  itemUse.addUseGate((item, rules, o) => live.gate(item, rules, o), { look: true });
  itemUse.addAfterUse(async (item, rules, group, ctx) => { await live.after(item, items.rulesOf(item) ?? rules, group, ctx); refresh(); if (items.rulesOf(item)) setTimeout(refresh, COMBO_MS + 50); });

  /** Uses it as this client's player would: only from the Skills panel for a character. */
  const usable = (item) => !skillUseBlock({ ...skillFacts(item.id, flags(item)), kind: items.rulesOf(item)?.kind, npc: item.actor?.type !== "character" }, readLoadout(flags(item.actor).skills));
  async function use(item, o = {}) {
    const rules = items.rulesOf(item);
    const res = rules ? await itemUse.use(item, rules, o) : { ok: false, reason: "not-usable" };
    if (!res.ok) explainUse(res, L);
    return res;
  }

  // ── Who plays an actor: its player when one is here (the one it belongs to first), else the active GM ─────────
  function mine(actor) {
    const here = game.users.filter((u) => u.active && !u.isGM && actor?.testUserPermission(u, "OWNER"));
    return (here.find((u) => u.character?.id === actor.id) ?? here[0] ?? game.users.activeGM)?.id === game.user.id;
  }
  const quiet = (what) => (e) => logger.warn(`${what} failed`, e);

  // ── Pills ─────────────────────────────────────────────────────────────────────────────────────────────────────
  const P = (k, d) => one(F(`BUXA.Plus.Pill.${k}`, d));
  function pill(actor, s) {
    const base = { key: `${s.key}:${s.item.uuid}`, text: s.item.name };
    if (s.key === "combo") return { ...base, note: P("combo"), run: () => use(s.item) };
    const stop = () => live.stop(actor, s.key).then(refresh, quiet("stopping a skill"));
    if (s.key === "cast") return { ...base, note: s.ready ? P("castReady") : s.left === 1 ? P("castOne") : P("cast", { n: s.left }), run: s.ready ? () => use(s.item) : null, stop };
    if (s.key === "hold") return { ...base, note: P("hold", { n: s.charge, max: s.max }), run: () => use(s.item), stop };
    return { ...base, note: s.left === null ? P("channelOpen") : P("channel", { n: s.left }), run: null, stop };
  }
  function refresh() {
    if (!follow) return;
    const seen = new Map();
    for (const c of game.combats ?? []) if (c.started) for (const m of c.combatants) if (m.actor) seen.set(m.actor.uuid, m.actor);
    for (const uuid of live.actors()) { const a = env.foundry.utils.fromUuidSync?.(uuid); if (a) seen.set(uuid, a); }
    follow.keep([...seen.values()].filter(mine).flatMap((a) => live.status(a).map((s) => pill(a, s))));
  }

  // ── Reactions ─────────────────────────────────────────────────────────────────────────────────────────────────
  function react(actor, when, target, near = () => true) {
    if (!mine(actor) || !((actor.system?.attributes?.hp?.value ?? 1) > 0)) return;
    for (const item of actor.items) {
      if (flags(item).item?.plus?.reaction === undefined) continue;
      const rules = items.rulesOf(item);
      const r = itemPlus(rules, "reaction");
      if (r?.when !== when || !near(r) || !usable(item) || limits?.wait(item, rules) > 0) continue;
      follow?.offer({ key: `react:${item.uuid}`, text: item.name, note: P(`react_${when}`, { name: target?.name ?? "" }), lasts: "turn", run: () => { if (target) aim([target.uuid]); return use(item); } });
    }
  }
  /** Everyone on the scene this client plays, with their token. */
  const reactors = () => (env.canvas?.scene?.tokens ? [...env.canvas.scene.tokens].filter((t) => t.actor && [...t.actor.items].some((i) => flags(i).item?.plus?.reaction) && mine(t.actor)) : []);
  // dnd5e says who lost health, but not why: updateActor follows at once with the reason. A price paid is no hit.
  const lost = new Set();
  Hooks.on("dnd5e.damageActor", (actor) => { lost.add(actor); });
  Hooks.on("updateActor", (actor, _changes, options) => {
    if (!lost.delete(actor)) return;
    try {
      const paid = options?.buxa?.action === "item-price";
      const down = (actor.system?.attributes?.hp?.value ?? 1) <= 0;
      if ((!paid || down) && mine(actor)) live.hurt(actor, down).catch(quiet("a broken cast"));
      const turn = game.combats?.find((c) => c.started && [...c.combatants].some((m) => m.actor?.uuid === actor.uuid))?.combatant?.token;
      if (!paid) react(actor, "hit", turn?.actor && turn.actor.uuid !== actor.uuid ? turn : null);
      if (!down) return;
      const map = around(actor);
      const scene = env.canvas?.scene;
      const fallen = scene ? [...scene.tokens].find((t) => t.actor?.uuid === actor.uuid) : null;
      if (!map || !fallen) return;
      const at = { x: fallen.x + (fallen.width * map.grid) / 2, y: fallen.y + (fallen.height * map.grid) / 2 };
      for (const t of reactors()) {
        const me = map.all.find((x) => x.id === t.id);
        if (me && t.id !== fallen.id && t.disposition === fallen.disposition) react(t.actor, "allyDown", fallen, (r) => Math.hypot(me.x - at.x, me.y - at.y) <= r.range * map.grid + map.grid / 2);
      }
    } catch (e) { logger.warn("a reaction could not be offered", e); }
  });
  Hooks.on("moveToken", (token, movement) => {
    try {
      if (token.actor && mine(token.actor)) live.moved(token.actor).catch(quiet("a channel"));
      const a = movement?.origin, b = movement?.destination;
      if (!a || !b || isPicture(token) || token.parent !== env.canvas?.scene || (token.hidden && !game.user.isGM)) return;
      const g = token.parent.grid.size;
      const mid = (p, t) => ({ x: p.x + (t.width * g) / 2, y: p.y + (t.height * g) / 2 });
      for (const t of reactors()) {
        if (t.id === token.id || t.disposition === token.disposition) continue;
        const me = mid(t, t), from = mid(a, token), to = mid(b, token);
        react(t.actor, "near", token, (r) => cameNear(Math.hypot(from.x - me.x, from.y - me.y), Math.hypot(to.x - me.x, to.y - me.y), r.range, g));
      }
    } catch (e) { logger.warn("a reaction could not be offered", e); }
  });

  // ── Turns ─────────────────────────────────────────────────────────────────────────────────────────────────────
  Hooks.on("combatTurnChange", (combat, previous, current) => {
    const on = (current?.round ?? 0) > (previous?.round ?? 0) || ((current?.round ?? 0) === (previous?.round ?? 0) && (current?.turn ?? 0) > (previous?.turn ?? -1));
    const actor = combat.combatants.get(current?.combatantId)?.actor;
    // Stepping the fight back starts nothing again.
    if (on && actor && mine(actor)) live.turnStarts(actor, use).catch(quiet("a skill on its way")).finally(refresh);
    refresh();
  });
  Hooks.on("updateActor", (_a, changes) => { if (changes?.flags?.[MODULE_ID]?.play !== undefined) refresh(); });
  for (const h of ["createCombat", "deleteCombat", "createCombatant", "deleteCombatant", "canvasReady", "userConnected"]) Hooks.on(h, () => refresh());
  Hooks.on("updateCombat", (_c, ch) => { if ("round" in ch || "turn" in ch) refresh(); });
  return { live, refresh };
}
