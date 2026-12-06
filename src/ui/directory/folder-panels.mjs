import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { buildPanelView } from "./directory-context.mjs";
import { onEscape } from "../base/escape-stack.mjs";

const W = 260;
/** Every directory's panels: only one directory may show panels at a time (owner 2026-11-12). */
const ALL = new Set();
const GAP = 6;

/**
 * Folders opened as panels beside the sidebar (owner pick board 20 A; spec R11, R37). Each open folder is a panel
 * to the left of the sidebar; a folder opened inside a panel opens the next panel further left. Escape, switching
 * tab or segment closes them all. Panels refresh with the directory; they are never rebuilt during a drag (R11).
 * Items in panels keep Foundry's drag data and the directory's own context menus.
 */
export function createFolderPanels({ env, directory, data, state, move, moveFolder, create, createFolder, select = () => {}, selected = () => new Set() }) {
  const doc = env.document;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const host = doc.createElement("div");
  host.className = "bxf bxf-dir-panels";
  doc.body.append(host);
  let dragging = false;
  let menus = [];

  const sidebar = () => doc.getElementById("sidebar") ?? directory.element;
  function place() {
    const r = sidebar().getBoundingClientRect();
    const list = directory.element?.querySelector(".directory-list")?.getBoundingClientRect();
    const top = list ? list.top : r.top;
    Object.assign(host.style, { top: `${top}px`, right: `${env.innerWidth - r.left + GAP}px`, height: `${Math.max(200, r.bottom - top - 8)}px` });
  }

  async function draw() {
    if (dragging) return;
    const s = state();
    // The right-click menus are made once (each one adds a listener on the panel host that is never removed).
    // close() is async and fails when the menu is not open (owner's console 2026-11-25): only close an open one, and swallow a late failure.
    menus.forEach((m) => { if (m.element?.isConnected) Promise.resolve().then(() => m.close?.({ animate: false })).catch(() => {}); });
    // A folder deleted while open (here or by another GM) leaves the list: otherwise Escape and the width kept
    // counting a panel nobody can see.
    const empty = () => { host.replaceChildren(); host.style.width = ""; };
    if (!s.openFolders.length || directory.active === false) return empty();
    const { folders, docs } = data();
    const have = new Set(folders.map((f) => f.id));
    if (s.openFolders.some((id) => !have.has(id))) s.openFolders = s.openFolders.filter((id) => have.has(id));
    if (!s.openFolders.length) return empty();
    const o = { type: directory.documentName, localize: L, format: F, canCreate: directory._canCreateEntry(), ...directory.sortView };
    const html = [];
    for (const id of s.openFolders) {
      const v = buildPanelView(folders, docs, id, s, o);
      if (v) html.push(await env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/directory/panel.hbs`, v));
    }
    // Panels read right to left: the first (outermost) folder sits next to the sidebar.
    // Owner 2026-12-05: picking or opening something redrew the panels and threw each list back to the top.
    const scroll = new Map([...host.querySelectorAll("[data-panel-list]")].map((el) => [el.dataset.panelList, el.scrollTop]));
    const had = new Set([...host.querySelectorAll("[data-panel]")].map((el) => el.dataset.panel));
    host.innerHTML = html.reverse().join("");
    for (const el of host.querySelectorAll("[data-panel-list]")) if (scroll.get(el.dataset.panelList)) el.scrollTop = scroll.get(el.dataset.panelList);
    // Owner 2026-12-05: a panel that was already open does not slide in again (the flicker on every click).
    for (const el of host.querySelectorAll("[data-panel]")) if (had.has(el.dataset.panel)) el.classList.add("is-kept");
    host.style.width = `${s.openFolders.length * (W + GAP)}px`;
    for (const el of host.querySelectorAll("[data-entry-id]")) el.classList.toggle("is-selected", selected().has(el.dataset.entryId));
    place();
    const ContextMenu = env.foundry.applications.ux.ContextMenu.implementation;
    if (!menus.length) {
      menus.push(new ContextMenu(host, ".directory-item[data-entry-id]", directory._getEntryContextOptions(), { jQuery: false, fixed: true, classes: ["bxf", "bxf-ctx"] }));
      menus.push(new ContextMenu(host, ".folder .folder-header", directory._getFolderContextOptions(), { jQuery: false, fixed: true, classes: ["bxf", "bxf-ctx"] }));
    }
  }

  /** Open a folder at a depth (0 = from the sidebar); opening it again closes it and everything beyond it. */
  function toggle(folderId, depth) {
    // Opening panels in one directory closes the others' (Items, Actors, Scenes would otherwise stack in one place).
    for (const other of ALL) if (other !== api) other.closeAll(true);
    const s = state();
    const at = s.openFolders.indexOf(folderId);
    if (at >= 0) s.openFolders = s.openFolders.slice(0, at);
    else s.openFolders = [...s.openFolders.slice(0, depth), folderId];
    draw();
  }
  /** quiet: also redraw the owner's list so its open-folder marks go away. */
  function closeAll(redraw = false) {
    if (!state().openFolders.length) return;
    state().openFolders = [];
    host.replaceChildren();
    if (redraw) directory.render({ parts: ["directory"] });
  }

  // Clicks: folders open the next panel, entries open their sheet, header buttons create or close.
  host.addEventListener("click", (e) => {
    const t = e.target;
    const pick = (e.ctrlKey || e.metaKey || e.shiftKey) && t.closest("[data-entry-id]");
    if (pick) { e.preventDefault(); return select(pick.dataset.entryId, e.shiftKey ? pick : null); }
    const panel = t.closest("[data-panel]");
    const depth = panel ? state().openFolders.indexOf(panel.dataset.panel) + 1 : 0;
    const close = t.closest("[data-panel-close]");
    if (close) { const s = state(); s.openFolders = s.openFolders.slice(0, s.openFolders.indexOf(close.dataset.panelClose)); directory.render({ parts: ["directory"] }); return draw(); }
    const sortBtn = t.closest("[data-panel-sort]");
    if (sortBtn) return directory.pickSort(sortBtn);
    const add = t.closest("[data-panel-create]");
    if (add) return create(add.dataset.panelCreate);
    const nf = t.closest("[data-panel-folder]");
    if (nf) return createFolder(nf.dataset.panelFolder);
    const folder = t.closest(".folder-header")?.closest("[data-folder-id]");
    if (folder) return toggle(folder.dataset.folderId, depth);
    const entry = t.closest("[data-entry-id]");
    if (entry && t.closest("[data-action=activateEntry]")) directory.collection.get(entry.dataset.entryId)?.sheet?.render(true);
    return undefined;
  });
  host.addEventListener("dblclick", (e) => {
    const entry = e.target.closest("[data-entry-id]");
    if (entry) directory.openEntry(entry.dataset.entryId);
  });

  // Drag: the same data Foundry's directory gives, so sheets, the map and other modules accept it.
  host.addEventListener("dragstart", (e) => {
    const entry = e.target.closest("[data-entry-id]");
    const folder = e.target.closest("[data-folder-id]");
    const item = entry ? directory.collection.get(entry.dataset.entryId) : null;
    const f = !item && folder ? env.game.folders.get(folder.dataset.folderId) : null;
    const dragData = item?.toDragData() ?? f?.toDragData();
    if (!dragData) return;
    dragging = true;
    e.dataTransfer.setData("text/plain", JSON.stringify(dragData));
  });
  host.addEventListener("dragend", () => { dragging = false; draw(); });
  host.addEventListener("dragover", (e) => {
    if (!e.target.closest("[data-panel]")) return;
    e.preventDefault();
    for (const x of host.querySelectorAll(".is-drop")) x.classList.remove("is-drop");
    (e.target.closest(".folder") ?? e.target.closest("[data-panel]"))?.classList.add("is-drop");
  });
  host.addEventListener("dragleave", (e) => { if (!host.contains(e.relatedTarget)) for (const x of host.querySelectorAll(".is-drop")) x.classList.remove("is-drop"); });
  host.addEventListener("drop", async (e) => {
    const panel = e.target.closest("[data-panel]");
    if (!panel) return;
    e.preventDefault();
    dragging = false;
    for (const x of host.querySelectorAll(".is-drop")) x.classList.remove("is-drop");
    let d;
    try { d = JSON.parse(e.dataTransfer.getData("text/plain")); } catch { return; }
    const into = e.target.closest(".folder")?.dataset.folderId ?? panel.dataset.panel;
    if (d?.type === "Folder") {
      const folder = await env.foundry.utils.fromUuid(d.uuid);
      if (folder && folder.id !== into) await moveFolder(folder.id, into);
    } else if (d?.type === directory.documentName) {
      const entry = await directory._getDroppedEntryFromData(d);
      if (entry) await move(entry, into);
    }
    draw();
  });

  // Escape closes open panels first (owner 2026-11-12); only then does Foundry's own Escape (the main menu) run.
  // Window capture runs before Foundry's KeyboardManager (client/helpers/interaction/keyboard-manager.mjs:26).
  const offEscape = onEscape(() => {
    if (!state().openFolders.length) return false;
    closeAll();
    directory.render({ parts: ["directory"] });
    return true;
  });
  env.addEventListener?.("resize", place);
  // The directory is a long-lived sidebar tab; its panels go with it.
  directory.bxfScope?.add?.(() => { host.remove(); offEscape(); env.removeEventListener?.("resize", place); ALL.delete(api); });

  // Switching or collapsing the sidebar closes panels of a directory that is no longer shown.
  const onTab = (app) => { if (app !== directory) closeAll(true); };
  const onCollapse = (_s, collapsed) => { if (collapsed) closeAll(true); };
  const hTab = env.Hooks?.on?.("changeSidebarTab", onTab);
  const hCol = env.Hooks?.on?.("collapseSidebar", onCollapse);
  directory.bxfScope?.add?.(() => { env.Hooks?.off?.("changeSidebarTab", hTab); env.Hooks?.off?.("collapseSidebar", hCol); });
  /** Picking marks the cards in place: no redraw, so nothing flickers or scrolls. */
  function mark() { for (const el of host.querySelectorAll("[data-entry-id]")) el.classList.toggle("is-selected", selected().has(el.dataset.entryId)); }
  const api = { toggle, closeAll, refresh: draw, mark };
  ALL.add(api);
  return api;
}
