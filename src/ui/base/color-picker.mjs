import { parseHex, hexToHsv, hsvToHex } from "../../core/color-math.mjs";
import { usedColors } from "./used-colors.mjs";

/**
 * Buxa's colour picker (owner 2026-12-12): every colour box in a Buxa window opens this instead of the browser's
 * picker, so a colour is always shown and typed as hex (the browser's own picker starts on RGB and a page cannot
 * change that). Same layout as the browser's: shade square, eyedropper, hue bar, then the hex field, then the colours
 * used in the window.
 * The colour box keeps working as before: while picking it gets `input` events, and `change` once when the picker
 * closes with a new colour. Escape puts the old colour back.
 */
let installed = null;

/** Once per page; every later call does nothing. */
export function installColorPicker(doc = globalThis.document) {
  if (!doc || installed === doc) return;
  installed = doc;
  doc.addEventListener("click", (e) => {
    const input = e.target?.closest?.(".bxf input[type=color]");
    if (!input || input.disabled || input.closest("[data-bxf-colpick]")) return;
    e.preventDefault();
    openColorPicker(input);
  }, true);
}

let open = null;

/** Open the picker for a colour box (closes any other first). */
export function openColorPicker(input) {
  const doc = input.ownerDocument;
  const win = doc.defaultView;
  const again = open?.input === input;
  closeColorPicker();
  if (again) return;
  const L = (k, f) => { const key = `BUXA.ColPick.${k}`; const t = win.game?.i18n?.localize?.(key); return t && t !== key ? t : f; };
  const start = parseHex(input.value) ?? "#000000";
  let hsv = hexToHsv(start);
  const used = usedColors(input.closest(".application") ?? input.closest(".bxf") ?? doc.body, win).filter((c) => c !== start).slice(0, 12);
  doc.body.insertAdjacentHTML("beforeend", `<div class="bxf bxf-colpick" data-bxf-colpick role="dialog" aria-label="${L("Title", "Colour")}">
  <div class="bxf-colpick__sv" data-cp="sv"><i class="bxf-colpick__knob" data-cp-knob="sv"></i></div>
  <div class="bxf-colpick__row">
    ${"EyeDropper" in win ? `<button type="button" class="bxf-colpick__drop" data-cp="drop" aria-label="${L("Dropper", "Pick from the screen")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 4.5l5 5M17 2.5l4.5 4.5-3 3-4.5-4.5zM15.5 8.5L6 18l-2.5.5.5-2.5 9.5-9.5"/></svg></button>` : ""}
    <span class="bxf-colpick__now" data-cp-now></span>
    <div class="bxf-colpick__hue" data-cp="hue"><i class="bxf-colpick__knob" data-cp-knob="hue"></i></div>
  </div>
  <label class="bxf-colpick__hex"><span>${L("Hex", "Hex")}</span><input type="text" spellcheck="false" maxlength="7" data-cp-hex value="${start.toUpperCase()}"></label>
  ${used.length ? `<div class="bxf-colpick__used"><span>${L("Used", "Used here")}</span><div>${used.map((c) => `<button type="button" data-cp-use="${c}" style="--sw:${c}" aria-label="${c.toUpperCase()}"></button>`).join("")}</div></div>` : ""}
</div>`);
  const el = doc.body.lastElementChild;
  const q = (s) => el.querySelector(s);
  const hexBox = q("[data-cp-hex]");

  const paint = (hex, { typed = false } = {}) => {
    q("[data-cp=sv]").style.setProperty("--hue", `hsl(${hsv.h} 100% 50%)`);
    Object.assign(q("[data-cp-knob=sv]").style, { left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` });
    q("[data-cp-knob=hue]").style.left = `${(hsv.h / 360) * 100}%`;
    q("[data-cp-now]").style.background = hex;
    if (!typed) hexBox.value = hex.toUpperCase();
  };
  const set = (hex, opts) => {
    paint(hex, opts);
    if (input.value === hex) return;
    input.value = hex;
    input.dispatchEvent(new win.Event("input", { bubbles: true }));
  };
  const fromHsv = () => set(hsvToHex(hsv));
  const fromHex = (hex, opts) => { hsv = hexToHsv(hex); set(hex, opts); };

  // Drag in the square (shade) or on the bar (hue).
  el.addEventListener("pointerdown", (e) => {
    const area = e.target.closest("[data-cp=sv], [data-cp=hue]");
    if (!area || e.button !== 0) return;
    e.preventDefault();
    area.setPointerCapture?.(e.pointerId);
    const move = (ev) => {
      const r = area.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
      const y = Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height));
      if (area.dataset.cp === "sv") hsv = { ...hsv, s: x, v: 1 - y };
      else hsv = { ...hsv, h: x * 360 };
      fromHsv();
    };
    move(e);
    const up = () => { area.removeEventListener("pointermove", move); area.removeEventListener("pointerup", up); area.removeEventListener("pointercancel", up); };
    area.addEventListener("pointermove", move);
    area.addEventListener("pointerup", up);
    area.addEventListener("pointercancel", up);
  });
  el.addEventListener("click", async (e) => {
    const use = e.target.closest("[data-cp-use]")?.dataset.cpUse;
    if (use) return fromHex(use);
    if (!e.target.closest("[data-cp=drop]")) return;
    try { const r = await new win.EyeDropper().open(); const hex = parseHex(r?.sRGBHex); if (hex) fromHex(hex); } catch { /* cancelled */ }
  });
  hexBox.addEventListener("input", () => { const hex = parseHex(hexBox.value); if (hex) fromHex(hex, { typed: true }); });
  hexBox.addEventListener("blur", () => { hexBox.value = (parseHex(input.value) ?? start).toUpperCase(); });

  const outside = (e) => { if (!el.contains(e.target) && e.target !== input) closeColorPicker(); };
  const keys = (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fromHex(start); closeColorPicker(); }
    else if (e.key === "Enter" && el.contains(e.target)) { e.preventDefault(); e.stopPropagation(); closeColorPicker(); }
  };
  doc.addEventListener("pointerdown", outside, true);
  doc.addEventListener("keydown", keys, true);
  open = {
    input, el,
    close: () => {
      doc.removeEventListener("pointerdown", outside, true);
      doc.removeEventListener("keydown", keys, true);
      el.remove();
      if (input.value !== start) input.dispatchEvent(new win.Event("change", { bubbles: true }));
    }
  };
  paint(start);
  place(el, input, win);
  hexBox.focus();
  hexBox.select();
}

export function closeColorPicker() {
  const o = open;
  open = null;
  o?.close();
}

/** Under the colour box, or above it when there is no room; always on screen. */
function place(el, input, win) {
  const r = input.getBoundingClientRect();
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const left = Math.min(Math.max(8, r.left), win.innerWidth - w - 8);
  const top = r.bottom + 4 + h <= win.innerHeight - 8 ? r.bottom + 4 : Math.max(8, r.top - 4 - h);
  Object.assign(el.style, { left: `${left}px`, top: `${top}px` });
}
