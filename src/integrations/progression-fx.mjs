import { MODULE_ID } from "../data/module.mjs";
import { fxEventFrom, validFxEvent, createSeen } from "../core/progression/fx-event.mjs";

/**
 * Level-up and rebirth effects over tokens (spec progression R38-R43, R69, R71; design m3/Fx.dc.html).
 * A DOM overlay pinned to each token of the actor on the viewer's scene, following pan and zoom.
 * Plays on every client once per event id; hidden tokens show nothing; reduced motion gets a short fade;
 * if the overlay cannot draw, Foundry's floating canvas text is used instead.
 *
 * deps: { env, events, lifecycle, getConfig, logger }
 */
export function createProgressionFx({ env, events, lifecycle, getConfig, logger }) {
  const channel = `module.${MODULE_ID}`;
  const firstTime = createSeen();
  const live = new Map(); // `${tokenId}:${type}` → { el, update, stop }
  let scope = null;

  const L = (k) => env.game.i18n.localize(k);
  const reduced = () => env.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

  function tokensFor(actorUuid) {
    const tokens = env.canvas?.tokens?.placeables ?? [];
    return tokens.filter((t) => t.actor?.uuid === actorUuid && !t.document.hidden && t.visible !== false);
  }

  function place(el, token) {
    const c = env.canvas.clientCoordinatesFromCanvas(token.center);
    const size = Math.max(token.w, token.h) * env.canvas.stage.scale.x;
    el.style.left = `${c.x}px`;
    el.style.top = `${c.y}px`;
    el.style.setProperty("--size", `${size}px`);
  }

  function overlay(token, ev) {
    const key = `${token.id}:${ev.type}`;
    const existing = live.get(key);
    if (existing && ev.type === "level") {
      existing.el.querySelector(".bxf-scenefx__num").textContent = String(ev.value);
      existing.extend();
      return;
    }
    existing?.stop();
    const el = env.document.createElement("div");
    el.className = `bxf bxf-scenefx bxf-scenefx--${ev.type}${reduced() ? " is-reduced" : ""}`;
    el.style.setProperty("--c", `var(--bxf-rarity-${ev.rarity})`);
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = ev.type === "level"
      ? `<div class="bxf-scenefx__ring"></div><div class="bxf-scenefx__ring is-late"></div><div class="bxf-scenefx__text"><span class="bxf-scenefx__cap">${L("BUXA.Fx.Level")}</span><b class="bxf-scenefx__num">${ev.value}</b></div>`
      : `<svg class="bxf-scenefx__sigil" viewBox="0 0 280 280"><circle cx="140" cy="140" r="128"></circle><circle class="is-dash" cx="140" cy="140" r="112"></circle><polygon points="140,24 240,198 40,198"></polygon><polygon points="140,256 40,82 240,82"></polygon></svg><div class="bxf-scenefx__text is-top"><b class="bxf-scenefx__title">${L("BUXA.Fx.Rebirth")}</b><span class="bxf-scenefx__name"></span></div>`;
    if (ev.type === "rebirth") el.querySelector(".bxf-scenefx__name").textContent = ev.name;
    env.document.body.append(el);
    place(el, token);

    const duration = reduced() ? 1200 : ev.type === "level" ? 2500 : 3000;
    let until = env.performance.now() + duration;
    let stopped = false;
    const follow = () => {
      if (stopped) return;
      if (!token.scene || token.destroyed) return stop();
      place(el, token);
      if (env.performance.now() >= until) return stop();
      scope.frame(follow);
    };
    const stop = () => {
      if (stopped) return;
      stopped = true;
      el.remove();
      live.delete(key);
    };
    live.set(key, { el, stop, extend: () => { until = env.performance.now() + duration; } });
    scope.add(stop);
    scope.frame(follow);
  }

  function play(ev) {
    if (!validFxEvent(ev) || !firstTime(ev.id)) return;
    for (const token of tokensFor(ev.actorUuid)) {
      try {
        overlay(token, ev);
      } catch (err) {
        logger.debug("scene FX overlay failed; using canvas text", err);
        const text = ev.type === "level" ? `${L("BUXA.Fx.Level")} ${ev.value}` : `${L("BUXA.Fx.Rebirth")} ${ev.name}`;
        env.canvas.interface?.createScrollingText(token.center, text, { duration: 2000 });
      }
    }
  }

  function onChanged({ actor, action, result }) {
    const cfg = getConfig();
    const attrLabel = action === "progression-rebirth" ? cfg.attributes.find((a) => a.id === result.attribute)?.label : "";
    const ev = fxEventFrom({
      action, result, cfg, attrLabel,
      actorUuid: actor.uuid,
      sceneId: env.canvas?.scene?.id ?? null,
      rev: actor._source?.flags?.[MODULE_ID]?.progression?.rev ?? 0
    });
    if (!ev) return;
    play(ev);
    env.game.socket.emit(channel, { kind: "fx", event: ev });
  }

  function start() {
    scope = lifecycle.scope("progression-fx");
    scope.add(events.on("progression:changed", onChanged));
    const onSocket = (msg) => { if (msg?.kind === "fx") play(msg.event); };
    env.game.socket.on(channel, onSocket);
    scope.add(() => env.game.socket.off?.(channel, onSocket));
    // Scene change tears every overlay down (no leaks, R42).
    const hookId = env.Hooks.on("canvasTearDown", () => { for (const v of [...live.values()]) v.stop(); });
    scope.add(() => env.Hooks.off("canvasTearDown", hookId));
  }

  /** GM preview: plays locally only, nothing spent, nothing broadcast (R69). */
  function preview(actor, type = "level") {
    const cfg = getConfig();
    play({ id: `preview:${Math.random()}`, type, actorUuid: actor.uuid, sceneId: null, value: type === "level" ? 12 : 2, name: cfg.attributes[0]?.label ?? "", rarity: type === "level" ? "legendary" : cfg.rebirthTiers[1]?.rarity ?? "rare" });
  }

  return { start, play, preview };
}
