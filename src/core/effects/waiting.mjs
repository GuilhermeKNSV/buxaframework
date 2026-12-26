/**
 * One line per effect and target on the use card (owner 2026-12-22: one effect, never listed twice): an item can give the
 * same effect in several ways in one use (on use, on a max roll, some stacks on hit). Pure.
 */
const entryKey = (e) => (e.pending && e.uuid ? `p:${e.uuid}:${e.target}` : e.ok && !e.pending && !e.missed && typeof e.took !== "number" && e.target && e.name ? `d:${e.name}:${e.target}` : null);

/** Card lines → card lines: the waiting ones of the same effect on the same target share one Apply (`parts`). */
export function foldLines(list) {
  const out = [];
  const at = new Map();
  for (const e of list ?? []) {
    const key = entryKey(e);
    if (key === null || !at.has(key)) { if (key !== null) at.set(key, out.length); out.push(e); continue; }
    const i = at.get(key);
    out[i] = e.pending ? joinWaiting(out[i], e) : joinLanded(out[i], e);
  }
  return out;
}

function joinWaiting(a, b) {
  const n = (a.n ?? 1) + (b.n ?? 1);
  const plain = a.plain ?? a.name;
  const { parts, ...first } = a;
  return { ...first, plain, n, name: `${plain} ×${n}`, parts: [...(parts ?? [first]), b] };
}

/** The last result says how many stacks and turns there are now; what each did is added up. */
const joinLanded = (a, b) => ({ ...a, ...b, lines: [...(a.lines ?? []), ...(b.lines ?? [])] });

/** What a waiting line keeps in the chat message for the GM's Apply. */
export const waitingEntry = ({ id, name, rarity, target, targetName, item, attachment, by, stack, parts }) => ({
  id, name, rarity, target, targetName, item, attachment, by, ...(stack ? { stack } : {}), ...(parts ? { parts: parts.map(waitingEntry) } : {})
});

/** The GM's Apply: every part of the line, in order. one: (entry) → result. Done when any of them landed. */
export async function confirmAll(entry, one) {
  if (!entry?.parts?.length) return one(entry);
  let done = null;
  let failed = null;
  for (const p of entry.parts) {
    const res = await one(p);
    if (res.ok) done = done ? joinLanded(done, res) : res;
    else failed ??= res;
  }
  return done ?? failed;
}
