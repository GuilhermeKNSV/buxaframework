import { MODULE_ID } from "../../data/module.mjs";
import { buildPlaylistView } from "./playlist-context.mjs";
import { createPlaylistView, slider } from "./playlist-view.mjs";
import { createPlaylistActions } from "./playlist-actions.mjs";
import { openListSettings } from "./playlist-settings.mjs";
import { openTurnBox } from "./turn-box.mjs";
import { fmtTime, parseYouTube } from "../../core/sound/tracks.mjs";
import { percentOf, toGain } from "../../core/sound/channels.mjs";
import { readTurn, readCombatMusic } from "../../core/sound/turn-music.mjs";
import { EASE_OUT, confirmGlow, refuse } from "../base/feedback.mjs";
import { closeFloat, floatMenu, pointAt } from "../base/float.mjs";
import { floatAsk } from "../base/float-ask.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { notices } from "../base/notices.mjs";
import { patch } from "../base/patch.mjs";

/**
 * The Playlists tab (boards 124 A and 125 A, owner 2026-12-22), drawn over Foundry's playlist sidebar in its render hook; the
 * playlists and tracks are Foundry's own documents. Covers first; a playlist opens as a page: its picture, its songs, and
 * the player at the bottom. Clicking the numbers picks songs in an order, to play as a set or as a mix. One box searches
 * everything and takes YouTube links. Right-click a track or a playlist for everything else.
 * "Classic list" switches back to Foundry's view (per client, this session). Players see what plays and Equalize sound.
 * deps: { env, gateway, player (integrations/playlist-player), openEqualizer(), openEditor(sound), evenOut(playlist) }
 */
export function installPlaylistPanel({ env, gateway, player, openEqualizer = () => {}, openEditor = () => {}, evenOut = null }) {
  const act = createPlaylistActions({ env, gateway, player });
  const { L, F } = act;
  const html = createPlaylistView({ L, F });
  const state = { page: null, query: "", finding: false, found: null, folded: new Set(), picks: [] };
  const roots = new Set(); // the sidebar's tab and its popped out window
  let classic = false;
  let sliding = false; // a slider is held: a redraw would pull it back
  let scrubbing = false; // the time bar is held
  let last = null; // the track shown as paused
  const trackOf = (uuid) => { try { return env.foundry.utils.fromUuidSync(uuid) ?? null; } catch { return null; } };

  const listOf = (el) => env.game.playlists.get(el?.closest("[data-list]")?.dataset.list ?? state.page) ?? null;
  const soundOf = (el) => { const row = el?.closest("[data-sound]"); return env.game.playlists.get(row?.dataset.list)?.sounds.get(row.dataset.sound) ?? null; };
  /** How long the files of the open playlist are, read from their headers one after the other. Kept for the session. */
  const lengths = new Map();
  let reading = false;
  async function readLengths() {
    if (reading) return;
    reading = true;
    for (let s; (s = [...(env.game.playlists.get(state.page)?.sounds ?? [])].find((x) => x.path && !lengths.has(x.path)));) {
      lengths.set(s.path, await new Promise((resolve) => {
        const el = new env.Audio();
        const done = (v) => { env.clearTimeout(late); el.onloadedmetadata = el.onerror = null; el.removeAttribute("src"); resolve(v); };
        const late = env.setTimeout(() => done(null), 8000);
        el.preload = "metadata";
        el.onloadedmetadata = () => done(Number.isFinite(el.duration) ? el.duration : null);
        el.onerror = () => done(null);
        el.src = s.path;
      }));
      redraw();
    }
    reading = false;
  }

  const MODE = () => env.CONST.PLAYLIST_MODES;
  const songs = () => [...env.game.playlists].flatMap((p) => [...p.sounds].map((s) => ({ uuid: s.uuid, turn: readTurn(act.flagOf(s, "turn")) })));

  function view() {
    const held = readCombatMusic(env.game.combats?.active?._source.flags?.[MODULE_ID]?.music).held[0]?.uuid;
    const playlists = act.lists().map((p) => ({
      id: p.id, uuid: p.uuid, name: p.name, mode: p.mode, playing: p.playing, fade: p.fade, channel: p.channel, flag: act.flagOf(p, "list"),
      group: p.folder ? { id: p.folder.id, name: p.folder.name } : null,
      sounds: act.ordered(p).map((s) => ({
        id: s.id, uuid: s.uuid, name: s.name, playing: s.playing, paused: s.pausedTime, repeat: s._source.repeat, volume: s._source.volume,
        flag: act.flagOf(s, "track"), turn: act.flagOf(s, "turn"), elapsed: s.playing ? act.elapsed(s) : 0, length: lengths.get(s.path) ?? (s.path ? s.sound?.duration : null) ?? null
      }))
    }));
    return buildPlaylistView({ playlists, queue: player.queue(), ...state, last, held: held ? env.foundry.utils.fromUuidSync(held)?.parent?.name ?? "" : "", isGM: env.game.user.isGM, localize: L, format: F });
  }

  const videoLists = () => [{ id: "", name: L("BUXA.Pl.Singles") }, ...act.lists().filter((p) => !p.getFlag?.(MODULE_ID, "singles")).map((p) => ({ id: p.id, name: p.name }))];

  function drawRoot(root) {
    const v = view();
    if (state.page && !v.page && !state.query) state.page = null;
    state.picks = state.picks.filter(trackOf);
    if (v.now?.playing) last = v.now.uuid;
    if (v.page) readLengths();
    const before = root.querySelector(".bxf-mu__page")?.dataset.key;
    patch(root, html(v, { query: state.query, finding: state.finding || Boolean(state.query), picks: state.picks.length, found: state.found, lists: state.found ? videoLists() : [] }));
    root.classList.toggle("is-picking", state.picks.length > 0);
    const page = root.querySelector(".bxf-mu__page");
    if (before && page && page.dataset.key !== before) {
      page.scrollTop = 0;
      const calm = env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      const from = calm || state.query ? "none" : `translateX(${page.dataset.key === "p-all" ? -10 : 10}px)`;
      page.animate?.([{ opacity: 0, transform: from }, { opacity: 1, transform: "none" }], { duration: 200, easing: EASE_OUT });
    }
    tick(root);
  }
  function redraw() {
    if (sliding) return;
    for (const root of roots) if (root.isConnected) drawRoot(root); else roots.delete(root);
  }
  const show = (changes) => { Object.assign(state, changes); redraw(); };

  /** Foundry drew its sidebar: ours goes over it (or stays, already there). */
  function mount(app) {
    const host = app.element;
    if (!host) return;
    host.classList.toggle("bxf-mu-on", !classic);
    host.querySelector(":scope > .bxf-mu-back")?.remove();
    let root = host.querySelector(":scope > .bxf-mu");
    if (classic) { root?.remove(); if (env.game.user.isGM) host.prepend(backButton(app)); return; }
    if (!root) {
      root = env.document.createElement("section");
      root.className = "bxf bxf-k bxf-mu";
      root.setAttribute("aria-label", L("BUXA.Pl.Title"));
      host.prepend(root);
      wire(root, app);
      roots.add(root);
    }
    if (!sliding) drawRoot(root);
  }
  /** In the classic view, one small link brings Buxa's view back. */
  function backButton(app) {
    const b = env.document.createElement("button");
    b.type = "button";
    b.className = "bxf bxf-mu-back";
    b.textContent = L("BUXA.Pl.BuxaView");
    b.addEventListener("click", () => { classic = false; mount(app); });
    return b;
  }

  /** The clock and the bar of what is playing. */
  function tick(root) {
    if (scrubbing) return;
    const now = root.querySelector(".bxf-mu__dock");
    const s = now && soundOf(now);
    if (!s?.playing) return;
    const at = act.elapsed(s);
    const length = Number(now.dataset.length) || 0;
    now.querySelector("[data-clock]").textContent = fmtTime(length ? at % (length + 0.5) : at);
    if (length) now.querySelector("[data-bar]").style.transform = `scaleX(${Math.min(1, (at % (length + 0.5)) / length)})`;
  }
  env.setInterval(() => { for (const root of roots) if (root.isConnected) tick(root); }, 250);

  // ---- adding ------------------------------------------------------------------------------------------------------
  async function fromLink(text, box) {
    const yt = parseYouTube(text);
    if (!yt) return false;
    const list = env.game.playlists.get(state.page);
    const info = await act.lookUp(yt.videoId);
    const name = info.name || L("BUXA.Pl.Untitled");
    if (list && !info.problem) {
      // On a playlist's page there is nothing to ask.
      const [made] = await act.addTracks(list, [{ name, videoId: yt.videoId, thumb: info.thumb, start: yt.start }]);
      show({ query: "", finding: false });
      if (made) glow(made.id);
    } else show({ query: "", found: { ...yt, ...info, name, list: list?.id ?? state.lastList ?? "" } });
    if (box) box.value = "";
    return true;
  }
  async function addFound(trim) {
    const f = state.found;
    state.lastList = f.list;
    const list = env.game.playlists.get(f.list) ?? await act.singles();
    const [made] = await act.addTracks(list, [{ name: f.name.trim() || L("BUXA.Pl.Untitled"), videoId: f.videoId, thumb: f.thumb, start: f.start }]);
    show({ found: null, page: list.id });
    if (!made) return;
    glow(made.id);
    if (trim) openEditor(made);
  }
  /** A track that just arrived: it scrolls into view and lights up once. */
  function glow(id) {
    for (const root of roots) {
      const row = root.querySelector(`[data-key="t-${id}"]`);
      row?.scrollIntoView({ block: "nearest" });
      confirmGlow(row);
    }
  }

  // ---- menus -------------------------------------------------------------------------------------------------------
  /** A name or a group: one field in a small box. */
  const askText = (o) => floatAsk({ env, save: L("BUXA.Mp.Save"), close: L("BUXA.BShop.Close"), ...o });

  // ---- picking songs, in the order they are clicked ----------------------------------------------------------------
  const picked = () => state.picks.map(trackOf).filter(Boolean);
  function pick(s, { range = false } = {}) {
    if (range && state.picks.length) {
      const all = act.ordered(s.parent).map((x) => x.uuid);
      const from = all.indexOf(state.picks.at(-1));
      const to = all.indexOf(s.uuid);
      if (from >= 0) {
        const run = from < to ? all.slice(from + 1, to + 1) : all.slice(to, from).reverse();
        return show({ picks: [...state.picks, ...run.filter((u) => !state.picks.includes(u))] });
      }
    }
    return show({ picks: state.picks.includes(s.uuid) ? state.picks.filter((u) => u !== s.uuid) : [...state.picks, s.uuid] });
  }
  async function usePicks(what, at) {
    const sounds = picked();
    if (what === "copy-picks") {
      return floatMenu({
        env, at, title: L("BUXA.Pl.Menu.AddTo"),
        items: [{ act: "", label: L("BUXA.Pl.NewPlaylist") }, "-", ...act.lists().map((p) => ({ act: p.id, label: p.name }))],
        async pick(id) {
          const to = env.game.playlists.get(id) ?? await act.newList();
          await act.copyTo(sounds, to);
          show({ picks: [], page: to.id, query: "", finding: false });
        }
      });
    }
    if (what === "drop-picks") return act.removeMany(sounds);
    show({ picks: [] });
    return what === "mix-picks" ? player.playMix(sounds) : player.playSet(sounds);
  }

  function trackMenu(s, at, back) {
    const turn = readTurn(act.flagOf(s, "turn"));
    const volume = percentOf(s._source.volume ?? 0.5);
    const others = act.lists().filter((p) => p.id !== s.parent.id);
    floatMenu({
      env, at, title: s.name, back,
      items: [
        { act: "turn", label: L("BUXA.Pl.Menu.Turn"), value: turn?.who.map((p) => p.name).join(", ") ?? "" },
        { act: "trim", label: L("BUXA.Pl.Menu.Trim") },
        ![MODE().SEQUENTIAL, MODE().SHUFFLE].includes(s.parent.mode) && { act: "loop", label: L("BUXA.Pl.Menu.Loop"), value: L(s._source.repeat ? "BUXA.Pl.On" : "BUXA.Pl.Off") },
        { label: L("BUXA.Pl.Menu.Volume"), html: `${slider("menu-volume", volume, L("BUXA.Pl.TrackVolume"))}<small>${volume}%</small>` },
        "-",
        { act: "next", label: L("BUXA.Pl.Menu.Next") },
        { act: "pick", label: L("BUXA.Pl.Select") },
        { act: "move", label: L("BUXA.Pl.Menu.Move"), off: !others.length },
        s.bxfYouTube && { act: "copy", label: L("BUXA.Pl.Menu.CopyLink") },
        { act: "rename", label: L("BUXA.Pl.Menu.Rename") },
        { act: "remove", label: L("BUXA.Pl.Menu.Remove"), danger: true }
      ],
      onInput(input) {
        input.style.setProperty("--p", `${input.value}%`);
        input.nextElementSibling.textContent = `${input.value}%`;
        s.debounceVolume(toGain(Number(input.value) / 100));
      },
      pick(what, from) {
        if (what === "turn") openTurnBox({ env, at, sound: s, act, gateway, songs });
        else if (what === "trim") openEditor(s);
        else if (what === "loop") s.update({ repeat: !s._source.repeat });
        else if (what === "next") act.playNext([s]);
        else if (what === "pick") pick(s);
        else if (what === "copy") act.copyLink(s);
        else if (what === "remove") act.remove(s);
        else if (what === "rename") askText({ at: from, title: L("BUXA.Pl.Menu.Rename"), value: s.name, done: (name) => { if (name) s.update({ name }); } });
        else if (what === "move") floatMenu({ env, at, title: L("BUXA.Pl.Menu.Move"), items: others.map((p) => ({ act: p.id, label: p.name })), pick: (id) => act.move(s, env.game.playlists.get(id)) });
      }
    });
  }

  function listMenu(p, at, back) {
    floatMenu({
      env, at, title: p.name, back,
      items: [
        { act: "settings", label: L("BUXA.Pl.Settings") },
        { act: "cover", label: L("BUXA.Pl.Menu.Cover") },
        { act: "group", label: L("BUXA.Pl.Menu.Group"), value: p.folder?.name ?? "" },
        { act: "rename", label: L("BUXA.Pl.Menu.Rename") },
        evenOut && { act: "even", label: L("BUXA.Pl.Menu.EvenOut"), off: !p.sounds.some((s) => s.path) },
        { act: "copy", label: L("BUXA.Pl.Menu.Duplicate") },
        { act: "foundry", label: L("BUXA.Pl.Menu.Settings") },
        "-",
        { act: "remove", label: L("BUXA.Pl.Menu.DeletePlaylist"), danger: true }
      ],
      async pick(what, from) {
        if (what === "settings") openListSettings({ env, at, list: p, act });
        else if (what === "cover") { const src = await pickImage({ current: act.flagOf(p, "list")?.cover ?? "", allowNone: true, title: p.name }); if (src !== null && src !== undefined) act.setList(p, { cover: src }); }
        else if (what === "group") askText({ at: from, title: L("BUXA.Pl.Menu.Group"), value: p.folder?.name ?? "", options: act.groups().filter((f) => f.id !== p.folder?.id).map((f) => f.name), done: (name) => act.setGroup(p, name) });
        else if (what === "rename") askText({ at: from, title: L("BUXA.Pl.Menu.Rename"), value: p.name, done: (name) => { if (name) p.update({ name }); } });
        else if (what === "even") evenOut(p);
        else if (what === "copy") p.clone({ name: F("BUXA.Pl.CopyName", { name: p.name }), playing: false }, { save: true });
        else if (what === "foundry") p.sheet.render(true);
        else if (what === "remove") act.removeList(p);
      }
    });
  }

  const addMenu = (list, at, root) => floatMenu({
    env, at, title: L("BUXA.Pl.AddTitle"),
    items: [{ act: "files", label: L("BUXA.Pl.FilesPick") }, { act: "folder", label: L("BUXA.Pl.FolderPick") }, { act: "link", label: L("BUXA.Pl.LinkPick") }],
    pick(what) { if (what === "files") act.pickFile(list); else if (what === "folder") act.pickFolder(list); else seek(root); }
  });
  const mainMenu = (at, app) => floatMenu({
    env, at, title: L("BUXA.Pl.Title"),
    items: [{ act: "stop", label: L("BUXA.Pl.StopAll"), off: !env.game.playlists.some((p) => p.playing) }, { act: "equalize", label: L("BUXA.Sound.Title") }, { act: "classic", label: L("BUXA.Pl.Classic") }],
    pick(what) {
      if (what === "stop") for (const p of env.game.playlists) { if (p.playing) p.stopAll(); }
      if (what === "equalize") openEqualizer();
      if (what === "classic") { classic = true; closeFloat(); mount(app); }
    }
  });

  // ---- wiring ------------------------------------------------------------------------------------------------------
  function clicked(e, root, app) {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const list = listOf(b);
    const s = soundOf(b);
    const at = b.getBoundingClientRect();
    switch (b.dataset.act) {
      case "open": return show({ page: list.id, query: "", finding: false, picks: [] });
      case "goto": return show({ page: list.id, query: "", finding: false });
      case "back": return show({ page: null, query: "", finding: false, picks: [] });
      case "find": return state.finding ? show({ query: "", finding: false }) : seek(root);
      case "new": return act.newList().then((p) => { show({ page: p.id, query: "", finding: false }); const name = root.querySelector('[data-text="name"]'); name?.focus(); name?.select(); });
      case "add": return addMenu(list, at, root);
      case "files": return act.pickFile(list);
      case "folder": return act.pickFolder(list);
      case "menu": return mainMenu(at, app);
      case "list-menu": return listMenu(list, at, b);
      case "track-menu": return trackMenu(s, at, b);
      case "pick": return pick(s, { range: e.shiftKey });
      // While songs are being picked, the whole row picks.
      case "track": return state.picks.length || e.ctrlKey || e.metaKey || e.shiftKey ? pick(s, { range: e.shiftKey }) : act.toggle(s);
      case "play-picks": case "mix-picks": case "copy-picks": case "drop-picks": return usePicks(b.dataset.act, at);
      case "clear-picks": return show({ picks: [] });
      case "pause": return !s.playing ? act.toggle(s) : player.isMusic(s) && s.parent.sounds.filter((x) => x.playing).length > 1 ? player.pauseList(s.parent) : act.pause(s);
      case "play-list": return player.playList(list);
      case "pause-list": return player.pauseList(list);
      case "shuffle": return list.update({ mode: list.mode === MODE().SHUFFLE ? MODE().SEQUENTIAL : MODE().SHUFFLE });
      case "together": return list.update({ mode: list.mode === MODE().SIMULTANEOUS ? MODE().SEQUENTIAL : MODE().SIMULTANEOUS });
      case "repeat": return act.setRepeat(list, b.dataset.to);
      case "stop": return player.stop([s]);
      case "stop-all": return player.stopAll(s);
      // Back starts the song over, unless it only just began.
      case "prev": return s.playing && act.elapsed(s) > 3 ? act.seek(s, 0) : player.go(s.parent, s, { dir: -1 });
      case "next": return player.go(s.parent, s);
      case "fold": { const id = b.closest("[data-group]").dataset.group; if (!state.folded.delete(id)) state.folded.add(id); return redraw(); }
      case "found-off": return show({ found: null });
      case "found-add": return addFound(false);
      case "found-trim": return addFound(true);
      case "equalize": return openEqualizer();
      default: return undefined;
    }
  }
  /** The search box, ready to type or paste in. */
  function seek(root) {
    show({ finding: true });
    root.querySelector("[data-find]")?.focus();
  }

  /** The time bar follows the pointer from the press on; the table jumps there on release. */
  function wireScrub(root) {
    root.addEventListener("pointerdown", (e) => {
      const bar = e.target.closest("[data-scrub]");
      if (!bar || e.button !== 0) return;
      const dock = bar.closest("[data-length]");
      const s = soundOf(bar);
      const length = Number(dock.dataset.length);
      const box = bar.getBoundingClientRect();
      let to = 0;
      const follow = (ev) => {
        to = Math.max(0, Math.min(1, (ev.clientX - box.left) / box.width));
        bar.firstElementChild.style.transform = `scaleX(${to})`;
        dock.querySelector("[data-clock]").textContent = fmtTime(to * length);
      };
      const off = (ev) => {
        bar.removeEventListener("pointermove", follow);
        bar.classList.remove("is-held");
        if (ev.type === "pointerup" && s) act.seek(s, to * length).finally(() => { scrubbing = false; }); else scrubbing = false;
      };
      scrubbing = true;
      bar.classList.add("is-held");
      bar.setPointerCapture(e.pointerId);
      bar.addEventListener("pointermove", follow);
      for (const type of ["pointerup", "pointercancel"]) bar.addEventListener(type, off, { once: true });
      follow(e);
    });
  }

  function wire(root, app) {
    const gm = env.game.user.isGM;
    wireScrub(root);
    root.addEventListener("click", (e) => { const r = clicked(e, root, app); r?.catch?.((error) => notices.error?.(error.message)); });
    root.addEventListener("contextmenu", (e) => {
      const el = e.target.closest("[data-menu], .bxf-mu__also, .bxf-mu__dock");
      if (!gm || !el) return;
      e.preventDefault();
      e.stopPropagation();
      if (el.dataset.menu === "list") listMenu(listOf(el), pointAt(e));
      else if (el.dataset.menu === "group") { const f = env.game.folders.get(el.closest("[data-group]").dataset.group); floatMenu({ env, at: pointAt(e), title: f.name, items: [{ act: "rename", label: L("BUXA.Pl.Menu.Rename") }, { act: "remove", label: L("BUXA.Pl.Menu.Ungroup"), danger: true }], pick: (what, from) => (what === "remove" ? f.delete() : askText({ at: from, title: L("BUXA.Pl.Menu.Rename"), value: f.name, done: (name) => { if (name) f.update({ name }).then(redraw); } })) }); }
      else trackMenu(soundOf(el), pointAt(e));
    });
    root.addEventListener("input", (e) => {
      const t = e.target;
      if (t.matches("[data-find]")) { if (!parseYouTube(t.value) || t.value.length < 12) show({ query: t.value }); else fromLink(t.value, t); return; }
      if (t.dataset.text === "found-name") state.found.name = t.value;
      if (!t.matches("[data-range]")) return;
      t.style.setProperty("--p", `${t.value}%`);
      soundOf(t)?.debounceVolume(toGain(Number(t.value) / 100));
    });
    root.addEventListener("change", (e) => {
      const t = e.target;
      if (t.dataset.text === "name") { const name = t.value.trim(); if (name) listOf(t).update({ name }); else redraw(); }
      if (t.dataset.text === "found-list") state.found.list = t.value;
    });
    root.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target.matches("[data-text='name']")) e.target.blur();
      if (e.key === "Enter" && e.target.matches("[data-find]") && /^(https?:|www\.|youtu)/i.test(e.target.value.trim()) && !parseYouTube(e.target.value)) { refuse(e.target.parentElement); notices.warn(L("BUXA.Pl.NotYouTube")); }
      if (e.key !== "Escape") return;
      const looking = (state.query || state.finding || state.found) && e.target.closest(".bxf-mu__find, .bxf-mu__found");
      if (!looking && !state.picks.length) return;
      e.stopPropagation();
      if (looking) { e.target.value = ""; show({ query: "", finding: false, found: null }); } else show({ picks: [] });
    });
    root.addEventListener("pointerdown", (e) => { if (e.target.matches("[data-range]")) sliding = true; });
    for (const type of ["pointerup", "pointercancel"]) env.addEventListener(type, () => { if (sliding) { sliding = false; env.setTimeout(redraw, 350); } });
    if (gm) wireDrag(root);
  }

  /** Drag a track or a cover to its new place; both also drop on a scene, a journal or the hotbar as Foundry's own. */
  function wireDrag(root) {
    let from = null;
    let mark = null;
    const clear = () => { mark?.classList.remove("is-before", "is-after"); mark = null; };
    root.addEventListener("dragstart", (e) => {
      const el = e.target.closest?.("[data-menu='track'], [data-menu='list']");
      if (!el) return;
      e.stopPropagation();
      const doc = el.dataset.menu === "track" ? soundOf(el) : listOf(el);
      from = { el, kind: el.dataset.menu };
      e.dataTransfer.setData("text/plain", JSON.stringify(doc.toDragData()));
    });
    root.addEventListener("dragover", (e) => {
      if (!from) return;
      e.preventDefault();
      const over = e.target.closest(`[data-menu='${from.kind}']`);
      clear();
      if (!over || over === from.el || state.query) return;
      const r = over.getBoundingClientRect();
      mark = over;
      over.classList.add((from.kind === "track" ? e.clientY > r.top + r.height / 2 : e.clientX > r.left + r.width / 2) ? "is-after" : "is-before");
    });
    root.addEventListener("drop", (e) => {
      if (!from) return;
      e.preventDefault();
      e.stopPropagation();
      if (!mark) return;
      const after = mark.classList.contains("is-after");
      const next = after ? mark.nextElementSibling : mark;
      if (from.kind === "track") act.reorder(listOf(from.el), from.el.dataset.sound, next?.dataset.sound ?? null);
      else act.reorderList(listOf(from.el), listOf(next?.matches("[data-menu='list']") ? next : mark));
    });
    root.addEventListener("dragend", () => { clear(); from = null; });
  }

  env.Hooks.on("renderPlaylistDirectory", mount);
  // Linked creatures, playlist settings and what a turn holds change without Foundry drawing its own list again.
  const later = env.foundry.utils.debounce(redraw, 30);
  for (const h of ["updatePlaylist", "updatePlaylistSound", "updateCombat", "deleteCombat", "updateFolder", "deleteFolder"]) env.Hooks.on(h, later);
  env.Hooks.on("updateSetting", (s) => { if (s?.key === `${MODULE_ID}.musicQueue`) later(); });
  return { redraw };
}
