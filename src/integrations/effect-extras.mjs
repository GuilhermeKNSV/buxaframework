import {
  endsOf, extraOf, endsOnRest, countDown, endsAt, saveShakes, healingAfter, bestOf, sameGroup, decayed
} from "../core/effects/extras.mjs";
import { isStack } from "../core/effects/stacks.mjs";
import { auraTargets, auraChange } from "../core/summons/summon.mjs";

/**
 * The automation behind the extra effect options (core/effects/extras; owner 2026-12-12 "all directly automated").
 * - Ends: combat over, a rest, 0 HP, N hits taken, N uses, a save on its turn, game minutes outside combat.
 * - While on: conditions (dnd5e's own, with their rules), resistances (ActiveEffect changes), a shield of temporary HP,
 *   healing received ±%, lifesteal and reflect, a token tint.
 * - Stacks: decay each turn, spread to the nearest other creature when the holder drops.
 * - Only-one groups, auras given by an effect's holder.
 * Who writes: the client that made the change (owner) for its own effects; the active GM for turns, combat end, world
 * time and auras (everyone else's actors).
 * deps: { env, moduleId, effects (services/effect-instances runtime), roll(formula) → { total }, logger }
 */
export function setupEffectExtras({ env, moduleId, effects, roll, logger }) {
  const flagOf = (ae) => ae?.flags?.[moduleId]?.effect ?? null;
  const isGM = () => env.game.user?.isActiveGM === true;
  const hpOf = (actor) => actor?.system?.attributes?.hp ?? null;
  const rows = (actor) => (actor ? effects.list(actor) : []);
  const on = (actor) => rows(actor).map((r) => r.instance.effect);
  const end = (actor, id, reason) => effects.remove(actor, id, { force: true, reason }).catch((e) => logger.warn(`effect could not end (${reason})`, e));
  const endWhere = async (actor, test, reason) => { for (const r of rows(actor)) if (test(r.instance)) await end(actor, r.id, reason); };
  const say = (actor, text) => env.ChatMessage?.create?.({ speaker: env.ChatMessage.getSpeaker?.({ actor }), content: `<p class="bxf-fx-chat">${env.foundry.utils.escapeHTML(text)}</p>` }).catch?.(() => null);
  const F = (k, d) => env.game.i18n.format(k, d);
  const tokensOf = (actor) => actor?.getActiveTokens?.(false, true) ?? [];

  // ── When an effect lands / ends (the client that wrote it) ────────────────────────────────────────────────────
  env.Hooks.on("createActiveEffect", async (ae, _o, userId) => {
    const inst = flagOf(ae);
    const actor = ae.parent;
    if (inst?.effect?.aura) auraSoon(); // the active GM runs auras, whoever gave the effect
    if (!inst || userId !== env.game.user.id || actor?.documentName !== "Actor") return;
    const e = inst.effect;
    const x = extraOf(e);
    const patch = {};
    try {
      // Only one of a group: the others end first (a new stance replaces the old one).
      for (const id of sameGroup(rows(actor), e, inst.key)) await end(actor, id, "replaced");
      for (const s of x.statuses) {
        if (actor.statuses?.has?.(s)) continue;
        await actor.toggleStatusEffect?.(s, { active: true });
        (patch.addedStatuses ??= []).push(s);
      }
      if (x.shield) {
        const v = x.shield.mode === "dice" ? (await roll(String(x.shield.value))).total : x.shield.value;
        const hp = hpOf(actor);
        if (hp && v > 0) { await actor.update({ "system.attributes.hp.temp": Math.max(hp.temp ?? 0, v) }); patch.shield = v; }
      }
      const until = endsAt(e, env.game.time?.worldTime);
      if (until !== null) patch.until = until;
      if (Object.keys(patch).length) await effects.patch(actor, ae.id, (cur) => ({ ...cur, ...patch }));
    } catch (error) { logger.warn(`"${inst.name}" could not set up its extras`, error); }
    if (x.tint) for (const t of tokensOf(actor)) t.object?.renderFlags?.set?.({ refreshMesh: true });
  });

  env.Hooks.on("deleteActiveEffect", async (ae, _o, userId) => {
    const inst = flagOf(ae);
    const actor = ae.parent;
    if (inst?.effect?.aura) auraSoon(); // nobody keeps an aura that ended (runAuras drops it)
    if (!inst || userId !== env.game.user.id || actor?.documentName !== "Actor") return;
    try {
      // A condition goes only when no other running effect still brings it.
      const still = new Set(on(actor).flatMap((e) => extraOf(e).statuses));
      for (const s of inst.addedStatuses ?? []) if (!still.has(s) && actor.statuses?.has?.(s)) await actor.toggleStatusEffect?.(s, { active: false });
      const hp = hpOf(actor);
      if (inst.shield > 0 && hp?.temp > 0) await actor.update({ "system.attributes.hp.temp": Math.max(0, hp.temp - inst.shield) });
    } catch (error) { logger.warn(`"${inst.name}" could not clear its extras`, error); }
    if (extraOf(inst.effect).tint) for (const t of tokensOf(actor)) t.object?.renderFlags?.set?.({ refreshMesh: true });
  });

  // ── Ends: rests, combat over, 0 HP, hits, uses ──────────────────────────────────────────────────────────────
  env.Hooks.on("dnd5e.restCompleted", (actor, result) => {
    if (!actor?.isOwner) return;
    endWhere(actor, (i) => endsOnRest(i.effect, result?.type === "long" || result?.longRest ? "long" : "short"), "rest");
  });
  env.Hooks.on("deleteCombat", async (combat) => {
    if (!isGM()) return;
    for (const c of combat.combatants ?? []) if (c.actor) await endWhere(c.actor, (i) => endsOf(i.effect).combat, "combat");
  });
  env.Hooks.on("updateActor", async (actor, changes, _o, userId) => {
    if (userId !== env.game.user.id) return;
    const v = changes?.system?.attributes?.hp?.value;
    if (v === undefined || v > 0) return;
    for (const r of rows(actor)) {
      const e = r.instance.effect;
      if (isStack(e) && e.counter?.spread?.down > 0) await spread(actor, r.instance, e.counter.spread);
      if (endsOf(e).down) await end(actor, r.id, "down");
    }
  });
  /** One more hit taken / use made: effects that end after N of them count it. kind: "hits" | "uses" */
  async function count(actor, kind) {
    if (!actor?.isOwner) return;
    for (const r of rows(actor)) {
      const limit = endsOf(r.instance.effect)[kind];
      if (!(limit > 0)) continue;
      const done = countDown(limit, r.instance[`${kind}Done`]);
      if (done.ends) await end(actor, r.id, kind);
      else await effects.patch(actor, r.id, (cur) => ({ ...cur, [`${kind}Done`]: done.done }));
    }
  }

  // ── Damage and healing (the client that applies it) ─────────────────────────────────────────────────────────
  env.Hooks.on("dnd5e.preApplyDamage", (actor, amount, updates) => {
    try {
      if (!(amount < 0)) return true;
      const list = on(actor);
      if (!list.some((e) => extraOf(e).healTaken)) return true;
      const hp = hpOf(actor);
      const key = "system.attributes.hp.value";
      if (!hp || !(key in updates)) return true;
      const max = hp.effectiveMax ?? hp.max ?? Infinity;
      updates[key] = Math.min(Math.max(hp.value, max), hp.value + healingAfter(-amount, list));
    } catch (error) { logger.warn("healing received could not change", error); }
    return true;
  });
  env.Hooks.on("dnd5e.applyDamage", async (actor, amount, options) => {
    if (!Number.isFinite(amount) || amount === 0) return;
    if (amount > 0) await count(actor, "hits");
    const by = options?.originatingMessage?.speakerActor ?? null;
    if (!(amount > 0) || !by || by === actor || options?.bxfBounce) return;
    try {
      const steal = Math.floor((amount * bestOf(on(by), "lifesteal")) / 100);
      if (steal > 0 && by.isOwner) await by.applyDamage(-steal, { bxfBounce: true });
      const back = Math.floor((amount * bestOf(on(actor), "reflect")) / 100);
      if (back > 0 && by.isOwner) await by.applyDamage(back, { bxfBounce: true });
    } catch (error) { logger.warn("lifesteal or reflect failed", error); }
  });

  // ── Turns (active GM): saves to end, stack decay ───────────────────────────────────────────────────────────
  env.Hooks.on(`${moduleId}.combatTurn`, async ({ combat, start, end: ended }) => {
    if (!isGM()) return;
    const actorOf = (id) => (id ? combat.combatants.get(id)?.actor : null);
    for (const [id, at] of [[ended, "end"], [start, "start"]]) {
      const actor = actorOf(id);
      if (!actor) continue;
      for (const r of rows(actor)) {
        const e = r.instance.effect;
        const save = endsOf(e).save;
        if (save && (save.at ?? "end") === at) {
          const mod = actor.system?.abilities?.[save.ability]?.save?.value ?? actor.system?.abilities?.[save.ability]?.save ?? actor.system?.abilities?.[save.ability]?.mod ?? 0;
          const res = await roll(`1d20 + ${Number(mod) || 0}`).catch(() => null);
          if (res && saveShakes(save, res.total)) { await end(actor, r.id, "save"); say(actor, F("BUXA.Fx.X.Chat.saved", { name: actor.name, effect: r.instance.name, total: res.total, dc: save.dc })); continue; }
          if (res) say(actor, F("BUXA.Fx.X.Chat.failed", { name: actor.name, effect: r.instance.name, total: res.total, dc: save.dc }));
        }
        if (at === (e.countAt ?? "end") && isStack(e) && e.counter?.decay > 0) {
          const left = decayed(r.instance.stacks, e.counter.decay);
          await effects.takeStacks(actor, r.id, r.instance.stacks - left, { force: true, reason: "decay" });
        }
      }
    }
    auraSoon();
  });

  // ── Time outside combat (active GM) ─────────────────────────────────────────────────────────────────────────
  env.Hooks.on("updateWorldTime", async (worldTime) => {
    if (!isGM()) return;
    const actors = new Set([...(env.game.actors ?? [])]);
    for (const t of env.canvas?.scene?.tokens ?? []) if (t.actor && !t.actorLink) actors.add(t.actor);
    for (const actor of actors) await endWhere(actor, (i) => Number.isFinite(i.until) && worldTime >= i.until, "expired");
  });

  // ── Spread: stacks jump to the nearest other creature when the holder drops ─────────────────────────────────
  async function spread(actor, instance, sp) {
    const from = tokensOf(actor)[0];
    const scene = from?.parent;
    if (!from || !scene || !instance.template) return;
    const c = (t) => ({ x: t.x + (t.width * scene.grid.size) / 2, y: t.y + (t.height * scene.grid.size) / 2 });
    const o = c(from);
    const reach = sp.range * scene.grid.size + scene.grid.size / 2;
    const near = [...scene.tokens].filter((t) => t.id !== from.id && t.actor && (hpOf(t.actor)?.value ?? 1) > 0)
      .map((t) => ({ t, d: Math.hypot(c(t).x - o.x, c(t).y - o.y) })).filter((x) => x.d <= reach).sort((a, b) => a.d - b.d)[0];
    if (!near) return;
    await effects.apply(near.t.actor, instance.template, { via: "api", count: Math.min(sp.down, instance.stacks) }).catch((e) => logger.warn("spread failed", e));
  }

  // ── Auras of effects (active GM) ─────────────────────────────────────────────────────────────────────────────
  const inside = new Map(); // `${actorUuid}:${aeId}` → { sceneId, ids: [token ids], actors: Map(token id → actor uuid) }
  const keyOf = (actor, aeId) => `fx:${actor.uuid}:${aeId}`;
  async function takeAura(actor, key) { for (const r of rows(actor)) if (r.instance.source?.aura === key) await end(actor, r.id, "aura"); }
  /** Who a token inside an aura was, also after it left the map (a teleported token keeps its id; else the character). */
  function whoWas(was, id) {
    for (const s of [env.game.scenes?.get(was.sceneId), ...(env.game.scenes ?? [])]) { const a = s?.tokens?.get(id)?.actor; if (a) return a; }
    return env.foundry.utils.fromUuidSync(was.actors.get(id) ?? "") ?? null;
  }
  async function dropAura(key) {
    const was = inside.get(key);
    inside.delete(key);
    for (const id of was?.ids ?? []) { const a = whoWas(was, id); if (a) await takeAura(a, key); }
  }
  async function runAuras() {
    const scene = env.canvas?.scene;
    if (!isGM() || !scene) return;
    const size = scene.grid.size;
    const centre = (t) => ({ x: t.x + (t.width * size) / 2, y: t.y + (t.height * size) / 2 });
    const all = [...scene.tokens].filter((t) => t.actor);
    const live = new Set();
    for (const holderTok of all) {
      for (const r of rows(holderTok.actor).filter((x) => x.instance.effect?.aura?.give)) {
        const a = r.instance.effect.aura;
        const key = keyOf(holderTok.actor, r.id);
        const tokens = all.map((t) => ({ id: t.id, actorUuid: t.actor.uuid, ...centre(t), disposition: t.disposition }));
        const now = auraTargets({ range: a.radius, who: a.who }, { center: centre(holderTok), summon: { id: holderTok.id, disposition: holderTok.disposition, by: holderTok.actor.uuid }, tokens, gridSize: size });
        if (a.self) now.push(holderTok.id);
        live.add(key);
        const was = inside.get(key)?.sceneId === scene.id ? inside.get(key) : { sceneId: scene.id, ids: [], actors: new Map() };
        const { entered, left } = auraChange(was.ids, now);
        inside.set(key, { sceneId: scene.id, ids: now, actors: new Map(now.map((id) => [id, scene.tokens.get(id)?.actor?.uuid])) });
        for (const id of entered) {
          const who = scene.tokens.get(id)?.actor;
          // Already has it (the GM reloaded, or came back to this map): giving it again would stack it.
          if (!who || rows(who).some((x) => x.instance.source?.aura === key)) continue;
          await effects.apply(who, a.give, { via: "aura", source: { aura: key, name: r.instance.name } }).catch(() => null);
        }
        for (const id of left) { const who = whoWas(was, id); if (who) await takeAura(who, key); }
      }
    }
    // The aura ended or its holder left this map: nobody keeps what it gave.
    for (const [key, was] of [...inside]) if (was.sceneId === scene.id && !live.has(key)) await dropAura(key);
  }
  let auraRun = null;
  let auraT = null;
  function auraSoon() {
    clearTimeout(auraT);
    auraT = setTimeout(() => { auraRun = (auraRun ?? Promise.resolve()).then(runAuras).catch((e) => logger.warn("effect auras failed", e)); }, 200);
  }
  for (const h of ["moveToken", "createToken", "deleteToken", "canvasReady"]) env.Hooks.on(h, auraSoon);

  // ── Token tint (every client draws it; nothing is written) ──────────────────────────────────────────────────
  // Read straight from the flags: this runs on every token redraw.
  env.Hooks.on("refreshToken", (token) => {
    let tint = null;
    for (const ae of token.actor?.effects ?? []) { const t = flagOf(ae)?.effect?.extra?.tint; if (typeof t === "string" && /^#[0-9a-f]{6}$/i.test(t)) { tint = t; break; } }
    if (tint && token.mesh) token.mesh.tint = Number.parseInt(tint.slice(1), 16);
  });

  return { count, runAuras };
}
