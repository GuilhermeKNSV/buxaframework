import { linePrefix, COLOR_SRC, ALIGN_TAG } from "./rich-text.mjs";

/**
 * Colour and font painting on written text (owner 2026-11-28: painting the same words again stacked
 * "{c:…}{c:…}{c:…}…{/}{/}{/}"). Pure.
 * The text is read into characters that each know their colour and font, changed, and written back with the fewest
 * marks: painting twice replaces, never nests; an empty pair never stays. Marks never cross a line (each line starts
 * plain). A list mark and a divider may be painted (owner 2026-12-12); the reader still knows them (rich-text.mjs).
 */
const MARK = new RegExp(`\\{(c:(?:${COLOR_SRC})|f:[A-Za-z0-9 _-]{1,40}|\\/)\\}`, "y");

/**
 * Characters with their style, and where each raw position lands. → { chars: [{ ch, color, font, align? }], rawToVis }
 * A line's alignment mark ({a:c} at its start) rides on each of its letters, so it survives repainting and typing.
 */
export function styleModel(text) {
  const s = String(text ?? "");
  const chars = [];
  const rawToVis = new Array(s.length + 1);
  let st = { color: null, font: null };
  let stack = [];
  let align;
  const lineAlign = (i) => {
    const a = ALIGN_TAG.exec(s.slice(i, i + 5));
    if (a) for (let k = i; k < i + a[0].length; k++) rawToVis[k] = chars.length;
    return a ? { align: a[1], skip: a[0].length } : { align: null, skip: 0 };
  };
  const first = lineAlign(0);
  align = first.align;
  for (let i = first.skip; i < s.length;) {
    if (s[i] === "\n") {
      rawToVis[i] = chars.length;
      chars.push({ ch: "\n", color: null, font: null });
      st = { color: null, font: null }; stack = [];
      const a = lineAlign(i + 1);
      align = a.align;
      i += 1 + a.skip;
      continue;
    }
    MARK.lastIndex = i;
    const m = MARK.exec(s);
    if (m) {
      for (let k = i; k < i + m[0].length; k++) rawToVis[k] = chars.length;
      const t = m[1];
      if (t === "/") st = stack.pop() ?? { color: null, font: null };
      else { stack.push(st); st = t[0] === "c" ? { ...st, color: t.slice(2).toLowerCase() } : { ...st, font: t.slice(2).trim() }; }
      i += m[0].length;
      continue;
    }
    rawToVis[i] = chars.length;
    chars.push({ ch: s[i], color: st.color, font: st.font, raw: i, ...(align ? { align } : {}) });
    i += 1;
  }
  rawToVis[s.length] = chars.length;
  return { chars, rawToVis };
}

/** Write the characters back with the fewest marks. → { text, visToRaw } (visToRaw has one more entry: the end). */
export function serialize(chars) {
  let out = "";
  const visToRaw = new Array(chars.length + 1);
  let cur = { color: null, font: null };
  let open = 0;
  const close = () => { out += "{/}".repeat(open); open = 0; cur = { color: null, font: null }; };
  // Each line's alignment: the first of its letters that has one.
  const aligns = [];
  let lineNo = 0;
  for (const c of chars) { if (c.ch === "\n") lineNo += 1; else if (c.align && aligns[lineNo] === undefined) aligns[lineNo] = c.align; }
  lineNo = 0;
  let lineStart = true;
  chars.forEach((c, v) => {
    if (c.ch === "\n") { close(); visToRaw[v] = out.length; out += "\n"; lineNo += 1; lineStart = true; return; }
    if (lineStart) { if (aligns[lineNo]) out += `{a:${aligns[lineNo]}}`; lineStart = false; }
    if (c.color !== cur.color || c.font !== cur.font) {
      close();
      if (c.font) { out += `{f:${c.font}}`; open += 1; }
      if (c.color) { out += `{c:${c.color}}`; open += 1; }
      cur = { color: c.color, font: c.font };
    }
    visToRaw[v] = out.length;
    out += c.ch;
  });
  close();
  visToRaw[chars.length] = out.length;
  return { text: out, visToRaw };
}

/** Visible characters that may be painted (not a line's list / title mark, not a divider line). */
function paintable(chars) {
  const ok = new Array(chars.length).fill(true);
  let start = 0;
  for (let v = 0; v <= chars.length; v++) {
    if (v < chars.length && chars[v].ch !== "\n") continue;
    const line = chars.slice(start, v).map((c) => c.ch).join("");
    // Owner 2026-12-12: a list mark and a divider take colour too; only the "# " of a title and the space after a
    // list mark stay plain.
    const pre = linePrefix(line);
    const markAt = pre && !/^\s*#/.test(line) ? line.search(/\S/) : -1;
    for (let k = start; k < start + pre; k++) if (k - start !== markAt) ok[k] = false;
    if (v < chars.length) ok[v] = false;
    start = v + 1;
  }
  return ok;
}

/**
 * Paint [rawStart, rawEnd) of the text: { color } and/or { font } (null = take it off), or { clear: true } for both.
 * → { text, start, end } (the same words, in the new text)
 */
export function paintRange(text, rawStart, rawEnd, style) {
  const { chars, rawToVis } = styleModel(text);
  const a = rawToVis[Math.max(0, Math.min(rawStart, rawEnd))] ?? 0;
  const b = rawToVis[Math.min(String(text ?? "").length, Math.max(rawStart, rawEnd))] ?? chars.length;
  const ok = paintable(chars);
  for (let v = a; v < b; v++) {
    if (!ok[v]) continue;
    if (style.clear) { chars[v].color = null; chars[v].font = null; continue; }
    if ("color" in style) chars[v].color = style.color;
    if ("font" in style) chars[v].font = style.font;
  }
  const { text: out, visToRaw } = serialize(chars);
  return { text: out, start: visToRaw[a], end: visToRaw[b] };
}

/** Put typed or pasted text at a raw position (over [rawPos, rawEnd) when given) in a colour / font. → { text, caret } */
export function insertStyled(text, rawPos, insert, style, rawEnd = null) {
  const { chars, rawToVis } = styleModel(text);
  const len = String(text ?? "").length;
  const at = rawToVis[Math.max(0, Math.min(rawPos, len))] ?? chars.length;
  // Replacing a selection (typing or pasting over it): those characters go first.
  const to = rawEnd === null ? at : rawToVis[Math.max(0, Math.min(rawEnd, len))] ?? at;
  const add = [...String(insert).replace(/\r\n?/g, "\n")].map((ch) => ({ ch, color: ch === "\n" ? null : style.color ?? null, font: ch === "\n" ? null : style.font ?? null }));
  chars.splice(at, Math.max(0, to - at), ...add);
  // A pasted list mark or title mark ("• ", "# ") and a pasted divider stay unpainted, so they still work.
  const ok = paintable(chars);
  for (let v = at; v < at + add.length; v++) if (!ok[v]) { chars[v].color = null; chars[v].font = null; }
  const { text: out, visToRaw } = serialize(chars);
  return { text: out, caret: add.length ? visToRaw[at + add.length - 1] + 1 : visToRaw[at] };
}

/**
 * Align the lines [rawStart, rawEnd) touches (owner 2026-12-13): "c" centre, "r" right, "j" justify, null left.
 * → { text, start, end }
 */
export function alignLines(text, rawStart, rawEnd, align) {
  const s = String(text ?? "");
  const { chars, rawToVis } = styleModel(s);
  let a = rawToVis[clampRaw(s, Math.min(rawStart, rawEnd))] ?? chars.length;
  let b = rawToVis[clampRaw(s, Math.max(rawStart, rawEnd))] ?? chars.length;
  while (a > 0 && chars[a - 1].ch !== "\n") a -= 1;
  while (b < chars.length && chars[b].ch !== "\n") b += 1;
  for (let v = a; v < b; v++) {
    if (chars[v].ch === "\n") continue;
    if (align) chars[v].align = align; else delete chars[v].align;
  }
  const { text: out, visToRaw } = serialize(chars);
  return { text: out, start: visToRaw[a], end: visToRaw[b] };
}

/** Tidy marks written by hand or by older versions (nested, repeated, empty). */
export const tidyMarks = (text) => serialize(styleModel(text).chars).text;

const WORD = /[\p{L}\p{N}'’_-]/u;
/**
 * The whole words a drag from raw position `a` to `b` touches (the pencil snaps to words, so a rough drag still
 * gets them; `exact` keeps the letters as dragged). → { start, end } in raw positions
 */
export function wordRange(text, a, b, { exact = false } = {}) {
  const s = String(text ?? "");
  const { chars, rawToVis } = styleModel(s);
  let va = rawToVis[Math.max(0, Math.min(Math.min(a, b), s.length))];
  let vb = rawToVis[Math.max(0, Math.min(Math.max(a, b), s.length))];
  if (!exact) {
    // A click (or a drag) on a word takes the whole word; between words, the word just before.
    if (va === vb && va < chars.length && !WORD.test(chars[va].ch) && va > 0 && WORD.test(chars[va - 1].ch)) va -= 1;
    while (va > 0 && WORD.test(chars[va - 1].ch)) va -= 1;
    while (vb < chars.length && WORD.test(chars[vb].ch)) vb += 1;
    if (vb === va && va < chars.length && chars[va].ch !== "\n") vb = va + 1;
  }
  const rawOf = (v) => (v < chars.length ? chars[v].raw : s.length);
  return { start: rawOf(va), end: vb > va ? chars[vb - 1].raw + 1 : rawOf(va) };
}

// ---- typing on the card (board 118 A: Configure's preview is written on directly) ----------------------------

const clampRaw = (text, n) => Math.max(0, Math.min(String(text ?? "").length, n));

/**
 * Type at raw [a, b) (the letters there go first). New letters take `style` ({ color, font }) when given, else the
 * style of the letter before them on the same line (else the one after). → { text, caret }
 */
export function typeAt(text, a, b, insert, style = null) {
  const { chars, rawToVis } = styleModel(text);
  const va = rawToVis[clampRaw(text, Math.min(a, b))] ?? chars.length;
  const vb = Math.max(va, rawToVis[clampRaw(text, Math.max(a, b))] ?? va);
  const near = va > 0 && chars[va - 1].ch !== "\n" ? chars[va - 1] : chars[vb] && chars[vb].ch !== "\n" ? chars[vb] : null;
  const st = style ?? { color: near?.color ?? null, font: near?.font ?? null };
  const lineAl = near?.align ? { align: near.align } : {};
  const add = [...String(insert).replace(/\r\n?/g, "\n")].map((ch) => ({ ch, color: ch === "\n" ? null : st.color ?? null, font: ch === "\n" ? null : st.font ?? null, ...(ch === "\n" ? {} : lineAl) }));
  chars.splice(va, vb - va, ...add);
  const { text: out, visToRaw } = serialize(chars);
  return { text: out, caret: add.length ? visToRaw[va + add.length - 1] + 1 : visToRaw[va] };
}

/** Take out the letters (and line breaks) at these raw positions; colour marks are rewritten. → { text, caret } */
export function removeAt(text, positions) {
  const s = String(text ?? "");
  const { chars, rawToVis } = styleModel(s);
  const gone = new Set();
  for (const p of positions) if (p >= 0 && p < s.length && rawToVis[p] !== undefined && rawToVis[p] < chars.length) gone.add(rawToVis[p]);
  if (!gone.size) return { text: s, caret: clampRaw(s, Math.min(...positions, s.length)) };
  const first = Math.min(...gone);
  const { text: out, visToRaw } = serialize(chars.filter((_, v) => !gone.has(v)));
  return { text: out, caret: visToRaw[first] };
}
