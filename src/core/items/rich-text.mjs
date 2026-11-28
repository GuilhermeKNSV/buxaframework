/**
 * Light formatting for written descriptions (owner 2026-11-28: line breaks, bullets and dividers were lost). Pure.
 * One block per line, as typed:
 *   "* text" or "- text" or "• text" → a bullet · "---" (or ***, ___, ———) → a divider · an empty line → a gap
 *   **bold**, *italic* or _italic_ inside a line.
 * Text stays text (templates escape it): no HTML is ever read from what the GM wrote.
 * → [{ kind: "p" | "li" | "hr" | "gap", runs: [{ text, bold, italic }] }]
 */
const BULLET = /^\s*[*\-•]\s+(.*)$/;
const DIVIDER = /^\s*([-*_—])(\s*\1){2,}\s*$/;
const INLINE = /\*\*(.+?)\*\*|\*(\S(?:.*?\S)?)\*|(?<![\p{L}\p{N}])_(\S(?:.*?\S)?)_(?![\p{L}\p{N}])/gu;

/** Bold and italic runs of one line. */
export function runsOf(line) {
  const runs = [];
  let at = 0;
  for (const m of line.matchAll(INLINE)) {
    if (m.index > at) runs.push({ text: line.slice(at, m.index), bold: false, italic: false });
    if (m[1] !== undefined) runs.push({ text: m[1], bold: true, italic: false });
    else runs.push({ text: m[2] ?? m[3], bold: false, italic: true });
    at = m.index + m[0].length;
  }
  if (at < line.length) runs.push({ text: line.slice(at), bold: false, italic: false });
  return runs;
}

/** The blocks of a written text. Several empty lines in a row are one gap; none at the start or end. */
export function richText(text) {
  const blocks = [];
  for (const raw of String(text ?? "").replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      if (blocks.length && blocks.at(-1).kind !== "gap") blocks.push({ kind: "gap", runs: [] });
      continue;
    }
    if (DIVIDER.test(line)) { blocks.push({ kind: "hr", runs: [] }); continue; }
    const b = BULLET.exec(line);
    blocks.push(b ? { kind: "li", runs: runsOf(b[1]) } : { kind: "p", runs: runsOf(line.trim()) });
  }
  while (blocks.at(-1)?.kind === "gap") blocks.pop();
  // A gap right next to a divider adds nothing.
  return blocks.filter((x, i) => !(x.kind === "gap" && (blocks[i - 1]?.kind === "hr" || blocks[i + 1]?.kind === "hr")));
}

/** Does this text need blocks (more than one plain line)? */
export const isRich = (blocks) => blocks.length > 1 || blocks.some((b) => b.kind !== "p" || b.runs.some((r) => r.bold || r.italic));
