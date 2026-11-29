import { richText, LIST_MARKS } from "../../core/items/rich-text.mjs";
import { paintRange, insertStyled } from "../../core/items/rich-paint.mjs";

/**
 * Writing tools for every text box marked `data-rich` in a Buxa window (board 88 A; owner 2026-11-28):
 * a toolbar (bold, italic, list, divider, colour, font, the paint pencil, the kit), a "Shows as" line under the box,
 * and the kit: a panel beside the window whose pieces are clicked or dragged into the text.
 * Colour / font: with text selected they colour it; with nothing selected what is typed next gets it. With the pencil
 * on, every drag over the text paints it in the chosen colour and font.
 * Edits fire "input" on the box, so each window saves them its usual way.
 */
const SWATCHES = ["#e05a5a", "#e0a94a", "#e8d46a", "#58b368", "#4ec9c0", "#5aa0e0", "#b07ae0", "#e07ab8", "#ffffff", "#9aa3b5"];
const SYMBOLS = ["★", "☆", "✦", "❖", "◆", "♦", "♥", "⚔", "🛡", "☠", "⚡", "🔥", "❄", "☀", "☾", "✓", "✗", "→", "∞", "⚜"];
const BASE_FONTS = ["Barlow", "Barlow Condensed"];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const L = (k, fallback) => { const v = globalThis.game?.i18n?.localize?.(`BUXA.Text.${k}`); return v && v !== `BUXA.Text.${k}` ? v : fallback; };

/** Fonts the GM can pick: Foundry's own font list plus Buxa's. */
export function fontNames() {
  const defs = Object.keys(globalThis.CONFIG?.fontDefinitions ?? {});
  return [...new Set([...BASE_FONTS, ...defs])].filter((f) => /^[A-Za-z0-9 _-]{1,40}$/.test(f)).sort((a, b) => a.localeCompare(b));
}

/** The same HTML the card partial draws (templates/rich-text.hbs), for the live "Shows as". */
export function richHtml(text) {
  return richText(text, { track: true }).map((b) => {
    if (b.kind === "hr") return `<span class="bxf-rich__hr is-${b.variant}" role="separator">${b.glyphs ? `<span>${esc(b.glyphs)}</span>` : ""}</span>`;
    if (b.kind === "gap") return `<span class="bxf-rich__gap"></span>`;
    const runs = b.runs.map((r) => {
      let t = esc(r.text);
      if (r.italic) t = `<em>${t}</em>`;
      if (r.bold) t = `<strong>${t}</strong>`;
      return `<span data-at="${r.at}"${r.css ? ` style="${esc(r.css)}"` : ""}>${t}</span>`;
    }).join("");
    return `<span class="bxf-rich__${b.kind}${b.mark ? " has-mark" : ""}"${b.mark ? ` data-mark="${esc(b.mark)}"` : ""}>${runs}</span>`;
  }).join("");
}

const toolbar = (fonts) => `<div class="bxf-wt" data-wt-bar>
  <button type="button" class="bxf-wt__b" data-wt="bold" aria-label="${esc(L("Bold", "Bold"))}"><b>B</b></button>
  <button type="button" class="bxf-wt__b" data-wt="italic" aria-label="${esc(L("Italic", "Italic"))}"><span class="bxf-wt__it">I</span></button>
  <button type="button" class="bxf-wt__b" data-wt="list">• ${esc(L("List", "List"))}</button>
  <button type="button" class="bxf-wt__b" data-wt="divider">— ${esc(L("Divider", "Divider"))}</button>
  <span class="bxf-wt__sw">${SWATCHES.slice(0, 6).map((c) => `<button type="button" class="bxf-wt__c" data-wt="color" data-v="${c}" style="--sw:${c}" aria-label="${c}"></button>`).join("")}<label class="bxf-wt__c is-pick" aria-label="${esc(L("OwnColor", "Own colour"))}">+<input type="color" data-wt-own value="#e05a5a"></label><button type="button" class="bxf-wt__c is-none" data-wt="clear" aria-label="${esc(L("Clear", "Plain again"))}">✕</button></span>
  <select class="bxf-wt__font" data-wt-font aria-label="${esc(L("Font", "Font"))}"><option value="">${esc(L("Font", "Font"))}</option>${fonts.map((f) => `<option value="${esc(f)}" style="font-family:'${esc(f)}'">${esc(f)}</option>`).join("")}</select>
  <button type="button" class="bxf-wt__b bxf-wt__pen" data-wt="pen" aria-pressed="false" aria-label="${esc(L("Pen", "Paint by dragging"))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l4-1 11-11-3-3L5 16zM14 6l3 3"/></svg><span class="bxf-wt__now"></span></button>
  <button type="button" class="bxf-wt__b bxf-wt__erase" data-wt="erase" aria-pressed="false" aria-label="${esc(L("Erase", "Erase colours by dragging"))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 20h12M5 15l9-9 5 5-9 9H8z M10 10l5 5"/></svg></button>
  <button type="button" class="bxf-wt__b bxf-wt__kitbtn" data-wt="kit">${esc(L("Kit", "More"))} ▸</button>
</div>`;

const chip = (snippet, label, extra = "") => `<button type="button" class="bxf-wkit__chip" draggable="true" data-snip="${esc(snippet)}"${extra}>${label}</button>`;
const kitHtml = (fonts) => `<div class="bxf bxf-wkit" data-wt-kit>
  <div class="bxf-wkit__head"><b>${esc(L("KitTitle", "Formatting"))}</b><span>${esc(L("KitHint", "Click or drag into the text"))}</span><button type="button" class="bxf-wkit__x" data-wt="kitClose" aria-label="${esc(L("Close", "Close"))}">✕</button></div>
  <div class="bxf-wkit__cap">${esc(L("Lists", "Lists"))}</div><div class="bxf-wkit__row">${LIST_MARKS.map((m) => chip(`\n${m} `, `${m} ${esc(L("Item", "item"))}`)).join("")}</div>
  <div class="bxf-wkit__cap">${esc(L("Dividers", "Dividers"))}</div><div class="bxf-wkit__row">
    ${chip("\n---\n", `<span class="bxf-wkit__ln"></span>`)}${chip("\n===\n", `<span class="bxf-wkit__ln is-double"></span>`)}${["✦", "◆", "★", "❖", "·"].map((g) => chip(`\n${g} ${g} ${g}\n`, `${g} ${g} ${g}`)).join("")}</div>
  <div class="bxf-wkit__cap">${esc(L("Text", "Text"))}</div><div class="bxf-wkit__row">
    ${chip("\n# ", `<b class="bxf-wkit__title">${esc(L("Title", "Title"))}</b>`)}${chip("**text**", `<b>${esc(L("Bold", "Bold"))}</b>`)}${chip("*text*", `<i>${esc(L("Italic", "Italic"))}</i>`)}${chip("\n\n", esc(L("Gap", "Empty line")))}</div>
  <div class="bxf-wkit__cap">${esc(L("Symbols", "Symbols"))}</div><div class="bxf-wkit__row">${SYMBOLS.map((s) => chip(s, s, ' data-sym="1"')).join("")}</div>
  <div class="bxf-wkit__cap">${esc(L("Colours", "Colours"))}</div><div class="bxf-wkit__row">${SWATCHES.map((c) => `<button type="button" class="bxf-wt__c is-big" data-wt="color" data-v="${c}" style="--sw:${c}" aria-label="${c}"></button>`).join("")}</div>
  <div class="bxf-wkit__cap">${esc(L("Fonts", "Fonts"))}</div><div class="bxf-wkit__fonts">${fonts.map((f) => `<button type="button" class="bxf-wkit__font" data-wt="font" data-v="${esc(f)}" style="font-family:'${esc(f)}'">${esc(f)}</button>`).join("")}</div>
</div>`;

/** Put the toolbar and the "Shows as" around every new rich box (called after each render). */
export function enhanceTextBoxes(root) {
  if (!root) return;
  const fonts = fontNames();
  for (const box of root.querySelectorAll("textarea[data-rich]")) {
    if (box.previousElementSibling?.matches?.("[data-wt-bar]")) { refresh(box); continue; }
    box.insertAdjacentHTML("beforebegin", toolbar(fonts));
    box.insertAdjacentHTML("afterend", `<div class="bxf-wt__out" data-wt-out><span class="bxf-wt__cap">${esc(L("ShowsAs", "Shows as"))}<em class="bxf-wt__penhint">${esc(L("PenHint", "drag over the words to paint them"))}</em><em class="bxf-wt__erasehint">${esc(L("EraseHint", "drag over the words to make them plain"))}</em></span><div class="bxf-rich"></div></div>`);
    refresh(box);
  }
}

function refresh(box) {
  const out = box.nextElementSibling?.matches?.("[data-wt-out]") ? box.nextElementSibling : null;
  if (!out) return;
  const html = richHtml(box.value);
  out.hidden = !box.value.trim();
  out.querySelector(".bxf-rich").innerHTML = html;
}

/** Delegated listeners on a window (once, at first render). scope: the window's lifecycle scope. */
export function wireTextTools(root, scope) {
  const state = { box: null, color: null, font: null, pen: false, erase: false, kit: null };
  const boxOf = (el) => el?.closest?.("[data-wt-bar]")?.nextElementSibling?.matches?.("textarea[data-rich]") ? el.closest("[data-wt-bar]").nextElementSibling : null;
  const write = (box, next) => {
    box.value = next.text;
    box.focus();
    box.setSelectionRange(next.start, next.end);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const insert = (box, snippet) => {
    if (!box) return;
    const s = box.selectionStart ?? box.value.length;
    const e = box.selectionEnd ?? s;
    let snip = snippet;
    // A line piece at the very start, or right after a line break, needs no extra break before it.
    if (snip.startsWith("\n") && (s === 0 || box.value[s - 1] === "\n")) snip = snip.slice(1);
    const caret = snip.includes("text") ? s + snip.indexOf("text") : s + snip.length;
    write(box, { text: box.value.slice(0, s) + snip + box.value.slice(e), start: caret, end: snip.includes("text") ? caret + 4 : caret });
  };
  const wrap = (box, before, after = before) => {
    const s = box.selectionStart; const e = box.selectionEnd;
    const v = box.value;
    write(box, { text: v.slice(0, s) + before + v.slice(s, e) + after + v.slice(e), start: s + before.length, end: e + before.length });
  };
  /** What the pencil / a swatch puts on: the chosen colour and font, or (none chosen) plain again. */
  const styleNow = () => (!state.erase && (state.color || state.font) ? { ...(state.color ? { color: state.color } : {}), ...(state.font ? { font: state.font } : {}) } : { clear: true });
  /** Colour the box's selected words (painting again replaces; marks never stack). */
  const paint = (box, style = styleNow()) => {
    if (!box || box.selectionStart === box.selectionEnd) return;
    write(box, paintRange(box.value, box.selectionStart, box.selectionEnd, style));
  };
  const showNow = () => {
    for (const bar of root.querySelectorAll("[data-wt-bar]")) {
      const pen = bar.querySelector(".bxf-wt__pen");
      pen?.setAttribute("aria-pressed", String(state.pen));
      pen?.classList.toggle("is-on", state.pen);
      const er = bar.querySelector(".bxf-wt__erase");
      er?.setAttribute("aria-pressed", String(state.erase));
      er?.classList.toggle("is-on", state.erase);
      const now = bar.querySelector(".bxf-wt__now");
      if (now) { now.style.background = state.color ?? "transparent"; now.classList.toggle("is-erase", !state.color && !state.font); }
      for (const c of bar.querySelectorAll("[data-wt=color]")) c.classList.toggle("is-on", c.dataset.v === state.color);
      const sel = bar.querySelector("[data-wt-font]");
      if (sel) sel.value = state.font ?? "";
    }
    for (const c of state.kit?.querySelectorAll("[data-wt=color], [data-wt=font]") ?? []) c.classList.toggle("is-on", c.dataset.v === (c.dataset.wt === "color" ? state.color : state.font));
  };
  const choose = (kind, value, box, toggle = true) => {
    state[kind] = !value || (toggle && state[kind] === value) ? null : value;
    showNow();
    if (!box || !state[kind]) return;
    // Words selected in the box: colour them now. Otherwise the choice stays on: what you type next gets it,
    // and the pencil paints with it.
    if (box.selectionStart !== box.selectionEnd) paint(box, kind === "font" ? { font: value } : { color: value });
  };

  const closeKit = () => { state.kit?.remove(); state.kit = null; };
  const openKit = () => {
    if (state.kit) return closeKit();
    document.body.insertAdjacentHTML("beforeend", kitHtml(fontNames()));
    state.kit = document.body.lastElementChild;
    const r = (root.closest?.(".application") ?? root).getBoundingClientRect();
    const w = 280;
    const left = r.right + 8 + w <= window.innerWidth ? r.right + 8 : Math.max(8, r.left - w - 8);
    Object.assign(state.kit.style, { left: `${left}px`, top: `${Math.max(8, r.top)}px`, maxHeight: `${Math.min(window.innerHeight - 16, Math.max(320, r.height))}px` });
    state.kit.addEventListener("mousedown", (e) => { if (e.target.closest("button")) e.preventDefault(); });
    state.kit.addEventListener("click", onClick);
    state.kit.addEventListener("dragstart", (e) => {
      const c = e.target.closest?.("[data-snip]");
      if (!c) return;
      e.dataTransfer.setData("text/plain", c.dataset.snip);
      e.dataTransfer.effectAllowed = "copy";
    });
    showNow();
    return undefined;
  };

  function onClick(e) {
    const snip = e.target.closest?.("[data-snip]");
    if (snip && state.kit?.contains(snip)) return insert(state.box, snip.dataset.snip);
    const b = e.target.closest?.("[data-wt]");
    if (!b) return undefined;
    const box = boxOf(b) ?? state.box;
    if (box) state.box = box;
    switch (b.dataset.wt) {
      case "bold": return box && wrap(box, "**");
      case "italic": return box && wrap(box, "*");
      case "list": return box && insert(box, "\n• ");
      case "divider": return box && insert(box, "\n---\n");
      case "color": return choose("color", b.dataset.v, box);
      case "font": return choose("font", b.dataset.v, box);
      case "clear": state.color = null; state.font = null; showNow(); return box ? paint(box, { clear: true }) : undefined;
      case "pen": case "erase": {
        // Pencil and eraser: one at a time; either one paints on "Shows as".
        const k = b.dataset.wt;
        const on = !state[k];
        state.pen = false; state.erase = false; state[k] = on;
        showNow();
        for (const o of root.querySelectorAll("[data-wt-out]")) { o.classList.toggle("is-pen", state.pen || state.erase); o.classList.toggle("is-erase", state.erase); }
        return undefined;
      }
      case "kit": return openKit();
      case "kitClose": return closeKit();
      default: return undefined;
    }
  }

  // Toolbar buttons keep the text box's selection.
  scope.listen(root, "mousedown", (e) => { if (e.target.closest?.("[data-wt-bar] button")) e.preventDefault(); });
  scope.listen(root, "click", onClick);
  scope.listen(root, "focusin", (e) => { if (e.target.matches?.("textarea[data-rich]")) state.box = e.target; });
  scope.listen(root, "input", (e) => { if (e.target.matches?.("textarea[data-rich]")) refresh(e.target); });
  scope.listen(root, "change", (e) => {
    if (e.target.matches?.("[data-wt-font]")) { const box = boxOf(e.target) ?? state.box; e.stopPropagation(); choose("font", e.target.value, box, false); }
    if (e.target.matches?.("[data-wt-own]")) { const box = boxOf(e.target) ?? state.box; e.stopPropagation(); choose("color", e.target.value.toLowerCase(), box, false); }
  });
  // Typing with a colour or font chosen (and nothing selected): the typed letters get it.
  scope.listen(root, "beforeinput", (e) => {
    const box = e.target.matches?.("textarea[data-rich]") ? e.target : null;
    if (!box || state.pen || state.erase || (!state.color && !state.font) || e.inputType !== "insertText" || !e.data || box.selectionStart !== box.selectionEnd) return;
    e.preventDefault();
    const r = insertStyled(box.value, box.selectionStart, e.data, { color: state.color, font: state.font });
    write(box, { text: r.text, start: r.caret, end: r.caret });
  });

  // The pencil paints on "Shows as" (owner 2026-11-28): press, drag over the words, the colour shows while you drag;
  // letting go keeps it. No codes, no selection hiding the colour.
  const drag = { box: null, out: null, from: null, to: null, text: "" };
  const rawAt = (x, y) => {
    const range = document.caretRangeFromPoint?.(x, y);
    const node = range?.startContainer;
    const run = (node?.nodeType === 3 ? node.parentElement : node)?.closest?.("[data-at]");
    if (!run) return null;
    let off = range.startOffset;
    // The offset counts inside the text node; a run holds one text node (inside <strong>/<em> when bold/italic).
    if (node.nodeType !== 3) off = 0;
    return Number(run.dataset.at) + off;
  };
  const showDrag = () => {
    if (drag.from === null || drag.to === null) return;
    const next = paintRange(drag.box.value, drag.from, drag.to, styleNow());
    drag.text = next.text;
    drag.out.querySelector(".bxf-rich").innerHTML = richHtml(next.text);
  };
  scope.listen(root, "pointerdown", (e) => {
    const out = e.target.closest?.("[data-wt-out]");
    if (!out || !(state.pen || state.erase) || e.button !== 0) return;
    const box = out.previousElementSibling?.matches?.("textarea[data-rich]") ? out.previousElementSibling : null;
    const at = rawAt(e.clientX, e.clientY);
    if (!box || at === null) return;
    e.preventDefault();
    Object.assign(drag, { box, out, from: at, to: at, text: box.value });
    out.setPointerCapture?.(e.pointerId);
  });
  scope.listen(root, "pointermove", (e) => {
    if (!drag.box) return;
    const at = rawAt(e.clientX, e.clientY);
    if (at === null || at === drag.to) return;
    drag.to = at;
    showDrag();
  });
  const endDrag = () => {
    if (!drag.box) return;
    const { box, text } = drag;
    Object.assign(drag, { box: null, out: null, from: null, to: null, text: "" });
    if (text !== box.value) { box.value = text; box.dispatchEvent(new Event("input", { bubbles: true })); }
    else refresh(box);
  };
  scope.listen(root, "pointerup", endDrag);
  scope.listen(root, "pointercancel", endDrag);
  scope.add?.(closeKit);
}
