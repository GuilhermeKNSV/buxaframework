import { createEffectSpecial } from "../services/effect-special.mjs";
import { fightOf } from "../core/combat/fight.mjs";
import { holding, linkSplit, casterOf, nearby } from "../core/effects/special.mjs";
import { itemPlus } from "../core/items/live.mjs";

/**
 * Special rules of effects that need the table (owner 2026-12-22): contagious, link, cheats death, taunt and fear; and
 * the wiring of the ones that act while an effect lands or ends (services/effect-special).
 * Who acts: the client that applies the damage; the active GM for turns and for actors that client may not write.
 * deps: { env, moduleId, effects (runtime), authority, gateway, itemUse, notify(text), logger, random }
 */
const LINK = "effects.linkShare";

export function setupEffectSpecial({ env, moduleId, effects, authority, gateway, itemUse = null, notify = () => {}, logger, random = Math.random }) {
  const F = (k, d) => env.game.i18n.format(k, d);
  const rows = (actor) => (actor ? effects.list(actor) : []);
  const hpOf = (actor) => actor?.system?.attributes?.hp ?? null;
  const say = (actor, text) => env.ChatMessage?.create?.({ speaker: env.ChatMessage.getSpeaker?.({ actor }), content: `<p class="bxf-fx-chat">${env.foundry.utils.escapeHTML(text)}</p>` })?.catch?.(() => null);
  const isGM = () => env.game.user?.isActiveGM === true;
  effects.setSpecial(createEffectSpecial({
    gateway, logger, fightOf: (actor) => fightOf(env.game.combats, actor),
    seenOf: (actor) => actor._source?.flags?.[moduleId]?.fxSeen ?? null, waitingName: (name) => F("BUXA.Plus.Play.waiting", { name })
  }));

  // ── Contagious: at the end of its holder's turn it may jump to someone nearby (active GM) ───────────────────
  const centres = (scene) => { const g = scene.grid.size; return [...scene.tokens].filter((t) => t.actor && !t.hidden).map((t) => ({ id: t.id, t, x: t.x + (t.width * g) / 2, y: t.y + (t.height * g) / 2, disposition: t.disposition })); };
  async function infect(actor, row, rule) {
    if (random() * 100 >= rule.chance) return;
    const tok = actor.getActiveTokens?.(false, true)?.[0];
    const all = tok?.parent ? centres(tok.parent) : [];
    const from = all.find((x) => x.id === tok?.id);
    if (!from || !row.instance.template) return;
    const to = nearby(from, all, { range: rule.range, who: rule.who, grid: tok.parent.grid.size })
      .find(({ t }) => t.actor !== actor && (hpOf(t.actor)?.value ?? 1) > 0 && !rows(t.actor).some((r) => r.instance.template === row.instance.template));
    if (!to) return;
    const left = row.instance.remaining;
    const res = await effects.apply(to.t.actor, row.instance.template, { via: "api", source: row.instance.source, ...(Number.isInteger(left) && left > 0 ? { turns: left } : {}) });
    if (res?.ok) say(actor, F("BUXA.Plus.Play.jumped", { effect: row.instance.name, from: actor.name, to: to.t.name }));
  }
  env.Hooks.on(`${moduleId}.combatTurn`, async ({ combat, end }) => {
    const actor = isGM() && end ? combat.combatants.get(end)?.actor : null;
    for (const r of rows(actor)) { const h = holding([r], "contagious"); if (h) await infect(actor, r, h.rule).catch((e) => logger.warn("contagious effect failed", e)); }
  });

  // ── Link: everyone who has the same effect shares what one of them takes or heals ──────────────────────────
  const partners = (actor, template) => [...(env.canvas?.scene?.tokens ?? [])].map((t) => t.actor).filter((a, i, all) => a && a !== actor && a.uuid !== actor.uuid && all.indexOf(a) === i && (hpOf(a)?.value ?? 0) > 0 && rows(a).some((r) => r.instance.template === template));
  const linkOf = (actor, sign) => holding(rows(actor).filter((r) => { const h = holding([r], "link"); return h && (h.rule.what === "both" || (h.rule.what === "damage") === (sign > 0)); }), "link", (a, b) => a.share > b.share);
  async function shareOut(actor, template, each) { for (const a of partners(actor, template)) await a.applyDamage(each, { bxfLinked: true, bxfBounce: true }); }
  authority.register(LINK, async ({ payload, senderId }) => {
    const actor = await env.foundry.utils.fromUuid(payload?.actor);
    const each = Number(payload?.each);
    // The sender hurt or healed someone they may write; each partner gets at most what that one would have taken.
    const user = env.game.users.get(senderId);
    const link = actor?.documentName === "Actor" && Number.isInteger(each) ? linkOf(actor, each) : null;
    if (!user || !link || actor.testUserPermission(user, "OWNER") !== true || Math.abs(each) > (hpOf(actor)?.max ?? 0) * 2) return { ok: false };
    await shareOut(actor, link.instance.template, each);
    return { ok: true };
  });
  env.Hooks.on("dnd5e.preApplyDamage", (actor, amount, updates, options) => {
    try {
      const hp = hpOf(actor);
      const key = "system.attributes.hp.value", temp = "system.attributes.hp.temp";
      if (options?.bxfLinked || !hp || !amount || !(key in updates)) return true;
      const link = linkOf(actor, amount);
      const others = link ? partners(actor, link.instance.template).length : 0;
      const { kept, each } = linkSplit(Math.abs(amount), link?.rule.share ?? 0, others);
      if (!each) return true;
      if (amount > 0) {
        const fromTemp = Math.min(hp.temp ?? 0, kept);
        updates[temp] = (hp.temp ?? 0) - fromTemp;
        updates[key] = Math.max(0, hp.value - (kept - fromTemp));
      } else updates[key] = hp.value + Math.round((updates[key] - hp.value) * kept / Math.abs(amount));
      const n = amount > 0 ? each : -each;
      const run = env.game.user.isGM ? shareOut(actor, link.instance.template, n) : authority.request(LINK, { actor: actor.uuid, each: n });
      run?.catch?.((e) => logger.warn("linked damage failed", e));
    } catch (error) { logger.warn("a link could not share", error); }
    return true;
  });

  // ── Cheats death: a blow that would drop its holder leaves them standing, once ─────────────────────────────
  env.Hooks.on("preUpdateActor", (actor, changes) => {
    const to = changes?.system?.attributes?.hp?.value;
    if (!(typeof to === "number" && to <= 0) || !((hpOf(actor)?.value ?? 0) > 0)) return;
    const save = holding(rows(actor), "deathless", (a, b) => a.hp > b.hp);
    if (!save) return;
    changes.system.attributes.hp.value = Math.min(save.rule.hp, hpOf(actor).max || save.rule.hp);
    effects.remove(actor, save.id, { force: true, reason: "used" }).then(() => say(actor, F("BUXA.Plus.Play.deathless", { name: actor.name, effect: save.instance.name }))).catch((e) => logger.warn("cheat death could not end", e));
  });

  // ── Taunt and fear ─────────────────────────────────────────────────────────────────────────────────────────
  const compelled = (actor, how) => rows(actor).filter((r) => holding([r], "compel")?.rule.how === how).map((r) => env.foundry.utils.fromUuidSync(casterOf(r.instance) ?? "")).filter((a) => a && a !== actor && (hpOf(a)?.value ?? 1) > 0);
  const tokenOf = (scene, actor) => [...(scene?.tokens ?? [])].find((t) => t.actor === actor || (t.actorLink && t.actorId === actor.id)) ?? null;
  /** An item that hurts or puts an effect on others has to include whoever taunted its user. */
  function taunted(item, rules, aimed) {
    if (!item.actor) return null;
    const onOthers = (rules.attached ?? []).some((a) => (a.when ?? "use") === "use" && ["targeted", "ask"].includes(a.target)) || (rules.dice ?? []).some((d) => (d.purpose ?? "damage") === "damage");
    if (!onOthers) return null;
    const by = compelled(item.actor, "taunt").find((a) => tokenOf(env.canvas?.scene, a));
    return !by || aimed.includes(by.uuid) ? null : { ok: false, reason: "taunted", name: by.name };
  }
  // A skill with an area is asked once the area is placed (services/skill-live): only then is it known who it hits.
  itemUse?.addUseGate?.((item, rules, o) => (o?.followUp || itemPlus(rules, "area") ? null : taunted(item, rules, [...(env.game.user.targets ?? [])].map((t) => t.actor?.uuid))));
  env.Hooks.on("preMoveToken", (token, movement) => {
    const to = movement?.destination;
    if (!to || !token.actor || !rows(token.actor).length) return true;
    for (const by of compelled(token.actor, "fear")) {
      const it = tokenOf(token.parent, by);
      if (!it) continue;
      const far = (x, y) => Math.hypot(x + (token.width * token.parent.grid.size) / 2 - it.x - (it.width * token.parent.grid.size) / 2, y + (token.height * token.parent.grid.size) / 2 - it.y - (it.height * token.parent.grid.size) / 2);
      if (far(to.x, to.y) >= far(token.x, token.y) - 1) continue;
      notify(F("BUXA.Plus.Play.afraid", { name: token.name, by: by.name }));
      // The GM may still move it: the table can overrule a fear.
      if (!env.game.user.isGM) return false;
    }
    return true;
  });
  return { taunted };
}
