import { esc } from "../../core/html.mjs";
import { cross, numberOf } from "../base/kit.mjs";
import { patch } from "../base/patch.mjs";
import { EASE_OUT } from "../base/feedback.mjs";

/**
 * GM drawer (board 122 A, owner 2026-12-22): five pages beside Foundry's toolbar (Items, Zones, Buttons, Party, World).
 * This file is only the frame: open / close, tabs, the search over every page, and events. GM only.
 *
 * A page: { id, html() → string, on(event), shown?(), hidden?(), find?() → [{ key, label, note, img?, color? }], go?(key), hooks?: [[hook, (...args) → false to skip the redraw]] }
 * event: { kind: "act" | "set" | "flip" | "num" | "text" | "find", name, value, id (nearest data-id), el, e }
 * Redraws go through ui/base/patch: the open field, the scroll and a running transition survive them.
 * deps: { env, pages }
 */

/** Does a Scene/Region change touch the scene being viewed? (Scene: its id; Region: its parent scene.) */
export function touchesViewedScene(kind, changed, viewedId) {
  if (!viewedId || !changed) return false;
  return (kind === "Scene" ? changed.id : changed.parent?.id) === viewedId;
}

export function createGmDrawer({ env, pages }) {
  const doc = env.document;
  const L = (k) => env.game.i18n.localize(k);
  let at = pages[0].id;
  let open = false;
  let query = null; // null: the search is closed
  let root = null;
  let pull = null;
  const page = () => pages.find((p) => p.id === at);
  const visible = (id = at) => open && query === null && id === at;

  function results() {
    const q = query.trim().toLowerCase();
    if (!q) return `<p class="bxf-gmd__none">${esc(L("BUXA.Gmd.FindHint"))}</p>`;
    const groups = pages.map((p) => ({ p, hits: (p.find?.() ?? []).filter((h) => `${h.label} ${h.note ?? ""}`.toLowerCase().includes(q)).slice(0, 12) })).filter((g) => g.hits.length);
    if (!groups.length) return `<p class="bxf-gmd__none">${esc(env.game.i18n.format("BUXA.Gmd.FindNone", { q: query.trim() }))}</p>`;
    return groups.map(({ p, hits }) => `<h4 data-key="h-${p.id}">${esc(L(`BUXA.Gmd.Page.${p.id}`))}</h4>${hits.map((h) => `<button type="button" class="bxf-gmd__row" data-key="${p.id}-${esc(h.key)}" data-go="${p.id}" data-hit="${esc(h.key)}"${!h.img && h.color ? ` style="--z:${esc(h.color)}"` : ""}>${h.img ? `<img src="${esc(h.img)}" alt="">` : ""}<b>${esc(h.label)}</b>${h.note ? `<small>${esc(h.note)}</small>` : ""}</button>`).join("")}`).join("");
  }

  function draw() {
    if (!root || !open) return;
    const i = pages.findIndex((p) => p.id === at);
    const finding = query !== null;
    let body;
    try { body = finding ? results() : page().html(); } catch (error) { console.error("Buxa | GM drawer page", at, error); body = `<p class="bxf-gmd__none">${esc(L("BUXA.Gmd.Broken"))}</p>`; }
    patch(root, `<header class="bxf-gmd__head" data-key="head">${finding
      ? `<label class="bxf-k-find" data-key="find"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" data-gmfind value="${esc(query)}" placeholder="${esc(L("BUXA.Gmd.Find"))}" aria-label="${esc(L("BUXA.Gmd.Find"))}"></label>`
      : `<b data-key="title">${esc(L("BUXA.Gm.Title"))}</b><button type="button" class="bxf-k-x" data-key="findopen" data-gmfindopen aria-label="${esc(L("BUXA.Gmd.Find"))}"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i></button>`}<span data-key="x">${cross("gmd-close", L(finding ? "BUXA.Gmd.FindClose" : "BUXA.Gm.Close"))}</span></header>
<nav class="bxf-gmd__tabs${finding ? " is-off" : ""}" data-key="tabs" role="tablist" style="--n:${pages.length};--i:${i}">${pages.map((p) => `<button type="button" role="tab" data-gmtab="${p.id}" aria-selected="${!finding && p.id === at}">${esc(L(`BUXA.Gmd.Page.${p.id}`))}</button>`).join("")}</nav>
<div class="bxf-gmd__page" data-key="${finding ? "find-results" : `p-${at}`}" role="tabpanel">${body}</div>`);
  }

  /** Right of Foundry's scene controls, however many columns they have now. */
  function place() {
    // The rendered app, not the empty <template id="scene-controls"> that game.hbs keeps in the page.
    const bar = env.ui?.controls?.element ?? doc.querySelector?.("aside#scene-controls");
    const left = Math.round((bar?.getBoundingClientRect?.().right ?? 0) + 8);
    root.style.left = `${left}px`;
    pull.style.setProperty("--gmd-at", `${left + (root.offsetWidth || 352)}px`);
  }

  function show(fn) {
    const was = visible() ? page() : null;
    fn();
    const now = visible() ? page() : null;
    if (was !== now) { was?.hidden?.(); now?.shown?.(); }
    draw();
  }
  function setOpen(v) {
    if (open === v || !root) return;
    if (v) place();
    show(() => { open = v; if (!v) query = null; });
    root.classList.toggle("is-open", v);
    root.inert = !v;
    pull.classList.toggle("is-open", v);
    pull.setAttribute("aria-expanded", String(v));
    pull.setAttribute("aria-label", L(v ? "BUXA.Gm.Close" : "BUXA.Gm.Title"));
  }
  function turn(id) {
    if (!pages.some((p) => p.id === id)) return;
    const dir = Math.sign(pages.findIndex((p) => p.id === id) - pages.findIndex((p) => p.id === at));
    show(() => { at = id; query = null; });
    if (dir) root.querySelector(".bxf-gmd__page")?.animate?.([{ opacity: 0, transform: `translateX(${dir * 8}px)` }, { opacity: 1, transform: "none" }], { duration: 180, easing: EASE_OUT });
  }

  function send(kind, name, value, el, e) {
    if (query !== null) return;
    Promise.resolve(page().on({ kind, name, value, id: el.closest("[data-id]")?.dataset.id ?? null, el, e })).then((r) => { if (r !== false) draw(); }).catch((error) => console.error("Buxa | GM drawer", error));
  }

  function listen() {
    root.addEventListener("click", (e) => {
      const t = e.target;
      if (t.closest("[data-act='gmd-close']")) { if (query !== null) show(() => { query = null; }); else setOpen(false); return; }
      if (t.closest("[data-gmfindopen]")) { show(() => { query = ""; }); root.querySelector("[data-gmfind]")?.focus(); return; }
      const tab = t.closest("[data-gmtab]");
      if (tab) { turn(tab.dataset.gmtab); return; }
      const hit = t.closest("[data-hit]");
      if (hit) { const { go, hit: key } = hit.dataset; turn(go); pages.find((p) => p.id === go)?.go?.(key); draw(); return; }
      const by = t.closest("[data-step]");
      if (by) {
        const input = by.parentElement.querySelector("[data-num]");
        const n = numberOf(input, Number(by.dataset.by));
        if (n !== null) { input.value = n; send("num", input.dataset.num, n, input, e); }
        return;
      }
      const set = t.closest("[data-set]");
      if (set) { send("set", set.dataset.set, set.dataset.value, set, e); return; }
      const sw = t.closest("[data-flip]");
      if (sw) { send("flip", sw.dataset.flip, sw.getAttribute("aria-checked") !== "true", sw, e); return; }
      const act = t.closest("[data-act]");
      if (act) send("act", act.dataset.act, act.dataset.value ?? null, act, e);
    });
    root.addEventListener("change", (e) => {
      const t = e.target;
      if (t.matches("[data-num]")) send("num", t.dataset.num, numberOf(t), t, e);
      else if (t.matches("[data-text]")) send("text", t.dataset.text, t.value, t, e);
    });
    root.addEventListener("input", (e) => {
      if (e.target.matches("[data-gmfind]")) { query = e.target.value; draw(); } else if (e.target.matches("[data-find]")) send("find", "", e.target.value, e.target, e);
    });
    root.addEventListener("pointerdown", (e) => { const h = e.target.closest("[data-hold]"); if (h && query === null) page().on({ kind: "hold", name: h.dataset.hold, el: h, e }); });
    root.addEventListener("contextmenu", (e) => { const r = e.target.closest("[data-menu]"); if (r && query === null) { e.preventDefault(); send("menu", r.dataset.menu, null, r, e); } });
    root.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target.matches("[data-num], [data-text]") && e.target.nodeName === "INPUT") e.target.blur();
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (query !== null) show(() => { query = null; }); else setOpen(false);
    });
  }

  function mount() {
    if (!env.game.user.isGM || root) return;
    pull = doc.createElement("button");
    pull.type = "button";
    pull.className = "bxf bxf-gmd-pull";
    pull.setAttribute("aria-expanded", "false");
    pull.setAttribute("aria-label", L("BUXA.Gm.Title"));
    pull.innerHTML = '<i class="fa-solid fa-chevron-right" aria-hidden="true"></i>';
    pull.addEventListener("click", () => setOpen(!open));
    root = doc.createElement("aside");
    root.className = "bxf bxf-k bxf-gmd";
    root.setAttribute("aria-label", L("BUXA.Gm.Title"));
    root.inert = true;
    doc.body.append(root, pull);
    listen();
    // A page redraws on its own hooks, and only while it shows. Many at once (a rest, a drop) make one redraw.
    let frame = 0;
    const later = () => { if (!frame) frame = env.requestAnimationFrame(() => { frame = 0; draw(); }); };
    for (const p of pages) for (const [hook, fn] of p.hooks ?? []) env.Hooks?.on(hook, (...a) => { if (fn(...a) !== false && visible(p.id)) later(); });
    env.Hooks?.on("renderSceneControls", () => { if (open) env.setTimeout(place, 0); });
  }

  const api = { mount, close: () => setOpen(false), open: (id) => { if (id) turn(id); setOpen(true); }, shows: visible, refresh: draw };
  for (const p of pages) p.setDrawer?.(api);
  return api;
}
