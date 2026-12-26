import { JOURNAL_TYPES } from "../../core/journal/journal.mjs";
import { esc } from "../../core/html.mjs";
import { floatBox, floatMenu } from "../base/float.mjs";
import { askColor, floatAsk, floatPick } from "../base/float-ask.mjs";
import { btn, cross, seg } from "../base/kit.mjs";
import { notices } from "../base/notices.mjs";
import { TYPE_ICON } from "./journal-actions.mjs";

/**
 * The boxes of the Journal tab and page (board 126 A): the right-click menus, a new journal, who sees it, who to show it to.
 * deps: { env, act (journal-actions), open(id) }
 */
export function createJournalMenus({ env, act, open }) {
  const { L, F } = act;
  const words = () => ({ find: L("BUXA.Jr.Find"), close: L("BUXA.BShop.Close"), save: L("BUXA.Mp.Save"), empty: L("BUXA.Jr.NoMatch") });
  const ask = (o) => floatAsk({ env, ...words(), ...o });
  const pickFrom = (o) => floatPick({ env, ...words(), ...o });

  /** The button's words: who sees this journal. */
  function whoLabel(e) {
    const a = act.access(e);
    return a.everyone ? L("BUXA.Jr.Everyone") : a.nobody ? L("BUXA.Jr.OnlyGM") : a.names.length > 2 ? F("BUXA.Jr.NPlayers", { n: a.names.length }) : a.names.join(", ") || L("BUXA.Jr.OnlyGM");
  }

  function shareBox(e, at) {
    const box = floatBox({ env, at, label: L("BUXA.Jr.WhoSees"), kind: "bxf-float is-share", onClose: () => env.Hooks.off("updateJournalEntry", hook) });
    const draw = () => {
      const a = act.access(e);
      box.el.innerHTML = `<header><b>${esc(L("BUXA.Jr.WhoSees"))}</b>${cross("close", words().close)}</header>
${seg("all", [["on", L("BUXA.Jr.Everyone")], ["off", L("BUXA.Jr.OnlyGM")]], a.everyone ? "on" : a.nobody ? "off" : null, { label: L("BUXA.Jr.WhoSees") }).replace('--i:0"', a.everyone ? '--i:0"' : '--i:0" data-mixed=""')}
${act.players().map((p) => `<div class="bxf-float__who"><span>${esc(p.name)}</span>${seg(p.id, [["0", L("BUXA.Jr.Level.0")], ["2", L("BUXA.Jr.Level.2")], ["3", L("BUXA.Jr.Level.3")]], String(a.levels[p.id]), { label: p.name })}</div>`).join("")}`;
    };
    const hook = env.Hooks.on("updateJournalEntry", (doc) => { if (doc.id === e.id) draw(); });
    box.el.addEventListener("click", (ev) => {
      if (ev.target.closest('[data-act="close"]')) return box.close();
      const b = ev.target.closest("[data-set]");
      if (!b) return undefined;
      return b.dataset.set === "all" ? act.share(e, b.dataset.value === "on") : act.setAccess(e, { [b.dataset.set]: Number(b.dataset.value) });
    });
    draw();
    box.place();
  }

  /** Opens a journal (or one picture) on the players' screens. show(users: ids | null) */
  function showMenu(at, title, show) {
    const online = env.game.users.filter((u) => u.active && !u.isGM);
    if (!online.length) { notices.warn(L("BUXA.Jr.NoOneOnline")); return; }
    floatMenu({ env, at, title, items: [{ act: "", label: L("BUXA.Jr.Everyone") }, "-", ...online.map((u) => ({ act: u.id, label: u.name }))], pick: (id) => show(id ? [id] : null) });
  }

  /** A new journal: its kind and its name, together. */
  function createBox(at, folder = null) {
    let type = "writing";
    const box = floatBox({ env, at, label: L("BUXA.Jr.New"), kind: "bxf-float is-new" });
    box.el.innerHTML = `<header><b>${esc(L("BUXA.Jr.New"))}</b>${cross("close", words().close)}</header>
<div class="bxf-float__kinds" role="radiogroup">${JOURNAL_TYPES.map((t) => `<button type="button" role="radio" aria-checked="${t === type}" data-kind="${t}"><i class="${TYPE_ICON[t]}" aria-hidden="true"></i>${esc(L(`BUXA.Jr.Type.${t}`))}</button>`).join("")}</div>
<form><input class="bxf-k-in" type="text" name="text" maxlength="120" placeholder="${esc(L("BUXA.Jr.Name"))}" aria-label="${esc(L("BUXA.Jr.Name"))}">${btn("save", L("BUXA.Jr.Create"), { kind: "is-go" })}</form>
${env.game.user.isGM ? btn("folder", L("BUXA.Jr.NewFolder"), { kind: "is-quiet" }) : ""}`;
    const input = box.el.querySelector("input");
    let busy = false;
    const make = async () => {
      if (busy) return;
      busy = true;
      const made = await act.create({ name: input.value, type, folder });
      box.close();
      if (made) open(made.id);
    };
    box.el.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); make(); });
    box.el.addEventListener("click", (e) => {
      const k = e.target.closest("[data-kind]");
      if (k) {
        type = k.dataset.kind;
        for (const b of box.el.querySelectorAll("[data-kind]")) b.setAttribute("aria-checked", String(b === k));
        input.focus();
      }
      const b = e.target.closest("[data-act]")?.dataset.act;
      if (b === "close") box.close();
      if (b === "save") make();
      if (b === "folder") folderAsk(at, folder);
    });
    box.place();
    input.focus();
  }
  const folderAsk = (at, parent = null) => ask({ at, title: L("BUXA.Jr.NewFolder"), done: (name) => { if (name) act.newFolder(name, parent); } });

  function moveBox(e, at) {
    const path = (f) => (f.folder ? `${path(f.folder)} / ${f.name}` : f.name);
    pickFrom({ at, title: L("BUXA.Jr.Move"), items: [{ id: "", name: L("BUXA.Jr.TopLevel") }, ...act.folders().map((f) => ({ id: f.id, name: path(f) })).sort((a, b) => a.name.localeCompare(b.name))].filter((f) => f.id !== (e.folder?.id ?? "")), pick: (id) => act.moveInto(e, id || null) });
  }

  /** more: rows of the open page · from the list, "Open" comes first */
  function entryMenu(e, at, { inPage = false, more = [], pickMore = () => {}, back = null } = {}) {
    const own = e.isOwner;
    floatMenu({
      env, at, title: e.name, back,
      items: [
        !inPage && { act: "open", label: L("BUXA.Jr.Open") },
        !inPage && own && { act: "show", label: L("BUXA.Jr.ShowPlayers") },
        !inPage && own && { act: "who", label: L("BUXA.Jr.WhoSees"), value: whoLabel(e) },
        ...more, more.length && own && "-",
        own && { act: "rename", label: L("BUXA.Pl.Menu.Rename") },
        own && { act: "cover", label: L("BUXA.Jr.Cover") },
        own && act.canCreate() && { act: "copy", label: L("BUXA.Pl.Menu.Duplicate") },
        own && { act: "move", label: L("BUXA.Jr.Move"), value: e.folder?.name ?? "" },
        own && "-", own && { act: "remove", label: L("BUXA.Jr.Delete"), danger: true }
      ],
      pick(what, from) {
        if (what === "open") open(e.id);
        else if (what === "show") showMenu(at, L("BUXA.Jr.ShowPlayers"), (users) => act.show(e, users));
        else if (what === "who") shareBox(e, at);
        else if (what === "rename") ask({ at: from, title: L("BUXA.Pl.Menu.Rename"), value: e.name, max: 120, done: (name) => act.rename(e, name) });
        else if (what === "cover") act.pickCover(e);
        else if (what === "copy") act.duplicate(e);
        else if (what === "move") moveBox(e, at);
        else if (what === "remove") act.remove(e);
        else pickMore(what, from);
      }
    });
  }

  function folderMenu(f, at, back) {
    floatMenu({
      env, at, title: f.name, back,
      items: [
        { act: "new", label: L("BUXA.Jr.NewHere") }, { act: "sub", label: L("BUXA.Jr.NewFolder") }, "-",
        { act: "show", label: L("BUXA.Jr.FolderShow") }, { act: "hide", label: L("BUXA.Jr.FolderHide") }, "-",
        { act: "rename", label: L("BUXA.Pl.Menu.Rename") }, { act: "color", label: L("BUXA.Jr.FColor") }, { act: "remove", label: L("BUXA.Jr.FDelete"), danger: true }
      ],
      pick(what, from) {
        if (what === "new") createBox(at, f.id);
        else if (what === "sub") folderAsk(from, f.id);
        else if (what === "show" || what === "hide") act.shareFolder(f, what === "show");
        else if (what === "rename") ask({ at: from, title: L("BUXA.Pl.Menu.Rename"), value: f.name, done: (name) => { if (name) act.setFolder(f, { name }); } });
        else if (what === "color") askColor({ env, at: from, value: f.color?.css ?? "#d9b25a", done: (color) => act.setFolder(f, { color }) });
        else if (what === "remove") act.removeFolder(f);
      }
    });
  }

  return { ask, pickFrom, whoLabel, shareBox, showMenu, createBox, entryMenu, folderMenu };
}
