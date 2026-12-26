import { MODULE_ID } from "../../data/module.mjs";
import { esc } from "../../core/html.mjs";
import { TRACK_VERSION } from "../../core/sound/tracks.mjs";
import { isAudio, moveId, nameOfFile, withList } from "../../core/sound/library.mjs";
import { notices } from "../base/notices.mjs";

/**
 * What the Playlists tab does to Foundry's playlists (board 124 A): add, order, group, play, queue, remove. The
 * documents stay Foundry's own; Buxa's settings live in flags (core/sound/library, tracks, turn-music).
 * deps: { env, gateway, player (integrations/playlist-player) }
 */
const STEP = 100000;

export function createPlaylistActions({ env, gateway, player }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const Playlist = () => env.getDocumentClass("Playlist");
  const elapsed = (s) => (typeof s.bxfElapsed === "function" ? s.bxfElapsed() : s.sound?.currentTime ?? 0);
  const flagOf = (doc, key) => doc._source.flags?.[MODULE_ID]?.[key];
  const context = { action: "playlists" };

  /** The tracks as they are listed: by hand, or by name where the playlist says so (Foundry's own rule). */
  const ordered = (list) => [...list.sounds].sort((a, b) => (list.sorting === env.CONST.PLAYLIST_SORT_MODES.ALPHABETICAL ? a.name.localeCompare(b.name) : (a.sort ?? 0) - (b.sort ?? 0)));
  const lists = () => [...env.game.playlists].filter((p) => p.visible !== false).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name));

  async function newList(name = L("BUXA.Pl.NewPlaylist"), more = {}) {
    const sort = Math.max(0, ...lists().map((p) => p.sort ?? 0)) + STEP;
    return Playlist().create({ name, sort, mode: env.CONST.PLAYLIST_MODES.SEQUENTIAL, sorting: env.CONST.PLAYLIST_SORT_MODES.MANUAL, ...more });
  }
  /** "Single tracks": one playlist where each track plays on its own. */
  const singles = async () => env.game.playlists.find((p) => p.getFlag?.(MODULE_ID, "singles")) ?? newList(L("BUXA.Pl.Singles"), { mode: env.CONST.PLAYLIST_MODES.DISABLED, flags: { [MODULE_ID]: { singles: true } } });

  /** tracks: [{ name, path } | { name, videoId, thumb, start }] → the documents made */
  async function addTracks(list, tracks) {
    let sort = Math.max(0, ...[...list.sounds].map((s) => s.sort ?? 0));
    return list.createEmbeddedDocuments("PlaylistSound", tracks.map((t) => {
      const track = { schemaVersion: TRACK_VERSION, source: t.videoId ? "youtube" : "file", title: t.name, start: t.start ?? 0, end: null, fadeIn: 0, fadeOut: 0, ...(t.videoId ? { videoId: t.videoId, thumb: t.thumb ?? "" } : {}) };
      return { name: t.name, path: t.videoId ? null : t.path, volume: 0.5, sort: (sort += STEP), flags: { [MODULE_ID]: { track } } };
    }));
  }

  /** What YouTube says about a video: title, picture, and whether it may play inside Foundry. */
  async function lookUp(videoId) {
    const thumb = `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;
    try {
      const r = await env.fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`);
      if (r.status === 401 || r.status === 403) return { name: "", thumb, problem: L("BUXA.Pl.NoEmbed") };
      if (!r.ok) return { name: "", thumb, problem: [400, 404].includes(r.status) ? L("BUXA.Pl.NotFound") : "" };
      const j = await r.json();
      return { name: j.title ?? "", thumb: j.thumbnail_url ?? thumb, problem: "" };
    } catch {
      return { name: "", thumb, problem: "" };
    }
  }

  const picker = (type, callback) => new env.foundry.applications.apps.FilePicker.implementation({ type, current: env.game.settings.get(MODULE_ID, "musicFolder") || "", callback }).render(true);
  const remember = (folder) => env.game.settings.set(MODULE_ID, "musicFolder", folder);

  function pickFile(list) {
    picker("audio", async (path) => {
      if (!path) return;
      remember(path.split("/").slice(0, -1).join("/"));
      await addTracks(list, [{ name: nameOfFile(path), path }]);
    });
  }
  /** Every song of a folder; the ones already in the playlist are left out. */
  function pickFolder(list) {
    picker("folder", async (folder, app) => {
      const source = app?.activeSource ?? "data";
      const r = await env.foundry.applications.apps.FilePicker.implementation.browse(source, folder ?? "").catch(() => null);
      const all = (r?.files ?? []).filter(isAudio);
      const have = new Set([...list.sounds].map((s) => s.path));
      const fresh = all.filter((path) => !have.has(path));
      if (!fresh.length) return notices.warn(L(all.length ? "BUXA.Pl.FolderKnown" : "BUXA.Pl.FolderEmpty"));
      remember(folder ?? "");
      await addTracks(list, fresh.map((path) => ({ name: nameOfFile(path), path })));
      notices.info(fresh.length === 1 ? L("BUXA.Pl.FolderOne") : F("BUXA.Pl.FolderAdded", { n: fresh.length }));
    });
  }

  const pause = (s) => s.update({ playing: false, pausedTime: elapsed(s) || null });
  const toggle = (s) => (s.playing ? pause(s) : player.play(s));
  /** Jumps the whole table to a second of the track. */
  async function seek(s, second) {
    const on = s.playing;
    await s.update({ playing: false, pausedTime: Math.max(0.01, second) });
    if (on) await s.update({ playing: true });
  }
  /** After the song that plays now, whatever playlist these are in. With silence, they simply play. */
  async function playNext(sounds) {
    if (await player.playNext(sounds)) notices.info(sounds.length === 1 ? F("BUXA.Pl.Queued", { name: sounds[0].name }) : F("BUXA.Pl.QueuedMany", { n: sounds.length }));
  }
  /** Copies tracks to the end of a playlist, in the order given. */
  async function copyTo(sounds, to) {
    let sort = Math.max(0, ...[...to.sounds].map((x) => x.sort ?? 0));
    await to.createEmbeddedDocuments("PlaylistSound", sounds.map((s) => {
      const data = s.toObject();
      delete data._id;
      if (data.flags?.[MODULE_ID]) delete data.flags[MODULE_ID].turn; // a creature has one song
      return { ...data, playing: false, pausedTime: null, sort: (sort += STEP) };
    }));
  }

  /** Copy first, then remove the original: nothing is lost if the copy fails. */
  async function move(s, to) {
    const data = s.toObject();
    delete data._id;
    data.playing = false;
    data.sort = Math.max(0, ...[...to.sounds].map((x) => x.sort ?? 0)) + STEP;
    const [made] = await to.createEmbeddedDocuments("PlaylistSound", [data]);
    if (made) await s.delete();
  }

  const ask = (title, text) => env.foundry.applications.api.DialogV2.confirm({ window: { title }, classes: ["bxf", "bxf-dialog"], content: `<p>${text}</p>`, rejectClose: false }).catch(() => false);
  async function remove(s) {
    if (await ask(L("BUXA.Pl.Menu.Remove"), F("BUXA.Pl.RemoveAsk", { name: `<b>${esc(s.name)}</b>`, playlist: esc(s.parent.name) }))) await s.delete();
  }
  async function removeMany(sounds) {
    if (sounds.length === 1) return remove(sounds[0]);
    const p = sounds[0].parent;
    if (await ask(L("BUXA.Pl.Menu.Remove"), F("BUXA.Pl.RemoveMany", { n: sounds.length, playlist: esc(p.name) }))) await p.deleteEmbeddedDocuments("PlaylistSound", sounds.map((s) => s.id));
  }
  async function removeList(p) {
    if (!p.sounds.size) return p.delete();
    if (await ask(L("BUXA.Pl.Menu.DeletePlaylist"), F("BUXA.Pl.DeleteAsk", { name: `<b>${esc(p.name)}</b>`, n: p.sounds.size }))) await p.delete();
  }

  /** A dragged track takes its new place; from here on the playlist is ordered by hand. */
  async function reorder(list, id, before) {
    const next = moveId(ordered(list).map((s) => s.id), id, before);
    if (next) await list.update({ sorting: env.CONST.PLAYLIST_SORT_MODES.MANUAL, sounds: next.map((x, i) => ({ _id: x, sort: (i + 1) * STEP })) });
  }
  /** A dragged playlist: before another one, in that one's group. */
  async function reorderList(p, before) {
    const next = moveId(lists().map((x) => x.id), p.id, before?.id ?? null);
    const folder = before?.folder?.id ?? null;
    if (!next && folder === (p.folder?.id ?? null)) return;
    await Playlist().updateDocuments((next ?? lists().map((x) => x.id)).map((id, i) => ({ _id: id, sort: (i + 1) * STEP, ...(id === p.id ? { folder } : {}) })));
  }

  const groups = () => [...env.game.folders].filter((f) => f.type === "Playlist").sort((a, b) => a.name.localeCompare(b.name));
  /** Puts a playlist in a group by its name ("" = none); a new name makes the group, an empty group goes away. */
  async function setGroup(p, name) {
    const text = String(name).trim();
    const from = p.folder;
    const to = !text ? null : groups().find((f) => f.name.toLowerCase() === text.toLowerCase()) ?? await env.getDocumentClass("Folder").create({ name: text, type: "Playlist" });
    await p.update({ folder: to?.id ?? null });
    if (from && from.id !== to?.id && !env.game.playlists.some((x) => x.folder?.id === from.id) && !env.game.folders.some((f) => f.folder?.id === from.id)) await from.delete();
  }

  /** Repeat: the playlist, this song, or nothing. Where tracks play together it is every track that loops, or none. */
  async function setRepeat(p, to) {
    if (player.isLayers(p)) return p.update({ sounds: p.sounds.map((s) => ({ _id: s.id, repeat: to !== "off" })) });
    await setList(p, { ends: { all: "again", one: "one", off: "stop" }[to] });
    // A list of single songs stops after each: repeating makes it a playlist.
    if (p.mode === env.CONST.PLAYLIST_MODES.DISABLED) await p.update({ mode: env.CONST.PLAYLIST_MODES.SEQUENTIAL });
  }

  const setList = (p, changes) => gateway.updateFlag(p, "list", (cur) => withList(cur, changes), { context });

  function copyLink(s) {
    const id = s.bxfTrack?.videoId;
    if (id) env.navigator?.clipboard?.writeText(`https://www.youtube.com/watch?v=${id}`).then(() => notices.info(L("BUXA.Pl.Copied")), () => {});
  }

  return { L, F, flagOf, elapsed, ordered, lists, newList, singles, addTracks, lookUp, pickFile, pickFolder, pause, toggle, seek, playNext, isEffects: player.isEffects, copyTo, move, remove, removeMany, removeList, setRepeat, reorder, reorderList, groups, setGroup, setList, copyLink };
}
