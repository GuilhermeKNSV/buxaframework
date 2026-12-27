import { stillOf } from "../../core/media/still.mjs";
import { buildCarouselView, carouselEffects } from "./carousel-context.mjs";
import { shownHp } from "./shown-hp.mjs";
import { trackerOf } from "../../core/looks/looks.mjs";
import { thumbStyle } from "../../core/items/thumb.mjs";

/** Board 92: the worn look's banner framing for the full body (none: top centre as before). */
// Owner 2026-12-14: a custom tracker picture (Character images or the worn look) and how it sits in the card.
const trackerView = (actor, fallback) => { const t = trackerOf(actor?._source?.flags?.buxaframework, actor?.img || fallback); return { img: stillOf(t.img, fallback), fit: t.banner ? thumbStyle({ thumb: t.banner }) : "" }; };
import { isPlayerActor } from "../../services/encounter.mjs";
import { readNpc } from "../../core/npc/npc.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { esc } from "../../core/html.mjs";

/**
 * The carousel's markup for a view (also used by tools/preview-carousel.mjs). Board 45 A: a gold round tab over the
 * big centre card; bars and effects only on the centre card; side cards are pictures and names.
 */
export function carouselHtml(v, { localize: L, format: F }) {
  const card = (c, big) => `<button type="button" class="bxf-cr__card${big ? " is-centre" : ""}${c.on ? " is-on" : ""}${c.past ? " is-done" : ""}${c.dead ? " is-dead" : ""}${c.faded ? " is-faded" : ""}${c.boss ? " is-boss" : ""}" data-cid="${c.id}" aria-label="${esc(c.name)}">
    <span class="bxf-cr__art${c.fit ? " is-framed" : ""}"${c.fit ? ` style="${esc(c.fit)}"` : ""}><img src="${esc(c.img)}" alt="" draggable="false">${c.ini !== null ? `<em>${c.ini}</em>` : ""}<b>${esc(c.name)}</b></span>
    ${big ? c.bars.map((b) => `<span class="bxf-cr__bar" style="--b: ${b.color}">${b.pct ? `<u style="width: ${b.pct}%"></u>` : ""}${b.text ? `<i>${b.text}</i>` : ""}</span>`).join("") : ""}
    ${big && c.effects.length ? `<span class="bxf-cr__fx">${c.effects.map((e) => `<span style="--f: ${e.color}" data-tooltip="${esc(e.name)} · ${esc(e.left === "∞" ? L("BUXA.Carousel.Lasting") : F("BUXA.Carousel.TurnsLeft", { n: e.left }))}"><img src="${esc(e.img)}" alt="" draggable="false"><i>${e.left}</i></span>`).join("")}${c.more ? `<span class="is-more"><i>+${c.more}</i></span>` : ""}</span>` : ""}
  </button>`;
  const side = (list, cls) => `<div class="bxf-cr__side ${cls}">${list.map((c) => card(c, false)).join("")}</div>`;
  return `${side(v.left ?? [], "is-left")}
    <div class="bxf-cr__centre${v.centre?.boss && v.centre.on ? " is-boss" : ""}"><div class="bxf-cr__tab">${v.steps ? `<button type="button" class="bxf-cr__step" data-cr-step="prev" aria-label="${esc(L("BUXA.Cp.Prev"))}"><i class="fa-solid fa-caret-left" inert></i></button>` : ""}${L("BUXA.Carousel.Round")} <b>${v.round}</b>${v.steps ? `<button type="button" class="bxf-cr__step" data-cr-step="next" aria-label="${esc(L("BUXA.Carousel.Skip"))}"><i class="fa-solid fa-forward-step" inert></i></button>` : ""}</div>${v.centre ? card(v.centre, true) : ""}${v.plate ? `<div class="bxf-cr__plate">${esc(v.plate)}</div>` : ""}</div>
    ${side(v.right ?? [], "is-right")}`;
}

/**
 * Slide (board 45): each card moves from where it was to where it is now (FLIP: measure, redraw, play the difference),
 * so on End turn the strip slides one place and the next card grows into the centre. New cards fade in.
 */
export function slide(root, before, { reduced = false } = {}) {
  if (reduced || !before?.size) return;
  for (const el of root.querySelectorAll("[data-cid]")) {
    const was = before.get(el.dataset.cid);
    const art = el.querySelector(".bxf-cr__art") ?? el;
    if (!was) { el.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 350, easing: "ease-out" }); continue; }
    const now = art.getBoundingClientRect();
    if (!now.width) continue;
    const dx = was.left - now.left;
    const dy = was.top - now.top;
    const s = was.width / now.width;
    if (Math.abs(dx) < 1 && Math.abs(s - 1) < 0.01) continue;
    el.animate?.([{ transformOrigin: "top left", transform: `translate(${dx}px, ${dy}px) scale(${s})` }, { transformOrigin: "top left", transform: "none" }], { duration: 450, easing: "cubic-bezier(.16, 1, .3, 1)" });
  }
}

const rects = (root) => new Map([...root.querySelectorAll("[data-cid]")].map((el) => [el.dataset.cid, (el.querySelector(".bxf-cr__art") ?? el).getBoundingClientRect()]));

/**
 * Buxa's combat carousel (board 38 A "Crown"; owner 2026-11-13: our own instead of the Combat Tracker Dock).
 * Board 45 A (owner 2026-11-14): the acting card always big in the centre, the strip slides past it, round tab on top.
 * Above the map while the scene's combat runs, for everyone: full-body art (the sheet portrait), who acts now and who
 * already acted, the round, HP and Buxa resources, and effects with turns left. It reads the native Combat, like the
 * combat pane, so both always agree. Clicking a card pans to its token (the GM also selects it and opens its row).
 *
 * deps: { env, progression: { state(actor) }, effects: { list(actor) }, registry, events?, prefs? (board 46: show, position, line;
 *         the size is the CSS variable --bxf-cr-scale) }
 */
export function createCarousel({ env, progression, effects, registry, events = null, prefs = null }) {
  const pref = (id, d) => prefs?.value(id) ?? d;
  const doc = env.document;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const set = (k) => registry.get(k);
  let root = null;
  let frame = 0;
  const fellIn = new Map();

  function bars(actor, enemy) {
    const out = [];
    const hp = shownHp(actor, progression);
    if (hp) out.push({ id: "hp", label: L("BUXA.Carousel.Hp"), value: hp.value, max: hp.max, color: enemy ? "var(--bxf-cr-enemy)" : "var(--bxf-valid)" });
    const n = { hp: 0, hp1: 1, hp2: 2 }[set("carouselBars")] ?? 1;
    if (!n || !actor) return out;
    try {
      const st = progression.state(actor);
      for (const r of st.resources.filter((x) => x.id !== hp?.id).slice(0, n)) out.push({ id: r.id, label: r.label, value: r.value, max: r.max, color: st.cfg.resources.find((d) => d.id === r.id)?.color ?? "var(--bxf-accent)" });
    } catch { /* an actor Buxa cannot read shows HP only */ }
    return out;
  }

  function fx(actor) {
    try {
      return carouselEffects(effects.list(actor).map(({ instance }) => instance), env.game.user.isGM);
    } catch { return []; }
  }

  function view() {
    const combat = env.game?.combat;
    if (!combat || set("carouselOn") === false || pref("carouselShow", true) === false) return { show: false, cards: [] };
    const turns = combat.turns.map((c) => {
      const actor = c.actor;
      const enemy = !isPlayerActor(actor);
      // Board 49 A: a Boss stands out (setting bossLook).
      const boss = set("bossLook") !== false && actor?.type === "npc" && readNpc(actor._source?.flags?.[MODULE_ID]?.npc).kind === "boss";
      if (c.isDefeated && !fellIn.has(c.id)) fellIn.set(c.id, combat.round);
      if (!c.isDefeated) fellIn.delete(c.id);
      return {
        id: c.id, name: c.name, ...trackerView(actor, c.img), initiative: c.initiative, enemy, mine: c.isOwner, hidden: c.hidden,
        defeated: c.isDefeated, gone: c.isDefeated && combat.round > fellIn.get(c.id), current: combat.combatant?.id === c.id,
        bars: bars(actor, enemy), effects: fx(actor), boss
      };
    });
    return buildCarouselView({
      isGM: env.game.user.isGM, combat: { started: combat.started, round: combat.round }, turns,
      settings: { beforeStart: set("carouselBeforeStart") !== false, enemies: set("carouselEnemies") ?? "none", effects: set("carouselEffects") !== false, plate: pref("carouselPlate", "mine"), defeated: set("carouselDefeated") ?? "fade" }
    }, { format: F });
  }

  function draw() {
    frame = 0;
    if (!root) return;
    let v;
    // A drawing error must never escape the animation frame (it would repeat on every change).
    try { v = view(); } catch (error) { console.error("Buxa | combat carousel could not draw", error); v = { show: false, cards: [] }; }
    root.hidden = !v.show;
    root.dataset.pos = pref("carouselPosition", "top") === "bottom" ? "bottom" : "top";
    if (!v.show) { root.innerHTML = ""; mark(); return; }
    const before = rects(root);
    root.innerHTML = carouselHtml(v, { localize: L, format: F });
    mark();
    slide(root, before, { reduced: env.document.documentElement.classList.contains("bxf-reduced-motion") || env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true });
  }
  /** Owner 2026-12-05: the "Game paused" tag sits under a top carousel instead of hidden behind it (styles/features/pause.css). */
  function mark() {
    const top = !root.hidden && root.dataset.pos !== "bottom";
    const box = root.getBoundingClientRect(), st = env.document.documentElement.style;
    st.setProperty("--bxf-cr-bottom", top ? `${Math.round(box.bottom)}px` : "0px");
    // The row of maps ends before it (styles/features/top-left.css).
    st.setProperty("--bxf-cr-left", top ? `${Math.round(box.left)}px` : "9999px");
  }
  const refresh = () => { if (!frame) frame = (env.requestAnimationFrame ?? ((f) => setTimeout(f, 16)))(draw); };

  function click(e) {
    const step = e.target.closest("[data-cr-step]");
    if (step) {
      const cb = env.game.combat;
      if (!env.game.user.isGM || !cb?.started) return;
      return (step.dataset.crStep === "prev" ? cb.previousTurn() : cb.nextTurn()).catch?.((err) => console.error("Buxa | turn step", err));
    }
    const b = e.target.closest("[data-cid]");
    const c = b && env.game.combat?.combatants.get(b.dataset.cid);
    const tok = c?.token?.object;
    if (!tok?.visible) return;
    if (env.game.user.isGM) { tok.control({ releaseOthers: true }); env.ui?.combat?.openRow?.(c.id); }
    env.canvas.animatePan({ x: tok.center.x, y: tok.center.y });
  }

  function start() {
    root = doc.createElement("div");
    root.className = "bxf bxf-cr";
    root.hidden = true;
    root.addEventListener("click", click);
    doc.body.append(root);
    const H = env.Hooks;
    for (const h of ["updateCombat", "createCombat", "deleteCombat", "combatStart", "createCombatant", "updateCombatant", "deleteCombatant",
      "updateActor", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect", "canvasReady", "updateToken"]) H.on(h, refresh);
    events?.on("setting.changed", (p) => { if (String(p?.key).startsWith("carousel")) refresh(); });
    events?.on("effects:changed", refresh);
    events?.on("prefs.changed", refresh);
    refresh();
  }

  return { start, refresh, view };
}
