import { esc } from "../../core/html.mjs";
import { btn } from "../base/kit.mjs";

/**
 * The Playlists tab's HTML (board 125 A). Pure: a view from playlist-context → a string for `patch`.
 * data-key keeps a row's element across redraws; data-act is what a click does. No text explains a control here: a
 * control that needs a sentence is the wrong control (owner 2026-12-22).
 */
const icon = (name) => `<i class="fa-solid fa-${name}" aria-hidden="true"></i>`;
const ico = (act, name, label, more = "", kind = "") => `<button type="button" class="bxf-mu__ico${kind ? ` ${kind}` : ""}" data-act="${act}" aria-label="${esc(label)}"${more}>${icon(name)}</button>`;
const pic = (src, kind = "") => `<img class="bxf-mu__pic${kind ? ` ${kind}` : ""}" src="${esc(src)}" alt="" loading="lazy" draggable="false">`;
export const slider = (name, value, label) => `<input type="range" class="bxf-mu__range" min="0" max="100" step="1" data-range="${name}" value="${value}" style="--p:${value}%" aria-label="${esc(label)}">`;
const EQ = '<span class="bxf-mu__eq" aria-hidden="true"><i></i><i></i><i></i></span>';

export function createPlaylistView({ L, F }) {
  const menu = ' aria-haspopup="menu"';
  const headAll = (v) => `<header class="bxf-mu__head" data-key="head-all"><b>${esc(L("BUXA.Pl.Title"))}</b>${v.isGM ? `${btn("new", L("BUXA.Pl.New"))}${ico("menu", "ellipsis", L("BUXA.Pl.More"), menu)}` : ""}</header>`;

  const REPEAT = { all: "one", one: "off", off: "all" };
  /** A playlist's page: its picture and name, then what you do with it. */
  function hero(l) {
    const all = l.repeat === "one" && l.mode === "together" ? "all" : l.repeat;
    const toggle = (act, name, label, on, more = "") => ico(act, name, label, ` aria-pressed="${on}"${more}`, "is-mode");
    const modes = l.effects ? "" : `${toggle("shuffle", "shuffle", L("BUXA.Pl.Shuffle"), l.mode === "shuffle")}${toggle("repeat", "repeat", L(`BUXA.Pl.Repeat.${all}`), all !== "off", ` data-state="${all}" data-to="${l.mode === "together" ? (all === "off" ? "all" : "off") : REPEAT[all]}"`)}${toggle("together", "layer-group", L("BUXA.Pl.Together"), l.mode === "together")}`;
    return `<header class="bxf-mu__hero" data-key="hero-${l.id}" data-list="${l.id}"><img class="bxf-mu__art" src="${esc(l.cover)}" alt="" draggable="false">
<div class="bxf-mu__top">${ico("back", "chevron-left", L("BUXA.Pl.Back"))}${ico("list-menu", "ellipsis", L("BUXA.Pl.More"), menu)}</div>
<input type="text" class="bxf-mu__name" data-text="name" value="${esc(l.name)}" maxlength="80" spellcheck="false" aria-label="${esc(L("BUXA.Pl.Name"))}"><small>${esc(l.sub)}</small></header>
<div class="bxf-mu__acts" data-key="acts-${l.id}" data-list="${l.id}">${l.effects ? "" : ico(l.playing ? "pause-list" : "play-list", l.playing ? "pause" : "play", L(l.playing ? "BUXA.Pl.Pause" : "BUXA.Pl.Play"), l.tracks.length ? "" : " disabled", "is-go is-big")}${modes}<span></span>${ico("find", "magnifying-glass", L("BUXA.Pl.Find"))}${ico("add", "plus", L("BUXA.Pl.Add"), menu)}</div>`;
  }

  const find = (query) => `<label class="bxf-k-find bxf-mu__find" data-key="find">${icon("magnifying-glass")}<input type="search" data-find value="${esc(query)}" placeholder="${esc(L("BUXA.Pl.Find"))}" aria-label="${esc(L("BUXA.Pl.Find"))}"></label>`;

  const card = (l) => `<div class="bxf-mu__card${l.playing ? " is-on" : ""}" data-key="l-${l.id}" data-list="${l.id}" data-menu="list" draggable="true">
<button type="button" class="bxf-mu__open" data-act="open">${pic(l.cover, "is-cover")}<b>${esc(l.name)}</b><small>${esc(l.sub)}</small></button>
${l.effects ? "" : ico(l.playing ? "pause-list" : "play-list", l.playing ? "pause" : "play", `${L(l.playing ? "BUXA.Pl.Pause" : "BUXA.Pl.Play")}: ${l.name}`, l.tracks.length ? "" : " disabled", "is-go")}</div>`;
  const cards = (lists) => `<div class="bxf-mu__cards">${lists.map(card).join("")}</div>`;

  /** Its number, or: sound bars while it plays, its place among the songs you are picking, its place in a picked set. */
  const mark = (t) => (t.pick ? `<b>${t.pick}</b>` : t.playing ? EQ : `<span class="${t.turnIn ? "is-set" : ""}">${t.turnIn || t.n}</span>`);
  function row(t, showList = false) {
    const sub = [t.whose && `<em>${esc(t.whose)}</em>`, t.next && `<em>${esc(L("BUXA.Pl.UpNext"))}</em>`, showList && esc(t.listName)].filter(Boolean).join(", ");
    return `<div class="bxf-mu__track${t.playing ? " is-on" : ""}${t.pick ? " is-picked" : ""}" data-key="t-${t.id}" data-sound="${t.id}" data-list="${t.listId}" data-menu="track" draggable="true">
<button type="button" class="bxf-mu__mark" data-act="pick" role="checkbox" aria-checked="${t.pick > 0}" aria-label="${esc(`${L("BUXA.Pl.Select")}: ${t.name}`)}">${mark(t)}</button>
<button type="button" class="bxf-mu__play" data-act="track" aria-label="${esc(`${L(t.playing ? "BUXA.Pl.Pause" : "BUXA.Pl.Play")}: ${t.name}`)}">${pic(t.cover)}<span class="bxf-mu__two"><b>${esc(t.name)}</b>${sub ? `<small>${sub}</small>` : ""}</span>${t.loops ? icon("repeat") : ""}<span class="bxf-mu__len">${t.length}</span></button>
${ico("track-menu", "ellipsis", `${L("BUXA.Pl.More")}: ${t.name}`, menu)}</div>`;
  }

  /** A video that was just pasted: where should it go? */
  const found = (f, lists) => (f ? `<section class="bxf-mu__found" data-key="found">${pic(f.thumb, "is-wide")}
<input type="text" class="bxf-k-in" data-text="found-name" value="${esc(f.name)}" placeholder="${esc(L("BUXA.Pl.Name"))}" aria-label="${esc(L("BUXA.Pl.Name"))}">
${f.problem ? `<p class="bxf-mu__bad">${esc(f.problem)}</p>` : `<select class="bxf-k-in" data-text="found-list" aria-label="${esc(L("BUXA.Pl.Playlist"))}">${lists.map((l) => `<option value="${esc(l.id)}"${l.id === f.list ? " selected" : ""}>${esc(l.name)}</option>`).join("")}</select>`}
<div class="bxf-mu__btns">${btn("found-off", L("BUXA.Common.Cancel"), { kind: "is-quiet" })}${f.problem ? "" : `${btn("found-trim", L("BUXA.Pl.AddTrim"))}${btn("found-add", L("BUXA.Pl.Add"), { kind: "is-go" })}`}</div></section>` : "");

  const none = (title, actions = "") => `<div class="bxf-mu__none"><b>${esc(title)}</b>${actions}</div>`;

  function body(v) {
    if (v.results) {
      const { lists, tracks } = v.results;
      if (!lists.length && !tracks.length) return `<div class="bxf-mu__page" data-key="p-find">${none(L("BUXA.Pl.NoneFound"))}</div>`;
      return `<div class="bxf-mu__page" data-key="p-find">${lists.length ? cards(lists) : ""}<div class="bxf-mu__rows">${tracks.slice(0, 80).map((t) => row(t, true)).join("")}</div></div>`;
    }
    if (v.page) {
      const l = v.page;
      return `<div class="bxf-mu__page" data-key="p-${l.id}"><div class="bxf-mu__rows" data-rows>${l.tracks.map((t) => row(t)).join("")}</div>
${l.tracks.length ? "" : none(L("BUXA.Pl.NoTracks"), `<div class="bxf-mu__btns">${btn("files", L("BUXA.Pl.FilesPick"))}${btn("folder", L("BUXA.Pl.FolderPick"))}${btn("find", L("BUXA.Pl.LinkPick"))}</div>`)}</div>`;
    }
    if (v.empty) return `<div class="bxf-mu__page" data-key="p-all">${none(L("BUXA.Pl.Empty"), `<div class="bxf-mu__btns">${btn("new", L("BUXA.Pl.NewPlaylist"), { kind: "is-go" })}</div>`)}</div>`;
    return `<div class="bxf-mu__page" data-key="p-all">${v.groups.map((g) => `<section class="bxf-mu__group" data-key="g-${g.id || "none"}" data-group="${g.id}">${g.name ? (g.id ? `<button type="button" class="bxf-mu__ghead" data-act="fold" data-menu="group" aria-expanded="${g.open}">${icon("chevron-down")}<span>${esc(g.name)}</span><small>${g.lists.length}</small></button>` : `<div class="bxf-mu__ghead is-still"><span>${esc(g.name)}</span></div>`) : ""}<div class="bxf-mu__fold${g.open ? " is-open" : ""}"${g.open ? "" : " inert"}><div>${cards(g.lists)}</div></div></section>`).join("")}</div>`;
  }

  /** What plays, always at the bottom. Its top edge is the time: press or drag it. */
  function dock(v) {
    const n = v.now;
    if (!n) return "";
    const at = ` data-sound="${n.id}" data-list="${n.listId}"`;
    return `<section class="bxf-mu__dock${n.playing ? " is-playing" : ""}" data-key="dock"${at} data-length="${n.seconds ?? ""}" aria-label="${esc(L("BUXA.Pl.NowPlaying"))}">
<img class="bxf-mu__glow" data-key="glow-${n.id}" src="${esc(n.cover)}" alt="" draggable="false">
<div class="bxf-mu__scrub" data-key="scrub"${v.isGM && n.seconds ? " data-scrub" : ""}><i data-own data-bar style="transform:scaleX(${n.pct / 100})"></i></div>
${v.others.map((o) => `<div class="bxf-mu__also" data-key="also-${o.id}" data-sound="${o.id}" data-list="${o.listId}">${EQ}<b>${esc(o.name)}</b>${v.isGM ? ico("stop", "xmark", `${L("BUXA.Pl.Stop")}: ${o.name}`) : ""}</div>`).join("")}
<div class="bxf-mu__now" data-key="now"><button type="button" class="bxf-mu__who" data-key="who-${n.id}" data-act="goto"${v.isGM ? "" : " disabled"}>${pic(n.cover)}<span><b>${esc(n.name)}</b><small><span data-own data-clock>${n.elapsedText}</span>${n.lengthText ? ` / ${n.lengthText}` : ""}${n.onTurn ? ` <em>${esc(n.sub)}</em>` : ""}</small></span></button></div>
${v.isGM ? `<div class="bxf-mu__ctl" data-key="ctl">${n.steps ? ico("prev", "backward-step", L("BUXA.Pl.Prev")) : ""}${ico("pause", n.playing ? "pause" : "play", L(n.playing ? "BUXA.Pl.Pause" : "BUXA.Pl.Play"), "", "is-go")}${ico("stop-all", "stop", L("BUXA.Pl.Stop"))}${n.steps ? ico("next", "forward-step", L("BUXA.Pl.Next")) : ""}<label class="bxf-mu__vol">${icon("volume-low")}${slider("volume", n.volume, L("BUXA.Pl.TrackVolume"))}</label></div>` : ""}</section>`;
  }

  /** Songs are being picked: what to do with them. */
  const picked = (n) => `<section class="bxf-mu__picked" data-key="picked">${btn("play-picks", F("BUXA.Pl.PlayPicks", { n }), { kind: "is-go" })}${btn("mix-picks", L("BUXA.Pl.Mix"), { disabled: n < 2 })}${ico("copy-picks", "folder-plus", L("BUXA.Pl.Menu.AddTo"), menu)}${ico("drop-picks", "trash", L("BUXA.Pl.Menu.Remove"))}${ico("clear-picks", "xmark", L("BUXA.Pl.Clear"))}</section>`;

  /** The whole tab. ui: { query, finding, picks, found, lists (for the found video) } */
  return function html(v, ui) {
    if (!v.isGM) return `${headAll(v)}${v.now ? "" : `<p class="bxf-mu__quiet" data-key="quiet">${esc(L("BUXA.Pl.Nothing"))}</p>`}${dock(v)}<div class="bxf-mu__btns is-pad" data-key="eq">${btn("equalize", L("BUXA.Sound.Title"))}</div>`;
    const seeking = !v.page || ui.finding;
    return `${v.page ? hero(v.page) : headAll(v)}${seeking ? find(ui.query) : ""}${found(ui.found, ui.lists)}${body(v)}${ui.picks ? picked(ui.picks) : ""}${ui.picks ? "" : dock(v)}`;
  };
}
