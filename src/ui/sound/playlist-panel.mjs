import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { buildPlaylistView } from "./playlist-context.mjs";
import { parseYouTube, TRACK_VERSION } from "../../core/sound/tracks.mjs";
import { toGain } from "../../core/sound/channels.mjs";
import { notices } from "../base/notices.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * The Playlists tab (board 58 A, owner 2026-11-14), drawn over Foundry's playlist sidebar in its render hook; the
 * playlists and tracks are Foundry's own documents (shuffle, repeat, modes and permissions stay Foundry's).
 * "Classic list" switches back to Foundry's view (per client, this session). Players see what is playing and an
 * Equalize sound button.
 * deps: { env, openEqualizer(), openEditor(sound) }
 */
export function installPlaylistPanel({ env, openEqualizer = () => {}, openEditor = () => {}, evenOut = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const expanded = new Set();
  let classic = false;
  let drawSeq = 0;
  const timers = new WeakMap();
  const modeKey = (m) => ({ [-1]: "off", 0: "sequential", 1: "shuffle", 2: "together" })[m] ?? "sequential";
  const soundOf = (el) => env.game.playlists.get(el?.dataset.playlist)?.sounds.get(el?.dataset.sound) ?? null;
  const elapsedOf = (s) => (typeof s.bxfElapsed === "function" ? s.bxfElapsed() : s.sound?.currentTime ?? 0);

  function data() {
    return [...env.game.playlists].filter((p) => p.visible !== false).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name)).map((p) => ({
      id: p.id, name: p.name, mode: p.mode, playing: p.playing,
      sounds: [...p.sounds].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)).map((s) => ({ id: s.id, name: s.name, path: s.path, playing: s.playing, repeat: s.repeat, volume: s.volume, flag: s._source.flags?.[MODULE_ID]?.track, elapsed: s.playing ? elapsedOf(s) : 0 }))
    }));
  }

  async function draw(app) {
    const host = app.element;
    if (!host) return;
    host.querySelector(":scope > .bxf-pl")?.remove();
    host.classList.toggle("bxf-pl-on", !classic);
    if (classic) { host.querySelector(":scope > .bxf-pl-back")?.remove(); return addBack(host, app); }
    host.querySelector(":scope > .bxf-pl-back")?.remove();
    const view = buildPlaylistView({ playlists: data(), expanded, isGM: env.game.user.isGM, localize: L, modeLabel: (m) => L(`BUXA.Pl.Mode.${modeKey(m)}`) });
    const seq = ++drawSeq;
    const html = await env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/sound/playlist-panel.hbs`, view);
    if (seq !== drawSeq) return;
    host.querySelector(":scope > .bxf-pl")?.remove();
    host.insertAdjacentHTML("afterbegin", html);
    const root = host.querySelector(":scope > .bxf-pl");
    wire(root, app);
    tick(root);
  }

  /** In the classic view, one small link brings Buxa's view back. */
  function addBack(host, app) {
    if (!env.game.user.isGM) return;
    const b = env.document.createElement("button");
    b.type = "button";
    b.className = "bxf bxf-pl-back";
    b.textContent = L("BUXA.Pl.BuxaView");
    b.addEventListener("click", () => { classic = false; draw(app); });
    host.prepend(b);
  }

  /** Progress of what is playing, every half second. */
  function tick(root) {
    const host = root.parentElement;
    clearInterval(timers.get(host));
    const now = root.querySelector("[data-pl-now]");
    if (!now) return;
    const timer = setInterval(() => {
      if (!now.isConnected) return clearInterval(timer);
      const s = soundOf(now);
      if (!s?.playing) return;
      const e = elapsedOf(s);
      const len = Number(now.dataset.length) || 0;
      const m = Math.floor(e / 60);
      now.querySelector("[data-pl-time]").textContent = `${m}:${String(Math.floor(e % 60)).padStart(2, "0")}`;
      if (len) now.querySelector("[data-pl-bar]").style.width = `${Math.min(100, (e / len) * 100)}%`;
    }, 500);
    timers.set(host, timer);
  }

  async function pause(s) {
    if (!s) return;
    await s.update({ playing: false, pausedTime: elapsedOf(s) });
  }

  function wire(root, app) {
    root.addEventListener("click", async (e) => {
      const el = e.target.closest("[data-pl]");
      if (!el) return;
      const what = el.dataset.pl;
      const row = el.closest("[data-sound]") ?? root.querySelector("[data-pl-now]");
      const list = el.closest("[data-playlist]");
      const pl = env.game.playlists.get(list?.dataset.playlist);
      switch (what) {
        case "track": { const s = soundOf(el); if (!s) return; if (s.playing) await pause(s); else await s.parent.playSound(s); break; }
        case "pause": await pause(soundOf(row)); break;
        case "stop": { const s = soundOf(el.dataset.sound ? el : row); if (s) await s.parent.stopSound(s); break; }
        case "next": case "prev": { const s = soundOf(row); await s?.parent.playNext(s.id, { direction: what === "next" ? 1 : -1 }); break; }
        case "repeat": { const s = soundOf(row); await s?.update({ repeat: !s.repeat }); break; }
        case "toggle": if (e.target.closest("button")) return; if (expanded.has(pl.id)) expanded.delete(pl.id); else expanded.add(pl.id); el.closest(".bxf-pl__list").classList.toggle("is-open"); return;
        case "playall": e.stopPropagation(); await pl?.playAll(); break;
        case "stopall": e.stopPropagation(); await pl?.stopAll(); break;
        case "new": await newPlaylist(); break;
        case "classic": classic = true; draw(app); break;
        case "files": pickFile(); break;
        case "equalize": openEqualizer(); break;
        default: break;
      }
    });
    root.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target.matches("[data-pl-paste]")) { e.preventDefault(); fromLink(e.target.value, e.target); }
      if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-pl='track'], [data-pl='toggle']")) { e.preventDefault(); e.target.click(); }
    });
    root.addEventListener("paste", (e) => {
      if (!e.target.matches("[data-pl-paste]")) return;
      const text = e.clipboardData?.getData("text") ?? "";
      if (parseYouTube(text)) { e.preventDefault(); e.target.value = text; fromLink(text, e.target); }
    });
    root.querySelector("[data-pl-vol]")?.addEventListener("input", (e) => {
      e.target.style.setProperty("--p", `${e.target.value}%`);
      const s = soundOf(root.querySelector("[data-pl-now]"));
      // The slider follows Foundry's volume curve (its playlist list and Equalize sound do too); the track stores the gain.
      s?.debounceVolume?.(toGain(Number(e.target.value) / 100));
    });
    if (!env.game.user.isGM) return;
    const ContextMenu = env.foundry.applications.ux.ContextMenu.implementation;
    new ContextMenu(root, ".bxf-pl__tr", [
      { label: "BUXA.Pl.Menu.Edit", icon: '<i class="fa-solid fa-scissors"></i>', onClick: (_e, el) => { const s = soundOf(el); if (s) openEditor(s); } },
      { label: "BUXA.Pl.Menu.PlayNow", icon: '<i class="fa-solid fa-play"></i>', onClick: (_e, el) => { const s = soundOf(el); if (s) s.parent.playSound(s); } },
      { label: "BUXA.Pl.Menu.Move", icon: '<i class="fa-solid fa-right-left"></i>', onClick: (_e, el) => moveTo(soundOf(el)) },
      { label: "BUXA.Pl.Menu.CopyLink", icon: '<i class="fa-solid fa-link"></i>', visible: (el) => Boolean(soundOf(el)?.bxfYouTube), onClick: (_e, el) => copyLink(soundOf(el)) },
      { label: "BUXA.Pl.Menu.Remove", icon: '<i class="fa-solid fa-trash"></i>', onClick: (_e, el) => remove(soundOf(el)) }
    ], { jQuery: false, fixed: true });
    new ContextMenu(root, ".bxf-pl__lhead", [
      { label: "BUXA.Pl.Menu.Mode", icon: '<i class="fa-solid fa-shuffle"></i>', onClick: (_e, el) => env.game.playlists.get(el.closest("[data-playlist]").dataset.playlist)?.cycleMode() },
      { label: "BUXA.Pl.Menu.EvenOut", icon: '<i class="fa-solid fa-scale-balanced"></i>', visible: () => Boolean(evenOut), onClick: (_e, el) => { const p = env.game.playlists.get(el.closest("[data-playlist]").dataset.playlist); if (p) evenOut(p); } },
      { label: "BUXA.Pl.Menu.Settings", icon: '<i class="fa-solid fa-gear"></i>', onClick: (_e, el) => env.game.playlists.get(el.closest("[data-playlist]").dataset.playlist)?.sheet.render(true) },
      { label: "BUXA.Pl.Menu.DeletePlaylist", icon: '<i class="fa-solid fa-trash"></i>', onClick: (_e, el) => env.game.playlists.get(el.closest("[data-playlist]").dataset.playlist)?.deleteDialog() }
    ], { jQuery: false, fixed: true });
  }

  async function newPlaylist() {
    const name = await env.foundry.applications.api.DialogV2.prompt({
      window: { title: L("BUXA.Pl.NewPlaylist") }, classes: ["bxf", "bxf-dialog"],
      content: `<label class="bxf-field"><span>${L("BUXA.Pl.Name")}</span><input type="text" name="name" autofocus></label>`,
      ok: { label: L("BUXA.Pl.Create"), callback: (_e, b) => b.form.elements.name.value.trim() }
    }).catch(() => null);
    if (name) await env.getDocumentClass("Playlist").create({ name, mode: env.CONST.PLAYLIST_MODES.SEQUENTIAL });
  }

  /** "Single tracks": one playlist where each track plays on its own. */
  async function singles() {
    const found = env.game.playlists.find((p) => p.getFlag?.(MODULE_ID, "singles"));
    return found ?? env.getDocumentClass("Playlist").create({ name: L("BUXA.Pl.Singles"), mode: env.CONST.PLAYLIST_MODES.DISABLED, flags: { [MODULE_ID]: { singles: true } } });
  }

  /** What YouTube says about a video: title, picture, and whether it may play inside Foundry. */
  async function lookUp(videoId) {
    const thumb = `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;
    try {
      const r = await env.fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`);
      if (r.status === 401 || r.status === 403) return { title: "", thumb, embeddable: false };
      if (!r.ok) return { title: "", thumb, embeddable: null, missing: r.status === 404 };
      const j = await r.json();
      return { title: j.title ?? "", thumb: j.thumbnail_url ?? thumb, embeddable: true };
    } catch {
      return { title: "", thumb, embeddable: null };
    }
  }

  async function fromLink(text, input) {
    const yt = parseYouTube(text);
    if (!yt) return notices.warn(L("BUXA.Pl.NotYouTube"));
    const info = await lookUp(yt.videoId);
    if (info.missing) return notices.warn(L("BUXA.Pl.NotFound"));
    const ok = await addDialog({ source: "youtube", videoId: yt.videoId, start: yt.start, ...info });
    if (ok && input) input.value = "";
  }

  function pickFile() {
    const FP = env.foundry.applications.apps.FilePicker.implementation;
    new FP({ type: "audio", callback: (path) => addDialog({ source: "file", path, title: decodeURIComponent(path.split("/").pop().replace(/\.[^.]+$/, "")).replace(/[-_]+/g, " "), embeddable: true }) }).render(true);
  }

  async function addDialog(t) {
    const lists = [...env.game.playlists].filter((p) => !p.getFlag?.(MODULE_ID, "singles"));
    const check = t.source !== "youtube" ? "" : t.embeddable === false ? `<span class="bxf-pl__bad">✕ ${L("BUXA.Pl.NoEmbed")}</span>` : t.embeddable ? `<span class="bxf-pl__good">✓ ${L("BUXA.Pl.Embeddable")}</span>` : `<span class="bxf-pl__unk">${L("BUXA.Pl.Unknown")}</span>`;
    const content = `<div class="bxf-pladd">
      <div class="bxf-pladd__card">${t.thumb ? `<img src="${esc(t.thumb)}" alt="">` : `<span class="bxf-pl__cover is-gold"></span>`}<div><b>${esc(t.title || L("BUXA.Pl.Untitled"))}</b><small>${t.source === "youtube" ? "YouTube" : esc(t.path)}</small>${check}</div></div>
      <label class="bxf-field"><span>${L("BUXA.Pl.Name")}</span><input type="text" name="name" value="${esc(t.title)}" required></label>
      <div class="bxf-pladd__row"><label class="bxf-field"><span>${L("BUXA.Pl.Playlist")}</span><select name="playlist"><option value="">${L("BUXA.Pl.Singles")}</option>${lists.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select></label>
      <label class="bxf-field"><span>${L("BUXA.Pl.Kind")}</span><select name="channel"><option value="music">${L("BUXA.Sound.Ch.music")}</option><option value="environment">${L("BUXA.Sound.Ch.ambience")}</option></select></label></div>
    </div>`;
    if (t.embeddable === false) { notices.warn(L("BUXA.Pl.NoEmbed")); return false; }
    const form = await env.foundry.applications.api.DialogV2.prompt({
      window: { title: L("BUXA.Pl.AddTitle") }, classes: ["bxf", "bxf-dialog"], position: { width: 460 }, content,
      ok: { label: L("BUXA.Pl.Add"), callback: (_e, b) => ({ name: b.form.elements.name.value.trim(), playlist: b.form.elements.playlist.value, channel: b.form.elements.channel.value }) }
    }).catch(() => null);
    if (!form?.name) return false;
    const playlist = form.playlist ? env.game.playlists.get(form.playlist) : await singles();
    const track = { schemaVersion: TRACK_VERSION, source: t.source, title: t.title ?? "", start: t.start ?? 0, end: null, fadeIn: 0, fadeOut: 0, ...(t.source === "youtube" ? { videoId: t.videoId, thumb: t.thumb ?? "" } : {}) };
    await playlist.createEmbeddedDocuments("PlaylistSound", [{ name: form.name, path: t.source === "youtube" ? null : t.path, channel: form.channel, volume: 0.5, repeat: false, flags: { [MODULE_ID]: { track } } }]);
    expanded.add(playlist.id);
    notices.info(F("BUXA.Pl.Added", { name: form.name, playlist: playlist.name }));
    return true;
  }

  async function moveTo(s) {
    if (!s) return;
    const lists = [...env.game.playlists].filter((p) => p.id !== s.parent.id);
    if (!lists.length) return notices.warn(L("BUXA.Pl.NoOther"));
    const id = await env.foundry.applications.api.DialogV2.prompt({
      window: { title: L("BUXA.Pl.Menu.Move") }, classes: ["bxf", "bxf-dialog"],
      content: `<label class="bxf-field"><span>${L("BUXA.Pl.Playlist")}</span><select name="to">${lists.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select></label>`,
      ok: { label: L("BUXA.Pl.Move"), callback: (_e, b) => b.form.elements.to.value }
    }).catch(() => null);
    const to = env.game.playlists.get(id);
    if (!to) return;
    // Copy first, then remove the original: nothing is lost if the copy fails.
    const data = s.toObject();
    delete data._id;
    data.playing = false;
    const [made] = await to.createEmbeddedDocuments("PlaylistSound", [data]);
    if (made) await s.delete();
  }

  function copyLink(s) {
    const id = s?.bxfTrack?.videoId;
    if (!id) return;
    env.navigator?.clipboard?.writeText(`https://www.youtube.com/watch?v=${id}`).then(() => notices.info(L("BUXA.Pl.Copied")), () => {});
  }

  async function remove(s) {
    if (!s) return;
    const yes = await env.foundry.applications.api.DialogV2.confirm({
      window: { title: L("BUXA.Pl.Menu.Remove") }, classes: ["bxf", "bxf-dialog"],
      content: `<p>${F("BUXA.Pl.RemoveAsk", { name: `<b>${esc(s.name)}</b>`, playlist: esc(s.parent.name) })}</p>`
    }).catch(() => false);
    if (yes) await s.delete();
  }

  env.Hooks.on("renderPlaylistDirectory", (app) => { draw(app); });
  return { redraw: () => { const app = env.ui?.playlists; if (app?.rendered) draw(app); } };
}
