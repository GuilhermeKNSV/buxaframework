import { isPlainObject } from "../deep.mjs";

/**
 * The Journal codex (board 96 A, owner 2026-11-29). Pure.
 * Every journal is a Foundry JournalEntry (its ownership decides who sees it). Buxa adds a type in the flag
 * `journal`: { schemaVersion, type (JOURNAL_TYPES), images?: [image], cover?: the picture on its page and in the list }.
 * A JournalEntry with no flag reads as a Writing journal (Foundry's own journals keep working).
 * - Writing: the entry's first text page (Foundry's editor, secret blocks, @UUID links). [[Name]] becomes a link.
 * - Image: images = [{ id, src, caption, hidden }] (hidden: GM only until revealed).
 * - Map, Tournament: their own flags (core/journal/map, core/journal/bracket).
 */
export const JOURNAL_VERSION = 1;
export const JOURNAL_TYPES = Object.freeze(["writing", "image", "map", "tournament", "quest", "board"]);
export const IMAGE_LIMIT = 200;
const ID = /^[A-Za-z0-9]{1,24}$/;

export function readJournal(flag) {
  const out = { schemaVersion: JOURNAL_VERSION, type: "writing", images: [], cover: "" };
  if (!isPlainObject(flag) || flag.schemaVersion !== JOURNAL_VERSION) return out;
  out.type = JOURNAL_TYPES.includes(flag.type) ? flag.type : "writing";
  if (typeof flag.cover === "string") out.cover = flag.cover.slice(0, 500);
  if (Array.isArray(flag.images)) {
    out.images = flag.images.filter((i) => isPlainObject(i) && ID.test(i.id ?? "") && typeof i.src === "string" && i.src).slice(0, IMAGE_LIMIT)
      .map((i) => ({ id: i.id, src: i.src, caption: typeof i.caption === "string" ? i.caption.slice(0, 120) : "", hidden: i.hidden === true }));
  }
  return out;
}

export const journalFlag = (type) => ({ schemaVersion: JOURNAL_VERSION, type: JOURNAL_TYPES.includes(type) ? type : "writing" });

/**
 * The codex tree: folders (nested) with their journals, then journals with no folder.
 * folders: [{ id, name, parent, sort }] · entries: [{ id, name, folder, type, sort }] · query: filter by name (folders
 * with a match stay, opened). → [{ kind: "folder", id, name, depth, children } | { kind: "entry", id, name, type, depth }]
 */
export function codexTree(folders, entries, query = "") {
  const q = query.trim().toLowerCase();
  const match = (e) => !q || e.name.toLowerCase().includes(q);
  const bySort = (a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name);
  const build = (parent, depth) => {
    const out = [];
    for (const f of folders.filter((x) => (x.parent ?? null) === parent).sort(bySort)) {
      const children = build(f.id, depth + 1);
      if (!q || children.length) out.push({ kind: "folder", id: f.id, name: f.name, depth, children });
    }
    for (const e of entries.filter((x) => (x.folder ?? null) === parent && match(x)).sort(bySort)) out.push({ kind: "entry", id: e.id, name: e.name, type: e.type, depth });
    return out;
  };
  return build(null, 0);
}

/** Flattens the tree for a template (each row knows its depth). closed: folder ids collapsed. */
export function flatRows(tree, closed = new Set()) {
  const out = [];
  const walk = (nodes) => {
    for (const n of nodes) {
      out.push({ ...n, children: undefined, open: n.kind === "folder" ? !closed.has(n.id) : undefined });
      if (n.kind === "folder" && !closed.has(n.id)) walk(n.children);
    }
  };
  walk(tree);
  return out;
}

/**
 * [[Name]] → a Foundry content link to the journal with that name (case-insensitive); unknown names stay as typed.
 * [[Name|shown text]] shows other text. byName(name) → journal id | null
 */
export function linkNames(html, byName) {
  return String(html ?? "").replace(/\[\[([^\]|]{1,120})(?:\|([^\]]{1,120}))?\]\]/g, (all, name, shown) => {
    const id = byName(name.trim());
    return id ? `@UUID[JournalEntry.${id}]{${(shown ?? name).trim()}}` : all;
  });
}

/** Journals whose text links to this one. pages: [{ entryId, html }] → [entryId] */
export function backlinks(id, pages) {
  const re = new RegExp(`JournalEntry\\.${id}(?![A-Za-z0-9])`);
  return [...new Set(pages.filter((p) => p.entryId !== id && re.test(p.html ?? "")).map((p) => p.entryId))];
}

/** Image journal edits. → next images */
export function imageEdit(images, op) {
  switch (op.kind) {
    case "add": return images.length >= IMAGE_LIMIT ? images : [...images, { id: op.id, src: op.src, caption: "", hidden: true }];
    case "caption": return images.map((i) => (i.id === op.id ? { ...i, caption: String(op.text ?? "").slice(0, 120) } : i));
    case "toggle": return images.map((i) => (i.id === op.id ? { ...i, hidden: !i.hidden } : i));
    case "remove": return images.filter((i) => i.id !== op.id);
    case "move": {
      const from = images.findIndex((i) => i.id === op.id);
      const to = Math.max(0, Math.min(images.length - 1, from + op.by));
      if (from < 0 || from === to) return images;
      const next = [...images];
      next.splice(to, 0, next.splice(from, 1)[0]);
      return next;
    }
    default: return images;
  }
}

/** What a viewer sees of an Image journal (players: only revealed pictures). */
export const visibleImages = (images, isGM) => (isGM ? images : images.filter((i) => !i.hidden));
