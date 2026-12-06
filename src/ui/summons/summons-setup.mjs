import { isEquippedSource } from "../../core/equipment/equip-mark.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { formulaScope, runFormula } from "../base/formula-context.mjs";
import { readSummon, readSummonRule, readSummoned, summonedFlag, callPlan, upkeepCheck, tickSummon, tickLingers, auraTargets, auraChange, growNumbers } from "../../core/summons/summon.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { tagsOf } from "../../core/categories/categories.mjs";
import { readForms, formTags } from "../../core/forms/forms.mjs";
import { readDna, activeIds } from "../../core/dna/dna.mjs";
import { readPlayedRules } from "../../core/items/played.mjs";

/**
 * Summons at play time (board 100). Using an item or skill with a Summons page asks the GM to place the summon's own
 * token next to the summoner (players can't create tokens). The active GM then keeps it: keep-up cost and needed item
 * at the start of the summoner's turn, timed summons count down at its end, a downed summoner can end them, and auras
 * give their effects or stacks to who is in range. Hovering a summon (GM or its summoner) shows who called it, what it
 * costs, its aura rings and Dismiss. Chat says when one is called and when it ends, and why.
 * Verified V14: Actor#getTokenDocument, Scene#createEmbeddedDocuments("Token"), Hooks hoverToken / moveToken /
 * createToken / deleteToken, canvas.clientCoordinatesFromCanvas; Buxa combatTurn hook (combat-turns).
 * deps: { env, authority, itemUse, progression, effects }
 */
export function setupSummons({ env, authority, itemUse, progression, effects }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const doc = env.document;
  const summonedOf = (t) => readSummoned(t?._source?.flags?.[MODULE_ID]?.summoned ?? t?.flags?.[MODULE_ID]?.summoned);
  const setupOf = (actor) => readSummon(actor?._source?.flags?.[MODULE_ID]?.summon);
  const ruleOf = (item) => readSummonRule(readItemRules(item?._source?.flags?.[MODULE_ID]?.item)?.summon);
  const sceneTokens = (scene) => [...(scene?.tokens ?? [])];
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

  // ── Calling ────────────────────────────────────────────────────────────────────────────────
  itemUse?.addUseGate?.((item, rules) => {
    const rule = readSummonRule(rules?.summon);
    if (!rule || !item?.actor) return null;
    const scene = env.canvas?.scene;
    const plan = callPlan(rule, mine(scene, item.actor.uuid, item.uuid).map((t) => t.id), itemState(item.actor, rule.need?.uuid));
    if (!plan.ok) { env.ui.notifications?.warn(L(`BUXA.Summon.Why.${plan.reason}`)); return { ok: false, reason: plan.reason }; }
    if (!env.game.users.activeGM) { env.ui.notifications?.warn(L("BUXA.Summon.Why.no-gm")); return { ok: false, reason: "no-gm" }; }
    return null;
  });
  itemUse?.addAfterUse?.(async (item, rules) => {
    if (!readSummonRule(rules?.summon) || !item?.actor) return;
    const res = await authority?.request?.("summon.call", { itemUuid: item.uuid, sceneId: env.canvas?.scene?.id }).catch(() => null);
    if (!res?.ok || res.result?.ok === false) env.ui.notifications?.warn(L(`BUXA.Summon.Why.${res?.result?.reason ?? (res?.ok ? "failed" : "no-gm")}`));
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
    if (plan.replace.length) await scene.deleteEmbeddedDocuments("Token", plan.replace);
    if (rule.need?.how === "used") await useUp(actor, rule.need.uuid);
    const by = actor.getActiveTokens?.(false, true)?.find((t) => t.parent === scene) ?? null;
    const g = scene.grid.size;
    const taken = new Set(sceneTokens(scene).map((t) => `${Math.round(t.x / g)}:${Math.round(t.y / g)}`));
    const at = by ? [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0]].map(([dx, dy]) => ({ x: by.x + dx * g, y: by.y + dy * g })).find((p) => !taken.has(`${Math.round(p.x / g)}:${Math.round(p.y / g)}`)) ?? { x: by.x + g, y: by.y } : { x: scene.dimensions.sceneRect.x + g, y: scene.dimensions.sceneRect.y + g };
    const td = await base.getTokenDocument({ x: at.x, y: at.y, actorLink: false, disposition: by?.disposition ?? 1, hidden: false });
    const data = td.toObject();
    data.flags = { ...(data.flags ?? {}), [MODULE_ID]: { ...(data.flags?.[MODULE_ID] ?? {}), summoned: summonedFlag(rule, { by: actor.uuid, byToken: by?.id, from: item.uuid }) } };
    data.delta = { ...(data.delta ?? {}), ownership: { ...actor.ownership } };
    // Board 101: numbers that grow with the summoner, worked out now from the summoner's own numbers.
    const scope = formulaScope(actor);
    const grown = scope ? growNumbers(readSummon(base._source?.flags?.[MODULE_ID]?.summon).grow, (f) => runFormula(f, scope)?.value ?? null, base._source?.flags?.[MODULE_ID]?.npc) : { hp: null, npc: null };
    if (grown.hp !== null) data.delta.system = { ...(data.delta.system ?? {}), attributes: { ...(data.delta.system?.attributes ?? {}), hp: { ...(data.delta.system?.attributes?.hp ?? {}), value: grown.hp, max: grown.hp } } };
    if (grown.npc) data.delta.flags = { ...(data.delta.flags ?? {}), [MODULE_ID]: { ...(data.delta.flags?.[MODULE_ID] ?? {}), npc: grown.npc } };
    await scene.createEmbeddedDocuments("Token", [data]);
    say(F("BUXA.Summon.Chat.called", { who: actor.name, name: base.name }), [rule.lasts === "turns" ? F("BUXA.Summon.Chat.turns", { n: rule.turns }) : "", rule.upkeep ? F("BUXA.Summon.Chat.upkeep", { n: rule.upkeep.amount, res: resourceOf(actor)(rule.upkeep.resource)?.label ?? rule.upkeep.resource }) : ""].filter(Boolean).join(" · "));
    return { ok: true };
  });

  async function dismiss(token, reason) {
    const s = summonedOf(token);
    const scene = token.parent;
    await clearAuras(token);
    await scene.deleteEmbeddedDocuments("Token", [token.id]).catch(() => {});
    const by = s ? await env.foundry.utils.fromUuid(s.by) : null;
    say(F(`BUXA.Summon.Chat.end.${reason}`, { name: token.name, who: by?.name ?? "?" }));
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
    for (const t of mine(env.canvas?.scene, actor.uuid)) if (summonedOf(t).ends.summonerDown) dismiss(t, "down");
  });

  // ── Auras (active GM) ──────────────────────────────────────────────────────────────────────
  const inside = new Map(); // `${summonTokenId}:${auraId}` → [target token ids]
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
    const tokens = sceneTokens(summon.parent).filter((t) => t.actor).map((t) => ({ id: t.id, actorUuid: t.actor?.uuid ?? "", baseUuid: env.game.actors?.get(t.actorId)?.uuid ?? "", ...center(t), disposition: t.disposition, tags: aura.who === "category" ? actorTags(t.actor) : [] }));
    const by = s ? env.foundry.utils.fromUuidSync?.(s.by) : null;
    return auraTargets(aura, { center: center(summon), summon: { id: summon.id, disposition: summon.disposition, by: by?.uuid ?? s?.by }, tokens, gridSize: summon.parent.grid.size });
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
        if (seed) continue;
        for (const id of entered) if (aura.how !== "turn") await give(scene.tokens.get(id), aura, summon);
        if (aura.how !== "inside") continue;
        for (const id of left) {
          const t = scene.tokens.get(id);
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
  async function clearAuras(summon) {
    for (const aura of setupOf(summon.actor).auras.filter((a) => a.how === "inside")) {
      const key = `${summon.id}:${aura.id}`;
      for (const id of inside.get(key) ?? []) await take(summon.parent.tokens.get(id), key);
      inside.delete(key);
    }
  }
  let auraT = null;
  const soon = () => { clearTimeout(auraT); auraT = setTimeout(() => refreshAuras(env.canvas?.scene), 150); };
  env.Hooks.on("moveToken", soon);
  env.Hooks.on("createToken", soon);
  env.Hooks.on("deleteToken", soon);
  env.Hooks.on("canvasReady", () => refreshAuras(env.canvas?.scene, { seed: true }));
  env.Hooks.once("ready", () => { if (env.canvas?.ready) refreshAuras(env.canvas.scene, { seed: true }); });

  // ── Hover label, rings and Dismiss (GM or the summoner) ───────────────────────────────────
  let label = null;
  let hideT = null;
  let hovering = null;
  const hide = () => { label?.remove(); label = null; };
  env.Hooks.on("hoverToken", async (token, hovered) => {
    const s = summonedOf(token.document);
    if (!s) return;
    hovering = hovered ? token : null;
    if (!hovered) { clearTimeout(hideT); hideT = setTimeout(() => { if (!label?.matches(":hover")) hide(); }, 250); return; }
    const by = await env.foundry.utils.fromUuid(s.by);
    // The mouse left while the summoner was loading: no label (bug hunt 2026-12-06).
    if (hovering !== token || !(env.game.user.isGM || by?.isOwner)) return;
    clearTimeout(hideT);
    hide();
    const scale = env.canvas.stage.scale.x;
    const g = token.document.parent.grid.size;
    const c = env.canvas.clientCoordinatesFromCanvas({ x: token.center.x, y: token.center.y });
    const top = env.canvas.clientCoordinatesFromCanvas({ x: token.center.x, y: token.y });
    const res = s.upkeep ? (resourceOf(by)(s.upkeep.resource)?.label ?? s.upkeep.resource) : "";
    const auras = setupOf(token.actor).auras;
    label = doc.createElement("div");
    label.className = "bxf bxf-summonui";
    label.innerHTML = `${auras.map((a, i) => { const r = (a.range * g + g / 2) * scale; return `<span class="bxf-summonui__ring" style="left:${c.x - r}px;top:${c.y - r}px;width:${2 * r}px;height:${2 * r}px;--a: var(--bxf-rarity-${["uncommon", "special", "rare", "epic", "legendary"][i % 5]}-name)"></span>`; }).join("")}
<div class="bxf-summonui__tag" style="left:${top.x}px;top:${top.y}px"><b>${esc(token.document.name)}</b><span>${esc([by?.name, s.left ? F("BUXA.Summon.TurnsLeft", { n: s.left }) : "", s.upkeep ? F("BUXA.Summon.Each", { n: s.upkeep.amount, res }) : ""].filter(Boolean).join(" · "))}</span>
${auras.map((a) => `<span class="bxf-summonui__aura">${esc(a.name || L("BUXA.Summon.Aura"))} · ${esc(L(`BUXA.Summon.Who.${a.who}`))} · ${a.range}</span>`).join("")}
<button type="button" data-summon-dismiss>${esc(L("BUXA.Summon.Dismiss"))}</button></div>`;
    doc.body.append(label);
    label.addEventListener("mouseleave", () => { hideT = setTimeout(hide, 250); });
    label.querySelector("[data-summon-dismiss]").addEventListener("click", async () => {
      hide();
      const r = await authority?.request?.("summon.dismiss", { sceneId: token.document.parent.id, tokenId: token.document.id }).catch(() => null);
      if (!r?.ok) env.ui.notifications?.warn(L("BUXA.Summon.Why.no-gm"));
    });
  });
  env.Hooks.on("canvasPan", hide);

  /** GM drawer → Scene: the summons on this scene (name, summoner, turns left, keep-up), each with Dismiss. */
  function active() {
    return sceneTokens(env.canvas?.scene).map((t) => ({ t, s: summonedOf(t) })).filter((x) => x.s).map(({ t, s }) => {
      const by = env.foundry.utils.fromUuidSync?.(s.by);
      return { id: t.id, name: t.name, img: t.texture?.src ?? "", by: by?.name ?? "?", left: s.left, upkeep: s.upkeep ? F("BUXA.Summon.Each", { n: s.upkeep.amount, res: (by && resourceOf(by)(s.upkeep.resource)?.label) || s.upkeep.resource }) : "" };
    });
  }
  async function dismissById(tokenId) { const t = env.canvas?.scene?.tokens.get(tokenId); if (t) await dismiss(t, "dismissed"); }

  return { dismiss, refreshAuras, active, dismissById };
}
