import { MODULE_ID } from "../../data/module.mjs";
import { readShowcase, withShowcase, shouldPlay, shouldPlayAgain } from "../../core/combat/showcase.mjs";
import { showcaseOf, readLooks } from "../../core/looks/looks.mjs";
import { readNpc } from "../../core/npc/npc.mjs";
import { playShowcase } from "./boss-showcase.mjs";

/**
 * Boss showcase in combat (owner 2026-11-14). The GM turns it on per boss (combat pane right-click); on that boss's
 * first turn every client plays it (Foundry's `combatTurnChange` runs on all clients, foundry-api-notes), then the
 * active GM marks it shown so it never plays again, not even for someone who joins later. With "show again on a new
 * look", it plays again (at once, for everyone) whenever the boss changes to another look during the combat: actor and
 * token updates reach every client, and the look is marked worn after its pictures change (services/looks).
 * Board 58 A: the boss's showcase music starts with the entrance and ends with its first turn (or the combat).
 * deps: { env, gateway, enabled() (world setting bossShowcase), music (ui/sound/showcase-music) }
 * → { start(), isBoss, state, looksOf, toggle, toggleAgain, setOnly(combatant, lookId | null), preview } (all take the combatant)
 */
export function createShowcaseRun({ env, gateway, enabled = () => true, music = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const played = new Set();
  let musicFor = null;
  const flagOf = (c) => c?._source?.flags?.[MODULE_ID]?.showcase;
  const isBoss = (c) => c?.actor?.type === "npc" && readNpc(c.actor._source?.flags?.[MODULE_ID]?.npc).kind === "boss";
  const reduced = () => env.document.documentElement.classList.contains("bxf-reduced-motion") || env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;

  function show(c, preview = false) {
    const actor = c.actor;
    const s = showcaseOf(actor?._source?.flags?.[MODULE_ID]?.showcase, actor?.img ?? c.img ?? "");
    if (s.music && music) {
      if (!preview) musicFor = c.id;
      music.start(s.music, { duck: s.duck, after: preview ? "back" : s.after });
    }
    if (preview && s.music && music) return Promise.resolve(playShowcase({ env }, { name: c.name, subtitle: s.subtitle || L("BUXA.Sc.SubtitleDefault"), img: s.img, fit: s.fit, reduced: reduced() })).finally(() => music.stop(true));
    return playShowcase({ env }, { name: c.name, subtitle: s.subtitle || L("BUXA.Sc.SubtitleDefault"), img: s.img, fit: s.fit, reduced: reduced() });
  }

  const wornOf = (c) => readLooks(c?.actor?._source?.flags?.[MODULE_ID]?.looks).worn;

  /**
   * Owner 2026-12-14 ("sometimes it won't show for some players"): a browser tab in the background throttles timers,
   * so the splash ran out unseen. It waits until the tab is shown again (at most a minute).
   */
  function whenSeen() {
    const doc = env.document;
    if (!doc.hidden) return Promise.resolve(true);
    return new Promise((resolve) => {
      const done = (ok) => { doc.removeEventListener("visibilitychange", on); env.clearTimeout(t); resolve(ok); };
      const on = () => { if (!doc.hidden) done(true); };
      const t = env.setTimeout(() => done(false), 60000);
      doc.addEventListener("visibilitychange", on);
    });
  }

  async function play(c, key = c.id) {
    played.add(key);
    if (env.game.user.isActiveGM) await gateway.updateFlag(c, "showcase", (cur) => withShowcase(cur, { shown: true, look: wornOf(c) }), { context: { action: "showcase-shown" } });
    if (!(await whenSeen())) return;
    try { await show(c); } catch (error) { console.error("Buxa | boss showcase failed", error); }
  }

  /** After an actor or token change: a boss in the running combat that now wears another look plays again. */
  function recheck() {
    const combat = env.game.combat;
    if (!enabled() || !combat?.started) return;
    for (const c of combat.combatants) {
      const worn = wornOf(c);
      if (shouldPlayAgain(flagOf(c), worn, played.has(`${c.id}:${worn}`))) play(c, `${c.id}:${worn}`);
    }
  }

  function check(combat) {
    if (!enabled() || !combat?.started) return;
    const c = combat.combatant;
    // The boss's first turn is over: its music ends (or goes on, as set).
    if (musicFor && c?.id !== musicFor) { music?.release(); if (!music?.active()) musicFor = null; }
    if (c && shouldPlay(flagOf(c), played.has(c.id))) play(c);
  }

  return {
    start() {
      env.Hooks.on("combatTurnChange", (combat) => check(combat));
      // Foundry moves the turn without combatTurnChange when initiative is rolled or reset after the start (turnEvents: false):
      // a boss put first that way still plays. check() is safe to repeat (played here / shown).
      env.Hooks.on("updateCombat", (combat) => check(combat));
      // Combatant hooks run before the combat sorts its turns again: look one tick later.
      const later = (combat) => env.setTimeout(() => check(combat), 0);
      for (const h of ["createCombatant", "deleteCombatant"]) env.Hooks.on(h, (c) => later(c?.parent));
      // The GM turned it on again (or tied it to a look): every client may play it again, not only the GM's.
      env.Hooks.on("updateCombatant", (c, changed) => {
        if (changed?.flags?.[MODULE_ID]?.showcase === undefined) return later(c?.parent);
        if (!readShowcase(flagOf(c)).shown) for (const k of [...played]) if (k === c.id || k.startsWith(`${c.id}:`)) played.delete(k);
        return later(c?.parent);
      });
      env.Hooks.on("combatStart", (combat) => env.setTimeout(() => check(env.game.combats.get(combat.id)), 50));
      for (const h of ["updateActor", "updateToken"]) env.Hooks.on(h, recheck);
      // Only the combat whose boss music plays (deleting an unrelated prepared encounter keeps it going).
      env.Hooks.on("deleteCombat", (combat) => { if (!musicFor || !combat?.combatants?.has?.(musicFor)) return; music?.stop(true); musicFor = null; });
    },
    isBoss,
    state: (c) => readShowcase(flagOf(c)),
    /** GM: turn the showcase on or off for this combatant (on again also lets it play again). */
    toggle(c) {
      if (!env.game.user.isGM) return Promise.resolve({ ok: false, reason: "not-allowed" });
      const on = !readShowcase(flagOf(c)).on;
      played.delete(c.id);
      return gateway.updateFlag(c, "showcase", (cur) => withShowcase(cur, { on, shown: false }), { context: { action: "showcase-toggle" } });
    },
    /** GM: play it again whenever the boss changes to another look during the combat (on / off). */
    toggleAgain(c) {
      if (!env.game.user.isGM) return Promise.resolve({ ok: false, reason: "not-allowed" });
      const again = !readShowcase(flagOf(c)).again;
      return gateway.updateFlag(c, "showcase", (cur) => withShowcase(cur, { again, look: readShowcase(cur).look ?? wornOf(c) }), { context: { action: "showcase-again" } });
    },
    /** The boss's looks, for choosing the one that triggers it. → [{ id, name }] */
    looksOf: (c) => readLooks(c?.actor?._source?.flags?.[MODULE_ID]?.looks).cards.map((x) => ({ id: x.id, name: x.name })),
    /** GM: play only when the boss changes to this look (null: on its first turn, as usual). */
    setOnly(c, only) {
      if (!env.game.user.isGM) return Promise.resolve({ ok: false, reason: "not-allowed" });
      for (const k of [...played]) if (k.startsWith(`${c.id}:`)) played.delete(k);
      return gateway.updateFlag(c, "showcase", (cur) => withShowcase(cur, { only, look: wornOf(c), shown: false }), { context: { action: "showcase-only" } });
    },
    /** GM: play it now on this client only (to check how it looks). */
    preview: (c) => show(c, true)
  };
}
