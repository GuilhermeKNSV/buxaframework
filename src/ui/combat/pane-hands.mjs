import { readAmount } from "../../core/combat/encounter.mjs";
import { shownHp } from "./shown-hp.mjs";
import { npcToRoll } from "./pane-context.mjs";

/**
 * What the GM's hands do in the combat pane (owner 2026-12-24): HP and initiative typed in place, initiative for the
 * mobs, several creatures at once, the dead out of the way.
 * deps: { env, progression, encounter, rolling: { get() → { auto, chat }, set(patch) }, confirm(title, text) → Promise<boolean>, L, F }
 */
export function createPaneHands({ env, progression, encounter, rolling, confirm, marks = () => false, L, F }) {
  const actorsOf = (list) => [...new Map(list.filter((c) => c.actor).map((c) => [c.actor.uuid, c.actor])).values()];

  /** The HP the pane shows is the one it changes: Buxa's own HP resource, else dnd5e's. */
  async function setHp(actor, value) {
    const hp = shownHp(actor, progression);
    if (!hp) return { ok: false, reason: "no-hp" };
    const v = Math.max(0, hp.max > 0 ? Math.min(hp.max, value) : value);
    if (v === hp.value) return { ok: true };
    if (hp.id) return (await progression.editResource(actor, hp.id, "value", v)) ?? { ok: true };
    await actor.update({ "system.attributes.hp.value": v });
    return { ok: true };
  }
  /** "-7", "+5" or "12" typed on a creature's HP. */
  async function typeHp(actor, text) {
    const hp = shownHp(actor, progression);
    const v = hp ? readAmount(text, hp.value) : null;
    return v === null ? { ok: false, reason: "no-number" } : setHp(actor, v);
  }
  /** The same hit or healing on every one of them; a linked actor in the fight twice is hit once. */
  async function hit(list, amount) {
    for (const actor of actorsOf(list)) { const hp = shownHp(actor, progression); if (hp) await setHp(actor, hp.value + amount); }
    return { ok: true };
  }
  /** "14", "+2" typed on an initiative; an empty box clears it. */
  async function typeIni(c, text) {
    if (!String(text ?? "").trim()) { if (c.initiative !== null) await c.update({ initiative: null }); return { ok: true }; }
    const v = readAmount(text, Number(c.initiative) || 0);
    if (v === null) return { ok: false, reason: "no-number" };
    await c.update({ initiative: v });
    return { ok: true };
  }

  /**
   * Owner 2026-12-13: every creature rolls its own initiative (dnd5e's "Roll Once per Creature" gave a pack of wolves
   * one shared roll, which players read as cheating): Foundry's own roll, one per combatant. Not in chat: same dice,
   * nothing posted.
   */
  async function roll(combat, ids) {
    const mine = ids.filter((id) => combat.combatants.has(id));
    if (!mine.length) return { ok: true };
    if (rolling.get().chat !== false) { await env.foundry.documents.Combat.prototype.rollInitiative.call(combat, mine); await recover(combat, mine); return { ok: true }; }
    const updates = [];
    for (const id of mine) { const r = await combat.combatants.get(id).getInitiativeRoll().evaluate(); updates.push({ _id: id, initiative: r.total }); }
    await combat.updateEmbeddedDocuments("Combatant", updates, { turnEvents: false });
    await recover(combat, mine);
    return { ok: true };
  }
  /** Uses that come back on rolling initiative: dnd5e does it in its own roll, which is not the one used here. */
  async function recover(combat, ids) { for (const id of ids) { const c = combat.combatants.get(id); if (c?.actor) await combat._recoverUses?.({ initiative: c }); } }
  const standing = (combat) => combat.turns.filter((c) => !c.isDefeated);
  const isMob = (c) => c.actor?.type !== "character" && !c.actor?.hasPlayerOwner;
  /** The mobs without one; when every mob has one, all of them again. */
  const rollMobs = (combat) => { const left = npcToRoll(combat); return roll(combat, left.length ? left : standing(combat).filter(isMob).map((c) => c.id)); };
  const rollAll = (combat) => { const left = standing(combat).filter((c) => typeof c.initiative !== "number"); return roll(combat, (left.length ? left : standing(combat)).map((c) => c.id)); };
  async function clearIni(combat) { await combat.updateEmbeddedDocuments("Combatant", combat.combatants.map((c) => ({ _id: c.id, initiative: null })), { turnEvents: false }); return { ok: true }; }
  /** Nobody waits on the mobs: the ones without initiative roll as the fight starts. */
  async function start(combat) { const left = npcToRoll(combat); if (left.length) await roll(combat, left); await combat.startCombat(); return { ok: true }; }

  // Mobs that roll as they join: many joining at once roll together.
  const joined = new Map();
  let timer = null;
  function onJoin(c, userId) {
    if (userId !== env.game.user.id || !env.game.user.isGM || rolling.get().auto !== true || !isMob(c) || typeof c.initiative === "number") return;
    joined.set(c.parent, [...(joined.get(c.parent) ?? []), c.id]);
    timer ??= env.setTimeout(async () => {
      timer = null;
      const all = [...joined];
      joined.clear();
      for (const [combat, ids] of all) await roll(combat, ids).catch((e) => console.error("Buxa | a mob could not roll initiative", e));
    }, 120);
  }

  /** Hidden for all of them, or shown when all already are; their tokens follow. */
  async function hide(combat, list) {
    const hidden = list.some((c) => !c.hidden);
    await combat.updateEmbeddedDocuments("Combatant", list.map((c) => ({ _id: c.id, hidden })));
    const byScene = new Map();
    for (const c of list) if (c.token?.parent && c.token.hidden !== hidden) byScene.set(c.token.parent, [...(byScene.get(c.token.parent) ?? []), { _id: c.token.id, hidden }]);
    for (const [scene, updates] of byScene) await scene.updateEmbeddedDocuments("Token", updates);
    return { ok: true };
  }
  async function defeat(list) {
    for (const c of list) {
      if (!c.defeated) await c.update({ defeated: true });
      if (marks()) await c.actor?.toggleStatusEffect?.(env.CONFIG.specialStatusEffects.DEFEATED, { overlay: true, active: true });
    }
    return { ok: true };
  }
  async function remove(combat, list) {
    // Whoever acts is among them: BuxaCombatant passes the turn first.
    await combat.deleteEmbeddedDocuments("Combatant", list.map((c) => c.id));
    return { ok: true };
  }
  const deadOf = (combat) => combat.combatants.filter((c) => c.isDefeated && c.id !== combat.combatant?.id);
  const clearDead = (combat) => { const list = deadOf(combat); return list.length ? remove(combat, list) : { ok: true }; };
  /** Their tokens too, loot and all: asked first. Player characters keep theirs. */
  async function clearDeadTokens(combat) {
    const list = deadOf(combat).filter((c) => c.token && isMob(c));
    if (!list.length) return clearDead(combat);
    if (!(await confirm(L("BUXA.Cp.ClearDeadTokens"), F("BUXA.Cp.ClearDeadAsk", { n: list.length })))) return { ok: true };
    const byScene = new Map();
    for (const c of list) byScene.set(c.token.parent, [...(byScene.get(c.token.parent) ?? []), c.token.id]);
    await clearDead(combat);
    for (const [scene, ids] of byScene) await scene.deleteEmbeddedDocuments("Token", ids);
    return { ok: true };
  }
  /** Back on its feet: with 1 HP when it has none. */
  async function revive(c) {
    const hp = shownHp(c.actor, progression);
    if (hp && hp.max > 0 && hp.value <= 0) await setHp(c.actor, 1);
    return encounter.revive(c);
  }

  /** Tokens of the scene that may fight: "players", or everyone. */
  function onMap(scene, who) {
    return [...(scene?.tokens ?? [])].filter((t) => t.actor && ["character", "npc"].includes(t.actor.type) && !t.actor.statuses?.has?.(env.CONFIG.specialStatusEffects.DEFEATED)
      && (who !== "players" || t.actor.type === "character"));
  }
  /** One actor, as many times as asked; a character joins once. */
  async function join(combat, actor, times) {
    let last = { ok: true };
    for (let i = 0; i < (actor.type === "character" ? 1 : times); i++) { last = await encounter.addActor(combat, actor); if (!last.ok) break; }
    return last;
  }
  return { typeHp, typeIni, hit, roll, rollMobs, rollAll, clearIni, start, onJoin, hide, defeat, remove, clearDead, clearDeadTokens, revive, onMap, join };
}
