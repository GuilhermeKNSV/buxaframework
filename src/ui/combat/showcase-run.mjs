import { MODULE_ID } from "../../data/module.mjs";
import { readShowcase, withShowcase, shouldPlay } from "../../core/combat/showcase.mjs";
import { showcaseOf } from "../../core/looks/looks.mjs";
import { readNpc } from "../../core/npc/npc.mjs";
import { playShowcase } from "./boss-showcase.mjs";

/**
 * Boss showcase in combat (owner 2026-11-14). The GM turns it on per boss (combat pane right-click); on that boss's
 * first turn every client plays it (Foundry's `combatTurnChange` runs on all clients, foundry-api-notes), then the
 * active GM marks it shown so it never plays again, not even for someone who joins later.
 * deps: { env, gateway, enabled() (world setting bossShowcase) } → { start(), isBoss(combatant), state(combatant), toggle(combatant) }
 */
export function createShowcaseRun({ env, gateway, enabled = () => true }) {
  const L = (k) => env.game.i18n.localize(k);
  const played = new Set();
  const flagOf = (c) => c?._source?.flags?.[MODULE_ID]?.showcase;
  const isBoss = (c) => c?.actor?.type === "npc" && readNpc(c.actor._source?.flags?.[MODULE_ID]?.npc).kind === "boss";
  const reduced = () => env.document.documentElement.classList.contains("bxf-reduced-motion") || env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;

  function show(c) {
    const actor = c.actor;
    const s = showcaseOf(actor?._source?.flags?.[MODULE_ID]?.showcase, actor?.img ?? c.img ?? "");
    return playShowcase({ env }, { name: c.name, subtitle: s.subtitle || L("BUXA.Sc.SubtitleDefault"), img: s.img, fit: s.fit, reduced: reduced() });
  }

  async function play(c) {
    played.add(c.id);
    if (env.game.user.isActiveGM) await gateway.updateFlag(c, "showcase", (cur) => withShowcase(cur, { shown: true }), { context: { action: "showcase-shown" } });
    await show(c);
  }

  function check(combat) {
    if (!enabled() || !combat?.started) return;
    const c = combat.combatant;
    if (c && shouldPlay(flagOf(c), played.has(c.id))) play(c);
  }

  return {
    start() {
      env.Hooks.on("combatTurnChange", (combat) => check(combat));
      env.Hooks.on("combatStart", (combat) => env.setTimeout(() => check(env.game.combats.get(combat.id)), 50));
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
    /** GM: play it now on this client only (to check how it looks). */
    preview: (c) => show(c)
  };
}
