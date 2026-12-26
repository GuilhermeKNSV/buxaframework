import { fightOf, joinSummoner } from "./join-fight.mjs";
import { isEquippedSource } from "../../core/equipment/equip-mark.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { formulaScope, runFormula } from "../base/formula-context.mjs";
import { createPictures } from "./pictures-setup.mjs";
import { createSummonLabel } from "./summon-label.mjs";
import { pickSpot, placeFor } from "./pick-spot.mjs";
import { bodyOf, isPicture, readSummon, readSummonRule, readSummoned, summonedFlag, callPlan, upkeepCheck, tickSummon, tickLingers, auraTargets, auraChange, growNumbers } from "../../core/summons/summon.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { tagsOf } from "../../core/categories/categories.mjs";
import { readForms, formTags } from "../../core/forms/forms.mjs";
import { readDna, activeIds } from "../../core/dna/dna.mjs";
import { readPlayedRules } from "../../core/items/played.mjs";
import { esc } from "../../core/html.mjs";

/**
 * Summons at play time (board 100; reworked 2026-12-23). A summon called by an item or skill is its own token on a
 * square its summoner picks (ui/summons/pick-spot), or a picture on its summoner's token (pictures-setup). The GM's
 * client places it (players can't create tokens) and then keeps it: keep-up cost and needed item at the start of the
 * summoner's turn, timed summons count down at its end, a downed summoner or summon can end it, and auras give their
 * effects or stacks to who is in range (a picture's from its host). Chat says when one is called, when it ends, and why.
 * Verified V14: Actor#getTokenDocument, Scene#createEmbeddedDocuments("Token"), Hooks hoverToken / moveToken /
 * createToken / deleteToken, canvas.clientCoordinatesFromCanvas; Buxa combatTurn hook (combat-turns).
 * deps: { env, authority, itemUse, progression, effects, createMap (integrations/summon-pictures) }
 */
export function setupSummons({ env, authority, itemUse, progression, effects, createMap = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const doc = env.document;
  const summonedOf = (t) => readSummoned(t?._source?.flags?.[MODULE_ID]?.summoned ?? t?.flags?.[MODULE_ID]?.summoned);
  const setupOf = (actor) => readSummon(actor?._source?.flags?.[MODULE_ID]?.summon);
  const ruleOf = (item) => readSummonRule(readItemRules(item?._source?.flags?.[MODULE_ID]?.item)?.summon);
  const sceneTokens = (scene) => [...(scene?.tokens ?? [])];
  // A picture summon's auras and its place: its summoner's token.
  const pictures = createPictures({ env, createMap, onGone: (t) => t.parent.deleteEmbeddedDocuments("Token", [t.id]), dismiss: (t) => askDismiss(t) });
  const mine = (scene, actorUuid, from) => sceneTokens(scene).filter((t) => { const s = summonedOf(t); return s && s.by === actorUuid && (!from || s.from === from); });
  const say = (text, sub = "") => env.ChatMessage?.create?.({ content: `<div class="bxf-summon-chat"><b>${esc(text)}</b>${sub ? `<span>${esc(sub)}</span>` : ""}</div>` }).catch(() => {});
  const resourceOf = (actor) => (id) => progression.state(actor).resources?.find((r) => r.id === id) ?? null;
  const pay = async (actor, id, amount) => { const r = resourceOf(actor)(id); if (r) await progression.editResource(actor, id, "value", Math.max(0, r.value - amount)); };
  const copiesOf = (actor, uuid) => {
    const id = uuid.split(".").pop();
    return [...(actor?.items ?? [])].filter((i) => [i._stats?.compendiumSource, i._stats?.duplicateSource, i._source?.flags?.[MODULE_ID]?.origin].some((s) => s && (s === uuid || s.endsWith(`.${id}`))));
  };
  const itemState = (actor, uuid) => { const list = uuid ? copiesOf(actor, uuid) : []; return { owned: list.length > 0, equipped: list.some((i) => isEquippedSource(i._source)), count: list.reduce((s, i) => s + (i._source?.system?.quantity ?? 1), 0), list }; };
  async function useUp(actor, uuid) {
    const it = itemState(actor, uuid).list[0];
    if (!it) return;
    const q = it._source?.system?.quantity ?? 1;
    if (q > 1) await it.update({ "system.quantity": q - 1 }); else await it.delete();
  }

  const tokenOn = (scene, actor) => (actor?.isToken && actor.token?.parent === scene ? actor.token : actor?.getActiveTokens?.(false, true)?.find((t) => t.parent === scene)) ?? null;
  const baseSync = (uuid) => { try { return env.foundry.utils.fromUuidSync(uuid); } catch { return null; } };
  const bodyFor = (rule, base = baseSync(rule.uuid)) => bodyOf(rule, setupOf(base));

  /** The summoner's client: where a physical summon goes, when the item lets them pick. → point | null */
  async function askSpot(rule, actor) {
    const base = await env.foundry.utils.fromUuid(rule.uuid);
    const by = tokenOn(env.canvas?.scene, actor);
    if (!base || !by || rule.place !== "pick" || bodyFor(rule, base) === "image") return null;
    const proto = base.prototypeToken ?? {};
    return pickSpot({ env, img: proto.texture?.src || base.img, size: { w: proto.width ?? 1, h: proto.height ?? 1 }, by, range: rule.range, color: ACCENT() });
  }
  const ACCENT = () => { const el = doc.createElement("div"); el.className = "bxf"; el.style.color = "var(--bxf-accent)"; doc.body.append(el); const c = env.PIXI.utils.string2hex(new env.PIXI.Color(env.getComputedStyle(el).color).toHex()); el.remove(); return c; };

  // ── Calling ────────────────────────────────────────────────────────────────────────────────
  itemUse?.addUseGate?.((item, rules) => {
    const rule = readSummonRule(rules?.summon);
    if (!rule || !item?.actor) return null;
    const scene = env.canvas?.scene;
    const plan = callPlan(rule, mine(scene, item.actor.uuid, item.uuid).map((t) => t.id), itemState(item.actor, rule.need?.uuid));
    if (!plan.ok) { env.ui.notifications?.warn(L(`BUXA.Summon.Why.${plan.reason}`)); return { ok: false, reason: plan.reason }; }
    if (bodyFor(rule) === "image" && !tokenOn(scene, item.actor)) { env.ui.notifications?.warn(F("BUXA.Summon.Why.no-token", { name: item.actor.name })); return { ok: false, reason: "no-token" }; }
    if (!env.game.users.activeGM) { env.ui.notifications?.warn(L("BUXA.Summon.Why.no-gm")); return { ok: false, reason: "no-gm" }; }
    return null;
  });
  itemUse?.addAfterUse?.(async (item, rules) => {
    const rule = readSummonRule(rules?.summon);
    if (!rule || !item?.actor) return;
    const sceneId = env.canvas?.scene?.id;
    const point = await askSpot(rule, item.actor);
    const res = await authority?.request?.("summon.call", { itemUuid: item.uuid, sceneId, point }).catch(() => null);
    if (!res?.ok || res.result?.ok === false) env.ui.notifications?.warn(F(`BUXA.Summon.Why.${res?.result?.reason ?? (res?.ok ? "failed" : "no-gm")}`, { name: item.actor.name }));
  });

  authority?.register?.("summon.call", async ({ payload, senderId }) => {
    const user = env.game.users.get(senderId);
    const item = await env.foundry.utils.fromUuid(payload.itemUuid);
    const scene = env.game.scenes.get(payload.sceneId);
    const actor = item?.actor;
    if (!user || !actor || !scene || !actor.testUserPermission(user, "OWNER")) throw new Error("not-allowed");
    const rule = ruleOf(item);
    if (!rule) throw new Error("not-allowed");
    const plan = callPlan(rule, mine(scene, actor.uuid, item.uuid).map((t) => t.id), itemState(actor, rule.need?.uuid));
    if (!plan.ok) return { ok: false, reason: plan.reason };
    const base = await env.foundry.utils.fromUuid(rule.uuid);
    if (!base) return { ok: false, reason: "missing" };
    const by = tokenOn(scene, actor);
    const image = bodyFor(rule, base) === "image";
    if (image && !by) return { ok: false, reason: "no-token" };
    if (plan.replace.length) await scene.deleteEmbeddedDocuments("Token", plan.replace);
    if (rule.need?.how === "used") await useUp(actor, rule.need.uuid);
    const td = await base.getTokenDocument({ actorLink: false, disposition: by?.disposition ?? 1, hidden: false });
    const data = td.toObject();
    const pose = image ? await pictures.dress(data, { base, summoner: actor, host: by }) : null;
    if (!pose) Object.assign(data, placeFor(scene, by, { w: data.width, h: data.height }, rule.place === "pick" ? rule.range : 1, rule.place === "pick" ? payload.point : null));
    data.flags = { ...(data.flags ?? {}), [MODULE_ID]: { ...(data.flags?.[MODULE_ID] ?? {}), summoned: summonedFlag(rule, { by: actor.uuid, byToken: by?.id, from: item.uuid, image: pose }) } };
    data.delta = { ...(data.delta ?? {}), ownership: { ...actor.ownership } };
    // Board 101: numbers that grow with the summoner, worked out now from the summoner's own numbers.
    const scope = formulaScope(actor);
    const grown = scope ? growNumbers(readSummon(base._source?.flags?.[MODULE_ID]?.summon).grow, (f) => runFormula(f, scope)?.value ?? null, base._source?.flags?.[MODULE_ID]?.npc) : { hp: null, npc: null };
    if (grown.hp !== null) data.delta.system = { ...(data.delta.system ?? {}), attributes: { ...(data.delta.system?.attributes ?? {}), hp: { ...(data.delta.system?.attributes?.hp ?? {}), value: grown.hp, max: grown.hp } } };
    if (grown.npc) data.delta.flags = { ...(data.delta.flags ?? {}), [MODULE_ID]: { ...(data.delta.flags?.[MODULE_ID] ?? {}), npc: grown.npc } };
    // A player's summon joins the fight its summoner is in and waits for that player's roll; "Drop to join" leaves it to this.
    const summoner = (c) => (by && c.tokenId === by.id) || (!actor.isToken && c.actorId === actor.id);
    const joins = !user.isGM && Boolean(fightOf(env.game, scene, summoner, { gathering: true }));
    const [token] = (await scene.createEmbeddedDocuments("Token", [data], { bxfJoins: joins })) ?? [];
    if (joins) await joinSummoner(env.game, scene, token, summoner);
    say(F("BUXA.Summon.Chat.called", { who: actor.name, name: base.name }), [rule.lasts === "turns" ? F("BUXA.Summon.Chat.turns", { n: rule.turns }) : "", rule.upkeep ? F("BUXA.Summon.Chat.upkeep", { n: rule.upkeep.amount, res: resourceOf(actor)(rule.upkeep.resource)?.label ?? rule.upkeep.resource }) : ""].filter(Boolean).join(" · "));
    return { ok: true };
  });

  async function dismiss(token, reason) {
    const s = summonedOf(token);
    const scene = token.parent;
    await scene.deleteEmbeddedDocuments("Token", [token.id]).catch(() => {});
    const by = s ? await env.foundry.utils.fromUuid(s.by) : null;
    say(F(`BUXA.Summon.Chat.end.${reason}`, { name: token.name, who: by?.name ?? "?" }));
  }

  // However a summon leaves its map (dismissed, deleted by hand, following its summoner), it leaves that fight:
  // Foundry keeps the entry of a deleted token.
  env.Hooks.on("deleteToken", async (token) => {
    if (!env.game.user.isActiveGM || !summonedOf(token)) return;
    for (const combat of env.game.combats?.contents ?? []) {
      const ids = combat.combatants.filter((c) => c.tokenId === token.id && c.sceneId === token.parent?.id).map((c) => c.id);
      if (ids.length) await combat.deleteEmbeddedDocuments("Combatant", ids).catch(() => {});
    }
  });

  async function askDismiss(token) {
    const r = await authority?.request?.("summon.dismiss", { sceneId: token.parent.id, tokenId: token.id }).catch(() => null);
    if (!r?.ok) env.ui.notifications?.warn(L("BUXA.Summon.Why.no-gm"));
  }

  authority?.register?.("summon.dismiss", async ({ payload, senderId }) => {
    const user = env.game.users.get(senderId);
    const token = env.game.scenes.get(payload.sceneId)?.tokens.get(payload.tokenId);
    const s = summonedOf(token);
    const by = s ? await env.foundry.utils.fromUuid(s.by) : null;
    if (!user || !token || !s || !(user.isGM || by?.testUserPermission(user, "OWNER"))) throw new Error("not-allowed");
    await dismiss(token, "dismissed");
    return { ok: true };
  });

  // ── Keeping it (active GM) ─────────────────────────────────────────────────────────────────
  async function countDown(scene, actor, n) {
    for (const t of mine(scene, actor.uuid)) {
      const k = tickSummon(summonedOf(t), n);
      if (k.end) await dismiss(t, "turns");
      else if (k.left !== null) await t.update({ [`flags.${MODULE_ID}.summoned.left`]: k.left });
    }
  }
  env.Hooks.on(`${MODULE_ID}.combatTurn`, async ({ combat, start, end, passed }) => {
    if (!env.game.user.isActiveGM) return;
    const scene = combat.scene ?? env.canvas?.scene;
    const ended = end ? combat.combatants.get(end)?.actor : null;
    const started = start ? combat.combatants.get(start)?.actor : null;
    if (ended) {
      await countDown(scene, ended, 1);
      await countLingers(scene, ended, 1);
    }
    // Turns jumped over still pass time (combat-death R10, like effects): timed summons and lingering auras count
    // them, nothing is paid.
    for (const [id, n] of Object.entries(passed ?? {})) {
      const a = combat.combatants.get(id)?.actor;
      if (a && n > 0) { await countDown(scene, a, n); await countLingers(scene, a, n); }
    }
    if (started) {
      for (const t of mine(scene, started.uuid)) {
        const s = summonedOf(t);
        const it = itemState(started, s.need?.uuid);
        const c = upkeepCheck(s, { resource: resourceOf(started), item: it });
        if (c.end) { await dismiss(t, c.end); continue; }
        if (c.pay) await pay(started, c.pay.resource, c.pay.amount);
        if (c.consume) await useUp(started, c.consume);
      }
      await turnAuras(scene, started);
    }
  });
  env.Hooks.on("updateActor", (actor, changes) => {
    if (!env.game.user.isActiveGM || changes.system?.attributes?.hp?.value === undefined) return;
    if ((actor.system?.attributes?.hp?.value ?? 1) > 0) return;
    // On every map: the GM may be looking at another one when the summoner falls.
    for (const scene of env.game.scenes ?? []) for (const t of mine(scene, actor.uuid)) if (summonedOf(t).ends.summonerDown) dismiss(t, "down");
    if (actor.isToken && summonedOf(actor.token)?.ends.selfDown) dismiss(actor.token, "fell");
  });

  // ── Auras (active GM) ──────────────────────────────────────────────────────────────────────
  const inside = new Map(); // `${summonTokenId}:${auraId}` → [target token ids]
  const actorAt = new Map(); // target token id → actor uuid, for a target that left the map
  /** The target of an aura, also after it left this map (a teleported token keeps its id; else the character itself). */
  function targetOf(scene, id) {
    for (const s of [scene, ...(env.game.scenes ?? [])]) { const t = s.tokens.get(id); if (t?.actor) return t; }
    const actor = env.foundry.utils.fromUuidSync(actorAt.get(id) ?? "");
    return actor ? { id, actor } : null;
  }
  const middle = (t) => center(isPicture(t) ? pictures.hostOf(t) ?? t : t);
  const center = (t) => ({ x: t.x + (t.width * t.parent.grid.size) / 2, y: t.y + (t.height * t.parent.grid.size) / 2 });
  function actorTags(actor) {
    const items = [...(actor?.items ?? [])];
    const act = activeIds(readDna(actor?._source?.flags?.[MODULE_ID]?.dna), items.map((i) => i.id));
    const out = new Set(formTags(readForms(actor?._source?.flags?.[MODULE_ID]?.forms), (id) => readPlayedRules(actor.items?.get?.(id)?._source?.flags?.[MODULE_ID])));
    for (const it of items) if (act.has(it.id)) for (const t of tagsOf(readPlayedRules(it._source?.flags?.[MODULE_ID]))) out.add(t);
    for (const t of setupOf(actor?.isToken ? actor.baseActor ?? actor : actor).categories) out.add(t);
    return [...out];
  }
  function targetsOf(summon, aura) {
    const s = summonedOf(summon);
    const tokens = sceneTokens(summon.parent).filter((t) => t.actor).map((t) => ({ id: t.id, actorUuid: t.actor?.uuid ?? "", baseUuid: env.game.actors?.get(t.actorId)?.uuid ?? "", ...middle(t), disposition: t.disposition, tags: aura.who === "category" ? actorTags(t.actor) : [] }));
    const by = s ? env.foundry.utils.fromUuidSync?.(s.by) : null;
    return auraTargets(aura, { center: middle(summon), summon: { id: summon.id, disposition: summon.disposition, by: by?.uuid ?? s?.by }, tokens, gridSize: summon.parent.grid.size });
  }
  const give = (tokenDoc, aura, summon) => (aura.effect && tokenDoc?.actor ? effects?.apply?.(tokenDoc.actor, aura.effect, { via: "aura", source: { aura: `${summon.id}:${aura.id}`, name: summon.name } }).catch(() => null) : null);
  async function take(tokenDoc, key) {
    const actor = tokenDoc?.actor;
    if (!actor || !effects?.list) return;
    for (const row of effects.list(actor)) if (row.instance?.source?.aura === key) await effects.remove(actor, row.id, { force: true }).catch(() => null);
  }
  // One run at a time (bug hunt 2026-12-06): a slow run overlapping the next gave an aura's effect twice. A call while
  // one runs is kept (the latest scene; a seed wins) and runs once after it.
  let auraRun = null;
  let auraAgain = null;
  function refreshAuras(scene, { seed = false } = {}) {
    if (auraRun) { auraAgain = { scene, seed: seed || auraAgain?.seed === true }; return auraRun; }
    auraRun = (async () => {
      try { await runAuras(scene, seed); } catch (err) { env.console?.warn?.("Buxa | auras failed", err); } finally { auraRun = null; }
      if (auraAgain) { const a = auraAgain; auraAgain = null; await refreshAuras(a.scene, { seed: a.seed }); }
    })();
    return auraRun;
  }
  async function runAuras(scene, seed) {
    if (!env.game.user.isActiveGM || !scene) return;
    for (const summon of sceneTokens(scene).filter((t) => summonedOf(t))) {
      for (const aura of setupOf(summon.actor).auras) {
        const key = `${summon.id}:${aura.id}`;
        const now = targetsOf(summon, aura);
        const { entered, left } = auraChange(seed ? now : inside.get(key) ?? [], now);
        inside.set(key, now);
        for (const id of now) actorAt.set(id, scene.tokens.get(id)?.actor?.uuid);
        if (seed) continue;
        for (const id of entered) if (aura.how !== "turn") await give(scene.tokens.get(id), aura, summon);
        if (aura.how !== "inside") continue;
        for (const id of left) {
          const t = targetOf(scene, id);
          if (aura.linger > 0) await addLinger(summon, { actor: t?.actor?.uuid ?? "", aura: aura.id, key, left: aura.linger });
          else await take(t, key);
        }
      }
    }
  }
  async function turnAuras(scene, actor) {
    for (const summon of sceneTokens(scene).filter((t) => summonedOf(t))) {
      for (const aura of setupOf(summon.actor).auras.filter((a) => a.how === "turn")) {
        for (const id of targetsOf(summon, aura)) { const t = scene.tokens.get(id); if (t?.actor?.uuid === actor.uuid) await give(t, aura, summon); }
      }
    }
  }
  async function addLinger(summon, l) {
    const s = summonedOf(summon);
    await summon.update({ [`flags.${MODULE_ID}.summoned.lingers`]: [...s.lingers, { actor: l.actor, aura: l.aura, effectId: l.key, left: l.left }] });
  }
  async function countLingers(scene, actor, n) {
    for (const summon of sceneTokens(scene).filter((t) => summonedOf(t)?.lingers.some((l) => l.actor === actor.uuid))) {
      const { next, ended } = tickLingers(summonedOf(summon).lingers, actor.uuid, n);
      for (const l of ended) {
        const inNow = (inside.get(l.effectId) ?? []).some((id) => scene.tokens.get(id)?.actor?.uuid === actor.uuid);
        if (!inNow) await take(actor.getActiveTokens?.(false, true)?.[0] ?? { actor }, l.effectId);
      }
      await summon.update({ [`flags.${MODULE_ID}.summoned.lingers`]: next });
    }
  }
  // A summon gone from its map (dismissed, replaced, deleted by hand, through a teleport door) takes back what its
  // "while inside" auras gave, lingering ones too: nothing would count them down any more.
  async function clearAuras(summon) {
    for (const aura of setupOf(summon.actor).auras.filter((a) => a.how === "inside")) {
      const key = `${summon.id}:${aura.id}`;
      const ids = new Set([...(inside.get(key) ?? []), ...sceneTokens(summon.parent).map((t) => t.id)]);
      inside.delete(key);
      for (const id of ids) await take(targetOf(summon.parent, id), key);
    }
  }
  let auraT = null;
  const soon = () => { clearTimeout(auraT); auraT = setTimeout(() => refreshAuras(env.canvas?.scene), 150); };
  env.Hooks.on("moveToken", soon);
  env.Hooks.on("createToken", soon);
  env.Hooks.on("deleteToken", (t) => {
    if (env.game.user.isActiveGM && summonedOf(t)) clearAuras(t).catch((err) => env.console?.warn?.("Buxa | summon auras not cleared", err)).then(soon);
    else soon();
  });
  env.Hooks.on("canvasReady", () => refreshAuras(env.canvas?.scene, { seed: true }));
  env.Hooks.once("ready", () => { if (env.canvas?.ready) refreshAuras(env.canvas.scene, { seed: true }); });

  createSummonLabel({ env, summonedOf, setupOf, resourceOf, centerOf: middle, hostOf: (t) => (isPicture(t) ? pictures.hostOf(t) : null) });

  /** GM drawer → Scene: the summons on this scene (name, summoner, turns left, keep-up), each with Dismiss. */
  function active() {
    return sceneTokens(env.canvas?.scene).map((t) => ({ t, s: summonedOf(t) })).filter((x) => x.s).map(({ t, s }) => {
      const by = env.foundry.utils.fromUuidSync?.(s.by);
      return { id: t.id, name: t.name, img: t.texture?.src ?? "", by: by?.name ?? "?", left: s.left, upkeep: s.upkeep ? F("BUXA.Summon.Each", { n: s.upkeep.amount, res: (by && resourceOf(by)(s.upkeep.resource)?.label) || s.upkeep.resource }) : "" };
    });
  }
  async function dismissById(tokenId) { const t = env.canvas?.scene?.tokens.get(tokenId); if (t) await dismiss(t, "dismissed"); }

  /** The summons a character has out through its items and skills, for its Summons space. → [tokenDoc] */
  const outOf = (actor) => [...(env.game.scenes ?? [])].flatMap((scene) => mine(scene, actor.uuid)).filter((t) => !summonedOf(t).bound);
  /** May this user send it away: the GM, or the summoner's owner. */
  const mayDismiss = (t) => { const s = summonedOf(t); return Boolean(s) && (env.game.user.isGM || baseSync(s.by)?.isOwner === true); };

  return { dismiss, askDismiss, mayDismiss, outOf, summonedOf, pictures, refreshAuras, active, dismissById };
}
