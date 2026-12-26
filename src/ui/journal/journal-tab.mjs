import { esc } from "../../core/html.mjs";
import { questLine, tabLists } from "../../core/journal/tab.mjs";
import { pointAt } from "../base/float.mjs";
import { find } from "../base/kit.mjs";
import { notices } from "../base/notices.mjs";
import { patch } from "../base/patch.mjs";
import { TYPE_ICON } from "./journal-actions.mjs";

const FOLDED = "bxf-journal-folded";

/**
 * The Journal tab (board 126 A, owner 2026-12-22), drawn over Foundry's own list in its render hook: active quests as
 * cards, then folders and journals, finished quests at the end. A click opens the journal's page beside the tab.
 * One box searches names and the text inside. Rows drag to a folder, between other rows, or onto the map as a note.
 * deps: { env, act (journal-actions), menus (journal-menus), open(id), current() → the open journal's id }
 */
export function installJournalTab({ env, act, menus, open, current }) {
  const { L } = act;
  const roots = new Set(); // the sidebar's tab and its popped out window
  let folded;
  try { folded = new Set(JSON.parse(env.localStorage?.getItem(FOLDED) ?? '["finished"]')); } catch { folded = new Set(["finished"]); }
  const state = { query: "", finding: false };

  const thumb = (e, cls = "") => (e.thumb ? `<img class="bxf-jt__pic${cls}" src="${esc(e.thumb)}" alt="" loading="lazy">` : `<i class="bxf-jt__pic is-icon ${TYPE_ICON[e.type]}${cls}" aria-hidden="true"></i>`);
  const marks = (e) => `${e.isNew ? `<i class="bxf-jt__new" role="img" aria-label="${esc(L("BUXA.Jr.Unread"))}"></i>` : ""}${e.hidden && env.game.user.isGM ? `<i class="bxf-jt__off fa-solid fa-eye-slash" role="img" aria-label="${esc(L("BUXA.Jr.OnlyGM"))}"></i>` : ""}`;
  const lit = (name) => {
    const i = state.query ? name.toLowerCase().indexOf(state.query.trim().toLowerCase()) : -1;
    return i < 0 ? esc(name) : `${esc(name.slice(0, i))}<mark>${esc(name.slice(i, i + state.query.trim().length))}</mark>${esc(name.slice(i + state.query.trim().length))}`;
  };
  const row = (e, depth = 0, hit = null) => `<button type="button" class="bxf-jt__row${hit ? " has-hit" : ""}" data-key="e-${e.id}" data-entry="${e.id}" draggable="true" style="--d:${depth}"${e.id === current() ? ' aria-current="true"' : ""}>${thumb(e)}<span class="bxf-jt__name"><b>${lit(e.name)}</b>${hit ? `<small>${esc(hit.before)}<mark>${esc(hit.hit)}</mark>${esc(hit.after)}</small>` : ""}</span>${marks(e)}</button>`;
  const card = (e) => {
    const line = questLine(e.view);
    const says = [line.next || L(`BUXA.Jr.Q.Status.${e.view.status}`), line.count].filter(Boolean).join(" · ");
    return `<button type="button" class="bxf-jt__quest" data-key="q-${e.id}" data-entry="${e.id}" draggable="true" style="--c:var(--bxf-rarity-${e.view.rarity}-name)"${e.id === current() ? ' aria-current="true"' : ""}>${thumb(e)}<span class="bxf-jt__name"><b>${esc(e.name)}</b><small>${esc(says)}</small><i class="bxf-jt__bar"><i style="transform:scaleX(${line.done})"></i></i></span>${marks(e)}</button>`;
  };
  const section = (id, label, list, draw) => (list.length ? `<button type="button" class="bxf-jt__cap" data-key="c-${id}" data-fold="${id}" aria-expanded="${!folded.has(id)}"><span>${esc(L(label))}</span><em>${list.length}</em></button>${folded.has(id) ? "" : list.map(draw).join("")}` : "");
  const folder = (f) => `<button type="button" class="bxf-jt__folder" data-key="f-${f.id}" data-folder="${f.id}" data-fold="${f.id}" draggable="${env.game.user.isGM}" aria-expanded="${f.open}" style="--d:${f.depth};--c:${esc(f.color || "var(--bxf-line-strong)")}"><span>${esc(f.name)}</span><em>${f.count}</em></button>`;

  function view() {
    const isGM = env.game.user.isGM;
    const list = act.entries().map((e) => {
      const text = act.contents(e);
      const quest = act.questOf(e);
      return { id: e.id, name: e.name, folder: e.folder?.id ?? null, sort: e.sort, type: act.flagOf(e).type, text: text.text, thumb: text.thumb, isNew: act.isNew(e), hidden: isGM && act.access(e).nobody, quest, view: quest };
    });
    const byId = new Map(list.map((e) => [e.id, e]));
    const folders = act.folders().map((f) => ({ id: f.id, name: f.name, parent: f.folder?.id ?? null, sort: f.sort }));
    const lists = tabLists({ folders, entries: list, query: state.query, closed: folded, isGM });
    return { ...lists, news: list.some((e) => e.isNew), rows: lists.rows.map((r) => (r.kind === "folder" ? { ...r, color: env.game.folders.get(r.id)?.color?.css } : { ...r, entry: byId.get(r.id) })) };
  }

  function html(v) {
    const finding = state.finding || Boolean(state.query);
    const body = v.found ? v.found.map((r) => row(r.entry, 0, r.hit)).join("") || `<p class="bxf-jt__none">${esc(L("BUXA.Jr.NoMatch"))}</p>`
      : `${section("active", "BUXA.Jr.Active", v.active, card)}${v.rows.map((r) => (r.kind === "folder" ? folder(r) : row(r.entry, r.depth))).join("")}${v.active.length || v.rows.length || v.finished.length ? "" : `<p class="bxf-jt__none">${esc(L("BUXA.Jr.Nothing"))}</p>`}`;
    return `<header class="bxf-jt__head"><b>${esc(L("BUXA.Jr.Title"))}</b><button type="button" class="bxf-jt__ico" data-act="find" aria-label="${esc(L("BUXA.Jr.Search"))}" aria-pressed="${finding}"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i></button>${act.canCreate() ? `<button type="button" class="bxf-jt__ico is-go" data-act="new" aria-label="${esc(L("BUXA.Jr.New"))}"><i class="fa-solid fa-plus" aria-hidden="true"></i></button>` : ""}</header>
${finding ? `<div class="bxf-jt__find" data-key="find">${find(state.query, L("BUXA.Jr.Search"))}</div>` : ""}<div class="bxf-jt__list" data-key="list">${body}</div>${!v.found && v.finished.length ? `<div class="bxf-jt__done" data-key="done">${section("finished", "BUXA.Jr.Finished", v.finished, (e) => row(e))}</div>` : ""}`;
  }

  function redraw() {
    if (!roots.size) return;
    const v = view();
    for (const root of roots) if (root.isConnected) patch(root, html(v)); else roots.delete(root);
    env.document.querySelector('#sidebar-tabs [data-tab="journal"]')?.classList.toggle("bxf-has-new", v.news);
  }

  function mount(app) {
    const host = app.element;
    if (!host) return;
    host.classList.add("bxf-jt-on");
    if (!host.querySelector(":scope > .bxf-jt")) {
      const root = env.document.createElement("section");
      root.className = "bxf bxf-k bxf-jt";
      root.setAttribute("aria-label", L("BUXA.Jr.Title"));
      host.prepend(root);
      wire(root);
      roots.add(root);
    }
    redraw();
  }

  // ---- wiring ------------------------------------------------------------------------------------------------------
  const entryOf = (el) => env.game.journal.get(el?.closest("[data-entry]")?.dataset.entry) ?? null;
  const folderOf = (el) => env.game.folders.get(el?.closest("[data-folder]")?.dataset.folder) ?? null;
  function seek(root) {
    state.finding = !state.finding && !state.query;
    if (!state.finding) state.query = "";
    redraw();
    if (state.finding) root.querySelector("[data-find]")?.focus();
  }
  function fold(id) {
    if (!folded.delete(id)) folded.add(id);
    try { env.localStorage?.setItem(FOLDED, JSON.stringify([...folded])); } catch { /* private window */ }
    redraw();
  }
  function clicked(e, root) {
    const b = e.target.closest("button");
    if (!b) return undefined;
    if (b.dataset.act === "find") return seek(root);
    if (b.dataset.act === "new") return menus.createBox(b.getBoundingClientRect(), env.game.user.isGM ? env.game.journal.get(current())?.folder?.id ?? null : null);
    if (b.dataset.entry) return open(b.dataset.entry);
    return b.dataset.fold ? fold(b.dataset.fold) : undefined;
  }
  function wire(root) {
    root.addEventListener("click", (e) => { Promise.resolve(clicked(e, root)).catch((error) => notices.error(error.message)); });
    root.addEventListener("contextmenu", (e) => {
      const entry = entryOf(e.target);
      const f = folderOf(e.target);
      e.stopPropagation();
      e.preventDefault();
      if (entry) menus.entryMenu(entry, pointAt(e), { back: e.target.closest("[data-entry]") });
      else if (f && env.game.user.isGM) menus.folderMenu(f, pointAt(e), e.target.closest("[data-folder]"));
      else if (act.canCreate() && e.target.closest(".bxf-jt__list")) menus.createBox(pointAt(e));
    });
    root.addEventListener("input", (e) => { if (e.target.matches("[data-find]")) { state.query = e.target.value; redraw(); } });
    root.addEventListener("keydown", (e) => {
      if (!e.target.matches("[data-find]")) return;
      if (e.key === "Enter") root.querySelector(".bxf-jt__list [data-entry]")?.click();
      if (e.key !== "Escape") return;
      e.stopPropagation();
      state.query = "";
      state.finding = false;
      redraw();
    });
    wireDrag(root);
  }

  /** A journal dragged out of a compendium is copied into the world. */
  async function bringIn(e) {
    let data = null;
    try { data = JSON.parse(e.dataTransfer?.getData("text/plain") || "null"); } catch { /* not a document */ }
    if (data?.type !== "JournalEntry" || !data.uuid || !act.canCreate()) return;
    e.preventDefault();
    e.stopPropagation();
    const folder = folderOf(e.target)?.id ?? null;
    const doc = await env.foundry.utils.fromUuid(data.uuid);
    if (doc?.pack) await env.game.journal.importFromCompendium(env.game.packs.get(doc.pack), doc.id, { folder });
  }

  /** The dragged thing is a normal Foundry drag, so it also lands on the map (a note), in a text (a link) or on the hotbar. */
  function wireDrag(root) {
    let from = null;
    let mark = null;
    const clear = () => { mark?.classList.remove("is-before", "is-after", "is-into"); mark = null; };
    root.addEventListener("dragstart", (e) => {
      const doc = entryOf(e.target) ?? folderOf(e.target);
      if (!doc) return;
      e.stopPropagation();
      from = doc;
      e.dataTransfer.setData("text/plain", JSON.stringify(doc.toDragData()));
    });
    root.addEventListener("dragover", (e) => {
      if (!from && act.canCreate()) e.preventDefault();
      if (!from?.isOwner || state.query) return;
      e.preventDefault();
      clear();
      const into = e.target.closest("[data-folder]");
      const by = from.documentName === "JournalEntry" ? e.target.closest(".bxf-jt__row[data-entry]") : null;
      if (into) { mark = into; into.classList.add("is-into"); } else if (by && by.dataset.entry !== from.id && env.game.user.isGM) {
        const r = by.getBoundingClientRect();
        mark = by;
        by.classList.add(e.clientY > r.top + r.height / 2 ? "is-after" : "is-before");
      }
    });
    root.addEventListener("drop", (e) => {
      if (!from) { bringIn(e); return; }
      e.preventDefault();
      e.stopPropagation();
      const [doc, at] = [from, mark];
      const work = at?.dataset.folder ? act.moveInto(doc, at.dataset.folder) : at ? act.placeBy(doc, entryOf(at), at.classList.contains("is-before")) : e.target.closest(".bxf-jt__list") ? act.moveInto(doc, null) : null;
      work?.catch((error) => notices.error(error.message));
      clear();
    });
    root.addEventListener("dragend", () => { clear(); from = null; });
  }

  env.Hooks.on("renderJournalDirectory", mount);
  const later = env.foundry.utils.debounce(redraw, 30);
  for (const h of ["createJournalEntry", "updateJournalEntry", "deleteJournalEntry", "createJournalEntryPage", "updateJournalEntryPage", "deleteJournalEntryPage", "createFolder", "updateFolder", "deleteFolder"]) env.Hooks.on(h, later);
  env.Hooks.on("updateUser", (u) => { if (u.id === env.game.user.id) later(); });
  return { redraw };
}
