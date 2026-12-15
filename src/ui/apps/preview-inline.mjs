import { richHtml } from "../base/text-tools.mjs";
import { typeAt, removeAt } from "../../core/items/rich-paint.mjs";

/**
 * Writing right on Configure's preview card (board 118 A; owner 2026-12-12: "let me rewrite it in the preview").
 * The piece being written becomes editable where it is, still drawn as on the card (colours, lists, dividers). Every
 * key press is done here on the written text (marks never break), then put in a hidden box with the field's
 * data-path: the window saves it to the draft, and the formatting bar under the preview works on the same box.
 * o: { doc, scope, onDone() }  → { start(el, proxy, { rich, point }), attach(el), stop(), host(), contains(node) }
 */
const escLine = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const WORDCH = /[\p{L}\p{N}'’_-]/u;
const LIST = /^(\s*[•◦▸▹◆◇✦★→–-]\s)/;

/** The text drawn line by line, each line knowing where it starts (empty lines too, so the caret can sit there). */
export function editHtml(text, rich) {
  let at = 0;
  return String(text).split("\n").map((line) => {
    const start = at;
    at += line.length + 1;
    let body = rich ? richHtml(line).replace(/data-(at|line)="(\d+)"/g, (m, k, n) => `data-${k}="${Number(n) + start}"`)
      : line ? `<span data-at="${start}">${escLine(line)}</span>` : "";
    // The card drops spaces at the end of a line; while writing they show, or the caret could not pass them.
    const tail = rich ? /[ \t]+$/.exec(line) : null;
    if (tail) {
      const ends = [...body.matchAll(/data-at="(\d+)"[^>]*>([^<]*)</g)].map((m) => Number(m[1]) + m[2].replace(/&[a-z]+;/g, "_").length);
      const from = start + tail.index;
      if (Math.max(start, ...ends) <= from) {
        const sp = `<span data-at="${from}">${tail[0]}</span>`;
        body = body.endsWith("</span>") ? `${body.slice(0, -7)}${sp}</span>` : sp;
      }
    }
    return `<div class="bxf-pe-ln" data-ln="${start}">${body || "<br>"}</div>`;
  }).join("");
}

export function inlineEditor({ doc = globalThis.document, scope, onDone }) {
  const st = { el: null, host: null, proxy: null, rich: false, last: "", undo: [], redo: [], typedAt: 0, own: false };
  const runText = (r) => { const w = doc.createTreeWalker(r, NodeFilter.SHOW_TEXT); return w.nextNode(); };
  const lines = () => [...st.host.querySelectorAll(":scope > [data-ln]")];
  const runsIn = (ln) => [...ln.querySelectorAll("[data-at]")].map((r) => ({ r, t: runText(r), at: Number(r.dataset.at) })).filter((x) => x.t);
  const lineOf = (raw) => { let best = null; for (const ln of lines()) if (Number(ln.dataset.ln) <= raw) best = ln; return best; };

  /** Raw position of a DOM point in the piece. */
  function rawOf(node, off) {
    const el = node.nodeType === 3 ? node.parentElement : node;
    const run = el?.closest?.("[data-at]");
    if (node.nodeType === 3 && run && st.host.contains(run)) return Number(run.dataset.at) + off;
    if (node === st.host) { const ls = lines(); const ln = ls[Math.min(off, ls.length - 1)]; if (!ln) return 0; return off >= ls.length ? endOf(ln) : startOf(ln); }
    const ln = el?.closest?.("[data-ln]");
    if (!ln || !st.host.contains(ln)) return st.last.length;
    const runs = runsIn(ln);
    if (!runs.length) return Number(ln.dataset.ln);
    // An element point: the end of the last run before it, else the start of the first.
    const point = doc.createRange();
    point.setStart(node, off);
    let before = null;
    for (const x of runs) if (point.comparePoint(x.t, 0) <= 0) before = x;
    return before ? before.at + before.t.length : runs[0].at;
  }
  const startOf = (ln) => runsIn(ln)[0]?.at ?? Number(ln.dataset.ln);
  const endOf = (ln) => { const rs = runsIn(ln); const x = rs[rs.length - 1]; return x ? x.at + x.t.length : Number(ln.dataset.ln); };

  /** DOM point of a raw position. */
  function pointOf(raw) {
    const ln = lineOf(raw) ?? lines()[0];
    if (!ln) return [st.host, 0];
    const runs = runsIn(ln);
    if (!runs.length) return [ln, 0];
    const inside = runs.find((x) => raw >= x.at && raw < x.at + x.t.length) ?? runs.find((x) => raw === x.at + x.t.length);
    if (inside) return [inside.t, raw - inside.at];
    const after = runs.find((x) => x.at > raw);
    return after ? [after.t, 0] : [runs[runs.length - 1].t, runs[runs.length - 1].t.length];
  }
  function selection() {
    const sel = doc.getSelection();
    if (!sel?.rangeCount || !st.host?.contains(sel.anchorNode)) return null;
    const r = sel.getRangeAt(0);
    const a = rawOf(r.startContainer, r.startOffset);
    const b = rawOf(r.endContainer, r.endOffset);
    return [Math.min(a, b), Math.max(a, b)];
  }
  function select(a, b = a) {
    const sel = doc.getSelection();
    const r = doc.createRange();
    r.setStart(...pointOf(a));
    r.setEnd(...pointOf(b));
    sel.removeAllRanges();
    sel.addRange(r);
  }
  function draw() {
    st.host.innerHTML = editHtml(st.proxy.value, st.rich);
    st.last = st.proxy.value;
  }

  // ---- what a key does ------------------------------------------------------------------------------------
  /** Raw positions drawn as letters (not marks like ** or a list's "• "). */
  const shown = () => { const s = new Set(); for (const ln of lines()) for (const x of runsIn(ln)) for (let k = 0; k < x.t.length; k++) s.add(x.at + k); return s; };
  const lineSpan = (raw) => { const t = st.proxy.value; const a = t.lastIndexOf("\n", raw - 1) + 1; const e = t.indexOf("\n", raw); return [a, e < 0 ? t.length : e]; };
  function erase(a, b) {
    const seen = shown();
    const t = st.proxy.value;
    const out = [];
    for (let p = a; p < b; p++) {
      const [ls, le] = lineSpan(p);
      if (t[p] === "\n" || seen.has(p) || (ls >= a && le <= b)) out.push(p);
    }
    return removeAt(t, out);
  }
  function back(c, word) {
    const seen = shown();
    const t = st.proxy.value;
    const [ls] = lineSpan(c);
    const first = [...seen].filter((p) => p >= ls && p < c).sort((x, y) => x - y);
    if (!first.length) {
      const lineFirst = [...seen].filter((p) => p >= ls && t[p] !== "\n").sort((x, y) => x - y)[0];
      if (lineFirst !== undefined && lineFirst > ls && c <= lineFirst) return removeAt(t, range(ls, lineFirst)); // a list mark
      if (ls === 0) return null;
      const [ps, pe] = lineSpan(ls - 1);
      const prevShown = [...seen].some((p) => p >= ps && p < pe);
      return prevShown ? removeAt(t, [ls - 1]) : removeAt(t, range(ps, pe + 1)); // a divider or an empty line goes whole
    }
    if (!word) return removeAt(t, [first[first.length - 1]]);
    const gone = [];
    let k = first.length - 1;
    while (k >= 0 && !WORDCH.test(t[first[k]])) gone.push(first[k--]);
    while (k >= 0 && WORDCH.test(t[first[k]])) gone.push(first[k--]);
    return removeAt(t, gone);
  }
  function forward(c, word) {
    const seen = shown();
    const t = st.proxy.value;
    const [, le] = lineSpan(c);
    const next = [...seen].filter((p) => p >= c && p < le).sort((x, y) => x - y);
    if (!next.length) {
      if (le >= t.length) return null;
      const [ns, ne] = lineSpan(le + 1);
      const nextShown = [...seen].some((p) => p >= ns && p < ne);
      const r = nextShown ? removeAt(t, [le]) : removeAt(t, range(le, ne));
      return { text: r.text, caret: c };
    }
    const gone = [];
    let k = 0;
    if (!word) gone.push(next[0]);
    else {
      while (k < next.length && !WORDCH.test(t[next[k]])) gone.push(next[k++]);
      while (k < next.length && WORDCH.test(t[next[k]])) gone.push(next[k++]);
    }
    const r = removeAt(t, gone);
    return { text: r.text, caret: c };
  }
  const range = (a, b) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);
  /** The colour / font chosen on the bar, when one is: typed letters get it. */
  const chosen = () => {
    const bar = doc.querySelector(".bxf-pedit [data-wt-bar]");
    const color = bar?.querySelector("[data-wt=color].is-on")?.dataset.v ?? null;
    const font = bar?.querySelector("[data-wt-font]")?.value || null;
    return color || font ? { color, font } : null;
  };
  function newline(a, b) {
    const t = st.proxy.value;
    const [ls] = lineSpan(a);
    const mark = st.rich ? LIST.exec(t.slice(ls, a))?.[1] : null;
    // Enter on an empty list line ends the list; on a list line it starts the next one.
    if (mark && t.slice(ls, a) === mark && a === b && (t[a] === "\n" || a === t.length)) return removeAt(t, range(ls, ls + mark.length));
    return typeAt(t, a, b, mark ? `\n${mark}` : "\n", { color: null, font: null });
  }
  function put(next, typing = false) {
    if (!next) return;
    const now = Date.now();
    if (!typing || now - st.typedAt > 700) { st.undo.push({ text: st.proxy.value, sel: selection() ?? [next.caret, next.caret] }); st.redo = []; }
    st.typedAt = typing ? now : 0;
    commit(next.text, next.caret, next.caret);
  }
  function commit(text, a, b) {
    st.proxy.value = text;
    st.proxy.setSelectionRange(a, b);
    st.own = true;
    try { st.proxy.dispatchEvent(new Event("input", { bubbles: true })); } finally { st.own = false; }
  }
  function history(from, to) {
    const h = from.pop();
    if (!h) return;
    to.push({ text: st.proxy.value, sel: selection() ?? [0, 0] });
    st.typedAt = 0;
    commit(h.text, h.sel[0], h.sel[1]);
  }

  scope.listen(doc, "beforeinput", (e) => {
    if (!st.host || !st.host.contains(e.target)) return;
    e.preventDefault();
    const sel = selection() ?? [st.proxy.value.length, st.proxy.value.length];
    const [a, b] = sel;
    const t = st.proxy.value;
    // Plain pieces (the name, the type) hold no colours: their letters go in as they are.
    const typed = (s) => { const x = st.rich ? s : s.replace(/\n/g, " "); put(st.rich ? typeAt(t, a, b, x, chosen()) : { text: t.slice(0, a) + x + t.slice(b), caret: a + x.length }, true); };
    switch (e.inputType) {
      case "insertText": case "insertReplacementText": case "insertCompositionText": return typed(e.data ?? e.dataTransfer?.getData("text/plain") ?? "");
      case "insertFromPaste": case "insertFromDrop": return typed(e.dataTransfer?.getData("text/plain") ?? "");
      case "insertParagraph": case "insertLineBreak": return st.rich ? put(newline(a, b)) : onDone();
      case "deleteContentBackward": case "deleteWordBackward": return put(a !== b ? erase(a, b) : back(a, e.inputType === "deleteWordBackward"));
      case "deleteContentForward": case "deleteWordForward": return put(a !== b ? erase(a, b) : forward(a, e.inputType === "deleteWordForward"));
      case "deleteByCut": case "deleteByDrag": case "deleteContent": return a !== b ? put(erase(a, b)) : undefined;
      case "historyUndo": return history(st.undo, st.redo);
      case "historyRedo": return history(st.redo, st.undo);
      default: return undefined;
    }
  });
  scope.listen(doc, "keydown", (e) => {
    if (!st.host || !st.host.contains(e.target)) return;
    const k = e.key?.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (k === "z" || k === "y")) { e.preventDefault(); e.stopPropagation(); return k === "y" || e.shiftKey ? history(st.redo, st.undo) : history(st.undo, st.redo); }
    if ((e.ctrlKey || e.metaKey) && (k === "b" || k === "i")) { e.preventDefault(); return undefined; }
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); return onDone(); }
    return undefined;
  }, true);
  // The bar paints and writes the hidden box with its selection: keep it the same as the card's.
  scope.listen(doc, "selectionchange", () => { const s = st.host && doc.activeElement === st.host ? selection() : null; if (s) st.proxy.setSelectionRange(s[0], s[1]); });

  /** The box changed (a key here, the bar, the pen, undo): draw it again with the caret where the box says. */
  function onProxy() {
    if (!st.host) return;
    // A change from the bar or the pen is one undo step too.
    if (!st.own && st.proxy.value !== st.last) { st.undo.push({ text: st.last, sel: [st.proxy.selectionStart, st.proxy.selectionEnd] }); st.redo = []; st.typedAt = 0; }
    draw();
    if (st.host.isConnected) { st.host.focus({ preventScroll: true }); select(st.proxy.selectionStart ?? 0, st.proxy.selectionEnd ?? 0); }
  }

  function hostOf(el) { return st.rich ? el.querySelector("[data-pe-text]") ?? el : el; }
  function attach(el, point = null) {
    if (!st.proxy || !el) return;
    st.el = el;
    st.host = hostOf(el);
    st.host.contentEditable = "true";
    st.host.spellcheck = false;
    st.host.dataset.peCe = "";
    el.classList.add("is-pe-edit");
    draw();
    st.host.focus({ preventScroll: true });
    if (point) {
      const hit = doc.caretRangeFromPoint?.(point.x, point.y);
      const raw = hit && st.host.contains(hit.startContainer) ? rawOf(hit.startContainer, hit.startOffset) : st.proxy.value.length;
      st.proxy.setSelectionRange(raw, raw);
    }
    select(st.proxy.selectionStart ?? 0, st.proxy.selectionEnd ?? 0);
  }
  return {
    start(el, proxy, { rich, point }) {
      this.stop();
      Object.assign(st, { proxy, rich, last: proxy.value, undo: [], redo: [], typedAt: 0 });
      proxy.addEventListener("input", onProxy);
      attach(el, point);
    },
    attach,
    stop() {
      st.proxy?.removeEventListener("input", onProxy);
      if (st.host) { st.host.removeAttribute("contenteditable"); delete st.host.dataset.peCe; }
      Object.assign(st, { el: null, host: null, proxy: null });
    },
    host: () => st.host,
    contains: (node) => Boolean(st.host?.contains(node))
  };
}
