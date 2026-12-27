import { isRestoringTyping } from "./keep-typing.mjs";
import { tokenize, parseFormula, describe, evaluate, formulaProblem, refKey } from "../../core/formula/formula.mjs";
import { esc } from "../../core/html.mjs";

/**
 * The formula box (ADR 0018, board 89 A): names as coloured tags, signs, numbers; click names below to build, or type
 * (digits, + − × ÷ ( ), letters search the names). Under it: what is wrong in words, or the live answer for an example
 * character. The saved text goes into a hidden input with the box's data-path and fires "change", so each window
 * saves it its usual way.
 *
 * Markup: <div class="bxf-fbox" data-fbox data-fpath="…" data-value="{a:for} + 2"></div>
 * enhanceFormulaBoxes(root, { names: [{ ref, kind, label, long }], sample: { name, resolve(ref) } | null, exclude(path) })
 */
const L = (k, fallback) => { const v = globalThis.game?.i18n?.localize?.(`BUXA.Formula.${k}`); return v && v !== `BUXA.Formula.${k}` ? v : fallback; };
const OP_SHOW = { "+": "+", "-": "−", "*": "×", "/": "÷", "(": "(", ")": ")", ",": ",", "=": "=" };
const GROUPS = [["a", "Attributes"], ["r", "Resources"], ["c", "Calculated"], ["p", "Proficiencies"], ["w", "NPC proficiencies"], ["lv", "Progression"], ["l", "Last roll"]];
// Board 119: a follow-up dice group (data-flast) can use the roll it came after.
// 2026-12-24: an item with charges can count the ones left and the ones this use takes.
const withCharges = (el, opts) => (el.dataset.fcharges === undefined ? opts : { ...opts, names: [...(opts.names ?? []), { ref: "l:charges", kind: "l", label: L("ChargesLeft", "Charges left"), long: "" }, { ref: "l:spent", kind: "l", label: L("ChargesSpent", "Charges spent"), long: "" }] });
const withLast = (el, opts) => withCharges(el, el.dataset.flast === undefined ? opts : { ...opts, names: [...(opts.names ?? []), { ref: "l:total", kind: "l", label: L("LastTotal", "Last total"), long: "" }, { ref: "l:raw", kind: "l", label: L("LastRaw", "Last dice"), long: "" }, { ref: "l:margin", kind: "l", label: L("LastMargin", "Won by"), long: "" }] });
const boxes = new WeakMap();

const toText = (tokens) => tokens.map((t) => (t.type === "num" ? (t.text ?? String(t.value)).replace(/\.$/, "") : t.type === "op" ? t.value : t.type === "fn" ? t.value : t.kind === "lv" || t.kind === "res" ? `{${t.kind}}` : `{${t.kind}:${t.id}${t.field ? `.${t.field}` : ""}}`)).join(" ").replace(/\( /g, "(").replace(/ \)/g, ")").replace(/(min|max|floor|ceil|round|abs) \(/g, "$1(");

function tokensOf(text) {
  const t = tokenize(text);
  return t.ok ? t.tokens.map(({ at: _at, ...rest }) => rest) : [];
}

/** Turn every new formula box inside root into an editor (call after each render). */
export function enhanceFormulaBoxes(root, opts) {
  for (const el of root?.querySelectorAll?.("[data-fbox]") ?? []) {
    const known = boxes.get(el);
    if (known) { known.opts = withLast(el, opts); draw(el, known); continue; }
    const st = { tokens: tokensOf(el.dataset.value ?? ""), caret: 0, query: "", opts: withLast(el, opts), raw: el.dataset.value ?? "" };
    // A formula that does not read (typed elsewhere, an old version) stays as it is until edited.
    st.broken = !tokenize(st.raw).ok;
    st.caret = st.tokens.length;
    boxes.set(el, st);
    el.innerHTML = `<input type="hidden" data-path="${esc(el.dataset.fpath)}" value="${esc(st.raw)}"><div class="bxf-fbox__in" tabindex="0" role="textbox" aria-label="${esc(el.dataset.label ?? L("Box", "Formula"))}"></div><div class="bxf-fbox__pal" hidden></div><div class="bxf-fbox__out"></div>`;
    wire(el, st);
    draw(el, st);
  }
}

function nameOf(st, r) {
  if (r.kind === "res") return L("Result", "Result");
  return st.opts.names.find((n) => n.ref === refKey(r))?.label ?? "?";
}

function draw(el, st) {
  const box = el.querySelector(".bxf-fbox__in");
  const parts = st.tokens.map((t, i) => {
    let inner;
    if (t.type === "ref") inner = `<span class="bxf-fbox__tok is-${t.kind}">${esc(nameOf(st, t))}</span>`;
    else if (t.type === "num") inner = `<span class="bxf-fbox__num">${esc(t.text ?? String(t.value))}</span>`;
    else if (t.type === "fn") inner = `<span class="bxf-fbox__fn">${esc(t.value)}</span>`;
    else inner = `<span class="bxf-fbox__op">${esc(OP_SHOW[t.value] ?? t.value)}</span>`;
    return `${st.caret === i ? `<span class="bxf-fbox__caret"></span>` : ""}<span class="bxf-fbox__t" data-i="${i}">${inner}</span>`;
  }).join("");
  const q = st.query ? `<span class="bxf-fbox__q">${esc(st.query)}</span>` : "";
  box.innerHTML = (st.broken ? `<span class="bxf-fbox__raw">${esc(st.raw)}</span>` : parts + (st.caret === st.tokens.length ? `${q}<span class="bxf-fbox__caret"></span>` : "")) || "";
  if (!st.tokens.length && !st.broken && !st.query) box.insertAdjacentHTML("beforeend", `<span class="bxf-fbox__ph">${esc(el.dataset.placeholder ?? L("Empty", "Click names below, or type"))}</span>`);
  // What is wrong, or the answer for the example character.
  const out = el.querySelector(".bxf-fbox__out");
  const text = st.broken ? st.raw : toText(st.tokens);
  const knownRefs = new Set(st.opts.names.map((n) => n.ref));
  const problem = formulaProblem(text, (r) => knownRefs.has(refKey(r)), (r) => nameOf(st, r));
  const p = parseFormula(text);
  if (problem) out.innerHTML = `<span class="bxf-fbox__err">${esc(problem)}</span>`;
  else if (p.ast && st.opts.sample) {
    const v = evaluate(p.ast, st.opts.sample.resolve);
    const steps = describe(p.ast, (r) => nameOf(st, r), (r) => st.opts.sample.resolve(r) ?? 0);
    out.innerHTML = `${esc(L("For", "For"))} <b>${esc(st.opts.sample.name)}</b>: ${esc(steps)} = <b class="bxf-fbox__val">${esc(String(Math.round(v * 100) / 100))}</b>`;
  } else out.innerHTML = p.ast ? `<span class="bxf-fbox__words">${esc(describe(p.ast, (r) => nameOf(st, r)))}</span>` : "";
  drawPalette(el, st);
}

function drawPalette(el, st) {
  const pal = el.querySelector(".bxf-fbox__pal");
  const q = st.query.toLowerCase();
  const exclude = el.dataset.fself ?? null;
  const names = st.opts.names.filter((n) => n.ref !== exclude && (!q || n.label.toLowerCase().includes(q) || n.long?.toLowerCase().includes(q)));
  const groups = GROUPS.map(([k, label]) => {
    const list = names.filter((n) => n.kind === k);
    if (!list.length) return "";
    return `<span class="bxf-fbox__pc">${esc(L(`Group.${k}`, label))}</span>${list.map((n, i) => `<button type="button" class="bxf-fbox__tok is-${n.kind}${q && i === 0 && list === names.filter((x) => x.kind === k) && names[0] === n ? " is-first" : ""}" data-fref="${esc(n.ref)}">${esc(n.label)}</button>`).join("")}`;
  }).join("");
  const math = q ? "" : `<span class="bxf-fbox__pc">${esc(L("Math", "Math"))}</span>${["+", "-", "*", "/", "(", ")", "="].map((o) => `<button type="button" class="bxf-fbox__opb" data-fop="${o}">${OP_SHOW[o]}</button>`).join("")}<button type="button" class="bxf-fbox__tok is-res" data-fref="res">${esc(L("Result", "Result"))}</button><button type="button" class="bxf-fbox__opb" data-fop="back" aria-label="${esc(L("Back", "Remove the last"))}">⌫</button>`;
  pal.innerHTML = groups + math || `<span class="bxf-fbox__pc">${esc(L("NoMatch", "No name matches"))}</span>`;
}

/** Save the text: "input" while editing (windows do not redraw), "change" when the box is left (they may). */
function commit(el, st, final = false) {
  if (st.broken) return;
  const text = toText(st.tokens);
  st.raw = text;
  const input = el.querySelector("input[type=hidden]");
  const changed = input.value !== text || st.pending;
  input.value = text;
  if (!changed) return;
  st.pending = !final;
  input.dispatchEvent(new Event(final ? "change" : "input", { bubbles: true }));
}

function insert(el, st, tok) {
  if (st.broken) { st.tokens = []; st.caret = 0; st.broken = false; }
  st.tokens.splice(st.caret, 0, tok);
  st.caret += 1;
  st.query = "";
}

function wire(el, st) {
  const box = el.querySelector(".bxf-fbox__in");
  const pal = el.querySelector(".bxf-fbox__pal");
  const open = () => { pal.hidden = false; el.classList.add("is-open"); };
  box.addEventListener("focus", () => { if (!isRestoringTyping()) open(); });
  el.addEventListener("focusout", (e) => {
    if (el.contains(e.relatedTarget)) return;
    pal.hidden = true;
    el.classList.remove("is-open");
    st.query = "";
    draw(el, st);
    commit(el, st, true);
  });
  // Buttons keep the focus in the box.
  pal.addEventListener("mousedown", (e) => { if (e.target.closest("button")) e.preventDefault(); });
  pal.addEventListener("click", (e) => {
    const ref = e.target.closest("[data-fref]");
    const op = e.target.closest("[data-fop]");
    if (ref) {
      const r = tokenize(`{${ref.dataset.fref}}`).tokens?.[0];
      if (r) { const { at: _at, ...rest } = r; insert(el, st, rest); }
    } else if (op) {
      if (op.dataset.fop === "back") { if (st.caret > 0) { st.tokens.splice(st.caret - 1, 1); st.caret -= 1; } }
      else insert(el, st, { type: "op", value: op.dataset.fop });
    } else return;
    box.focus();
    draw(el, st);
    commit(el, st);
  });
  box.addEventListener("mousedown", (e) => {
    const t = e.target.closest("[data-i]");
    if (!t) { st.caret = st.tokens.length; return draw(el, st); }
    const r = t.getBoundingClientRect();
    const i = Number(t.dataset.i);
    st.caret = e.clientX < r.left + r.width / 2 ? i : i + 1;
    return draw(el, st);
  });
  box.addEventListener("keydown", (e) => {
    const k = e.key;
    const prev = st.tokens[st.caret - 1];
    if (/^[0-9]$/.test(k) || (k === "." && prev?.type === "num")) {
      if (prev?.type === "num" && !st.query) {
        const cur = prev.text ?? String(prev.value);
        if (k === "." && cur.includes(".")) return e.preventDefault();
        prev.text = `${cur}${k}`;
        prev.value = Number(prev.text.replace(/\.$/, ""));
      } else insert(el, st, { type: "num", value: Number(k), text: k });
    } else if ("+-*/()×÷−,=".includes(k) && k.length === 1) {
      insert(el, st, { type: "op", value: { "×": "*", "÷": "/", "−": "-" }[k] ?? k });
    } else if (k === "Backspace") {
      if (st.query) st.query = st.query.slice(0, -1);
      else if (prev?.type === "num" && (prev.text ?? String(prev.value)).length > 1) {
        prev.text = (prev.text ?? String(prev.value)).slice(0, -1);
        prev.value = Number(prev.text.replace(/\.$/, ""));
      }
      else if (st.caret > 0) { st.tokens.splice(st.caret - 1, 1); st.caret -= 1; }
    } else if (k === "Delete") { st.tokens.splice(st.caret, 1); }
    else if (k === "ArrowLeft") st.caret = Math.max(0, st.caret - 1);
    else if (k === "ArrowRight") st.caret = Math.min(st.tokens.length, st.caret + 1);
    else if (k === "Home") st.caret = 0;
    else if (k === "End") st.caret = st.tokens.length;
    else if (k === "Enter" || k === "Tab") {
      if (!st.query) { if (k === "Enter") { e.preventDefault(); box.blur(); } return; }
      const first = pal.querySelector("[data-fref]");
      if (first) { const r = tokenize(`{${first.dataset.fref}}`).tokens[0]; const { at: _at, ...rest } = r; insert(el, st, rest); }
    } else if (k === "Escape") { st.query = ""; }
    else if (/^[\p{L} _]$/u.test(k) && !e.ctrlKey && !e.metaKey) { st.query += k; }
    else return;
    e.preventDefault();
    draw(el, st);
    if (!st.query) commit(el, st);
  });
}
