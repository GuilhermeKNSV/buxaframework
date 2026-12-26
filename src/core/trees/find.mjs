/**
 * The "type to add" box of the tree window (board 134). Pure.
 * parseGive("strength +2") → { words: ["strength"], value: 2, percent: false } · "10% health" → percent
 */
const NUMBER = /^([+\-−]?)(\d+(?:[.,]\d+)?)(%?)$/;

export function parseGive(text) {
  const words = String(text ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  let value = null;
  let percent = false;
  for (const at of [words.length - 1, 0]) {
    const m = words.length > 1 ? NUMBER.exec(words[at]) : null;
    if (!m) continue;
    value = Number(m[2].replace(",", ".")) * (m[1] && m[1] !== "+" ? -1 : 1);
    percent = m[3] === "%";
    words.splice(at, 1);
    break;
  }
  return { words, value, percent };
}

/** The best matches first: the name starts with it, a word of the name does, the name holds it, then what it is. */
export function findIn(words, entries, limit = 12) {
  if (!words.length) return [];
  const score = (e) => {
    const name = String(e.label ?? "").toLowerCase();
    const all = `${name} ${String(e.sub ?? "").toLowerCase()}`;
    if (!words.every((w) => all.includes(w))) return -1;
    const whole = words.join(" ");
    if (name === whole) return 0;
    if (name.startsWith(whole)) return 1;
    if (words.every((w) => name.split(/[^\p{L}\p{N}]+/u).some((x) => x.startsWith(w)))) return 2;
    return words.every((w) => name.includes(w)) ? 3 : 4;
  };
  return entries.map((e, i) => ({ e, i, s: score(e) })).filter((x) => x.s >= 0)
    .sort((a, b) => a.s - b.s || String(a.e.label).length - String(b.e.label).length || a.i - b.i).slice(0, limit).map((x) => x.e);
}
