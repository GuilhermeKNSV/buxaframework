import { MODULE_ID } from "../../data/module.mjs";
import { roleOf } from "../../core/directory/model.mjs";
import { readFolderKind, RARITY_TYPES } from "../../core/directory/folder-kind.mjs";

const li = (t) => t?.[0] ?? t;
const icon = (n) => `<i class="fa-solid ${n}"></i>`;

/**
 * The right-click menus of the sidebar lists, folder panels and folder windows (owner 2026-12-26: shorter). What a
 * click, a double click or a drag already does is not repeated here (open, move to a tab). Foundry's own entries
 * stay in charge of their work; other modules still add theirs through Foundry's hooks.
 */

/**
 * A folder: open as a window, new thing, new folder, edit, rarity, delete.
 * base: Foundry's entries · o: { env, type, key, edit, window, create, createFolder, setKind, remove, canCreate, canCreateFolder }
 */
export function folderMenu(base, o) {
  const { env, type } = o;
  const idOf = (h) => li(h)?.closest("[data-folder-id]")?.dataset.folderId;
  const get = (h) => env.game.folders.get(idOf(h));
  const special = (h) => roleOf(get(h)?._source.flags?.[MODULE_ID]?.directory, type);
  const rarity = (h) => readFolderKind(get(h)?._source.flags?.[MODULE_ID]?.folder).kind === "rarity";
  const canKind = (h) => RARITY_TYPES.includes(type) && Boolean(get(h)) && get(h).canUserModify?.(env.game.user, "update") !== false && !special(h);
  const ours = [
    { label: "BUXA.Dir.Ctx.OpenWindow", icon: icon("fa-window-restore"), visible: () => Boolean(o.window), onClick: (e, h) => o.window(idOf(h), { x: e?.clientX ?? 0, y: e?.clientY ?? 0 }) },
    { label: `BUXA.Dir.Ctx.CreateHere.${o.key}`, icon: icon("fa-plus"), visible: () => o.canCreate(), onClick: (e, h) => o.create(idOf(h), { left: e?.clientX ?? 0, right: e?.clientX ?? 0, top: e?.clientY ?? 0, bottom: e?.clientY ?? 0 }) },
    { label: "BUXA.Dir.Ctx.FolderInside", icon: icon("fa-folder-plus"), visible: () => o.canCreateFolder(), onClick: (_e, h) => o.createFolder(idOf(h)) }
  ];
  const drop = new Set(["FOLDER.CreateTable", "FOLDER.Export", "FOLDER.Remove", "FOLDER.Delete"]);
  const keep = base.filter((x) => !drop.has(x.label)).map((x) => (x.label === "FOLDER.Edit" && o.edit ? { ...x, label: "BUXA.Dir.Ctx.EditFolder", onClick: (_e, h) => o.edit(idOf(h)) } : x));
  return [...ours, ...keep,
    // Owner 2026-12-16: turn a folder into a rarity folder (or back) from its menu.
    { label: "BUXA.Dir.Ctx.MakeRarity", icon: icon("fa-gem"), visible: (h) => canKind(h) && !rarity(h), onClick: (_e, h) => o.setKind(idOf(h), "rarity") },
    { label: "BUXA.Dir.Ctx.MakePlain", icon: icon("fa-folder"), visible: (h) => canKind(h) && rarity(h), onClick: (_e, h) => o.setKind(idOf(h), "plain") },
    // Foundry has two entries for this; the question asks which.
    { label: "BUXA.Dir.Ctx.Delete", icon: icon("fa-trash"), group: "bxf-last", visible: (h) => env.game.user.isGM && Boolean(get(h)) && !special(h), onClick: (_e, h) => o.remove(idOf(h)) }];
}

/**
 * An item, actor or scene: edit, what its list adds (battle), duplicate, delete. With several picked, right-clicking
 * one of them does it to all.
 * o: { env, extra: [], edit(docs) | null, docOf(li), group(doc) → docs, copy(), remove() }
 */
export function entryMenu(base, o) {
  const gm = () => o.env.game.user.isGM;
  const many = (t) => { const d = o.docOf(li(t)); return d ? o.group(d) : []; };
  const all = (entry, run) => ({ ...entry, onClick: (e, t) => (many(t).length > 1 ? run() : entry.onClick(e, t)) });
  const kept = base.map((x) => {
    // A click already opens the sheet: only offered to those who have no quick editor.
    if (x.label === "SIDEBAR.Edit") return { ...x, label: "BUXA.Dir.Ctx.OpenSheet", visible: (t) => !(o.edit && gm()) && (typeof x.visible === "function" ? x.visible(t) : x.visible !== false) };
    if (x.label === "SIDEBAR.Duplicate") return all(x, o.copy);
    if (x.label === "SIDEBAR.Delete") return all(x, o.remove);
    return x;
  });
  const edit = o.edit ? [{ label: "BUXA.Dir.Ctx.Edit", icon: "fa-solid fa-pen-to-square", visible: gm, onClick: (_e, t) => { const d = many(t); if (d.length) o.edit(d); } }] : [];
  return [...edit, ...o.extra, ...kept];
}

/**
 * Delete a folder: only the folder (what it holds moves up one level), or with everything inside. An empty one goes
 * after one plain question. ask: DialogV2.
 */
export async function askDeleteFolder(env, folder, inside) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const { DialogV2 } = env.foundry.applications.api;
  const p = env.document.createElement("p");
  p.textContent = F(inside ? "BUXA.Dir.Del.Ask" : "BUXA.Dir.Del.AskEmpty", { name: folder.name, n: inside });
  const buttons = [
    { action: "folder", label: L(inside ? "BUXA.Dir.Del.Folder" : "BUXA.Dir.Ctx.Delete"), default: true },
    ...(inside ? [{ action: "all", label: F("BUXA.Dir.Del.All", { n: inside }) }] : []),
    { action: "no", label: L("BUXA.Common.Cancel") }
  ];
  const pick = await DialogV2.wait({ window: { title: L("BUXA.Dir.Del.Title") }, classes: ["bxf", "bxf-dialog"], content: p.outerHTML, buttons, rejectClose: false }).catch(() => null);
  if (pick === "folder") return folder.delete({ deleteSubfolders: false, deleteContents: false });
  if (pick === "all") return folder.delete({ deleteSubfolders: true, deleteContents: true });
  return null;
}
