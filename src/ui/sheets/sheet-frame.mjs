import { MODULE_ID } from "../../data/module.mjs";
import { onEscape } from "../base/escape-stack.mjs";
import { ART_FIT, ART_ZOOM, cleanFit, sheetArtOf, sheetArtStyle, withFit, withPicture, zoomAt } from "../../core/looks/sheet-art.mjs";

/**
 * Placing the character's picture on its own sheet (board 136 A; owner 2026-12-26: "às vezes a imagem tem um ângulo
 * ruim"). "Adjust picture" turns the column into the editor: drag moves, the wheel zooms where the pointer is, a small
 * bar turns, flips, changes the picture and resets. The Inventory page has its own placement (and picture, if wanted),
 * because the slots stand around it there. Kept in the actor flag `sheetArt` (core/looks/sheet-art.mjs).
 * deps: { env, gateway, pickImage }
 */
const flagOf = (actor) => actor._source?.flags?.[MODULE_ID]?.sheetArt;

/** The header's `art`: each view's picture and CSS variables. */
export function sheetArtView(actor, { panel = "", dim = 0, gear = true, canSlots = false } = {}) {
  const base = { full: actor.img, panel };
  const view = (v) => { const a = sheetArtOf(flagOf(actor), base, v); return { img: a.img, style: sheetArtStyle(a), dim: v === "gear" && a.img === panel ? dim : 0 }; };
  return { side: view("side"), gear: gear ? view("gear") : null, panel, can: actor.isOwner === true, slots: gear && canSlots };
}

/** The picture's own shape, needed to cover its box without cutting it (known as soon as it has loaded). */
export function measureArt(img) {
  if (!img) return;
  const set = () => { if (img.naturalWidth && img.naturalHeight) img.style.setProperty("--ar", String(img.naturalWidth / img.naturalHeight)); };
  if (img.complete) set(); else img.addEventListener("load", set, { once: true });
}

export function createSheetFrame({ env, gateway, pickImage }) {
  const L = (k) => env.game.i18n.localize(k);
  const viewOf = (sheet) => (sheet.element.querySelector(".bxf-ps__gear.is-active") ? "gear" : "side");
  const box = (sheet, view) => sheet.element.querySelector(`[data-ps-art="${view}"]`);
  const baseOf = (sheet) => ({ full: sheet.actor.img, panel: sheet.element.querySelector("[data-ps-stage]")?.dataset.panel ?? "" });

  function paint(sheet) {
    const s = sheet.bxfFrame;
    const img = box(sheet, s.view)?.querySelector("img");
    if (!img) return;
    for (const [k, v] of Object.entries({ x: s.fit.x, y: s.fit.y, z: s.fit.zoom, t: `${s.fit.rot}deg`, f: s.fit.flip ? -1 : 1 })) img.style.setProperty(`--${k}`, String(v));
    const bar = sheet.element.querySelector(".bxf-ps__frame");
    if (!bar) return;
    bar.querySelector("[data-frame-zoom]").value = String(Math.log2(s.fit.zoom));
    bar.querySelector("[data-frame-turn]").value = String(s.fit.rot);
  }

  function set(sheet, fit) { sheet.bxfFrame.fit = cleanFit(fit); sheet.bxfFrame.changed = true; paint(sheet); }

  /** Zoom around a point of the box (%), its middle by default. */
  function zoomTo(sheet, factor, at = { x: 50, y: 50 }) {
    const el = box(sheet, sheet.bxfFrame.view);
    const r = el.getBoundingClientRect();
    const i = el.querySelector("img").getBoundingClientRect();
    const { fit } = sheet.bxfFrame;
    // Where the picture's middle stands without a move of its own: the zoom is worked out from there.
    const base = { x: ((i.left + i.width / 2 - r.left) / r.width) * 100 - fit.x, y: ((i.top + i.height / 2 - r.top) / r.height) * 100 - fit.y };
    set(sheet, zoomAt(fit, factor, at, base));
  }

  function mount(sheet) {
    const stage = sheet.element.querySelector("[data-ps-stage]");
    if (!stage || stage.querySelector(".bxf-ps__frame")) return;
    sheet.element.classList.add("is-framing");
    const bar = stage.ownerDocument.createElement("div");
    bar.className = "bxf-ps__frame";
    const b = (act, key, cls = "") => `<button type="button" class="bxf-btn${cls}" data-frame="${act}">${L(`BUXA.Sheet.Frame.${key}`)}</button>`;
    const r = (act, key, min, max, step) => `<label><span>${L(`BUXA.Sheet.Frame.${key}`)}</span><input type="range" data-frame-${act} min="${min}" max="${max}" step="${step}"></label>`;
    bar.innerHTML = `<p>${L("BUXA.Sheet.Frame.Hint")}</p>${r("zoom", "Zoom", Math.log2(ART_ZOOM[0]).toFixed(2), Math.log2(ART_ZOOM[1]), 0.01)}${r("turn", "Turn", -180, 180, 1)}<div>${b("pick", "Pick")}${b("flip", "Flip")}${b("reset", "Reset")}${b("done", "Done", " bxf-btn--primary")}</div>`;
    stage.append(bar);
    paint(sheet);
  }

  function open(sheet) {
    const view = viewOf(sheet);
    const a = sheetArtOf(flagOf(sheet.actor), baseOf(sheet), view);
    sheet.bxfFrame = { view, fit: a.fit, changed: false };
    // Escape only leaves the placing, never the sheet with it.
    sheet.bxfFrameOff?.();
    sheet.bxfFrameOff = onEscape(() => { if (!sheet.bxfFrame) return false; cancel(sheet); return true; });
    mount(sheet);
  }

  const leave = (sheet) => {
    sheet.bxfFrameOff?.();
    sheet.bxfFrameOff = null;
    sheet.bxfFrame = null;
    sheet.element?.classList.remove("is-framing");
    sheet.element?.querySelector(".bxf-ps__frame")?.remove();
  };

  /** Ends the editing and keeps the placement (also when the window closes or another tab is opened). */
  async function done(sheet) {
    const s = sheet.bxfFrame;
    if (!s) return;
    const base = baseOf(sheet);
    const ar = Number(box(sheet, s.view)?.querySelector("img")?.style.getPropertyValue("--ar")) || null;
    leave(sheet);
    if (s.changed) await gateway.updateFlag(sheet.actor, "sheetArt", (cur) => withFit(cur, base, s.view, s.fit, ar), { context: { action: "sheet-art" } });
  }

  /** Esc: back to how it was. */
  function cancel(sheet) { leave(sheet); sheet.render({ parts: ["header"] }); }

  async function pick(sheet) {
    const { view } = sheet.bxfFrame;
    const path = await pickImage({ current: sheetArtOf(flagOf(sheet.actor), baseOf(sheet), view).img, allowNone: true, last: true });
    if (typeof path !== "string") return;
    // The new picture starts at its own remembered placement, or the default one.
    const next = withPicture(flagOf(sheet.actor), view, path);
    if (sheet.bxfFrame) sheet.bxfFrame = { view, fit: sheetArtOf(next, baseOf(sheet), view).fit, changed: false };
    await gateway.updateFlag(sheet.actor, "sheetArt", (cur) => withPicture(cur, view, path), { context: { action: "sheet-art" } });
  }

  function wire(sheet) {
    const sc = sheet.bxfScope;
    const doc = sheet.element.ownerDocument;
    // Before the window's own click handling: while it is placed, the picture is not a button.
    sc.listen(sheet.element, "click", (e) => {
      if (e.target.closest?.("[data-ps-frame]")) return sheet.bxfFrame ? done(sheet) : open(sheet);
      if (!sheet.bxfFrame) return;
      const act = e.target.closest?.("[data-frame]")?.dataset.frame;
      if (act === "done") return done(sheet);
      if (act === "pick") return pick(sheet);
      if (act === "flip") return set(sheet, { ...sheet.bxfFrame.fit, flip: !sheet.bxfFrame.fit.flip });
      if (act === "reset") return set(sheet, { ...ART_FIT });
      if (e.target.closest?.("nav [data-bxf-tab]")) return done(sheet);
      if (e.target.closest?.("[data-ps-stage]")) { e.preventDefault(); e.stopPropagation(); }
    }, { capture: true });
    sc.listen(sheet.element, "input", (e) => {
      const d = e.target.dataset;
      if (!sheet.bxfFrame || !d) return;
      if ("frameZoom" in d) zoomTo(sheet, 2 ** Number(e.target.value) / sheet.bxfFrame.fit.zoom);
      if ("frameTurn" in d) set(sheet, { ...sheet.bxfFrame.fit, rot: Number(e.target.value) });
    });
    sc.listen(sheet.element, "wheel", (e) => {
      const el = sheet.bxfFrame && e.target.closest?.("[data-ps-stage]") ? box(sheet, sheet.bxfFrame.view) : null;
      if (!el || e.target.closest(".bxf-ps__frame")) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomTo(sheet, Math.exp(-e.deltaY * 0.0012), { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
    }, { passive: false });
    sc.listen(sheet.element, "pointerdown", (e) => {
      if (!sheet.bxfFrame || e.button !== 0 || !e.target.closest?.("[data-ps-stage]") || e.target.closest(".bxf-ps__frame")) return;
      e.preventDefault();
      e.stopPropagation();
      const r = box(sheet, sheet.bxfFrame.view).getBoundingClientRect();
      const from = { x: e.clientX, y: e.clientY, fit: sheet.bxfFrame.fit };
      const move = (ev) => {
        if (!sheet.bxfFrame) return up();
        set(sheet, { ...sheet.bxfFrame.fit, x: from.fit.x + ((ev.clientX - from.x) / r.width) * 100, y: from.fit.y + ((ev.clientY - from.y) / r.height) * 100 });
      };
      const up = () => { for (const [t, f] of [["pointermove", move], ["pointerup", up], ["pointercancel", up]]) doc.removeEventListener(t, f); };
      for (const [t, f] of [["pointermove", move], ["pointerup", up], ["pointercancel", up]]) doc.addEventListener(t, f);
    }, { capture: true });
  }

  /** After a redraw: pictures measured, and an open editor put back where it was. */
  function afterRender(sheet) {
    for (const img of sheet.element.querySelectorAll("[data-ps-art] img")) measureArt(img);
    if (sheet.bxfFrame) mount(sheet);
  }

  return { wire, afterRender, done };
}
