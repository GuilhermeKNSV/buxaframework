/**
 * Light formatting for written descriptions (owner 2026-11-28; board 88 A). Pure.
 * One block per line, as typed:
 *   "* text" "- text" "• text" → a bullet · "◆ text" "★ text" "➤ text"… → a bullet with that symbol
 *   "# text" → a small title · "---" → a divider · "===" → a double divider · "✦ ✦ ✦" → a divider of symbols
 *   an empty line → a gap
 * Inside a line: **bold**, *italic* or _italic_, {c:#rrggbb}coloured{/}, {c:r:legendary}a rarity's colour{/},
 * {f:Font name}another font{/} (nestable; each line starts plain). Text stays text: templates escape it and only checked
 * colours and font names reach styles.
 * A line may start with {a:c} (centred), {a:r} (right) or {a:j} (justified) (owner 2026-12-13: "center or move the
 * text left right center").
 * → [{ kind: "p" | "li" | "h" | "hr" | "gap", mark?, variant?, glyphs?, align?, runs: [{ text, bold, italic, color?, font?, css? }] }]
 */
import { RARITIES } from "../rarity.mjs";
export const LIST_MARKS = Object.freeze(["•", "◆", "◇", "★", "☆", "➤", "▸", "✦", "❖", "♦", "→", "✓", "✗"]);
export const ORNAMENTS = Object.freeze(["✦", "◆", "★", "❖", "♦", "·", "~"]);
const PLAIN_MARKS = new Set(["*", "-", "•"]);
const BULLET = new RegExp(`^\\s*([*\\-${LIST_MARKS.join("")}])\\s+(.*)$`, "u");
const TITLE = /^\s*#\s+(.*)$/;
const DIVIDER = /^\s*([-*_—=])(\s*\1){2,}\s*$/;
const ORNAMENT = new RegExp(`^\\s*([${ORNAMENTS.join("")}])(\\s*\\1){2,}\\s*$`, "u");
/** A colour mark's value: #rrggbb, or r:<rarity> (owner 2026-12-13: "i cant put rarities anymore"). */
export const COLOR_SRC = "#[0-9a-fA-F]{6}|r:[a-z]{1,20}";
const TAG = new RegExp(`^\\{(c:(?:${COLOR_SRC})|f:[A-Za-z0-9 _-]{1,40}|\\/)\\}`);
/** Line alignment marks: the letter → the CSS value. */
export const ALIGNS = Object.freeze({ c: "center", r: "right", j: "justify" });
export const ALIGN_TAG = /^\{a:([crj])\}/;
/** The CSS colour of a colour mark's value (checked), or null. */
export function markColor(c) {
  if (typeof c !== "string") return null;
  if (/^#[0-9a-fA-F]{6}$/.test(c)) return c.toLowerCase();
  // Text uses the rarity's name colour (the light one item names use; secret's own colour is near-black).
  if (c.startsWith("r:") && RARITIES.includes(c.slice(2))) return `var(--bxf-rarity-${c.slice(2)}-name)`;
  return null;
}
/** The rarity of a colour mark's value ("r:legendary" → "legendary"), or null. Its text gets that rarity's effect. */
export const markRarity = (c) => (typeof c === "string" && c.startsWith("r:") && RARITIES.includes(c.slice(2)) ? c.slice(2) : null);
const FONT_NAME = /^[A-Za-z0-9 _-]{1,40}$/;
const WORDY = /[\p{L}\p{N}]/u;

/** CSS for a run's colour and font (checked values only). */
const cssOf = (color, font) => [markColor(color) ? `color:${markColor(color)}` : "", font && FONT_NAME.test(font) ? `font-family:'${font}'` : ""].filter(Boolean).join(";");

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
    if ((st.color || st.font) && cssOf(st.color, st.font)) run.css = cssOf(st.color, st.font);
    if (markRarity(st.color)) run.rarity = markRarity(st.color);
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

/**
 * Owner 2026-12-12: list marks and dividers take a colour and font too. The line is read without its marks to find
 * what kind of line it is; `style` is the colour / font of its first letter (the list mark, the divider).
 * cut(n): the raw rest of the line after n visible letters, with the marks still open there opened again.
 */
function leadOf(line) {
  let visible = "";
  let style = null;
  for (let i = 0; i < line.length;) {
    const tag = TAG.exec(line.slice(i));
    if (tag) { i += tag[0].length; continue; }
    visible += line[i];
    i += 1;
  }
  const first = visible.search(/\S/);
  const cut = (n) => {
    const open = [];
    let seen = 0;
    let i = 0;
    while (i < line.length && seen < n) {
      const tag = TAG.exec(line.slice(i));
      if (tag) { if (tag[1] === "/") open.pop(); else open.push(tag[0]); i += tag[0].length; continue; }
      seen += 1;
      i += 1;
    }
    // Closing marks right after the cut belong to the part before it.
    for (let tag = TAG.exec(line.slice(i)); tag && tag[1] === "/"; tag = TAG.exec(line.slice(i))) { open.pop(); i += tag[0].length; }
    const reopen = open.join("");
    return { rest: reopen + line.slice(i), shift: i - reopen.length };
  };
  if (first >= 0) {
    const st = { color: null, font: null };
    const stack = [];
    let seen = 0;
    for (let i = 0; i < line.length;) {
      const tag = TAG.exec(line.slice(i));
      if (tag) {
        const t = tag[1];
        if (t === "/") { const prev = stack.pop(); if (prev) Object.assign(st, prev); } else { stack.push({ ...st }); if (t[0] === "c") st.color = t.slice(2).toLowerCase(); else st.font = t.slice(2).trim(); }
        i += tag[0].length;
        continue;
      }
      if (seen === first) { style = st.color || st.font ? { ...st } : null; break; }
      seen += 1;
      i += 1;
    }
  }
  return { visible, style, cut };
}

/** A mark's colour and font as CSS custom properties (checked values only); "" when plain. */
const markCss = (style) => (style ? [markColor(style.color) ? `--mark-c:${markColor(style.color)}` : "", style.font && FONT_NAME.test(style.font) ? `--mark-f:'${style.font}'` : ""].filter(Boolean).join(";") : "");

/** The blocks of a written text. Several empty lines in a row are one gap; none at the start or end. */
export function richText(text, { track = false } = {}) {
  const blocks = [];
  let lineAt = 0;
  for (const whole of String(text ?? "").replace(/\r\n?/g, "\n").split("\n")) {
    // The line's alignment mark comes off first; everything after it is read as usual.
    const am = ALIGN_TAG.exec(whole);
    const raw = am ? whole.slice(am[0].length) : whole;
    const at = lineAt + (am ? am[0].length : 0);
    lineAt += whole.length + 1;
    const line = raw.trimEnd();
    const al = am ? { align: ALIGNS[am[1]] } : {};
    const from = (part) => (track ? at + line.length - part.length : null);
    if (!line.trim()) {
      if (blocks.length && blocks.at(-1).kind !== "gap") blocks.push({ kind: "gap", runs: [] });
      continue;
    }
    const lead = leadOf(line);
    const vis = lead.visible;
    const css = markCss(lead.style);
    // Owner 2026-12-12: "Shows as" lets the pen paint a divider or a list mark; it needs to know where the line is.
    const where = { ...(track ? { line: at, len: raw.length } : {}), ...al };
    const div = DIVIDER.exec(vis);
    if (div) { blocks.push({ kind: "hr", variant: div[1] === "=" ? "double" : "line", ...(css ? { css } : {}), ...where, runs: [] }); continue; }
    const orn = ORNAMENT.exec(vis);
    if (orn) { blocks.push({ kind: "hr", variant: "ornament", glyphs: vis.trim().split(/\s+/).join(" "), ...(css ? { css } : {}), ...where, runs: [] }); continue; }
    // Title and list text keep their own marks: read from the raw line, past the visible "# " / "• " prefix.
    const restOf = (prefixLen) => { const c = lead.cut(prefixLen); return runsOf(c.rest, track ? at + c.shift : null); };
    const title = TITLE.exec(vis);
    if (title) { blocks.push({ kind: "h", ...al, runs: restOf(vis.length - title[1].length) }); continue; }
    const b = BULLET.exec(vis);
    if (b) { blocks.push({ kind: "li", mark: PLAIN_MARKS.has(b[1]) ? null : b[1], ...(css ? { css } : {}), ...where, runs: restOf(vis.length - b[2].length) }); continue; }
    const body = line.trim();
    blocks.push({ kind: "p", ...al, runs: runsOf(body, from(body)) });
  }
  while (blocks.at(-1)?.kind === "gap") blocks.pop();
  // A gap right next to a divider adds nothing. An aligned line carries its alignment in its style.
  return blocks.filter((x, i) => !(x.kind === "gap" && (blocks[i - 1]?.kind === "hr" || blocks[i + 1]?.kind === "hr")))
    .map((x) => (x.align && x.kind !== "hr" ? { ...x, css: [x.css, `text-align:${x.align}`].filter(Boolean).join(";") } : x));
}

/** Does this text need blocks (more than one plain line)? */
export const isRich = (blocks) => blocks.length > 1 || blocks.some((b) => b.kind !== "p" || b.align || b.runs.some((r) => r.bold || r.italic || r.css));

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
  const cleared = text.slice(a, b).replace(new RegExp(`\\{(?:c:(?:${COLOR_SRC})|f:[A-Za-z0-9 _-]{1,40}|\\/)\\}`, "g"), "");
  return { text: text.slice(0, a) + cleared + text.slice(b), start: a, end: a + cleared.length };
}
