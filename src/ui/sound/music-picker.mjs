import { MODULE_ID } from "../../data/module.mjs";
import { fmtTime, parseTime, parseYouTube, readTrack, TRACK_VERSION } from "../../core/sound/tracks.mjs";
import { peaks, rmsDb, evenVolume, secAt, pctOf } from "../../core/sound/wave.mjs";
import { toGain, percentOf } from "../../core/sound/channels.mjs";
import { isAudio, nameOfFile } from "../../core/sound/library.mjs";
import { refuse } from "../base/feedback.mjs";
import { numberOf } from "../base/kit.mjs";
import { notices } from "../base/notices.mjs";
import { patch } from "../base/patch.mjs";
import { createDuck } from "./duck.mjs";
import { createMusicView, wavePath } from "./music-picker-view.mjs";
import { createPartPlayer } from "./part-player.mjs";

const BARS = 260;
/** The shortest cut, and how much of the end is played after its edge moved. */
const MIN = 0.5;
const TAIL = 1.5;
const thumbOf = (id) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
const tenth = (sec) => Math.round(sec * 10) / 10;

/**
 * Trim and choose music (board 124 A, owner 2026-12-22): everything is heard while it is being changed. Dragging an edge
 * plays the song at that point, letting go plays the cut from there; Start here and End here cut where the song is now.
 * The table's own music goes quiet for this GM meanwhile.
 * - edit(sound): a playlist track.
 * - pick({ value, title, onPick }): choose a file, a YouTube video or a playlist track, then trim it; onPick gets
 *   { source, path|videoId, name, start, end, fadeIn, fadeOut, volume, repeat, thumb, duration }.
 * deps: { env, yt (integrations/youtube) }
 */
export function createMusicPickerClass({ api }, BuxaAppMixin, { env, yt = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const html = createMusicView({ L, F });
  // Only the selected song is kept in memory (a long song decodes to tens of megabytes).
  let last = null;

  function decode(path) {
    if (last?.path === path) return last.job;
    const job = env.fetch(path).then((res) => res.arrayBuffer()).then((data) => env.game.audio.music.decodeAudioData(data));
    last = { path, job };
    job.catch(() => { if (last?.job === job) last = null; });
    return job;
  }

  return class MusicPicker extends BuxaAppMixin(api.ApplicationV2) {
    static DEFAULT_OPTIONS = { classes: ["bxf", "bxf-mp-window"], window: { resizable: true }, position: { width: 1120, height: "auto" } };

    static edit(sound) { return new MusicPicker({ sound }).render({ force: true }); }
    static pick({ value = null, title = null, onPick }) { return new MusicPicker({ value, onPick, pickTitle: title }).render({ force: true }); }

    tab = "files";
    listing = { dirs: [], files: [] };
    sel = null;
    trim = { start: 0, end: null, fadeIn: 0, fadeOut: 0 };
    repeat = false;
    volume = percentOf(0.5); // slider percent (Foundry's curve); the track stores the gain
    buffer = null;
    failed = false;
    shape = { peaks: new Array(BARS).fill(0.14), path: "" };
    dragging = false;

    constructor(options) {
      super({ ...options, position: { width: Math.min(1120, env.innerWidth - 40), ...(options.position ?? {}) } });
      this.pick = !options.sound;
      this.folder = env.game.settings.get(MODULE_ID, "musicFolder") || "";
      this.duck = createDuck({ env, yt });
      this.player = createPartPlayer({ env, yt, onChange: () => this.#heard() });
      this.shape.path = wavePath(this.shape.peaks);
      if (options.sound) this.#fromSound(options.sound);
      else if (options.value) this.#fromValue(options.value);
    }

    get title() { return this.options.pickTitle ?? (this.pick ? L("BUXA.Mp.Title") : L("BUXA.Mp.EditTitle")); }
    get #dur() { return this.player.duration() ?? this.buffer?.duration ?? this.sel?.duration ?? null; }
    get #end() { return this.trim.end ?? this.#dur; }

    // ---- what is being cut -----------------------------------------------------------------------------------------
    #take(sel, trim, { repeat = false, volume = 0.5 } = {}) {
      this.player.close();
      this.buffer = null;
      this.failed = false;
      this.shape = { peaks: new Array(BARS).fill(0.14) };
      this.shape.path = wavePath(this.shape.peaks);
      this.sel = { ...sel, yt: sel.source === "youtube", key: sel.videoId ?? sel.path };
      this.trim = { start: trim.start ?? 0, end: trim.end ?? null, fadeIn: trim.fadeIn ?? 0, fadeOut: trim.fadeOut ?? 0 };
      this.repeat = repeat;
      this.volume = percentOf(volume);
      this.opened = null;
      if (this.rendered) this.#open();
    }
    #fromSound(s) {
      const t = readTrack(s._source.flags?.[MODULE_ID]?.track);
      this.#take({ source: t?.source ?? "file", path: s.path, videoId: t?.videoId ?? null, name: s.name, thumb: t?.thumb ?? "", duration: t?.duration ?? null }, t ?? {}, { repeat: s.repeat, volume: s._source.volume ?? 0.5 });
    }
    #fromValue(v) {
      this.tab = v.source === "youtube" ? "youtube" : "files";
      this.#take({ source: v.source, path: v.path ?? null, videoId: v.videoId ?? null, name: v.name ?? "", thumb: v.thumb ?? "", duration: v.duration ?? null }, v, { repeat: v.repeat === true, volume: v.volume ?? 0.5 });
    }

    /** Loads it for listening. A video needs its place on screen first, so this runs once the window is drawn. */
    async #open() {
      const sel = this.sel;
      if (!sel || this.opened === sel) return;
      this.opened = sel;
      this.draw();
      this.#send();
      const volume = toGain(this.volume / 100);
      if (sel.yt) return this.player.open({ videoId: sel.videoId, host: this.element.querySelector("[data-video]"), volume });
      try {
        const buffer = await decode(sel.path);
        if (this.sel !== sel) return;
        this.buffer = buffer;
        this.shape = { peaks: peaks(buffer.getChannelData(0), BARS) };
        this.shape.path = wavePath(this.shape.peaks);
        this.player.open({ buffer, volume });
      } catch {
        if (this.sel !== sel) return;
        this.failed = true;
        this.player.open({ path: sel.path, volume });
      }
      this.draw();
      this.setPosition({ height: "auto" });
    }
    #send() { this.player.setPart(this.trim); this.player.setLoop(this.repeat); }

    /** It started or stopped: the button, and the table's music out of the way while it is on. */
    #heard() {
      env.clearTimeout(this.quiet);
      if (this.player.playing()) this.duck.down(0, 150);
      else this.quiet = env.setTimeout(() => this.duck.up(800), 900);
      if (!this.dragging) this.draw();
      this.#follow();
    }

    // ---- drawing ---------------------------------------------------------------------------------------------------
    async _renderHTML() { if (this.pick) await this.#browse(); return null; }
    _replaceHTML() { this.draw(); }
    async _onRender(context, options) { await super._onRender(context, options); this.#open(); }
    draw() {
      const content = this.element?.querySelector(".window-content");
      if (!content) return;
      content.classList.add("bxf-k");
      patch(content, html(this.#model()));
      if (!this.wired) { this.wired = true; this.#wire(content); }
      this.#push();
      this.#head();
    }

    #model() {
      const { sel } = this;
      return {
        pick: this.pick, tab: this.tab, folder: this.folder, sel, trim: this.trim, dur: sel ? this.#dur : null, failed: this.failed, repeat: this.repeat, volume: this.volume,
        playing: this.player.playing(), at: this.player.time() ?? 0, canEven: Boolean(this.buffer), ...this.shape,
        sub: !sel ? "" : this.options.sound?.parent?.name ?? (sel.yt ? "YouTube" : decodeURIComponent((sel.path ?? "").split("/").pop())),
        dirs: this.listing.dirs.map((path) => ({ path, name: decodeURIComponent(path.split("/").filter(Boolean).pop() ?? path) })),
        files: this.listing.files.map((path) => ({ path, name: nameOfFile(path), on: sel?.path === path })),
        tracks: this.tab === "playlists" ? [...env.game.playlists].flatMap((p) => [...p.sounds].map((s) => ({ uuid: s.uuid, name: s.name, list: p.name, yt: Boolean(s.bxfYouTube), on: Boolean(sel) && (s.path ?? s.bxfTrack?.videoId) === sel.key }))) : []
      };
    }

    /** The playhead and the clock follow the song. */
    #head() {
      const line = this.element?.querySelector("[data-line]");
      const at = this.player.time();
      if (!line || at === null) return;
      line.querySelector("[data-head]").style.transform = `translateX(${(pctOf(at, this.#dur) / 100) * line.clientWidth}px)`;
      this.element.querySelector("[data-now]").textContent = fmtTime(at, true);
    }
    #follow() {
      env.cancelAnimationFrame(this.frame);
      const next = () => { this.#head(); if (this.player.playing()) this.frame = env.requestAnimationFrame(next); };
      next();
    }
    /** The two times stay readable when the edges are close. */
    #push() {
      const line = this.element?.querySelector("[data-line]");
      if (!line) return;
      const gap = ((pctOf(this.#end, this.#dur) - pctOf(this.trim.start, this.#dur)) / 100) * line.clientWidth;
      line.style.setProperty("--push", `${Math.round(Math.max(0, (78 - gap) / 2))}px`);
    }

    async #browse() {
      try {
        const r = await env.foundry.applications.apps.FilePicker.implementation.browse("data", this.folder || "");
        this.listing = { dirs: r.dirs ?? [], files: (r.files ?? []).filter(isAudio) };
      } catch { this.listing = { dirs: [], files: [] }; }
    }

    // ---- cutting ---------------------------------------------------------------------------------------------------
    /** Moves an edge, inside the song and never past the other one. */
    #move(which, sec) {
      const dur = this.#dur;
      if (which === "start") this.trim.start = tenth(Math.max(0, Math.min(sec, this.#end - MIN)));
      else { const to = tenth(Math.min(dur, Math.max(sec, this.trim.start + MIN))); this.trim.end = to >= dur - 0.1 ? null : to; }
      this.draw();
    }
    /** After a cut: the start plays from the edge, the end plays what leads up to it. */
    #listen(which) {
      this.#send();
      if (which === "start") this.player.play(this.trim.start);
      else this.player.play(Math.max(this.trim.start, this.#end - TAIL), { to: this.#end });
    }

    #wire(root) {
      root.addEventListener("click", (e) => this.#click(e));
      root.addEventListener("input", (e) => {
        const t = e.target;
        if (t.matches("[data-name]")) this.sel.name = t.value;
        if (t.matches("[data-range]")) { this.volume = Number(t.value); this.player.setVolume(toGain(this.volume / 100)); t.style.setProperty("--p", `${t.value}%`); t.nextElementSibling.textContent = `${t.value}%`; }
        if (t.matches("[data-link]") && parseYouTube(t.value) && t.value.length > 11) this.#link(t);
      });
      root.addEventListener("change", (e) => {
        const t = e.target;
        if (t.matches("[data-link]") && t.value.trim()) return this.#link(t);
        if (t.matches("[data-num]")) return this.#fade(t.dataset.num, numberOf(t));
        if (!t.matches("[data-time]")) return;
        const sec = parseTime(t.value);
        if (sec === null) { refuse(t); notices.warn(L("BUXA.Mp.BadTime")); } else { this.#move(t.dataset.time, sec); this.#listen(t.dataset.time); }
        t.value = fmtTime(t.dataset.time === "start" ? this.trim.start : this.#end, true);
      });
      root.addEventListener("pointerdown", (e) => this.#grab(e));
      root.addEventListener("keydown", (e) => {
        const typing = e.target.matches("input:not([type=range]), select");
        if (e.key === "Enter" && e.target.matches("[data-time], [data-num], [data-name]")) return e.target.blur();
        if (e.key === " " && !typing && this.#dur) { e.preventDefault(); e.stopPropagation(); return this.#toggle(); }
        const edge = e.target.closest("[data-edge]")?.dataset.edge;
        const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
        if (!edge || !by) return;
        e.preventDefault();
        e.stopPropagation();
        this.#move(edge, (edge === "start" ? this.trim.start : this.#end) + by * (e.shiftKey ? 1 : 0.1));
        env.clearTimeout(this.settle);
        this.settle = env.setTimeout(() => this.#listen(edge), 250);
      });
      // Space on a button is a click too: the song must not stop and start at once.
      root.addEventListener("keyup", (e) => { if (e.key === " " && e.target.matches("button")) e.preventDefault(); });
      this.resized = new env.ResizeObserver(() => { this.#push(); this.#head(); });
      this.resized.observe(root);
    }

    /** Drags an edge, or the playhead anywhere else on the wave; the song is heard under the pointer all along. */
    #grab(e) {
      const wave = e.target.closest("[data-wave]");
      if (!wave || e.button !== 0 || this.dragging) return;
      e.preventDefault();
      const edge = e.target.closest("[data-edge]")?.dataset.edge ?? null;
      wave.querySelector(`[data-edge="${edge}"]`)?.focus({ preventScroll: true });
      wave.setPointerCapture(e.pointerId);
      this.dragging = true;
      const video = this.sel.yt;
      const r = wave.getBoundingClientRect();
      const secOf = (ev) => secAt(ev.clientX - r.left, r.width, this.#dur);
      // Where on the handle it was taken: the edge does not jump under the pointer.
      const off = edge ? (edge === "start" ? this.trim.start : this.#end) - secOf(e) : 0;
      let heard = 0;
      const hear = (sec) => {
        const now = Date.now();
        if (now - heard < (video ? 350 : 90)) return;
        heard = now;
        this.player.play(sec, edge && !video ? { to: sec + 0.25 } : {});
        this.#head();
      };
      let sec = secOf(e) + off;
      let moved = false;
      if (!edge) hear(sec);
      const move = (ev) => {
        sec = secOf(ev) + off;
        moved = true;
        if (edge) { this.#move(edge, sec); if (!video) this.player.setPart(this.trim); }
        hear(edge === "end" ? Math.max(0, this.#end - 0.25) : edge ? this.trim.start : sec);
        // The pointer rests: hear the cut from here.
        env.clearTimeout(this.settle);
        if (edge) this.settle = env.setTimeout(() => this.#listen(edge), video ? 400 : 260);
      };
      const up = () => {
        wave.removeEventListener("pointermove", move);
        wave.removeEventListener("lostpointercapture", up);
        env.clearTimeout(this.settle);
        this.dragging = false;
        if (edge && moved) this.#listen(edge); else if (!edge && moved) this.player.play(sec);
        this.draw();
      };
      wave.addEventListener("pointermove", move);
      wave.addEventListener("lostpointercapture", up);
    }

    #toggle() { if (this.player.playing()) this.player.pause(); else this.player.play(); }

    #fade(name, value) {
      if (value === null) return this.draw();
      this.trim[name] = value;
      this.#send();
      this.draw();
      // Hear the fade that was just set.
      if (name === "fadeIn") this.player.play(this.trim.start);
      else if (!this.repeat) this.player.play(Math.max(this.trim.start, this.#end - value - 1), { to: this.#end });
    }

    async #click(e) {
      const by = e.target.closest("[data-step]");
      if (by) return this.#fade(by.dataset.step, numberOf(by.parentElement.querySelector("[data-num]"), Number(by.dataset.by)));
      if (e.target.closest('[data-flip="loop"]')) { this.repeat = !this.repeat; this.player.setLoop(this.repeat); return this.draw(); }
      const b = e.target.closest("[data-act]");
      switch (b?.dataset.act) {
        case "play": return this.#toggle();
        case "start-here": { const at = this.player.time(); if (at === null || at >= this.#dur - MIN) return refuse(b); if (at > this.#end - MIN) this.trim.end = null; this.#move("start", at); return this.#send(); }
        case "end-here": { const at = this.player.time(); if (at === null || at < MIN) return refuse(b); if (at < this.trim.start + MIN) this.trim.start = 0; this.#move("end", at); this.player.pause(); return this.#send(); }
        case "tail": this.#send(); return this.player.play(Math.max(this.trim.start, this.#end - Math.max(3, this.trim.fadeOut + 1)), { to: this.#end });
        case "whole": Object.assign(this.trim, { start: 0, end: null }); this.#send(); return this.draw();
        case "even": return this.#even();
        case "tab": this.tab = b.dataset.tab; return this.draw();
        case "dir": return this.#goTo(b.dataset.path);
        case "up": return this.#goTo(this.folder.split("/").filter(Boolean).slice(0, -1).join("/"));
        case "browse": return new env.foundry.applications.apps.FilePicker.implementation({ type: "audio", current: this.folder, callback: async (path) => { await this.#goTo(path.split("/").slice(0, -1).join("/")); this.#file(path); } }).render(true);
        case "file": return this.#file(b.dataset.path);
        case "track": return this.#fromSound(env.foundry.utils.fromUuidSync(b.dataset.sound));
        case "cancel": return this.close();
        case "save": return this.#save();
        default: return undefined;
      }
    }

    async #goTo(folder) {
      this.folder = folder;
      env.game.settings.set(MODULE_ID, "musicFolder", folder);
      await this.#browse();
      this.draw();
    }
    #file(path) { this.#take({ source: "file", path, videoId: null, name: nameOfFile(path), thumb: "" }, {}); }

    #link(input) {
      const got = parseYouTube(input.value);
      if (!got) { refuse(input); return notices.warn(L("BUXA.Pl.NotYouTube")); }
      if (this.sel?.videoId === got.videoId) return;
      this.#take({ source: "youtube", path: null, videoId: got.videoId, name: "", thumb: thumbOf(got.videoId) }, { start: got.start });
      const { sel } = this;
      env.fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${got.videoId}`)}`)
        .then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.title && this.sel === sel && !sel.name) { sel.name = j.title; this.draw(); } }).catch(() => {});
    }

    #even() {
      const b = this.buffer;
      if (!b) return;
      this.volume = percentOf(evenVolume(rmsDb(b.getChannelData(0), Math.floor(this.trim.start * b.sampleRate), Math.floor(this.#end * b.sampleRate))));
      this.player.setVolume(toGain(this.volume / 100));
      this.draw();
    }

    async #save() {
      const { sel, trim } = this;
      if (!sel) return;
      const name = sel.name.trim() || L("BUXA.Pl.Untitled");
      const duration = this.#dur;
      const track = { schemaVersion: TRACK_VERSION, source: sel.yt ? "youtube" : "file", title: name, ...trim, ...(duration ? { duration } : {}), ...(sel.yt ? { videoId: sel.videoId, thumb: sel.thumb || thumbOf(sel.videoId) } : {}) };
      const volume = toGain(this.volume / 100);
      this.player.close();
      this.duck.up();
      if (this.pick) this.options.onPick?.({ ...track, path: sel.path ?? null, name, volume, repeat: this.repeat });
      else {
        const s = this.options.sound;
        // Playing at the table right now: where it is in the song stays the same moment, counted from the new start.
        const at = s.playing ? (s.bxfTrack?.start ?? 0) + s.bxfElapsed() - trim.start : null;
        const inside = at !== null && at >= 0 && at < (this.trim.end ?? duration ?? Infinity) - trim.start;
        const startedAt = at === null ? {} : { startedAt: env.game.time.serverTime - (inside ? at * 1000 : 0) };
        await s.update({ name, volume, repeat: this.repeat, [`flags.${MODULE_ID}.track`]: { ...track, ...startedAt } });
      }
      return this.close();
    }

    _onClose(options) {
      for (const t of [this.quiet, this.settle]) env.clearTimeout(t);
      env.cancelAnimationFrame(this.frame);
      this.resized?.disconnect();
      this.player.close();
      this.duck.up(800);
      this.buffer = null;
      last = null;
      super._onClose(options);
    }
  };
}

/** Even out a playlist: every file track gets the volume that brings its part to the same loudness. */
export async function evenOutPlaylist(env, playlist) {
  const updates = [];
  let skipped = 0;
  for (const s of playlist.sounds) {
    if (!s.path) { skipped += 1; continue; }
    try {
      const res = await env.fetch(s.path);
      const buf = await env.game.audio.music.decodeAudioData(await res.arrayBuffer());
      const t = readTrack(s._source.flags?.[MODULE_ID]?.track);
      updates.push({ _id: s.id, volume: evenVolume(rmsDb(buf.getChannelData(0), Math.floor((t?.start ?? 0) * buf.sampleRate), Math.floor((t?.end ?? buf.duration) * buf.sampleRate))) });
    } catch { skipped += 1; }
  }
  if (updates.length) await playlist.updateEmbeddedDocuments("PlaylistSound", updates);
  notices.info(env.game.i18n.format("BUXA.Mp.EvenedList", { n: updates.length, skipped }));
  return { evened: updates.length, skipped };
}
