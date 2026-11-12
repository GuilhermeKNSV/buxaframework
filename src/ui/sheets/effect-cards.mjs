import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { placeCards } from "../../core/effects/display.mjs";
import { wireItemTooltip } from "../base/item-tooltip.mjs";

const HEADER = ".bxf-ps__head";

/**
 * The effect cards beside an open Buxa actor sheet (M5-7; spec effects R28, R38, R40–R42; design m5/EffectCards).
 * One column per sheet, drawn on the page next to the window: placed by core `placeCards`, following the sheet when
 * it moves, resizes, comes to the front or is minimised; cards are changed in place, new ones slide in, removed
 * ones slide out (CSS; none under reduced motion).
 * deps: { env, view(actor) → { cards, count }, settings() → { show, side, size }, tip(actor, id) → Promise<html|null>,
 *         open(actor, id), remove(sheet, id) → Promise<boolean>, keyRemove(sheet, id) }
 */
export function createEffectCards({ env, view, settings, tip, open, remove, keyRemove }) {
  const columns = new WeakMap();
  const render = (data) => env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/effects/cards.hbs`, data);
  const reduced = () => env.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  const live = (el) => [...el.querySelectorAll("[data-fx-card]:not(.is-out)")];

  function wire(sheet) {
    const doc = sheet.element.ownerDocument;
    const el = doc.createElement("div");
    el.className = "bxf bxf-fxcards";
    el.hidden = true;
    doc.body.append(el);
    columns.set(sheet, { el, token: 0, count: 0 });
    const sc = sheet.bxfScope;
    sc.add(() => { el.remove(); columns.delete(sheet); });
    sc.listen(doc.defaultView, "resize", () => place(sheet));

    sc.listen(el, "click", async (e) => {
      const card = e.target.closest?.("[data-fx-card]");
      if (!card || card.classList.contains("is-out")) return;
      const x = e.target.closest("[data-fx-card-remove]");
      if (!x) return open(sheet.actor, card.dataset.fxCard);
      if (x.disabled) return;
      // R42: off while it runs; back on when it failed (the reason is shown by `remove`).
      x.disabled = true;
      card.classList.add("is-busy");
      if (!(await remove(sheet, card.dataset.fxCard)) && card.isConnected) { x.disabled = false; card.classList.remove("is-busy"); }
    });
    sc.listen(el, "keydown", (e) => {
      const card = e.target.closest?.("[data-fx-card]");
      if (!card || e.target !== card) return;
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(sheet.actor, card.dataset.fxCard); }
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); keyRemove(sheet, card.dataset.fxCard); }
    });
    // A compact card has no room for words, and a long name is cut on a full one: both show the chip's hover card.
    const cut = (card) => { const name = card.querySelector(".bxf-fxcard__text b"); return name ? name.scrollWidth > name.clientWidth : false; };
    wireItemTooltip(el, {
      scope: sc, selector: "[data-fx-card]", delay: 250,
      build: async (card) => (!card.classList.contains("is-out") && (el.dataset.compact === "true" || cut(card)) ? tip(sheet.actor, card.dataset.fxCard) : null)
    });
  }

  function leave(card) {
    if (reduced()) return card.remove();
    card.classList.add("is-out");
    card.removeAttribute("tabindex");
    card.addEventListener("animationend", () => card.remove(), { once: true });
    env.setTimeout(() => card.remove(), 400);
  }

  /** Redraw after the sheet rendered: unchanged cards are not touched (R41). */
  async function refresh(sheet) {
    const st = columns.get(sheet);
    if (!st) return;
    const mode = settings().show;
    const token = ++st.token;
    const data = mode === "off" || mode === "strip" ? { cards: [], count: 0 } : view(sheet.actor);
    // Decide "cards or strip" at once, before the cards are drawn: the strip never flashes when a sheet opens.
    st.count = data.count;
    place(sheet);
    const html = await render(data);
    if (token !== st.token || !st.el.isConnected) return;
    const tpl = st.el.ownerDocument.createElement("template");
    tpl.innerHTML = html;
    const next = [...tpl.content.querySelectorAll("[data-fx-card]")];
    const ids = new Set(next.map((n) => n.dataset.fxCard));
    const current = new Map();
    for (const card of live(st.el)) {
      if (ids.has(card.dataset.fxCard)) current.set(card.dataset.fxCard, card);
      else leave(card);
    }
    for (const n of next) {
      const cur = current.get(n.dataset.fxCard);
      if (!cur) {
        n.classList.add("is-in");
        n.addEventListener("animationend", () => n.classList.remove("is-in"), { once: true });
        st.el.append(n);
      } else if (cur.dataset.sig !== n.dataset.sig) {
        cur.className = n.className;
        cur.style.cssText = n.style.cssText;
        cur.dataset.sig = n.dataset.sig;
        cur.setAttribute("aria-label", n.getAttribute("aria-label"));
        cur.replaceChildren(...n.childNodes);
      }
    }
    st.count = next.length;
    place(sheet);
  }

  /** Put the column where there is room, or hide it (then the strip shows the effects). */
  function place(sheet) {
    const st = columns.get(sheet);
    const root = sheet.element;
    if (!st || !root) return;
    const { show, side, size } = settings();
    let p = { show: false };
    if (root.isConnected && !sheet.minimized && st.count > 0 && show !== "off" && show !== "strip") {
      const r = root.getBoundingClientRect();
      const head = root.querySelector(HEADER)?.getBoundingClientRect();
      p = placeCards({
        sheet: { left: r.left, top: r.top, width: r.width, height: r.height },
        viewport: { width: root.ownerDocument.defaultView.innerWidth },
        header: head ? head.bottom - r.top : 0, count: st.count, side, size
      });
    }
    // The strip reads this in "Automatic": it hides while the cards are beside the sheet.
    if (!sheet.minimized) root.dataset.fxCards = p.show ? "on" : "off";
    st.el.hidden = !p.show;
    if (!p.show) return;
    Object.assign(st.el.style, { left: `${p.left}px`, top: `${p.top}px`, width: `${p.width}px`, maxHeight: `${p.height}px`, zIndex: root.style.zIndex });
    st.el.style.setProperty("--cols", String(p.columns));
    st.el.dataset.side = p.side;
    st.el.dataset.compact = String(p.compact);
    st.el.dataset.scroll = String(p.scroll);
  }

  return { wire, refresh, place };
}
