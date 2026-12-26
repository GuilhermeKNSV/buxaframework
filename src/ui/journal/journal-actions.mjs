import { MODULE_ID } from "../../data/module.mjs";
import { journalFlag, readJournal } from "../../core/journal/journal.mjs";
import { questEdit, questView, readQuest } from "../../core/journal/quest.mjs";
import { accessOf, contentsOf, readSign, shareAll } from "../../core/journal/tab.mjs";
import { isInternalFolder, realJournals } from "../../core/journal/internal.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { notices } from "../base/notices.mjs";

/** The icon a journal shows in lists while it has no picture. */
export const TYPE_ICON = Object.freeze({ writing: "fa-solid fa-feather", image: "fa-solid fa-image", map: "fa-solid fa-map", tournament: "fa-solid fa-trophy", quest: "fa-solid fa-scroll", board: "fa-solid fa-thumbtack" });

/** The name field: only an owner renames, never to a blank name. */
export function renameEntry(gateway, entry, value) {
  const name = String(value ?? "").trim().slice(0, 120);
  if (!entry?.isOwner || !name) return null;
  return gateway.update(entry, { name }, { context: { action: "journal-name" } });
}

/**
 * What the Journal tab and the journal page both do to journals and their folders (board 126 A). Journals are Foundry's
 * own documents; who sees one is Foundry's ownership. What a player has read is that player's user flag `journalSeen`.
 */
export function createJournalActions({ env, gateway }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const save = (doc, data, action) => gateway.update(doc, data, { context: { action } });
  const Cls = () => env.CONFIG.JournalEntry.documentClass;
  const isGM = () => env.game.user.isGM;

  const rawOf = (e) => e?._source?.flags?.[MODULE_ID]?.journal ?? null;
  const flagOf = (e) => readJournal(rawOf(e));
  const pagesOf = (e) => [...(e.pages?.contents ?? [])].filter((p) => p.isOwner || p.visible !== false).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  const entries = () => realJournals(env.game.journal).filter((e) => e.visible);
  const folders = () => [...(env.game.folders ?? [])].filter((f) => f.type === "JournalEntry" && !isInternalFolder(f) && (isGM() || f.displayed));
  const players = () => env.game.users.filter((u) => !u.isGM).map((u) => ({ id: u.id, name: u.name }));
  const access = (e) => accessOf(e._source.ownership, players());
  const questOf = (e) => (flagOf(e).type === "quest" ? questView(readQuest(rawOf(e)?.quest), e.isOwner === true) : null);

  /** What the viewer can read in it; kept until the journal changes. */
  const kept = new WeakMap();
  function contents(e) {
    const have = kept.get(e);
    if (have) return have;
    const pages = pagesOf(e).map((p) => ({ type: p.type, name: p.name, html: p.text?.content ?? "", src: p.src ?? "", caption: p.image?.caption ?? "" }));
    const out = contentsOf(flagOf(e), rawOf(e), pages, e.isOwner === true);
    out.sign = readSign(e.name, out.text);
    kept.set(e, out);
    return out;
  }
  for (const h of ["createJournalEntryPage", "updateJournalEntryPage", "deleteJournalEntryPage"]) env.Hooks.on(h, (p) => kept.delete(p.parent));
  env.Hooks.on("updateJournalEntry", (e) => kept.delete(e));

  // ---- read or not (players) ---------------------------------------------------------------------------------------
  const seen = () => env.game.user.getFlag(MODULE_ID, "journalSeen") ?? null;
  /** The first time, everything already there counts as read. */
  async function startSeen() {
    if (isGM() || seen()) return;
    await env.game.user.setFlag(MODULE_ID, "journalSeen", { start: "1", ...Object.fromEntries(entries().map((e) => [e.id, contents(e).sign])) });
  }
  const isNew = (e) => { if (isGM() || e.isOwner) return false; const s = seen(); return Boolean(s) && s[e.id] !== contents(e).sign; };
  async function markSeen(e) { if (isNew(e)) await env.game.user.setFlag(MODULE_ID, "journalSeen", { [e.id]: contents(e).sign }); }

  // ---- journals ----------------------------------------------------------------------------------------------------
  const canCreate = () => env.game.user.can?.("JOURNAL_CREATE") ?? isGM();
  async function create({ name, type, folder = null }) {
    const data = { name: name.trim() || F("BUXA.Jr.NewOf", { type: L(`BUXA.Jr.Type.${type}`) }), folder, flags: { [MODULE_ID]: { journal: journalFlag(type) } } };
    if (type === "writing") data.pages = [{ name: data.name, type: "text", text: { content: "" } }];
    const [made] = await Cls().createDocuments([data]);
    return made ?? null;
  }
  /** Gone at once, with Undo: the same journal comes back, links to it included. */
  async function remove(e) {
    if (!e?.isOwner) return;
    const data = e.toObject();
    try { await e.delete(); } catch (err) { console.error("Buxa | journal delete", err); notices.warn(L("BUXA.Jr.DeleteFailed")); return; }
    notices.undo(F("BUXA.Jr.Deleted", { name: data.name }), () => Cls().createDocuments([data], { keepId: true }), L("BUXA.Jr.Undo"));
  }
  const duplicate = (e) => e.clone({ name: F("BUXA.Pl.CopyName", { name: e.name }) }, { save: true });
  const setFlag = (e, changes) => save(e, { [`flags.${MODULE_ID}.journal`]: { ...journalFlag(flagOf(e).type), ...changes } }, "journal-flag");
  const setCover = (e, src) => (flagOf(e).type === "quest"
    ? save(e, { [`flags.${MODULE_ID}.journal.quest`]: questEdit(readQuest(rawOf(e)?.quest), { kind: "field", field: "img", value: src }) }, "journal-cover")
    : setFlag(e, { cover: src }));
  async function pickCover(e) {
    const src = await pickImage({ type: "image", current: contents(e).thumb, allowNone: true, title: e.name });
    if (typeof src === "string") await setCover(e, src);
  }

  // ---- who sees it -------------------------------------------------------------------------------------------------
  const setAccess = (e, ownership) => save(e, { ownership }, "journal-access");
  const share = (e, on) => setAccess(e, shareAll(e._source.ownership, on, players()));
  /** Opens it on the players' screens. users: ids, or null for all of them. They see it even while it is not shared. */
  const show = (doc, users = null) => env.foundry.documents.collections.Journal.show(doc, { force: true, users: users ?? [] });

  // ---- folders and order -------------------------------------------------------------------------------------------
  const inFolder = (f) => [...env.game.journal].filter((e) => { for (let p = e.folder; p; p = p.folder) if (p.id === f.id) return true; return false; });
  const newFolder = (name, parent = null) => env.CONFIG.Folder.documentClass.create({ name, type: "JournalEntry", folder: parent, sorting: "m" });
  const setFolder = (f, data) => save(f, data, "journal-folder");
  const shareFolder = (f, on) => Cls().updateDocuments(inFolder(f).filter((e) => e.isOwner).map((e) => ({ _id: e.id, ownership: shareAll(e._source.ownership, on, players()) })));
  /** Only the folder goes: what was inside moves up a level. Undo puts it all back in. */
  async function removeFolder(f) {
    const data = f.toObject();
    const held = [...env.game.journal].filter((e) => e.folder?.id === f.id).map((e) => e.id);
    const subs = env.game.folders.filter((x) => x.folder?.id === f.id).map((x) => x.id);
    await f.delete({ deleteSubfolders: false, deleteContents: false });
    notices.undo(F("BUXA.Jr.Deleted", { name: data.name }), async () => {
      const Folder = env.CONFIG.Folder.documentClass;
      await Folder.createDocuments([data], { keepId: true });
      const still = (list, from) => list.filter((id) => from.get(id)).map((_id) => ({ _id, folder: data._id }));
      await Folder.updateDocuments(still(subs, env.game.folders));
      await Cls().updateDocuments(still(held, env.game.journal));
    }, L("BUXA.Jr.Undo"));
  }
  /** A journal or folder dropped into a folder (null: the top of the list). */
  async function moveInto(doc, folderId) {
    if (!doc || (doc.folder?.id ?? null) === folderId) return;
    if (doc.documentName === "JournalEntry" && doc.isOwner) await setFolder(doc, { folder: folderId });
    if (doc.documentName !== "Folder" || !isGM() || doc.type !== "JournalEntry") return;
    // Never into itself or a folder inside it.
    for (let p = env.game.folders.get(folderId); p; p = p.folder) if (p.id === doc.id) return;
    await setFolder(doc, { folder: folderId });
  }
  /** A journal dropped before or after another one. */
  async function placeBy(entry, target, before) {
    if (!entry?.isOwner || !target || entry === target || !isGM()) return;
    const folder = target.folder?.id ?? null;
    const siblings = entries().filter((e) => e !== entry && (e.folder?.id ?? null) === folder).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name));
    // Journals that never had an order of their own share one number: give them the order they are shown in first.
    if (new Set(siblings.map((e) => e.sort)).size < siblings.length) await Cls().updateDocuments(siblings.map((e, i) => ({ _id: e.id, sort: (i + 1) * 100000 })));
    await entry.sortRelative({ target, siblings, sortBefore: before, updateData: { folder } });
  }

  return {
    L, F, rawOf, flagOf, questOf, pagesOf, entries, folders, players, access, contents, startSeen, isNew, markSeen,
    canCreate, create, remove, duplicate, setFlag, pickCover, rename: (e, name) => renameEntry(gateway, e, name),
    setAccess, share, show, newFolder, setFolder, shareFolder, removeFolder, moveInto, placeBy
  };
}
