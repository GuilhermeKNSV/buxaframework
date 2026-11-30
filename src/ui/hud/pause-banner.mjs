/**
 * Pause banner (board 102 A, owner 2026-11-30): "Game paused" as a small tag at the top centre instead of the big
 * banner across the middle of the map. World setting `pauseBanner`: "buxa" (default) or "foundry" (the system's own).
 * Verified: client/applications/ui/game-pause.mjs — GamePause (id "pause", tag figure) rebuilds its children on every
 * render (_replaceHTML), so the hook re-applies each time. dnd5e adds the class "dnd5e2" and its own unlayered CSS,
 * which would beat layered CSS; dropping that class here hands the element to Buxa's styles.
 * deps: { env, registry }
 */
export function installPauseBanner({ env, registry }) {
  const L = (k) => env.game.i18n.localize(k);
  const on = () => registry.get("pauseBanner") !== "foundry";

  function apply(el) {
    if (!el) return;
    el.classList.toggle("bxf", on());
    el.classList.toggle("bxf-pause", on());
    if (!on()) return;
    el.classList.remove("dnd5e2");
    const tag = env.document.createElement("span");
    tag.className = "bxf-pause__tag";
    tag.innerHTML = `<i aria-hidden="true">❚❚</i><span></span>`;
    tag.lastElementChild.textContent = L("GAME.Paused");
    el.replaceChildren(tag);
  }

  env.Hooks.on("renderGamePause", (_app, el) => apply(el instanceof HTMLElement ? el : el?.[0]));
  // The banner may have rendered before Buxa was ready: draw it again once.
  if (env.ui?.pause?.rendered) env.ui.pause.render();
}
