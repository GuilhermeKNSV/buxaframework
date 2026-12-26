import { effectiveLayout, moveTab, stepTab, layoutOf, emptyLayout } from "../../core/sidebar/layout.mjs";
import { notices } from "../base/notices.mjs";

/**
 * Sidebar buttons (M11b, board 41 A; directories R24–R27, R40–R42): reorder and hide Foundry's sidebar tab buttons,
 * for yourself or (GM) for everyone. Foundry's own buttons are never moved in the page: they get a CSS `order` and a
 * hidden class, so Foundry keeps working the same. ✎ under the buttons starts edit mode; while editing, clicking a
 * button does not switch tabs (R27) and the dock always shows the way out. Pointer drag starts after a 170 ms press;
 * ArrowUp / ArrowDown move the focused button (R42).
 * Verified: templates/sidebar/tabs.hbs (`#sidebar-tabs menu > li > button[data-action="tab"][data-tab]`, last li is the
 * collapse button), client/applications/sidebar/sidebar.mjs (`_onClickTab`).
 *
 * deps: { env, registry }  settings: sidebarLayout (user), sidebarLayoutWorld (world)
 */
import { PARTS, dressCodex, startCodex } from "./codex.mjs";

export const PRESS_MS = 170;

export function createSidebarButtons({ env, registry }) {
  const doc = env.document;
  const L = (k) => env.game.i18n.localize(k);
  let edit = null; // { order, hidden }
  let dock = null;
  let drag = null;

  const nav = () => doc.getElementById("sidebar-tabs");
  const tabButtons = () => [...(nav()?.querySelectorAll('button[data-action="tab"][data-tab]') ?? [])];
  const tabIds = () => tabButtons().map((b) => b.dataset.tab);
  const liOf = (id) => nav()?.querySelector(`button[data-action="tab"][data-tab="${id}"]`)?.closest("li") ?? null;
  const layout = () => effectiveLayout(tabIds(), registry.get("sidebarLayoutWorld"), registry.get("sidebarLayout"), env.game.user.isGM);

  function apply() {
    const n = nav();
    if (!n) return;
    const eff = layout();
    const order = edit?.order ?? eff.order;
    const hidden = edit?.hidden ?? eff.hidden;
    order.forEach((id, i) => {
      const li = liOf(id);
      if (!li) return;
      li.style.order = String(i);
      li.classList.toggle("bxf-sb-hidden", hidden.has(id) && !edit);
      li.classList.toggle("bxf-sb-off", hidden.has(id) && Boolean(edit));
      li.classList.toggle("bxf-sb-locked", eff.locked.has(id));
    });
    const collapse = n.querySelector("button.collapse")?.closest("li");
    if (collapse) collapse.style.order = "1000";
    dressCodex(env, n, hidden, Boolean(edit));
    pencil(n);
  }

  function pencil(n) {
    let li = n.querySelector("li.bxf-sb-pen");
    if (!li) {
      li = doc.createElement("li");
      li.className = "bxf bxf-sb-pen";
      li.innerHTML = `<button type="button" class="ui-control plain icon fa-solid fa-pen" aria-label="${L("BUXA.Sb.Edit")}"></button>`;
      li.firstElementChild.addEventListener("click", (e) => { e.stopPropagation(); if (edit) close(); else open(); });
      n.querySelector("menu")?.append(li);
    }
    li.style.order = "999";
    li.firstElementChild.setAttribute("aria-pressed", String(Boolean(edit)));
  }

  // ---- Edit mode -----------------------------------------------------------------------------------------
  function open() {
    const eff = layout();
    edit = { order: [...eff.order], hidden: new Set(eff.hidden), locked: eff.locked };
    doc.body.classList.add("bxf-sbedit");
    for (const id of edit.order) {
      const li = liOf(id);
      if (!li || li.querySelector(".bxf-sb-eye")) continue;
      const eye = doc.createElement("button");
      eye.type = "button";
      eye.className = "bxf bxf-sb-eye";
      eye.dataset.sbEye = id;
      eye.setAttribute("aria-label", L("BUXA.Sb.Hide"));
      eye.innerHTML = '<i class="fa-solid fa-eye" inert></i>';
      li.append(eye);
    }
    drawDock();
    apply();
  }

  function close() {
    edit = null;
    drag = null;
    doc.body.classList.remove("bxf-sbedit");
    for (const eye of doc.querySelectorAll(".bxf-sb-eye")) eye.remove();
    dock?.remove();
    dock = null;
    apply();
  }

  function drawDock() {
    dock?.remove();
    dock = doc.createElement("div");
    dock.className = "bxf bxf-sb-dock";
    dock.setAttribute("role", "dialog");
    dock.setAttribute("aria-label", L("BUXA.Sb.Title"));
    const gm = env.game.user.isGM;
    dock.innerHTML = `<b>${L("BUXA.Sb.Title")}</b><small>${L("BUXA.Sb.Hint")}</small>
      <button type="button" class="is-primary" data-sb="me">${L("BUXA.Sb.SaveMe")}</button>
      ${gm ? `<button type="button" data-sb="all">${L("BUXA.Sb.SaveAll")}</button>` : ""}
      <button type="button" data-sb="reset">${L("BUXA.Sb.Reset")}</button>
      <button type="button" data-sb="cancel">${L("BUXA.Sb.Cancel")}</button>`;
    // A fixed place beside the buttons, measured once when edit mode opens (R26: it never chases other UI).
    const r = nav()?.getBoundingClientRect();
    if (r) Object.assign(dock.style, { top: `${Math.max(8, r.top)}px`, right: `${Math.max(8, env.innerWidth - r.left + 8)}px` });
    dock.addEventListener("click", (e) => { const b = e.target.closest("[data-sb]"); if (b) act(b.dataset.sb); });
    doc.body.append(dock);
  }

  async function act(k) {
    if (k === "cancel") return close();
    if (k === "reset") { await registry.set("sidebarLayout", emptyLayout()); notices.info(L("BUXA.Sb.DidReset")); return close(); }
    const value = layoutOf(edit.order, [...edit.hidden].filter((id) => !edit.locked.has(id)));
    if (k === "all") {
      if (!env.game.user.isGM) return null;
      await registry.set("sidebarLayoutWorld", value);
      // The GM's own layout follows the world one from now on.
      await registry.set("sidebarLayout", emptyLayout());
      notices.info(L("BUXA.Sb.DidAll"));
    } else {
      await registry.set("sidebarLayout", value);
      notices.info(L("BUXA.Sb.DidMe"));
    }
    return close();
  }

  // ---- Events (document level, only active inside the tab rail while editing) ------------------------------
  function onClick(e) {
    if (!edit || !e.target.closest?.("#sidebar-tabs")) return;
    const eye = e.target.closest("[data-sb-eye]");
    if (eye) {
      e.stopPropagation(); e.preventDefault();
      const id = eye.dataset.sbEye;
      if (edit.locked.has(id)) { notices.warn(L("BUXA.Sb.Locked")); return; }
      // Codex stands for both of its lists.
      const hide = !edit.hidden.has(id);
      for (const one of PARTS.includes(id) ? PARTS : [id]) if (hide) edit.hidden.add(one); else edit.hidden.delete(one);
      apply();
      return;
    }
    // R27: no tab switching while editing.
    if (e.target.closest('button[data-action="tab"]')) { e.stopPropagation(); e.preventDefault(); }
  }

  function onDown(e) {
    const b = edit && e.button === 0 ? e.target.closest?.('#sidebar-tabs button[data-action="tab"]') : null;
    if (!b) return;
    e.stopPropagation();
    const id = b.dataset.tab;
    drag = { id, timer: setTimeout(() => { if (drag?.id === id) { drag.on = true; liOf(id)?.classList.add("bxf-sb-drag"); } }, PRESS_MS) };
  }
  function onMove(e) {
    if (!drag?.on) return;
    const others = edit.order.filter((x) => x !== drag.id).map((id) => ({ id, r: liOf(id)?.getBoundingClientRect() })).filter((o) => o.r);
    const to = others.filter((o) => e.clientY > o.r.top + o.r.height / 2).length;
    const next = moveTab(edit.order, drag.id, to);
    if (next.join() !== edit.order.join()) { edit.order = next; apply(); }
  }
  function onUp() {
    if (!drag) return;
    clearTimeout(drag.timer);
    liOf(drag.id)?.classList.remove("bxf-sb-drag");
    drag = null;
  }
  function onKey(e) {
    if (!edit) return;
    if (e.key === "Escape") { e.stopPropagation(); close(); return; }
    const b = e.target.closest?.('#sidebar-tabs button[data-action="tab"]');
    if (!b || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    edit.order = stepTab(edit.order, b.dataset.tab, e.key === "ArrowUp" ? -1 : 1);
    apply();
    b.focus();
  }

  function start(events = null) {
    startCodex(env, { editing: () => Boolean(edit) });
    doc.addEventListener("click", onClick, true);
    // Middle-click (auxclick) and right-click (pop-out) must not act while editing either (R27).
    doc.addEventListener("auxclick", onClick, true);
    doc.addEventListener("contextmenu", (e) => { if (edit && e.target.closest?.('#sidebar-tabs button[data-action="tab"]')) { e.stopPropagation(); e.preventDefault(); } }, true);
    doc.addEventListener("pointerdown", onDown, true);
    doc.addEventListener("pointermove", onMove);
    doc.addEventListener("pointerup", onUp);
    doc.addEventListener("keydown", onKey, true);
    env.Hooks.on("renderSidebar", () => apply());
    events?.on("setting.changed", (p) => { if (String(p?.key).startsWith("sidebarLayout") && !edit) apply(); });
    apply();
  }

  return { start, apply, open, close, editing: () => Boolean(edit) };
}
