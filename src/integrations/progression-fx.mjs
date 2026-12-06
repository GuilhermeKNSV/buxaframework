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
      countUp(existing.el.querySelector(".bxf-scenefx__num"), Number(existing.el.querySelector(".bxf-scenefx__num").textContent) || ev.value - 1, ev.value);
      existing.el.classList.remove("is-bump");
      void existing.el.offsetWidth;
      existing.el.classList.add("is-bump");
      existing.extend();
      return;
    }
    existing?.stop();
    const el = env.document.createElement("div");
    el.className = `bxf bxf-scenefx bxf-scenefx--${ev.type}${reduced() ? " is-reduced" : ""}`;
    el.style.setProperty("--c", `var(--bxf-rarity-${ev.rarity})`);
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = fxMarkup(ev, L);
    if (ev.type === "rebirth") el.querySelector(".bxf-scenefx__name").textContent = ev.name;
    env.document.body.append(el);
    place(el, token);
    if (ev.type === "level") countUp(el.querySelector(".bxf-scenefx__num"), Number.isInteger(ev.from) ? ev.from : ev.value - 1, ev.value);

    const duration = reduced() ? 1200 : ev.type === "level" ? 2500 : 3000;
    let until = env.performance.now() + duration;
    let stopped = false;
    let release = null;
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
      release?.(); // An ended effect leaves nothing in the scope.
    };
    live.set(key, { el, stop, extend: () => { until = env.performance.now() + duration; } });
    release = scope.add(stop);
    scope.frame(follow);
  }

  /** The level number counts up in place (R40). */
  function countUp(node, from, to) {
    if (!node) return;
    if (reduced() || to - from > 20 || to <= from) { node.textContent = String(to); return; }
    const start = env.performance.now();
    const span = 500;
    const tick = () => {
      const t = Math.min(1, (env.performance.now() - start) / span);
      node.textContent = String(Math.round(from + (to - from) * t));
      if (t < 1) scope.frame(tick);
    };
    node.textContent = String(from);
    scope.frame(tick);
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

const SPARKS = Array.from({ length: 12 }, (_, i) => `<i class="bxf-scenefx__spark" style="--i:${i}"></i>`).join("");
const CROWN = '<svg class="bxf-scenefx__crown" viewBox="0 0 24 16" aria-hidden="true"><path d="M2 14 L4 4 L9 9 L12 2 L15 9 L20 4 L22 14 Z"></path></svg>';

/** Overlay markup (exported for the preview tool). Text comes from localize; the attribute name is set as text by the caller. */
export function fxMarkup(ev, L) {
  const field = `<div class="bxf-scenefx__field"><span class="bxf-scenefx__glow"></span><span class="bxf-scenefx__seal"></span><span class="bxf-scenefx__ring"></span><span class="bxf-scenefx__ring is-late"></span>${SPARKS}</div>`;
  if (ev.type === "level") {
    return `${field}<div class="bxf-scenefx__badge"><span class="bxf-scenefx__corner is-tl"></span><span class="bxf-scenefx__corner is-tr"></span><span class="bxf-scenefx__corner is-bl"></span><span class="bxf-scenefx__corner is-br"></span>`
      + `<div class="bxf-scenefx__badge-top">${CROWN}<span class="bxf-scenefx__cap">${L("BUXA.Fx.Level")}</span></div><b class="bxf-scenefx__num">${ev.value}</b></div>`;
  }
  return `${field}<svg class="bxf-scenefx__sigil" viewBox="0 0 280 280"><circle cx="140" cy="140" r="128"></circle><circle class="is-dash" cx="140" cy="140" r="112"></circle><polygon points="140,24 240,198 40,198"></polygon><polygon points="140,256 40,82 240,82"></polygon></svg>`
    + `<div class="bxf-scenefx__text is-top"><b class="bxf-scenefx__title">${L("BUXA.Fx.Rebirth")}</b><span class="bxf-scenefx__name"></span></div>`;
}
