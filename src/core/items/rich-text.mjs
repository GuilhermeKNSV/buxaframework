/**
 * Light formatting for written descriptions (owner 2026-11-28; board 88 A). Pure.
 * One block per line, as typed:
 *   "* text" "- text" "• text" → a bullet · "◆ text" "★ text" "➤ text"… → a bullet with that symbol
 *   "# text" → a small title · "---" → a divider · "===" → a double divider · "✦ ✦ ✦" → a divider of symbols
 *   an empty line → a gap
 * Inside a line: **bold**, *italic* or _italic_, {c:#rrggbb}coloured{/}, {f:Font name}another font{/} (nestable;
 * each line starts plain). Text stays text: templates escape it and only checked colours and font names reach styles.
 * → [{ kind: "p" | "li" | "h" | "hr" | "gap", mark?, variant?, glyphs?, runs: [{ text, bold, italic, color?, font?, css? }] }]
 */
export const LIST_MARKS = Object.freeze(["•", "◆", "◇", "★", "☆", "➤", "▸", "✦", "❖", "♦", "→", "✓", "✗"]);
export const ORNAMENTS = Object.freeze(["✦", "◆", "★", "❖", "♦", "·", "~"]);
const PLAIN_MARKS = new Set(["*", "-", "•"]);
const BULLET = new RegExp(`^\\s*([*\\-${LIST_MARKS.join("")}])\\s+(.*)$`, "u");
const TITLE = /^\s*#\s+(.*)$/;
const DIVIDER = /^\s*([-*_—=])(\s*\1){2,}\s*$/;
const ORNAMENT = new RegExp(`^\\s*([${ORNAMENTS.join("")}])(\\s*\\1){2,}\\s*$`, "u");
const TAG = /^\{(c:#[0-9a-fA-F]{6}|f:[A-Za-z0-9 _-]{1,40}|\/)\}/;
const FONT_NAME = /^[A-Za-z0-9 _-]{1,40}$/;
const WORDY = /[\p{L}\p{N}]/u;

/** CSS for a run's colour and font (checked values only). */
const cssOf = (color, font) => [color ? `color:${color}` : "", font && FONT_NAME.test(font) ? `font-family:'${font}'` : ""].filter(Boolean).join(";");

/**
 * Bold, italic, colour and font runs of one line. With `offset` (where the line starts in the whole text) each run
 * also says where it starts there (`at`), so the "Shows as" text can be painted (rich-paint.mjs).
 */
export function runsOf(line, offset = null) {
  const runs = [];
  const st = { bold: false, italic: "", color: null, font: null };
  const stack = [];
  let buf = "";
  let bufAt = 0;
  const push = () => {
    if (!buf) return;
    const run = { text: buf, bold: st.bold, italic: Boolean(st.italic) };
    if (st.color) run.color = st.color;
    if (st.font) run.font = st.font;
    if (st.color || st.font) run.css = cssOf(st.color, st.font);
    if (offset !== null) run.at = offset + bufAt;
    const last = runs.at(-1);
    const joins = offset === null || (last && last.at + last.text.length === run.at);
    if (last && joins && last.bold === run.bold && last.italic === run.italic && last.color === run.color && last.font === run.font) last.text += buf;
    else runs.push(run);
    buf = "";
  };
  for (let i = 0; i < line.length;) {
    const tag = TAG.exec(line.slice(i));
    if (tag) {
      push();
      const t = tag[1];
      if (t === "/") { const prev = stack.pop(); if (prev) Object.assign(st, prev); }
      else { stack.push({ color: st.color, font: st.font }); if (t[0] === "c") st.color = t.slice(2).toLowerCase(); else st.font = t.slice(2).trim(); }
      i += tag[0].length;
      continue;
    }
    if (line.startsWith("**", i) && (st.bold || line.indexOf("**", i + 3) !== -1)) { push(); st.bold = !st.bold; i += 2; continue; }
    const ch = line[i];
    if (ch === "*" || ch === "_") {
      const prev = line[i - 1] ?? " ";
      const next = line[i + 1] ?? " ";
      if (st.italic === ch && !/\s/.test(prev) && !(ch === "_" && WORDY.test(next))) { push(); st.italic = ""; i += 1; continue; }
      if (!st.italic && !/\s/.test(next) && line.indexOf(ch, i + 2) !== -1 && !(ch === "_" && WORDY.test(prev))) { push(); st.italic = ch; i += 1; continue; }
    }
    if (!buf) bufAt = i;
    buf += ch;
    i += 1;
  }
  push();
  return runs;
}

/** The blocks of a written text. Several empty lines in a row are one gap; none at the start or end. */
export function richText(text, { track = false } = {}) {
  const blocks = [];
  let lineAt = 0;
  for (const raw of String(text ?? "").replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    const at = lineAt;
    lineAt += raw.length + 1;
    const from = (part) => (track ? at + line.length - part.length : null);
    if (!line.trim()) {
      if (blocks.length && blocks.at(-1).kind !== "gap") blocks.push({ kind: "gap", runs: [] });
      continue;
    }
    const div = DIVIDER.exec(line);
    if (div) { blocks.push({ kind: "hr", variant: div[1] === "=" ? "double" : "line", runs: [] }); continue; }
    const orn = ORNAMENT.exec(line);
    if (orn) { blocks.push({ kind: "hr", variant: "ornament", glyphs: line.trim().split(/\s+/).join(" "), runs: [] }); continue; }
    const title = TITLE.exec(line);
    if (title) { blocks.push({ kind: "h", runs: runsOf(title[1], from(title[1])) }); continue; }
    const b = BULLET.exec(line);
    if (b) { blocks.push({ kind: "li", mark: PLAIN_MARKS.has(b[1]) ? null : b[1], runs: runsOf(b[2], from(b[2])) }); continue; }
    const body = line.trim();
    blocks.push({ kind: "p", runs: runsOf(body, from(body)) });
  }
  while (blocks.at(-1)?.kind === "gap") blocks.pop();
  // A gap right next to a divider adds nothing.
  return blocks.filter((x, i) => !(x.kind === "gap" && (blocks[i - 1]?.kind === "hr" || blocks[i + 1]?.kind === "hr")));
}

/** Does this text need blocks (more than one plain line)? */
export const isRich = (blocks) => blocks.length > 1 || blocks.some((b) => b.kind !== "p" || b.runs.some((r) => r.bold || r.italic || r.css));

/** The prefix a line's marker takes ("• ", "# "…), so painting skips it. */
export function linePrefix(line) {
  const m = /^\s*(?:#|[*\-•◆◇★☆➤▸✦❖♦→✓✗])\s+/u.exec(line);
  return m ? m[0].length : 0;
}

/** Wrap [start, end) of a text in an opening tag and {/}, line by line (markers kept outside). → { text, start, end } */
export function wrapLines(text, start, end, open) {
  if (start === end) return { text: `${text.slice(0, start)}${open}{/}${text.slice(end)}`, start: start + open.length, end: start + open.length };
  let out = "";
  let pos = 0;
  let lineStart = 0;
  for (const line of text.split("\n")) {
    const lineEnd = lineStart + line.length;
    const a = Math.max(start, lineStart + (start <= lineStart ? linePrefix(line) : 0));
    const b = Math.min(end, lineEnd);
    if (a < b && !DIVIDER.test(line) && !ORNAMENT.test(line)) {
      out += text.slice(pos, a) + open + text.slice(a, b) + "{/}";
      pos = b;
    }
    lineStart = lineEnd + 1;
  }
  out += text.slice(pos);
  return { text: out, start, end: end + (out.length - text.length) };
}

/** Remove colour and font marks from the lines [start, end) touches. → { text, start, end } */
export function clearMarks(text, start, end) {
  const a = text.lastIndexOf("\n", start - 1) + 1;
  const nl = text.indexOf("\n", end);
  const b = nl === -1 ? text.length : nl;
  const cleared = text.slice(a, b).replace(/\{(?:c:#[0-9a-fA-F]{6}|f:[A-Za-z0-9 _-]{1,40}|\/)\}/g, "");
  return { text: text.slice(0, a) + cleared + text.slice(b), start: a, end: a + cleared.length };
}
