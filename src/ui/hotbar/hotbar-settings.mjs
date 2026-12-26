import { tabCount, hiddenCount, HOTBAR_LIMITS } from "../../core/hotbar/hotbar.mjs";
import { notices } from "../base/notices.mjs";
import { floatBox } from "../base/float.mjs";
import { step, flip, btn, cross, numberOf } from "../base/kit.mjs";
import { esc } from "../../core/html.mjs";

/**
 * Hotbar settings (M8; spec R16, R39; redone 2026-12-23): a panel over the bar, and every change shows on the bar at
 * once. Each change is its own action on the latest data (I12). Deleting a page that holds shortcuts takes a second
 * press that says how many it removes; items are never deleted.
 * bar: the hotbar's element (where the panel stands) · resources: () → [{ id, label }]
 */
let closedAt = 0;

export function openHotbarSettings(store, env = globalThis, { bar = null, resources = null } = {}) {
  // The gear also closes it: the press that closed it (outside the panel) is the same one that asks to open it.
  if (Date.now() - closedAt < 300) return null;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const list = () => resources?.() ?? (env.game.settings.get("buxaframework", "progression")?.resources ?? []).map((r) => ({ id: r.id, label: r.label }));
  const rect = (bar?.querySelector?.(".bxf-hb__dock") ?? bar)?.getBoundingClientRect?.() ?? { left: env.innerWidth / 2 - 180, right: env.innerWidth / 2 + 180, top: env.innerHeight - 120, bottom: env.innerHeight };
  const box = floatBox({ env, at: rect, label: L("BUXA.Hotbar.Settings"), kind: "bxf-float is-hbset", onClose: () => { closedAt = Date.now(); } });
  const { el } = box;
  let armed = null;

  const act = async (a) => {
    const r = await store.act(a);
    if (!r.ok) notices.warn(L(`BUXA.Hotbar.Why.${r.reason}`));
    return r;
  };

  function draw() {
    const h = store.view();
    const [rows, cols] = [HOTBAR_LIMITS.rows, HOTBAR_LIMITS.cols];
    const hidden = hiddenCount(h);
    const res = list();
    const focus = el.ownerDocument.activeElement?.closest?.("[data-step], [data-num], [data-page], [data-bar], [data-flip], [data-act]");
    const back = focus && el.contains(focus) ? Object.entries(focus.dataset).filter(([k]) => ["step", "by", "num", "page", "bar", "flip", "act", "id"].includes(k)).map(([k, v]) => `[data-${k}="${v}"]`).join("") : null;
    const barRow = (o, i) => `<div class="bxf-hbset__bar"><select class="bxf-k-in" data-bar="${i}" aria-label="${esc(F("BUXA.HbSet.BarN", { n: i + 1 }))}"><option value="auto"${!o.resource || o.resource === "auto" ? " selected" : ""}>${esc(res[i] ? F("BUXA.HbSet.AutoIs", { name: res[i].label }) : L("BUXA.HbSet.Auto"))}</option>${res.map((r) => `<option value="${esc(r.id)}"${o.resource === r.id ? " selected" : ""}>${esc(r.label)}</option>`).join("")}<option value="none"${o.resource === "none" ? " selected" : ""}>${esc(L("BUXA.HbSet.None"))}</option></select>${o.resource === "none" ? "" : flip(`bar${i}`, o.show, L("BUXA.HbSet.ShowNumber"))}</div>`;
    const page = (t) => {
      const n = tabCount(h, t.id);
      return `<div class="bxf-hbset__page"><input class="bxf-k-in" data-page="${esc(t.id)}" maxlength="${HOTBAR_LIMITS.name}" value="${esc(t.name)}" placeholder="${esc(F("BUXA.HbSet.PageN", { n: h.tabs.indexOf(t) + 1 }))}" aria-label="${esc(F("BUXA.HbSet.PageN", { n: h.tabs.indexOf(t) + 1 }))}">${armed === t.id ? btn("sure", F(n === 1 ? "BUXA.HbSet.DeleteOne" : "BUXA.HbSet.DeleteN", { n }), { kind: "is-danger", more: ` data-id="${esc(t.id)}"` }) : `<small>${n || ""}</small>${h.tabs.length > 1 ? cross("drop", L("BUXA.HbSet.Delete"), ` data-id="${esc(t.id)}"`) : ""}`}</div>`;
    };
    // More bars than the world has resources would only ever stand empty.
    const bars = h.orbs.map(barRow).slice(0, Math.max(1, Math.min(h.orbs.length, res.length)));
    el.innerHTML = `<header><b>${esc(L("BUXA.Hotbar.Settings"))}</b>${cross("close", L("BUXA.Common.Close"))}</header>
      <section class="bxf-hbset__size"><label><span>${esc(L("BUXA.HbSet.Rows"))}</span>${step("rows", h.rows, { min: rows[0], max: rows[1], label: L("BUXA.HbSet.Rows") })}</label><label><span>${esc(L("BUXA.HbSet.Cols"))}</span>${step("cols", h.cols, { min: cols[0], max: cols[1], label: L("BUXA.HbSet.Cols") })}</label><label class="is-color"><span>${esc(L("BUXA.HbSet.Accent"))}</span><input type="color" data-accent value="${esc(h.accent)}" aria-label="${esc(L("BUXA.HbSet.Accent"))}"></label></section>
      ${hidden ? `<p>${esc(F(hidden === 1 ? "BUXA.HbSet.HiddenOne" : "BUXA.HbSet.HiddenN", { n: hidden }))}</p>` : ""}
      <section><h4>${esc(L("BUXA.HbSet.Tabs"))}</h4><div class="bxf-hbset__pages">${h.tabs.map(page).join("")}</div>${btn("add", L("BUXA.HbSet.AddTab"), { kind: "is-quiet", disabled: h.tabs.length >= HOTBAR_LIMITS.tabs })}</section>
      <section><h4>${esc(L("BUXA.HbSet.Bars"))}</h4>${bars.join("")}</section>`;
    if (back) el.querySelector(back)?.focus({ preventScroll: true });
    place();
  }

  /** Over the bar, its right edge on the dock's; it grows upwards. */
  function place() {
    const now = (bar?.querySelector?.(".bxf-hb__dock") ?? bar)?.getBoundingClientRect?.();
    const r = now?.width ? now : rect;
    el.style.left = `${Math.round(Math.max(8, Math.min(r.right - el.offsetWidth, env.innerWidth - el.offsetWidth - 8)))}px`;
    el.style.bottom = `${Math.round(Math.max(8, env.innerHeight - r.top + 10))}px`;
    el.style.maxHeight = `${Math.round(Math.max(200, r.top - 18))}px`;
    el.style.transformOrigin = "100% 100%";
  }

  const grid = async (name, n) => {
    if (n === null) return draw();
    const h = store.view();
    if (h[name] !== n) await act({ type: "grid", rows: h.rows, cols: h.cols, [name]: n });
    draw();
  };
  const CLICK = {
    close: () => box.close(),
    add: async () => { await act({ type: "addTab" }); draw(); el.querySelector(".bxf-hbset__page:last-child input")?.focus(); },
    drop: async (b) => {
      if (tabCount(store.view(), b.dataset.id)) { armed = b.dataset.id; draw(); el.querySelector("[data-act=sure]")?.focus(); return; }
      await act({ type: "removeTab", tab: b.dataset.id });
      draw();
    },
    sure: async (b) => { armed = null; await act({ type: "removeTab", tab: b.dataset.id }); draw(); }
  };
  el.addEventListener("click", async (e) => {
    const s = e.target.closest("[data-step]");
    if (s) return grid(s.dataset.step, numberOf(el.querySelector(`[data-num="${s.dataset.step}"]`), Number(s.dataset.by)));
    const f = e.target.closest("[data-flip]");
    if (f) {
      const i = Number(f.dataset.flip.slice(3));
      const on = f.getAttribute("aria-checked") !== "true";
      f.setAttribute("aria-checked", String(on));
      return act({ type: "orb", index: i, resource: store.view().orbs[i].resource, show: on });
    }
    const b = e.target.closest("[data-act]");
    if (b) return CLICK[b.dataset.act]?.(b);
    if (armed) { armed = null; draw(); }
  });
  el.addEventListener("change", async (e) => {
    const t = e.target;
    if (t.dataset.num) return grid(t.dataset.num, numberOf(t));
    if (t.dataset.page) { await act({ type: "renameTab", tab: t.dataset.page, name: t.value.trim() }); return undefined; }
    if (t.dataset.bar) { const i = Number(t.dataset.bar); await act({ type: "orb", index: i, resource: t.value, show: store.view().orbs[i].show }); return draw(); }
    if ("accent" in t.dataset) await act({ type: "accent", color: t.value });
    return undefined;
  });
  el.addEventListener("input", (e) => { if ("accent" in e.target.dataset) bar?.querySelector(".bxf-hb")?.style.setProperty("--hb-accent", e.target.value); });
  draw();
  return box;
}
