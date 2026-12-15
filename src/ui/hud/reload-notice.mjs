/**
 * Reload notice (owner 2026-12-13): "when the gm does a f5 reload it gives a big warn on the screen for the player to
 * also f5 reload". The GM's client says so to everyone once it has loaded; each player sees a large banner at the top
 * of the screen with Reload now and Later. The GM never sees it.
 * deps: { env, channel }
 */
export const RELOAD_KIND = "gm-reloaded";

/** The banner's markup. Pure. L(key) → text. */
export function reloadNoticeHtml(L) {
  return `<div class="bxf-reload__box" role="alertdialog" aria-labelledby="bxf-reload-t">
    <b id="bxf-reload-t" class="bxf-reload__title">${L("BUXA.Reload.Title")}</b>
    <span class="bxf-reload__text">${L("BUXA.Reload.Text")}</span>
    <span class="bxf-reload__acts"><button type="button" class="bxf-reload__go" data-reload="go">${L("BUXA.Reload.Go")}</button><button type="button" data-reload="later">${L("BUXA.Reload.Later")}</button></span>
  </div>`;
}

export function installReloadNotice({ env, channel = "module.buxaframework" }) {
  const { game } = env;
  const L = (k) => game.i18n.localize(k);
  let el = null;

  function show() {
    if (el) return;
    el = env.document.createElement("div");
    el.className = "bxf bxf-reload";
    el.innerHTML = reloadNoticeHtml(L);
    el.addEventListener("click", (e) => {
      const b = e.target.closest?.("[data-reload]");
      if (!b) return;
      if (b.dataset.reload === "go") env.location.reload();
      else { el.remove(); el = null; }
    });
    env.document.body.append(el);
    el.querySelector(".bxf-reload__go")?.focus();
  }

  game.socket.on(channel, (msg) => { if (msg?.kind === RELOAD_KIND && !game.user?.isGM) show(); });
  if (game.user?.isGM) game.socket.emit(channel, { kind: RELOAD_KIND });
  return { show };
}
