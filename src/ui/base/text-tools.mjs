import { richText, LIST_MARKS, markColor } from "../../core/items/rich-text.mjs";
import { paintRange, insertStyled, wordRange, styleModel, alignLines } from "../../core/items/rich-paint.mjs";
import { ANIMATED_RARITIES, isAnimated, RARITIES } from "../../core/rarity.mjs";
import { usedColors } from "./used-colors.mjs";
import { esc } from "../../core/html.mjs";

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
const L = (k, fallback) => { const v = globalThis.game?.i18n?.localize?.(`BUXA.Text.${k}`); return v && v !== `BUXA.Text.${k}` ? v : fallback; };

/** Fonts the GM can pick: Foundry's own font list plus Buxa's. */
export function fontNames() {
  const defs = Object.keys(globalThis.CONFIG?.fontDefinitions ?? {});
  return [...new Set([...BASE_FONTS, ...defs])].filter((f) => /^[A-Za-z0-9 _-]{1,40}$/.test(f)).sort((a, b) => a.localeCompare(b));
}

/** The same HTML the card partial draws (templates/rich-text.hbs), for the live "Shows as". */
export function richHtml(text) {
  return richText(text, { track: true }).map((b) => {
    const line = b.line === undefined ? "" : ` data-line="${b.line}" data-len="${b.len}"`;
    if (b.kind === "hr") return `<span class="bxf-rich__hr is-${b.variant}" role="separator"${line}${b.css ? ` style="${esc(b.css)}"` : ""}>${b.glyphs ? `<span>${esc(b.glyphs)}</span>` : ""}</span>`;
    if (b.kind === "gap") return `<span class="bxf-rich__gap"></span>`;
    const runs = b.runs.map((r) => {
      let t = esc(r.text);
      if (r.italic) t = `<em>${t}</em>`;
      if (r.bold) t = `<strong>${t}</strong>`;
      return `<span data-at="${r.at}"${r.rarity ? ` class="bxf-rich__r is-${r.rarity}"` : ""}${r.css ? ` style="${esc(r.css)}"` : ""}>${t}</span>`;
    }).join("");
    return `<span class="bxf-rich__${b.kind}${b.mark ? " has-mark" : ""}"${b.kind === "li" ? line : ""}${b.mark ? ` data-mark="${esc(b.mark)}"` : ""}${b.css ? ` style="${esc(b.css)}"` : ""}>${runs}</span>`;
  }).join("");
}

// Owner 2026-12-13: "center or move the text left right center": the lines a selection touches (or, with nothing being
// written, the lines dragged over on the card) are aligned.
const ALIGN_NAMES = { l: "Left", c: "Centre", r: "Right", j: "Justify" };
const ALIGN_BTNS = [["l", "M4 6h16M4 10h10M4 14h16M4 18h10"], ["c", "M4 6h16M7 10h10M4 14h16M7 18h10"], ["r", "M4 6h16M10 10h10M4 14h16M10 18h10"], ["j", "M4 6h16M4 10h16M4 14h16M4 18h16"]];
/** A colour value's swatch colour (a rarity's is its live colour). */
const swCss = (c) => markColor(c) ?? "transparent";

// Owner 2026-12-12: bold, italic, list and divider moved into More; colours are the basic ones plus a colour button
// (any colour, the last 10 used, pins).
const toolbar = (fonts) => `<div class="bxf-wt" data-wt-bar>
  <span class="bxf-wt__sw">${SWATCHES.slice(0, 6).map((c) => `<button type="button" class="bxf-wt__c" data-wt="color" data-v="${c}" style="--sw:${c}" aria-label="${c}"></button>`).join("")}<button type="button" class="bxf-wt__c is-pick" data-wt="colors" aria-expanded="false" aria-label="${esc(L("MoreColors", "More colours"))}"><span class="bxf-wt__more"></span></button><button type="button" class="bxf-wt__c is-none" data-wt="clear" aria-label="${esc(L("Clear", "Plain again"))}">✕</button></span>
  <select class="bxf-wt__font" data-wt-font aria-label="${esc(L("Font", "Font"))}"><option value="">${esc(L("Font", "Font"))}</option>${fonts.map((f) => `<option value="${esc(f)}" style="font-family:'${esc(f)}'">${esc(f)}</option>`).join("")}</select>
  <button type="button" class="bxf-wt__b bxf-wt__pen" data-wt="pen" aria-pressed="false" aria-label="${esc(L("Pen", "Paint by dragging"))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l4-1 11-11-3-3L5 16zM14 6l3 3"/></svg><span class="bxf-wt__now"></span></button>
  <button type="button" class="bxf-wt__b bxf-wt__erase" data-wt="erase" aria-pressed="false" aria-label="${esc(L("Erase", "Erase colours by dragging"))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 20h12M5 15l9-9 5 5-9 9H8z M10 10l5 5"/></svg></button>
  <span class="bxf-wt__al">${ALIGN_BTNS.map(([v, d]) => `<button type="button" class="bxf-wt__b" data-wt="align" data-v="${v}" aria-pressed="false" aria-label="${esc(L(`Align${v}`, ALIGN_NAMES[v]))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg></button>`).join("")}</span>
  <button type="button" class="bxf-wt__b bxf-wt__kitbtn" data-wt="kit">${esc(L("Kit", "More"))} ▸</button>
</div>`;

const chip = (snippet, label, extra = "") => `<button type="button" class="bxf-wkit__chip" draggable="true" data-snip="${esc(snippet)}"${extra}>${label}</button>`;
const kitHtml = () => `<div class="bxf bxf-wkit" data-wt-kit>
  <div class="bxf-wkit__head"><b>${esc(L("KitTitle", "Formatting"))}</b><span>${esc(L("KitHint", "Click or drag into the text"))}</span><button type="button" class="bxf-wkit__x" data-wt="kitClose" aria-label="${esc(L("Close", "Close"))}">✕</button></div>
  <div class="bxf-wkit__cap">${esc(L("Lists", "Lists"))}</div><div class="bxf-wkit__row">${LIST_MARKS.map((m) => chip(`\n${m} `, `${m} ${esc(L("Item", "item"))}`)).join("")}</div>
  <div class="bxf-wkit__cap">${esc(L("Dividers", "Dividers"))}</div><div class="bxf-wkit__row">
    ${chip("\n---\n", `<span class="bxf-wkit__ln"></span>`)}${chip("\n===\n", `<span class="bxf-wkit__ln is-double"></span>`)}${["✦", "◆", "★", "❖", "·"].map((g) => chip(`\n${g} ${g} ${g}\n`, `${g} ${g} ${g}`)).join("")}</div>
  <div class="bxf-wkit__cap">${esc(L("Text", "Text"))}</div><div class="bxf-wkit__row">
    ${chip("\n# ", `<b class="bxf-wkit__title">${esc(L("Title", "Title"))}</b>`)}${chip("**text**", `<b>${esc(L("Bold", "Bold"))}</b>`)}${chip("*text*", `<i>${esc(L("Italic", "Italic"))}</i>`)}${chip("\n\n", esc(L("Gap", "Empty line")))}</div>
  <div class="bxf-wkit__cap">${esc(L("Symbols", "Symbols"))}</div><div class="bxf-wkit__row">${SYMBOLS.map((s) => chip(s, s, ' data-sym="1"')).join("")}</div>
</div>`;

/**
 * The colour history (owner 2026-12-12): the last 10 colours used, newest first, kept on this computer. A pinned colour
 * keeps its place; when all 10 are taken the oldest unpinned one makes room.
 */
const HISTORY_KEY = "bxf-color-history";
const HISTORY_MAX = 10;
const HEX = /^#[0-9a-f]{6}$/;
export function readHistory(raw) {
  let list;
  try { list = JSON.parse(raw ?? "[]"); } catch { list = []; }
  return (Array.isArray(list) ? list : []).filter((h) => HEX.test(h?.c ?? "")).map((h) => ({ c: h.c, pin: h.pin === true })).filter((h, i, a) => a.findIndex((x) => x.c === h.c) === i).slice(0, HISTORY_MAX);
}
export function useColor(list, c) {
  if (!HEX.test(c)) return list;
  const at = list.findIndex((h) => h.c === c);
  if (at >= 0) return list[at].pin ? list : [{ c, pin: false }, ...list.filter((_, i) => i !== at)];
  const next = [{ c, pin: false }, ...list];
  if (next.length <= HISTORY_MAX) return next;
  const drop = next.map((h) => h.pin).lastIndexOf(false);
  return drop < 0 ? list : next.filter((_, i) => i !== drop);
}
export const togglePin = (list, c) => (list.some((h) => h.c === c) ? list.map((h) => (h.c === c ? { ...h, pin: !h.pin } : h)) : useColor(list, c).map((h) => (h.c === c ? { ...h, pin: true } : h)));
const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const loadHistory = () => readHistory(storage()?.getItem(HISTORY_KEY));
const saveHistory = (list) => { try { storage()?.setItem(HISTORY_KEY, JSON.stringify(list)); } catch { /* private mode */ } };
const swatch = (c, now, pin = false, label = c) => `<button type="button" class="bxf-wt__c${pin ? " is-pinned" : ""}${c === now ? " is-on" : ""}" data-wt="color" data-v="${c}" style="--sw:${swCss(c)}" aria-label="${esc(label)}"></button>`;
const rarityName = (id) => { const v = globalThis.game?.i18n?.localize?.(`BUXA.Rarity.${id}`); return v && v !== `BUXA.Rarity.${id}` ? v : id; };
const rarityPick = (id, now) => `<button type="button" class="bxf-wt__rar${now === `r:${id}` ? " is-on" : ""}" data-wt="color" data-v="r:${id}"><span class="bxf-rich__r is-${id}"${isAnimated(id) ? "" : ` style="color:var(--bxf-rarity-${id}-name)"`}>${esc(rarityName(id))}</span></button>`;
const popHtml = (now, used = []) => {
  const list = loadHistory();
  const pinned = list.some((h) => h.c === now && h.pin);
  return `<label class="bxf-wt__any"><input type="color" data-wt-own value="${/^#[0-9a-f]{6}$/.test(now ?? "") ? now : "#e05a5a"}"><span>${esc(L("AnyColor", "Any colour…"))}</span></label>
    <span class="bxf-wt__cap">${esc(L("Rarities", "Rarities"))}</span>
    <span class="bxf-wt__recent is-rar">${RARITIES.map((id) => rarityPick(id, now)).join("")}</span>
    <details class="bxf-wt__anim"${isAnimated(now?.slice(2)) ? " open" : ""}><summary>${esc(L("Animated", "Animated"))}</summary><span class="bxf-wt__recent is-rar">${ANIMATED_RARITIES.map((id) => rarityPick(id, now)).join("")}</span></details>
    <span class="bxf-wt__cap">${esc(L("Recent", "Recent"))}</span>
    <span class="bxf-wt__recent">${list.length ? list.map((h) => swatch(h.c, now, h.pin)).join("") : `<em>${esc(L("NoRecent", "Colours you use show here."))}</em>`}</span>
    ${used.length ? `<span class="bxf-wt__cap">${esc(L("Used", "Used here"))}</span><span class="bxf-wt__recent is-used">${used.map((c) => swatch(c, now)).join("")}</span>` : ""}
    <button type="button" class="bxf-wt__pin${pinned ? " is-on" : ""}" data-wt="pin" aria-pressed="${pinned}" ${now ? "" : "disabled"}><i class="fa-solid fa-thumbtack" inert></i> ${esc(L(pinned ? "Unpin" : "Pin", pinned ? "Unpin this colour" : "Pin this colour"))}</button>`;
};

/** Put the toolbar and the "Shows as" around every new rich box (called after each render). */
export function enhanceTextBoxes(root) {
  if (!root) return;
  const fonts = fontNames();
  for (const box of root.querySelectorAll("textarea[data-rich]")) {
    // Board 118 A: a bare box only holds the text something else paints on (no toolbar); a no-out box has the
    // toolbar but no "Shows as" (Configure's preview card is where it shows).
    if (box.hasAttribute("data-wt-bare")) continue;
    if (box.previousElementSibling?.matches?.("[data-wt-bar]")) { refresh(box); continue; }
    box.insertAdjacentHTML("beforebegin", toolbar(fonts));
    if (!box.hasAttribute("data-wt-nout")) box.insertAdjacentHTML("afterend", `<div class="bxf-wt__out" data-wt-out><span class="bxf-wt__cap">${esc(L("ShowsAs", "Shows as"))}<em class="bxf-wt__penhint">${esc(L("PenHint", "drag over the words to paint them (Shift: single letters)"))}</em><em class="bxf-wt__erasehint">${esc(L("EraseHint", "drag over the words to make them plain"))}</em></span><div class="bxf-rich"></div></div>`);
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

/** The window the writing tools were last used in: Ctrl+Z / Ctrl+Y with nothing focused go there. */
let lastRoot = null;

/** Delegated listeners on a window (once, at first render). scope: the window's lifecycle scope. */
export function wireTextTools(root, scope) {
  const state = { box: null, color: null, font: null, pen: false, erase: false, kit: null, align: null };
  const boxOf = (el) => el?.closest?.("[data-wt-bar]")?.nextElementSibling?.matches?.("textarea[data-rich]") ? el.closest("[data-wt-bar]").nextElementSibling : null;
  // Owner 2026-12-12: painting rewrites the text, which empties the browser's own undo; each box keeps its own
  // (Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z), typing included.
  const hist = new WeakMap();
  const histOf = (box) => { let h = hist.get(box); if (!h) { h = { list: [{ text: box.value, start: box.selectionStart ?? 0, end: box.selectionEnd ?? 0 }], i: 0, t: null }; hist.set(box, h); } return h; };
  // Owner 2026-12-13: Ctrl+Z / Ctrl+Y also undo the pen on the card: the window keeps the order the boxes changed in.
  const order = { done: [], undone: [] };
  const record = (box) => {
    const h = histOf(box);
    clearTimeout(h.t); h.t = null;
    if (h.list[h.i].text === box.value) return;
    h.list = h.list.slice(0, h.i + 1);
    h.list.push({ text: box.value, start: box.selectionStart ?? 0, end: box.selectionEnd ?? 0 });
    if (h.list.length > 100) h.list.shift();
    h.i = h.list.length - 1;
    order.done.push(box);
    if (order.done.length > 200) order.done.shift();
    order.undone = [];
  };
  /** Undo (-1) or redo (+1) the window's last change, whichever box it was in. */
  const stepWindow = (by) => {
    const from = by < 0 ? order.done : order.undone;
    while (from.length) {
      const box = from.pop();
      if (!box.isConnected) continue;
      const h = histOf(box);
      if (h.i + by < 0 || h.i + by >= h.list.length) continue;
      step(box, by, false);
      (by < 0 ? order.undone : order.done).push(box);
      return true;
    }
    return false;
  };
  const step = (box, by, focus = true) => {
    const h = histOf(box);
    if (h.t) record(box);
    const k = h.i + by;
    if (k < 0 || k >= h.list.length) return;
    h.i = k;
    const st = h.list[k];
    box.value = st.text;
    // A box only painted on the card stays out of sight (focusing it would scroll the window).
    if (focus && !box.hidden && box.offsetParent !== null) { box.focus(); box.setSelectionRange(st.start, st.end); }
    box.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const write = (box, next) => {
    histOf(box);
    box.value = next.text;
    box.focus();
    box.setSelectionRange(next.start, next.end);
    record(box);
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
      for (const a of bar.querySelectorAll("[data-wt=align]")) { const on = a.dataset.v === state.align; a.classList.toggle("is-on", on); a.setAttribute("aria-pressed", String(on)); }
      if (now) { now.style.background = state.color ? swCss(state.color) : "transparent"; now.classList.toggle("is-erase", !state.color && !state.font); }
      for (const c of bar.querySelectorAll("[data-wt=color]")) c.classList.toggle("is-on", c.dataset.v === state.color);
      const sel = bar.querySelector("[data-wt-font]");
      if (sel) sel.value = state.font ?? "";
    }
    for (const c of state.kit?.querySelectorAll("[data-wt=color], [data-wt=font]") ?? []) c.classList.toggle("is-on", c.dataset.v === (c.dataset.wt === "color" ? state.color : state.font));
  };
  const choose = (kind, value, box, toggle = true) => {
    state[kind] = !value || (toggle && state[kind] === value) ? null : value;
    if (kind === "color" && state.color) saveHistory(useColor(loadHistory(), state.color));
    showNow();
    refreshPop();
    if (!box || !state[kind]) return;
    // Words selected in the box: colour them now. Otherwise the choice stays on: what you type next gets it,
    // and the pencil paints with it.
    if (box.selectionStart !== box.selectionEnd) paint(box, kind === "font" ? { font: value } : { color: value });
  };

  // Owner 2026-12-12: "Used here": the colours showing in this window, to reuse one; where a window marks what it
  // is about (data-wt-used: Configure's preview card), only the colours there.
  const usedNow = () => usedColors(root.querySelector?.("[data-wt-used]") ?? root.closest?.(".application") ?? root);
  const refreshPop = () => { if (state.pop) state.pop.el.innerHTML = popHtml(state.color, usedNow()); };
  const closePop = () => { if (!state.pop) return; state.pop.btn.setAttribute("aria-expanded", "false"); state.pop.wrap.remove(); state.pop = null; };
  // Owner 2026-12-12: the colour panel opens beside its button like More, not inside the small bar.
  const togglePop = (b) => {
    const again = state.pop?.btn === b;
    closePop();
    if (again) return;
    document.body.insertAdjacentHTML("beforeend", `<div class="bxf bxf-wt-float"><span class="bxf-wt__pop" data-wt-pop></span></div>`);
    const wrap = document.body.lastElementChild;
    const el = wrap.firstElementChild;
    state.pop = { wrap, el, btn: b };
    const box = boxOf(b);
    if (box) state.box = box;
    el.innerHTML = popHtml(state.color, usedNow());
    wrap.addEventListener("mousedown", (e) => { if (e.target.closest("button")) e.preventDefault(); });
    wrap.addEventListener("click", onClick);
    wrap.addEventListener("change", onChange);
    const r = b.getBoundingClientRect();
    const w = wrap.offsetWidth;
    const h = wrap.offsetHeight;
    const left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
    const top = r.bottom + 4 + h <= window.innerHeight - 8 ? r.bottom + 4 : Math.max(8, r.top - 4 - h);
    Object.assign(wrap.style, { left: `${left}px`, top: `${top}px` });
    b.setAttribute("aria-expanded", "true");
  };
  /** A piece from More: in the chosen colour and font when one is chosen. */
  const insertPiece = (box, snippet) => {
    if (!box) return;
    if (!state.color && !state.font) return insert(box, snippet);
    const s = box.selectionStart ?? box.value.length;
    const e = box.selectionEnd ?? s;
    let snip = snippet;
    if (snip.startsWith("\n") && (s === 0 || box.value[s - 1] === "\n")) snip = snip.slice(1);
    const r = insertStyled(box.value, s, snip, { color: state.color, font: state.font }, e);
    return write(box, { text: r.text, start: r.caret, end: r.caret });
  };
  const closeKit = () => { state.kit?.remove(); state.kit = null; };
  const openKit = () => {
    if (state.kit) return closeKit();
    document.body.insertAdjacentHTML("beforeend", kitHtml());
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
    if (snip && state.kit?.contains(snip)) return insertPiece(state.box, snip.dataset.snip);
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
        // Pencil, eraser and an alignment: one at a time; each works on "Shows as".
        const k = b.dataset.wt;
        const on = !state[k];
        state.pen = false; state.erase = false; state.align = null; state[k] = on;
        return toolsNow();
      }
      case "align": {
        // Writing (a box with a caret): its lines are aligned now. Otherwise the alignment is a tool: click or drag
        // over lines on the card.
        if (box && !box.hidden && box.offsetParent !== null) return write(box, alignLines(box.value, box.selectionStart ?? 0, box.selectionEnd ?? 0, b.dataset.v === "l" ? null : b.dataset.v));
        const on = state.align !== b.dataset.v;
        state.pen = false; state.erase = false; state.align = on ? b.dataset.v : null;
        return toolsNow();
      }
      case "colors": return togglePop(b);
      case "pin": { if (state.color) saveHistory(togglePin(loadHistory(), state.color)); return refreshPop(); }
      case "kit": return openKit();
      case "kitClose": return closeKit();
      default: return undefined;
    }
  }

  function toolsNow() {
    showNow();
    for (const o of root.querySelectorAll("[data-wt-out]")) { o.classList.toggle("is-pen", Boolean(state.pen || state.erase || state.align)); o.classList.toggle("is-erase", state.erase); }
    return undefined;
  }

  // Toolbar buttons keep the text box's selection.
  scope.listen(root, "mousedown", (e) => { if (e.target.closest?.("[data-wt-bar] button")) e.preventDefault(); });
  scope.listen(root, "click", onClick);
  scope.listen(document, "pointerdown", (e) => { if (state.pop && !state.pop.wrap.contains(e.target) && !e.target.closest?.("[data-wt=colors], [data-bxf-cp]")) closePop(); }, true);
  scope.listen(root, "focusin", (e) => { if (e.target.matches?.("textarea[data-rich]")) { state.box = e.target; histOf(e.target); } });
  scope.listen(root, "input", (e) => {
    if (!e.target.matches?.("textarea[data-rich]")) return;
    // Typing: one undo step per pause.
    if (e.isTrusted) { const h = histOf(e.target); clearTimeout(h.t); h.t = setTimeout(() => record(e.target), 500); }
    refresh(e.target);
  });
  // A click anywhere else (the map, another window) hands Ctrl+Z back to it.
  scope.listen(document, "pointerdown", (e) => { if (root.contains(e.target) || e.target.closest?.(".bxf-wt-float, [data-wt-kit]")) lastRoot = root; else if (lastRoot === root) lastRoot = null; }, true);
  scope.listen(root, "focusin", () => { lastRoot = root; });
  scope.listen(document, "keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || !root.isConnected) return;
    const k = e.key?.toLowerCase();
    if (k !== "z" && k !== "y") return;
    const by = k === "y" || e.shiftKey ? 1 : -1;
    const inBox = e.target.matches?.("textarea[data-rich]") && root.contains(e.target) ? e.target : null;
    if (inBox) { e.preventDefault(); e.stopPropagation(); return step(inBox, by); }
    // Typing somewhere else (a field, the card being written on) keeps its own undo.
    if (e.target.closest?.("input, textarea, select, [contenteditable]")) return;
    // Nothing focused (right after painting on the card or on "Shows as"): this window's last change, if it was used last.
    if (lastRoot !== root || !root.contains(e.target) && e.target !== document.body && e.target !== document.documentElement) return;
    if (stepWindow(by)) { e.preventDefault(); e.stopPropagation(); }
  });
  scope.listen(root, "change", onChange);
  function onChange(e) {
    if (e.target.matches?.("[data-wt-font]")) { const box = boxOf(e.target) ?? state.box; e.stopPropagation(); choose("font", e.target.value, box, false); }
    if (e.target.matches?.("[data-wt-own]")) { e.stopPropagation(); choose("color", e.target.value.toLowerCase(), state.box, false); }
  }
  // Typing or pasting with a colour or font chosen: the new letters get it (over a selection, they replace it).
  scope.listen(root, "beforeinput", (e) => {
    const box = e.target.matches?.("textarea[data-rich]") ? e.target : null;
    if (!box || state.pen || state.erase || (!state.color && !state.font) || e.isComposing) return;
    const text = e.inputType === "insertText" || e.inputType === "insertReplacementText" ? e.data ?? e.dataTransfer?.getData("text/plain")
      : e.inputType === "insertFromPaste" || e.inputType === "insertFromDrop" ? e.dataTransfer?.getData("text/plain") : null;
    if (!text) return;
    e.preventDefault();
    const r = insertStyled(box.value, box.selectionStart, text, { color: state.color, font: state.font }, box.selectionEnd);
    write(box, { text: r.text, start: r.caret, end: r.caret });
  });

  // The pencil and the eraser work on "Shows as" (owner 2026-11-28): the word under the mouse is marked before you
  // press; a drag marks and paints whole words (hold Shift for single letters) and the result shows as you drag.
  const drag = { box: null, out: null, from: null, to: null, text: "", exact: false };
  const runText = (run) => { const w = document.createTreeWalker(run, NodeFilter.SHOW_TEXT); return w.nextNode(); };
  /** Where in the written text a point of "Shows as" is: the letter under it, else the nearest text (same line first). */
  const rawAt = (out, x, y) => {
    const hit = document.caretRangeFromPoint?.(x, y);
    const node = hit?.startContainer;
    const run = node && out.contains(node) ? (node.nodeType === 3 ? node.parentElement : node)?.closest?.("[data-at]") : null;
    if (run && node.nodeType === 3) return Number(run.dataset.at) + hit.startOffset;
    let best = null;
    for (const r of out.querySelectorAll("[data-at]")) {
      for (const rect of r.getClientRects()) {
        const dx = x < rect.left ? rect.left - x : x > rect.right ? x - rect.right : 0;
        const dy = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0;
        const d = dy * 4 + dx;
        if (!best || d < best.d) best = { run: r, rect, d };
      }
    }
    if (!best) return null;
    const cx = Math.min(Math.max(x, best.rect.left + 1), best.rect.right - 1);
    const again = document.caretRangeFromPoint?.(cx, (best.rect.top + best.rect.bottom) / 2);
    const t = runText(best.run);
    if (again && t && again.startContainer === t) return Number(best.run.dataset.at) + again.startOffset;
    return Number(best.run.dataset.at) + (x < (best.rect.left + best.rect.right) / 2 ? 0 : t?.length ?? 0);
  };
  /** A DOM range over raw [a, b) of "Shows as" (for the marking). */
  const domRange = (out, a, b) => {
    const pos = (raw, isEnd) => {
      for (const r of out.querySelectorAll("[data-at]")) {
        const t = runText(r);
        const at = Number(r.dataset.at);
        if (!t) continue;
        if (raw >= at && (isEnd ? raw <= at + t.length : raw < at + t.length)) return [t, raw - at];
      }
      return null;
    };
    const p = pos(a, false);
    const q = pos(b, true);
    if (!p || !q) return null;
    const range = document.createRange();
    range.setStart(...p);
    range.setEnd(...q);
    return range;
  };
  const marks = globalThis.CSS?.highlights;
  const mark = (name, range) => {
    if (!marks || typeof globalThis.Highlight !== "function") return;
    if (range) marks.set(name, new globalThis.Highlight(range)); else marks.delete(name);
  };
  const spanOf = (box, a, b, exact) => wordRange(box.value, a, b, { exact });
  const visAt = (text, raw) => styleModel(text).rawToVis[raw] ?? 0;
  const rawOfVis = (text, v) => { const m = styleModel(text); return v < m.chars.length ? m.chars[v].raw : String(text).length; };
  const showDrag = () => {
    const { box, out } = drag;
    const w = wordRange(box.value, rawOfVis(box.value, drag.from), rawOfVis(box.value, drag.to), { exact: drag.exact });
    const next = paintRange(box.value, w.start, w.end, styleNow());
    drag.text = next.text;
    drag.shown = next.text;
    out.querySelector(".bxf-rich").innerHTML = richHtml(next.text);
    mark("bxf-paint", domRange(out, next.start, next.end));
  };
  /** With a tool on, a press up to 14px outside a paintable text still lands on it (owner: "the hitboxes are bad"). */
  const nearOut = (e) => {
    if (!(state.pen || state.erase || state.align)) return null;
    let best = null;
    for (const o of root.querySelectorAll("[data-wt-out]")) {
      const r = o.getBoundingClientRect();
      const dx = e.clientX < r.left ? r.left - e.clientX : e.clientX > r.right ? e.clientX - r.right : 0;
      const dy = e.clientY < r.top ? r.top - e.clientY : e.clientY > r.bottom ? e.clientY - r.bottom : 0;
      const d = Math.max(dx, dy);
      if (d <= 14 && (!best || d < best.d)) best = { o, d };
    }
    return best?.o ?? null;
  };
  const outFor = (e) => {
    const out = e.target.closest?.("[data-wt-out]") ?? nearOut(e);
    // Board 118 A: a surface elsewhere (Configure's preview card) names the box it paints by its data-path.
    const named = out?.dataset.wtFor ? [...root.querySelectorAll("textarea[data-rich]")].find((b) => b.dataset.path === out.dataset.wtFor) ?? null : null;
    const box = named ?? (out?.previousElementSibling?.matches?.("textarea[data-rich]") ? out.previousElementSibling : null);
    return out && box ? { out, box } : null;
  };
  const lines = { box: null, out: null, from: null };
  scope.listen(root, "pointerdown", (e) => {
    const hit = outFor(e);
    if (hit && state.align && e.button === 0) {
      const at = rawAt(hit.out, e.clientX, e.clientY) ?? Number(e.target.closest?.("[data-line]")?.dataset.line);
      if (!Number.isFinite(at)) return;
      e.preventDefault();
      Object.assign(lines, { box: hit.box, out: hit.out, from: at });
      return;
    }
    if (!hit || !(state.pen || state.erase) || e.button !== 0) return;
    const whole = !e.target.closest?.("[data-at]") && e.target.closest?.("[data-line]");
    if (whole && hit.out.contains(whole)) {
      e.preventDefault();
      const span = lineSpan(hit.box.value, whole);
      if (!span) return;
      histOf(hit.box);
      state.box = hit.box;
      hit.box.value = paintRange(hit.box.value, span.start, span.end, styleNow()).text;
      record(hit.box);
      hit.box.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    const at = rawAt(hit.out, e.clientX, e.clientY);
    if (at === null) return;
    e.preventDefault();
    mark("bxf-paint-hover", null);
    const v = visAt(hit.box.value, at);
    Object.assign(drag, { box: hit.box, out: hit.out, from: v, to: v, text: hit.box.value, shown: hit.box.value, exact: e.shiftKey });
    hit.out.setPointerCapture?.(e.pointerId);
    showDrag();
  });
  scope.listen(root, "pointermove", (e) => {
    if (drag.box) {
      const raw = rawAt(drag.out, e.clientX, e.clientY);
      const at = raw === null ? null : visAt(drag.shown, raw);
      if (at === null || (at === drag.to && e.shiftKey === drag.exact)) return;
      drag.to = at;
      drag.exact = e.shiftKey;
      showDrag();
      return;
    }
    if (lines.box) return undefined;
    // The alignment tool: mark the whole line it would move.
    if (state.align) {
      hoverWhole(null);
      const h = outFor(e);
      const at = h ? rawAt(h.out, e.clientX, e.clientY) : null;
      if (at === null) return mark("bxf-paint-hover", null);
      const v = h.box.value;
      const a = v.lastIndexOf("\n", at - 1) + 1;
      const nl = v.indexOf("\n", at);
      return mark("bxf-paint-hover", domRange(h.out, a, nl < 0 ? v.length : nl));
    }
    // Before pressing: mark the word the pencil would take.
    const hit = (state.pen || state.erase) ? outFor(e) : null;
    // A list mark or a divider: the same thing a press there paints (it is not text, so it gets a class).
    const whole = hit && !e.target.closest?.("[data-at]") ? e.target.closest?.("[data-line]") : null;
    hoverWhole(whole && hit.out.contains(whole) ? whole : null);
    if (!hit || hovered) return mark("bxf-paint-hover", null);
    const at = rawAt(hit.out, e.clientX, e.clientY);
    const w = at === null ? null : spanOf(hit.box, at, at, e.shiftKey);
    return mark("bxf-paint-hover", w && w.end > w.start ? domRange(hit.out, w.start, w.end) : null);
  });
  let hovered = null;
  function hoverWhole(el) {
    if (el === hovered) return;
    hovered?.classList.remove("is-paint-hover");
    hovered = el;
    el?.classList.add("is-paint-hover");
  }
  scope.listen(root, "pointerleave", (e) => { if (!drag.box && e.target === root) { mark("bxf-paint-hover", null); hoverWhole(null); } }, true);
  /** A divider: its whole line. A list line clicked outside its words: just its mark. */
  const lineSpan = (text, el) => {
    const a = Number(el.dataset.line);
    const len = Number(el.dataset.len);
    if (!Number.isFinite(a) || !Number.isFinite(len)) return null;
    if (!el.classList.contains("bxf-rich__li")) return { start: a, end: a + len };
    const { chars, rawToVis } = styleModel(text);
    for (let v = rawToVis[a] ?? 0; v < chars.length && chars[v].ch !== "\n"; v++) if (chars[v].ch.trim()) return { start: chars[v].raw, end: chars[v].raw + 1 };
    return null;
  };
  const endDrag = (e) => {
    if (lines.box) {
      const { box, out, from } = lines;
      Object.assign(lines, { box: null, out: null, from: null });
      const to = (e && rawAt(out, e.clientX, e.clientY)) ?? from;
      histOf(box);
      state.box = box;
      box.value = alignLines(box.value, from, to, state.align === "l" ? null : state.align).text;
      record(box);
      box.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    if (!drag.box) return;
    const { box, text } = drag;
    Object.assign(drag, { box: null, out: null, from: null, to: null, text: "", exact: false });
    mark("bxf-paint", null);
    state.box = box;
    if (text !== box.value) { histOf(box); box.value = text; record(box); box.dispatchEvent(new Event("input", { bubbles: true })); }
    else refresh(box);
  };
  scope.listen(root, "pointerup", endDrag);
  scope.listen(root, "pointercancel", endDrag);
  scope.add?.(closeKit);
  scope.add?.(closePop);
}
