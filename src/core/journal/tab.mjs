import { codexTree, flatRows, visibleImages } from "./journal.mjs";
import { objectiveDone, progressOf, questView, readQuest } from "./quest.mjs";
import { mapView, readMap } from "./map.mjs";
import { boardView, readBoard } from "./board.mjs";

/**
 * The Journal tab (board 126 A, owner 2026-12-22): what it lists, what its search finds, who sees a journal and what a
 * player has not read yet. Pure.
 */

const ENTITY = { nbsp: " ", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", amp: "&" };
/** The words of a journal text, without tags. secrets: false leaves out the secret blocks a player has not been shown. */
export function textOf(html, { secrets = true } = {}) {
  let s = String(html ?? "");
  if (!secrets) s = s.replace(/<section\b(?=[^>]*\bsecret\b)(?![^>]*\brevealed\b)[^>]*>[\s\S]*?<\/section>/gi, " ");
  return s.replace(/@\w+\[[^\]]*\](?:\{([^}]*)\})?/g, (_all, shown) => shown ?? "").replace(/<[^>]+>/g, " ")
    .replace(/&(nbsp|lt|gt|quot|#39|apos|amp);/g, (_all, k) => ENTITY[k]).replace(/\s+/g, " ").trim();
}

const firstImage = (html) => /<img\b[^>]*?\ssrc="([^"]+)"/i.exec(String(html ?? ""))?.[1] ?? "";

/**
 * Everything a viewer can read in a journal. journal: readJournal() · raw: its stored flag · pages: [{ type, name, html, src, caption }]
 * → { text, cover (the picture of its page), thumb (its picture in lists) }
 */
export function contentsOf(journal, raw, pages, isGM) {
  const join = (list) => list.filter(Boolean).join(" ");
  if (journal.type === "quest") {
    const q = questView(readQuest(raw?.quest), isGM);
    return { text: join([q.giver, q.text, ...q.objectives.map((o) => o.text)]), cover: q.img, thumb: q.img };
  }
  if (journal.type === "image") {
    const images = visibleImages(journal.images, isGM);
    return { text: join(images.map((i) => i.caption)), cover: "", thumb: journal.cover || images[0]?.src || "" };
  }
  if (journal.type === "map") {
    const m = mapView(readMap(raw?.map), isGM);
    return { text: join([...m.pins.map((p) => p.label), ...m.notes.map((n) => n.text)]), cover: "", thumb: journal.cover || m.src };
  }
  if (journal.type === "board") return { text: join(boardView(readBoard(raw?.board), isGM).things.flatMap((t) => [t.title, t.text])), cover: "", thumb: journal.cover };
  if (journal.type === "tournament") return { text: "", cover: journal.cover, thumb: journal.cover };
  const text = join(pages.flatMap((p) => [pages.length > 1 ? p.name : "", p.type === "image" ? p.caption : textOf(p.html, { secrets: isGM })]));
  return { text, cover: journal.cover, thumb: journal.cover || pages.find((p) => p.type === "image")?.src || pages.map((p) => firstImage(p.html)).find(Boolean) || "" };
}

/** A short mark of what a journal says: it changes when there is something new to read, not when a quest advances. */
export function readSign(name, text) {
  let h = 5381;
  for (const c of `${name}\n${text}`) h = ((h * 33) ^ c.codePointAt(0)) >>> 0;
  return h.toString(36);
}

/** The words around the first match. → { before, hit, after } | null */
export function snippet(text, query, around = 34) {
  const i = text.toLowerCase().indexOf(query.toLowerCase());
  if (!query || i < 0) return null;
  let from = Math.max(0, i - around);
  if (from) from = Math.min(i, text.indexOf(" ", from) + 1 || i);
  const end = Math.min(text.length, i + query.length + around * 2);
  return { before: (from ? "…" : "") + text.slice(from, i), hit: text.slice(i, i + query.length), after: text.slice(i + query.length, end) + (end < text.length ? "…" : "") };
}

/** What a quest's card says: the next thing to do and how far along it is. quest: as the viewer sees it. */
export function questLine(quest) {
  const next = quest.objectives.find((o) => !o.hidden && !objectiveDone(o));
  return { next: next?.text ?? "", count: next?.kind === "counter" ? `${next.have} / ${next.need}` : "", done: progressOf(quest) };
}

/**
 * The tab's lists. entries: [{ id, name, folder, type, sort, text, hidden (no player sees it), quest?: { status } }]
 * Quests leave their folder for "Active quests" and "Finished quests". A quest no player sees yet is still being
 * prepared: it stays in its folder, so the GM's drafts do not crowd what the party is doing.
 * → { active, finished: [entry], rows: flatRows (folders have a count), found: [{ entry, hit }] | null while not searching }
 */
export function tabLists({ folders, entries, query = "", closed = new Set(), isGM = false }) {
  const q = query.trim();
  const byName = (a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name);
  if (q) {
    const at = (e) => e.name.toLowerCase().indexOf(q.toLowerCase());
    const named = entries.filter((e) => at(e) >= 0).sort((a, b) => at(a) - at(b) || a.name.localeCompare(b.name)).map((entry) => ({ entry, hit: null }));
    const inside = entries.filter((e) => at(e) < 0).map((entry) => ({ entry, hit: snippet(entry.text ?? "", q) })).filter((r) => r.hit).sort((a, b) => a.entry.name.localeCompare(b.entry.name));
    return { active: [], finished: [], rows: [], found: [...named, ...inside] };
  }
  const pulled = entries.filter((e) => e.quest && !(isGM && e.hidden));
  const over = (e) => e.quest.status === "done" || e.quest.status === "failed";
  const rest = entries.filter((e) => !pulled.includes(e));
  // A folder with nothing left to list goes too, unless it is the GM's own empty folder.
  const prune = (nodes) => nodes.flatMap((n) => {
    if (n.kind !== "folder") return [n];
    const children = prune(n.children);
    const count = children.reduce((sum, c) => sum + (c.kind === "folder" ? c.count : 1), 0);
    const quests = pulled.some((e) => e.folder === n.id);
    return children.length || (isGM && !quests) ? [{ ...n, children, count }] : [];
  });
  return { active: pulled.filter((e) => !over(e)).sort(byName), finished: pulled.filter(over).sort(byName), rows: flatRows(prune(codexTree(folders, rest)), closed), found: null };
}

const SEES = 2;
/** Who sees a journal. players: [{ id, name }] → { everyone, nobody, names, levels: { id: 0 | 2 | 3 } } */
export function accessOf(ownership, players) {
  const own = ownership ?? {};
  const base = own.default ?? 0;
  const levels = Object.fromEntries(players.map((p) => { const n = own[p.id] ?? base; return [p.id, n >= 3 ? 3 : n >= SEES ? SEES : 0]; }));
  const seeing = players.filter((p) => levels[p.id]);
  return { everyone: players.length ? seeing.length === players.length : base >= SEES, nobody: !seeing.length && base < SEES, names: seeing.map((p) => p.name), levels };
}
/** Everyone sees it, or only the GM: the ownership to save. A player who may edit it still may. */
export function shareAll(ownership, on, players) {
  const own = ownership ?? {};
  const out = { default: on ? SEES : 0 };
  for (const p of players) if (own[p.id] !== undefined) out[p.id] = on ? Math.max(SEES, own[p.id]) : 0;
  return out;
}
