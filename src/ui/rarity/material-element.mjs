import { RARITY_HEX } from "../../core/rarity.mjs";
import { MATERIALS } from "./materials.mjs";
import { createPainter, shapeBits } from "./material-painter.mjs";
import { paintFrame, softenArt } from "./tile-art.mjs";
import { FRONTS } from "./fronts.mjs";
import { moveArt, shineOn } from "./art-motion.mjs";

/**
 * <bxf-material r="epic" mode="card|tile|strip">: the painted ground of a rarity, wherever a template puts it.
 * r takes the rarity id or its colour variable ("var(--bxf-rarity-epic)"), so any list that already carries the colour
 * can use it. It fills its parent, takes no pointer, and paints itself:
 *  - card: alive while on screen. Opens from the picture once, its light follows the pointer, a use sends a wave across,
 *    it goes cold at charges="0", and a new rarity burns in over the old one. A re-render of the same window keeps going.
 *  - front: the light over the picture on the same card, for the 12 solid rarities too; it also moves the picture
 *    (art-motion.mjs). Same state as the ground behind it. Nothing at all when motion is off.
 *  - tile, strip: one still picture (kept and shared by size and shape), alive only while the pointer is on its item.
 *    "live" keeps one moving. cells="0,0;0,1;1,1" gives a tile the item's own outline.
 */
/** How much faster than drawn each ground runs on a card (they were tuned on a still board). */
const TEMPO = { arcane: 2.6, opaline: 2.6, gilded: 2.2, royal: 2.4, astral: 2.4, hallowed: 2.6, veiled: 2.2, verdant: 1.8, superior: 4, crystalline: 2.2, exotic: 1.6, celestial: 2, eternal: 1.7, void: 1.7, cursed: 1.4, ancient: 1.8 };
const CARD_FPS = 32, FRONT_FPS = 64, TILE_ZOOM = 1.7, STRIP_ZOOM = 1.35, MAX_STILLS = 240;
const BY_HEX = new Map(Object.entries(RARITY_HEX).map(([id, hex]) => [hex, id]));
const seedOf = (id) => [...id].reduce((n, c) => n + c.charCodeAt(0), 0) % 23 + 3;
/** The rarity behind an id, its colour variable, or the colour itself (a computed --c is already the hex). */
const idOf = (v) => /--bxf-rarity-([a-z]+)/.exec(v ?? "")?.[1] ?? BY_HEX.get(String(v ?? "").toLowerCase()) ?? v;
export function rarityOfColor(v) {
  const id = idOf(v);
  return Object.hasOwn(MATERIALS, id) ? id : null;
}
const frontOf = (v) => (Object.hasOwn(FRONTS, idOf(v)) ? idOf(v) : null);
export const parseCells = (text) => (text ? text.split(";").map((c) => c.split(",").map(Number)) : null);

export function createMaterials(env) {
  const painter = createPainter(env);
  const all = new Set(), live = new Set(), stills = new Map(), windows = new WeakMap();
  const reduce = env.matchMedia?.("(prefers-reduced-motion: reduce)");
  let look = { still: false, uniform: [1, 0, 0] }, raf = 0, last = 0;
  const now = () => env.performance.now() / 1000;
  const calm = () => look.still || !!reduce?.matches;
  const dprOf = (mode) => Math.min(env.devicePixelRatio || 1, mode === "card" || mode === "front" ? 1.5 : 2);

  /** A tile or strip moves under the pointer; one marked live moves all the time (a name on the ground). */
  const moving = (m) => m.hover || (m.always && !calm());
  const seen = env.IntersectionObserver ? new env.IntersectionObserver((list) => { for (const e of list) { const m = e.target.mat; if (m) { m.visible = e.isIntersecting; if (m.visible) { if (m.waits) { m.waits = false; paint(m); } wake(m); } } } }, { rootMargin: "160px" }) : null;
  /** A tile far outside the window waits until it is scrolled near: a list of hundreds opens at once. Positions are read before anything is painted. */
  const far = (el) => { const b = el.getBoundingClientRect(); return b.bottom < -160 || b.top > env.innerHeight + 160; };
  const sized = env.ResizeObserver ? new env.ResizeObserver((list) => {
    const due = list.map((e) => e.target.mat).filter(Boolean);
    for (const m of due) { m.box = null; m.waits = !!seen && !m.big && far(m.el); if (!m.waits) measure(m); }
    for (const m of due) if (!m.waits) paint(m);
  }) : null;

  /** Size, picture centre and header height, measured once per size (reading layout every frame would be slow). */
  function measure(m) {
    if (m.box) return m.box;
    const el = m.el, w = Number(el.getAttribute("w")) || el.offsetWidth, h = Number(el.getAttribute("h")) || el.offsetHeight;
    if (!w || !h) return null;
    const box = { w, h, art: [w / 2, h / 2], head: h * 0.95 };
    if (m.big) {
      const card = el.parentElement, b = el.getBoundingClientRect(), k = b.width / w || 1;
      const rel = (n) => { const r = n.getBoundingClientRect(); return [(r.left - b.left) / k, (r.top - b.top) / k, r.width / k, r.height / k]; };
      const head = card.querySelector(".bxf-card__head, .bxf-itip__head"), art = card.querySelector(".bxf-card__art");
      if (head) { const r = rel(head); box.head = r[1] + r[3] + 11; } else box.head = Math.min(64, h * 0.4);
      if (art) { const r = rel(art); box.art = [r[0] + r[2] / 2, r[1] + r[3] / 2]; } else box.art = [w * 0.82, 40];
    }
    return (m.box = box);
  }

  function still(m, box) {
    const key = [m.r, m.mode, box.w, box.h, m.cells ?? "", dprOf(m.mode), look.uniform.join()].join("|");
    let c = stills.get(key);
    if (!c) {
      c = env.document.createElement("canvas");
      if (!painter.draw(c, args(m, box, seedOf(m.r)))) return null;
      stills.set(key, c);
      if (stills.size > MAX_STILLS) stills.delete(stills.keys().next().value);
    }
    return c;
  }
  function args(m, box, t) {
    const tile = !m.big;
    return { rarity: m.r, mode: m.mode, w: box.w, h: box.h, dpr: dprOf(m.mode), zoom: m.mode === "tile" ? TILE_ZOOM : tile ? STRIP_ZOOM : 1, art: box.art, head: box.head, t, light: m.light ?? [box.w * 0.62, tile ? box.h * 0.3 : 58], shape: m.shape, look: tile ? [1, look.uniform[1], 0] : m.look() };
  }

  /** One picture of this element as it should be now. Returns false when the material is not ready yet. */
  function paint(m, t = now()) {
    const box = measure(m);
    if (!box) return false;
    if (!m.big && !moving(m)) {
      if (m.held) return true; // it stays on the frame the pointer left it on
      const c = still(m, box);
      if (!c) return false;
      if (m.cv.width !== c.width || m.cv.height !== c.height) { m.cv.width = c.width; m.cv.height = c.height; }
      m.cv.getContext("2d").drawImage(c, 0, 0);
      return m.done();
    }
    if (!m.big) { m.held = true; return painter.draw(m.cv, args(m, box, seedOf(m.r) + t - m.born)) && m.done(); }
    const s = m.state, quiet = calm();
    if (m.mode === "front" && quiet) { m.cv.width = 1; moveArt(m, null); return m.done(); }
    const cold = m.cold ? 0 : 1;
    s.pow += (cold - s.pow) * (quiet ? 1 : 0.12);
    const rest = [box.w * 0.6 + Math.sin(t * 0.5 + s.phase) * 26, 58 + Math.cos(t * 0.37 + s.phase) * 14], go = quiet ? [box.w * 0.6, 58] : m.pointer ?? rest;
    s.light = s.light && !quiet ? [s.light[0] + (go[0] - s.light[0]) * 0.16, s.light[1] + (go[1] - s.light[1]) * 0.16] : go;
    m.light = s.light;
    if (m.mode === "front") return t - (m.drawn ?? -1) < 1 / FRONT_FPS ? true : front(m, box, t);
    if (!m.cold || quiet) s.t = seedOf(m.r) + (quiet ? 0 : (t - s.phase) * (TEMPO[m.r] ?? 1));
    const hit = t - s.used, a = args(m, box, s.t ?? seedOf(m.r));
    const ok = painter.draw(m.cv, { ...a, open: quiet ? 3 : Math.min(3, (t - s.born) * 1.9), hit: quiet || hit > 1.4 ? 0 : hit, pow: s.pow });
    if (!ok) { s.born = t; return false; }
    burn(m, box, a, t);
    return m.done();
  }

  /** The light in front, and the picture under it. A new rarity bursts like a sheet that opens. */
  function front(m, box, t) {
    const s = m.state, since = t - Math.max(s.born, s.turned ?? -9), hit = t - s.used;
    if (s.from && t - s.turned > 1.2) s.from = null;
    moveArt(m, { t: t - s.phase, since, pow: s.pow, light: m.light, box });
    if (!painter.draw(m.cv, { ...args(m, box, seedOf(m.r) + t - s.phase), open: Math.min(3, since * 1.9), hit: hit > 1.4 ? 0 : hit, pow: s.pow })) return false;
    m.drawn = t;
    return m.done();
  }

  /** A new rarity burns in from the picture: the old material stays on top with a growing hole in it. */
  function burn(m, box, a, t) {
    const s = m.state;
    if (!s.from) return;
    const k = calm() ? 1 : (t - s.turned) / 0.9;
    if (k >= 1) { s.from = null; m.old?.remove(); m.old = null; return; }
    if (!m.old) { m.old = env.document.createElement("canvas"); m.el.append(m.old); }
    painter.draw(m.old, { ...a, rarity: s.from, pow: s.pow });
    const e = 1 - (1 - k) ** 3, R = e * Math.hypot(box.w, box.h), hole = `radial-gradient(circle at ${box.art[0]}px ${box.art[1]}px, transparent ${R}px, black ${R + 26}px)`;
    m.old.style.webkitMaskImage = m.old.style.maskImage = hole;
  }

  const alive = (m) => m.visible !== false && (m.big ? !calm() || (m.mode === "card" && m.state.from) : moving(m));
  function wake(m) { if (!m.big || !calm()) live.add(m); if (calm()) paint(m); else if (!raf) raf = env.requestAnimationFrame(tick); }
  function tick() {
    raf = 0;
    const t = now(), slow = t - last < 1 / CARD_FPS;
    if (!slow) last = t;
    for (const m of live) {
      if (!alive(m)) { live.delete(m); continue; }
      // A card nobody touches is redrawn at a calm rate; one under the pointer, opening or changing follows the screen.
      const busy = m.mode === "front" || m.hover || m.pointer || (m.state && (t - m.state.born < 1.8 || t - m.state.used < 1.4 || m.state.from));
      if (busy || !slow) paint(m, t);
    }
    if (live.size) raf = env.requestAnimationFrame(tick);
  }

  function add(el) {
    const mode = el.getAttribute("mode") ?? "card", r = mode === "front" ? frontOf(el.getAttribute("r")) : rarityOfColor(el.getAttribute("r"));
    // Not a material (a solid rarity, a colour of its own): the styles leave the plain look alone.
    el.classList.toggle("is-solid", !r);
    if (!r || !painter.ok) return;
    const cells = el.getAttribute("cells") || null;
    const cv = env.document.createElement("canvas");
    el.replaceChildren(cv);
    el.classList.remove("is-painted");
    const m = { el, r, mode, big: mode === "card" || mode === "front", cells, always: el.hasAttribute("live"), shape: shapeBits(parseCells(cells)), cv, born: now(), box: null, off: [], done: () => { if (m.img) { softenArt(m.img, env.document); m.img = null; } el.classList.add("is-painted"); if (m.frame && m.box) paintFrame(m.frame, cv, m.cellList, m.box.w, dprOf(mode)); return true; } };
    const tint = { subtle: 0.55, strong: 1.3 }[el.getAttribute("tint")] ?? 1;
    m.look = () => [look.uniform[0] * tint, look.uniform[1], look.uniform[2]];
    const on = (node, type, fn) => { node.addEventListener(type, fn, { passive: true }); m.off.push(() => node.removeEventListener(type, fn)); };
    if (mode === "tile") {
      const home = el.parentElement;
      for (const old of home.querySelectorAll(":scope > .bxf-matframe")) old.remove(); // copied along with a dragged tile's markup
      m.cellList = m.shape ? parseCells(cells) : null;
      const img = home.querySelector(":scope > img");
      if (img) { m.frame = env.document.createElement("canvas"); m.frame.className = "bxf-matframe"; img.after(m.frame); m.img = img; }
    }
    if (m.big) {
      const left = el.getAttribute("charges"), charges = left === null || left === "" ? null : Number(left);
      m.cold = charges === 0;
      // The window outlives its re-renders: what the material was doing goes on, and what changed becomes a reaction.
      const home = el.closest(".application, .chat-message, .bxf-itip") ?? el.parentElement, key = el.getAttribute("key") ?? "", was = windows.get(home);
      if (was && was.key === key) {
        m.state = was;
        if (was.r !== r) { was.from = was.r; was.turned = now(); }
        if (charges !== null && was.charges !== null && charges < was.charges && now() - was.used > 0.5) was.used = now();
      } else m.state = { key, phase: now(), born: el.hasAttribute("quiet") ? -9 : now(), used: -9, pow: m.cold ? 0 : 1, from: null };
      Object.assign(m.state, { r, charges });
      windows.set(home, m.state);
      const at = (ev) => { const b = el.getBoundingClientRect(), k = b.width / (el.offsetWidth || 1) || 1; m.pointer = [(ev.clientX - b.left) / k, (ev.clientY - b.top) / k]; };
      on(home, "pointermove", at); on(home, "pointerleave", () => { m.pointer = null; });
      on(el.parentElement, "click", (ev) => { if (ev.target.closest?.("[data-action='bxfUse']")) { m.state.used = now(); wake(m); } });
      if (mode === "front") { m.art = el.parentElement.querySelector(".bxf-card__art"); if (!calm()) shineOn(m.art, r, m.born - m.state.phase, env.document); }
    } else {
      const host = el.closest("[data-item-id], [data-hb-slot], [data-eq-slot], [data-material-host]") ?? el.parentElement;
      on(host, "pointerenter", () => { if (!calm()) { m.hover = true; if (!m.held) m.born = now(); else m.born += now() - m.rested; wake(m); } });
      on(host, "pointerleave", () => { m.hover = false; m.rested = now(); });
      on(host, "pointermove", (ev) => { const b = el.getBoundingClientRect(); m.light = [ev.clientX - b.left, ev.clientY - b.top]; });
    }
    el.mat = m; all.add(m);
    if (!(el.getAttribute("w") && el.getAttribute("h"))) sized?.observe(el);
    seen?.observe(el);
    if (!m.big && el.getAttribute("w")) paint(m); else if (m.big) { painter.prepare([mode === "front" ? `front:${r}` : r]); if (paint(m)) wake(m); }
  }
  function remove(el) {
    const m = el.mat;
    if (!m) return;
    for (const f of m.off) f();
    m.frame?.remove();
    sized?.unobserve(el); seen?.unobserve(el); live.delete(m); all.delete(m); el.mat = null;
  }

  painter.onReady(() => { for (const m of all) if (!m.waits && !m.el.classList.contains("is-painted")) { if (paint(m) && m.big) wake(m); } });
  reduce?.addEventListener?.("change", () => repaint());
  function repaint() { stills.clear(); for (const m of all) { if (m.waits) continue; m.held = false; if (m.big) wake(m); paint(m); } }

  return {
    painter, add, remove, calm,
    /** World look (items R81): { still, strength 0-2, brightness -1..1, everywhere }. */
    setLook({ still: s, strength, brightness, everywhere }) { look = { still: s, uniform: [strength, brightness, everywhere ? 1 : 0] }; repaint(); }
  };
}

let shared = null;
/** Defines the element once per page. Returns the shared materials. */
export function installMaterials(env = window) {
  if (shared) return shared;
  shared = createMaterials(env);
  if (!env.customElements.get("bxf-material")) {
    env.customElements.define("bxf-material", class extends env.HTMLElement {
      connectedCallback() { shared.add(this); }
      disconnectedCallback() { shared.remove(this); }
    });
  }
  return shared;
}
