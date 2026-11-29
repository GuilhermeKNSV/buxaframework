import { linePrefix } from "./rich-text.mjs";

/**
 * Colour and font painting on written text (owner 2026-11-28: painting the same words again stacked
 * "{c:…}{c:…}{c:…}…{/}{/}{/}"). Pure.
 * The text is read into characters that each know their colour and font, changed, and written back with the fewest
 * marks: painting twice replaces, never nests; an empty pair never stays. Marks never cross a line (each line starts
 * plain) and a line's list mark or title mark ("• ", "# ") is never painted, so it stays a list or a title.
 */
const MARK = /\{(c:#[0-9a-fA-F]{6}|f:[A-Za-z0-9 _-]{1,40}|\/)\}/y;

/** Characters with their style, and where each raw position lands. → { chars: [{ ch, color, font }], rawToVis } */
export function styleModel(text) {
  const s = String(text ?? "");
  const chars = [];
  const rawToVis = new Array(s.length + 1);
  let st = { color: null, font: null };
  let stack = [];
  for (let i = 0; i < s.length;) {
    if (s[i] === "\n") { rawToVis[i] = chars.length; chars.push({ ch: "\n", color: null, font: null }); st = { color: null, font: null }; stack = []; i += 1; continue; }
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
    chars.push({ ch: s[i], color: st.color, font: st.font });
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
  chars.forEach((c, v) => {
    if (c.ch === "\n") { close(); visToRaw[v] = out.length; out += "\n"; return; }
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
    const pre = linePrefix(line);
    for (let k = start; k < start + pre; k++) ok[k] = false;
    if (/^\s*([-*_—=✦◆★❖♦·~])(\s*\1){2,}\s*$/u.test(line)) for (let k = start; k < v; k++) ok[k] = false;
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

/** Put typed text at a raw position in a colour / font. → { text, caret } */
export function insertStyled(text, rawPos, insert, style) {
  const { chars, rawToVis } = styleModel(text);
  const at = rawToVis[Math.max(0, Math.min(rawPos, String(text ?? "").length))] ?? chars.length;
  const add = [...String(insert)].map((ch) => ({ ch, color: ch === "\n" ? null : style.color ?? null, font: ch === "\n" ? null : style.font ?? null }));
  chars.splice(at, 0, ...add);
  const { text: out, visToRaw } = serialize(chars);
  return { text: out, caret: add.length ? visToRaw[at + add.length - 1] + 1 : visToRaw[at] };
}

/** Tidy marks written by hand or by older versions (nested, repeated, empty). */
export const tidyMarks = (text) => serialize(styleModel(text).chars).text;
