import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { readTrack, parseYouTube, fmtTime, parseTime, trimProblems, TRACK_VERSION } from "../../core/sound/tracks.mjs";
import { peaks, rmsDb, evenVolume, secAt, pctOf } from "../../core/sound/wave.mjs";
import { toGain, percentOf } from "../../core/sound/channels.mjs";
import { notices } from "../base/notices.mjs";

const AUDIO = /\.(mp3|ogg|oga|wav|webm|flac|m4a|aac|opus)$/i;
/** Is bar i (of n) inside the part? */
const inPart = (i, n, start, end, dur) => { const t = ((i + 0.5) / n) * dur; return t >= start && t <= (end ?? dur); };

/**
 * Music picker (board 58 A, owner 2026-11-14): one window for choosing and trimming music.
 * - edit(sound): a playlist track's part (start/end with handles on its waveform, fades, loop, volume, Even out).
 * - pick({ value, title, onPick }): choose from files (folder list, remembered), YouTube or a playlist, then trim;
 *   onPick gets { source, path|videoId, name, start, end, fadeIn, fadeOut, volume, repeat, thumb, duration }.
 * Files are decoded for the waveform and loudness; YouTube shows its player and a plain timeline (no audio data).
 * deps: { env }
 */
export function createMusicPickerClass({ api }, BuxaAppMixin, { env }) {
  const { ApplicationV2, HandlebarsApplicationMixin } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  // Only the selected song is kept in memory (a long song decodes to tens of megabytes).
  let last = null;

  async function decode(path) {
    if (last?.path === path) return last.job;
    const job = (async () => {
      const res = await env.fetch(path);
      const buf = await env.game.audio.music.decodeAudioData(await res.arrayBuffer());
      return { duration: buf.duration, samples: buf.getChannelData(0), rate: buf.sampleRate };
    })();
    last = { path, job };
    job.catch(() => { if (last?.job === job) last = null; });
    return job;
  }

  class MusicPicker extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-mp-window"],
      window: { title: "BUXA.Mp.Title", icon: "fa-solid fa-music", resizable: true },
      position: { width: 1000, height: "auto" }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/sound/music-picker.hbs` } };

    static edit(sound) { return new MusicPicker({ sound }).render({ force: true }); }
    static pick({ value = null, title = null, onPick }) { return new MusicPicker({ value, onPick, pickTitle: title }).render({ force: true }); }

    tab = "files";
    folder = "";
    listing = { dirs: [], files: [] };
    sel = null;
    trim = { start: 0, end: null, fadeIn: 0, fadeOut: 0 };
    repeat = false;
    volume = percentOf(0.5); // slider percent (Foundry's curve); the track stores the gain
    wave = null;
    previewing = false;
    #sound = null;
    #timer = null;

    constructor(options) {
      super(options);
      const s = options.sound;
      this.pick = !s;
      if (s) this.#fromSound(s);
      else if (options.value) this.#fromValue(options.value);
      this.folder = env.game.settings.get(MODULE_ID, "musicFolder") || "";
    }

    get title() { return this.options.pickTitle ?? (this.pick ? L("BUXA.Mp.Title") : F("BUXA.Mp.EditTitle", { name: this.sel?.name ?? "" })); }

    #fromSound(s) {
      const t = readTrack(s._source.flags?.[MODULE_ID]?.track);
      const yt = t?.source === "youtube";
      this.sel = { source: yt ? "youtube" : "file", path: s.path, videoId: t?.videoId ?? null, name: s.name, thumb: yt ? (t.thumb || `https://i.ytimg.com/vi/${t.videoId}/mqdefault.jpg`) : "", duration: t?.duration ?? null, yt };
      this.trim = { start: t?.start ?? 0, end: t?.end ?? null, fadeIn: t?.fadeIn ?? 0, fadeOut: t?.fadeOut ?? 0 };
      this.repeat = s.repeat;
      this.volume = percentOf(s.volume ?? 0.5);
    }

    #fromValue(v) {
      const yt = v.source === "youtube";
      this.sel = { source: v.source, path: v.path ?? null, videoId: v.videoId ?? null, name: v.name ?? "", thumb: v.thumb ?? (yt ? `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg` : ""), duration: v.duration ?? null, yt };
      this.trim = { start: v.start ?? 0, end: v.end ?? null, fadeIn: v.fadeIn ?? 0, fadeOut: v.fadeOut ?? 0 };
      this.repeat = v.repeat === true;
      this.volume = percentOf(v.volume ?? 0.5);
      this.tab = yt ? "youtube" : "files";
    }

    async _prepareContext() {
      if (this.pick && this.tab === "files") await this.#browse(this.folder);
      if (this.sel && !this.sel.yt && this.sel.path && !this.wave) {
        try { this.wave = await decode(this.sel.path); this.sel.duration = this.wave.duration; } catch { this.wave = { failed: true }; }
      }
      const dur = this.sel?.duration ?? null;
      const end = this.trim.end ?? dur;
      const tracks = this.tab === "playlists" ? [...env.game.playlists].flatMap((p) => [...p.sounds].map((s) => ({ id: s.id, playlistId: p.id, name: s.name, playlistName: p.name, yt: readTrack(s._source.flags?.[MODULE_ID]?.track)?.source === "youtube" }))) : [];
      return {
        pick: this.pick,
        tabs: ["files", "youtube", "playlists"].map((id) => ({ id, label: L(`BUXA.Mp.Tab.${id}`), on: this.tab === id })),
        isFiles: this.tab === "files", isYouTube: this.tab === "youtube", isPlaylists: this.tab === "playlists",
        folder: this.folder || "/", canUp: Boolean(this.folder),
        dirs: this.listing.dirs.map((d) => ({ path: d, name: decodeURIComponent(d.split("/").filter(Boolean).pop() ?? d) })),
        files: this.listing.files.map((f) => ({ path: f, name: decodeURIComponent(f.split("/").pop()), on: this.sel?.path === f })),
        any: this.listing.dirs.length + this.listing.files.length > 0,
        tracks,
        sel: this.sel ? { ...this.sel, sub: this.sel.yt ? "YouTube" : decodeURIComponent((this.sel.path ?? "").split("/").pop()) } : null,
        whole: this.trim.start === 0 && this.trim.end === null,
        timeline: Boolean(dur),
        noTimeline: this.sel?.yt ? L("BUXA.Mp.NoLengthYt") : this.wave?.failed ? L("BUXA.Mp.NoWave") : L("BUXA.Mp.Loading"),
        bars: this.wave?.samples ? peaks(this.wave.samples, 200).map((v, i) => ({ h: Math.max(4, Math.round(v * 100)), on: inPart(i, 200, this.trim.start, end, dur) })) : [],
        embed: this.sel?.yt ? `https://www.youtube-nocookie.com/embed/${this.sel.videoId}?start=${Math.floor(this.trim.start)}${this.trim.end ? `&end=${Math.ceil(this.trim.end)}` : ""}&rel=0` : "",
        a: pctOf(this.trim.start, dur), b: pctOf(end ?? 0, dur),
        fi: pctOf(this.trim.fadeIn, dur), fo: pctOf(this.trim.fadeOut, dur),
        ruler: dur ? [0, 1, 2, 3, 4, 5, 6].map((i) => fmtTime((dur * i) / 6)) : [],
        startText: fmtTime(this.trim.start, true), endText: this.trim.end === null ? "" : fmtTime(this.trim.end, true),
        fadeIn: this.trim.fadeIn, fadeOut: this.trim.fadeOut,
        says: this.#says(dur),
        repeat: this.repeat, volume: this.volume, previewing: this.previewing,
        canEven: Boolean(this.wave?.samples),
        problem: this.#problem(dur)
      };
    }

    #says(dur) {
      const end = this.trim.end ?? dur;
      return end ? F("BUXA.Mp.Plays", { from: fmtTime(this.trim.start, true), to: fmtTime(end, true), len: Math.round((end - this.trim.start) * 10) / 10 }) : F("BUXA.Mp.PlaysFrom", { from: fmtTime(this.trim.start, true) });
    }

    #problem(dur) {
      const p = trimProblems(this.trim, dur);
      return p.length ? L(`BUXA.Mp.Problem.${p[0]}`) : "";
    }

    async #browse(folder) {
      try {
        const FP = env.foundry.applications.apps.FilePicker.implementation;
        const r = await FP.browse("data", folder || "");
        this.listing = { dirs: r.dirs ?? [], files: (r.files ?? []).filter((f) => AUDIO.test(f)) };
      } catch { this.listing = { dirs: [], files: [] }; }
    }

    _onRender(context, options) {
      super._onRender?.(context, options);
      const root = this.element;
      root.querySelector(".bxf-mp")?.addEventListener("click", (e) => this.#click(e));
      for (const input of root.querySelectorAll("[data-mp-t]")) input.addEventListener("change", (e) => this.#typed(e.target));
      root.querySelector("[data-mp-name]")?.addEventListener("input", (e) => { if (this.sel) this.sel.name = e.target.value; });
      root.querySelector("[data-mp-vol]")?.addEventListener("input", (e) => { this.volume = Number(e.target.value); e.target.style.setProperty("--p", `${this.volume}%`); root.querySelector("[data-mp-volt]").textContent = `${this.volume}%`; if (this.#sound) this.#sound.volume = toGain(this.volume / 100); });
      root.querySelector("[data-mp-link]")?.addEventListener("change", (e) => this.#link(e.target.value));
      root.querySelector("[data-mp-link]")?.addEventListener("paste", (e) => { const t = e.clipboardData?.getData("text"); if (t) { e.preventDefault(); e.target.value = t; this.#link(t); } });
      this.#wireHandles(root.querySelector("[data-mp-wave]"));
    }

    /** Drag the start / end handles; click elsewhere on the wave to listen from there. */
    #wireHandles(wave) {
      if (!wave) return;
      const dur = this.sel?.duration;
      const move = (which, x) => {
        const r = wave.getBoundingClientRect();
        let sec = Math.round(secAt(x - r.left, r.width, dur) * 10) / 10;
        if (which === "a") { sec = Math.min(sec, (this.trim.end ?? dur) - 0.5); this.trim.start = Math.max(0, sec); }
        else { sec = Math.max(sec, this.trim.start + 0.5); this.trim.end = sec >= dur - 0.05 ? null : sec; }
        wave.style.setProperty(which === "a" ? "--a" : "--b", `${pctOf(which === "a" ? this.trim.start : (this.trim.end ?? dur), dur)}%`);
        const bars = wave.querySelectorAll(".bxf-mp__bars i");
        bars.forEach((b, i) => b.classList.toggle("is-in", inPart(i, bars.length, this.trim.start, this.trim.end, dur)));
        const text = which === "a" ? fmtTime(this.trim.start, true) : this.trim.end === null ? fmtTime(dur, true) : fmtTime(this.trim.end, true);
        wave.querySelector(`[data-mp-ht="${which}"]`).textContent = text;
        const input = this.element.querySelector(`[data-mp-t="${which === "a" ? "start" : "end"}"]`);
        if (input) input.value = which === "b" && this.trim.end === null ? "" : text;
        const says = this.element.querySelector("[data-mp-says]");
        if (says) says.textContent = this.#says(dur);
      };
      wave.addEventListener("pointerdown", (e) => {
        const h = e.target.closest("[data-mp-h]");
        if (!h) { if (!this.sel?.yt) this.#preview(secAt(e.clientX - wave.getBoundingClientRect().left, wave.getBoundingClientRect().width, dur)); return; }
        e.preventDefault();
        h.setPointerCapture(e.pointerId);
        const onMove = (ev) => move(h.dataset.mpH, ev.clientX);
        const onUp = () => { h.removeEventListener("pointermove", onMove); h.removeEventListener("pointerup", onUp); };
        h.addEventListener("pointermove", onMove);
        h.addEventListener("pointerup", onUp);
      });
      wave.addEventListener("keydown", (e) => {
        const h = e.target.closest("[data-mp-h]");
        if (!h || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
        e.preventDefault();
        const step = (e.shiftKey ? 1 : 0.1) * (e.key === "ArrowLeft" ? -1 : 1);
        const r = wave.getBoundingClientRect();
        const now = h.dataset.mpH === "a" ? this.trim.start : (this.trim.end ?? dur);
        move(h.dataset.mpH, r.left + (pctOf(now + step, dur) / 100) * r.width);
      });
    }

    #typed(input) {
      const k = input.dataset.mpT;
      if (k === "fadeIn" || k === "fadeOut") this.trim[k] = Math.max(0, Math.min(30, Number(input.value) || 0));
      else {
        const v = parseTime(input.value);
        if (k === "end" && !input.value.trim()) this.trim.end = null;
        else if (v === null) return notices.warn(L("BUXA.Mp.BadTime"));
        else this.trim[k] = v;
      }
      this.render();
    }

    async #click(e) {
      const b = e.target.closest("[data-mp]");
      if (!b) return;
      switch (b.dataset.mp) {
        case "tab": this.tab = b.dataset.tab; break;
        case "dir": this.folder = b.dataset.path; await env.game.settings.set(MODULE_ID, "musicFolder", this.folder); break;
        case "up": this.folder = this.folder.split("/").filter(Boolean).slice(0, -1).join("/"); await env.game.settings.set(MODULE_ID, "musicFolder", this.folder); break;
        case "browse": return this.#foundryBrowse();
        case "file": this.#select({ source: "file", path: b.dataset.path, name: this.#nameOf(b.dataset.path) }); break;
        case "track": { const s = env.game.playlists.get(b.dataset.playlist)?.sounds.get(b.dataset.sound); if (s) { this.#stopPreview(); this.wave = null; this.#fromSound(s); } break; }
        case "whole": this.trim.start = 0; this.trim.end = null; break;
        case "part": if (this.trim.end === null && this.sel?.duration) this.trim.end = Math.round(this.sel.duration * 10) / 10; break;
        case "loop": this.repeat = true; break;
        case "once": this.repeat = false; break;
        case "preview": if (this.previewing) this.#stopPreview(); else await this.#preview(this.trim.start); break;
        case "tail": await this.#preview(Math.max(this.trim.start, (this.trim.end ?? this.sel?.duration ?? 0) - 3)); break;
        case "even": this.#even(); break;
        case "cancel": return this.close();
        case "use": return this.#use();
        default: return;
      }
      this.render();
    }

    #nameOf(path) { return decodeURIComponent(path.split("/").pop().replace(/\.[^.]+$/, "")).replace(/[-_]+/g, " "); }

    #select(sel) {
      this.#stopPreview();
      this.wave = null;
      this.sel = { thumb: "", duration: null, videoId: null, yt: sel.source === "youtube", ...sel };
      this.trim = { start: sel.start ?? 0, end: null, fadeIn: 0, fadeOut: 0 };
    }

    #link(text) {
      const yt = parseYouTube(text);
      if (!yt) return notices.warn(L("BUXA.Pl.NotYouTube"));
      this.#select({ source: "youtube", videoId: yt.videoId, start: yt.start, name: "", thumb: `https://i.ytimg.com/vi/${yt.videoId}/mqdefault.jpg` });
      env.fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${yt.videoId}`)}`)
        .then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.title && this.sel?.videoId === yt.videoId && !this.sel.name) { this.sel.name = j.title; this.render(); } }).catch(() => {});
      this.render();
    }

    #foundryBrowse() {
      const FP = env.foundry.applications.apps.FilePicker.implementation;
      new FP({ type: "audio", current: this.folder, callback: (path) => { this.folder = path.split("/").slice(0, -1).join("/"); env.game.settings.set(MODULE_ID, "musicFolder", this.folder); this.#select({ source: "file", path, name: this.#nameOf(path) }); this.render(); } }).render(true);
    }

    /** Listen to the part (files): from a second, through the fades, stopping at the end. */
    async #preview(from) {
      this.#stopPreview();
      if (!this.sel || this.sel.yt) return;
      const end = this.trim.end ?? this.sel.duration;
      const sound = env.game.audio.create({ src: this.sel.path, context: env.game.audio.music, singleton: false });
      this.#sound = sound;
      await sound.load();
      if (this.#sound !== sound) return;
      sound.play({ offset: from, volume: toGain(this.volume / 100), fade: from <= this.trim.start + 0.05 ? this.trim.fadeIn * 1000 : 0 });
      this.previewing = true;
      this.render();
      let fading = false;
      this.#timer = setInterval(() => {
        const t = sound.currentTime ?? 0;
        const ph = this.element?.querySelector("[data-mp-ph]");
        if (ph) ph.style.left = `${pctOf(t, this.sel.duration)}%`;
        if (!fading && this.trim.fadeOut > 0 && t >= end - this.trim.fadeOut) { fading = true; sound.fade(0, { duration: this.trim.fadeOut * 1000 }); }
        if (t >= end - 0.05 || !sound.playing) { this.#stopPreview(); this.render(); }
      }, 50);
    }

    #stopPreview() {
      clearInterval(this.#timer);
      try { this.#sound?.stop(); } catch { /* stopped */ }
      this.#sound = null;
      this.previewing = false;
    }

    #even() {
      const w = this.wave;
      if (!w?.samples) return;
      const end = this.trim.end ?? w.duration;
      this.volume = percentOf(evenVolume(rmsDb(w.samples, Math.floor(this.trim.start * w.rate), Math.floor(end * w.rate))));
      notices.info(F("BUXA.Mp.Evened", { n: this.volume }));
    }

    async #use() {
      if (!this.sel) return;
      const problem = this.#problem(this.sel.duration);
      if (problem) return notices.warn(problem);
      const name = (this.sel.name || "").trim() || L("BUXA.Pl.Untitled");
      const track = {
        schemaVersion: TRACK_VERSION, source: this.sel.yt ? "youtube" : "file", title: name, start: this.trim.start, end: this.trim.end,
        fadeIn: this.trim.fadeIn, fadeOut: this.trim.fadeOut, ...(this.sel.duration ? { duration: this.sel.duration } : {}),
        ...(this.sel.yt ? { videoId: this.sel.videoId, thumb: this.sel.thumb ?? "" } : {})
      };
      if (!this.pick) {
        const s = this.options.sound;
        await s.update({ name, volume: toGain(this.volume / 100), repeat: this.repeat, [`flags.${MODULE_ID}.track`]: { ...(s._source.flags?.[MODULE_ID]?.track ?? {}), ...track } });
        notices.info(F("BUXA.Mp.Saved", { name }));
      } else {
        this.options.onPick?.({ ...track, path: this.sel.path ?? null, name, volume: toGain(this.volume / 100), repeat: this.repeat });
      }
      return this.close();
    }

    async _onClose(options) { this.#stopPreview(); this.wave = null; last = null; return super._onClose?.(options); }
  }
  return MusicPicker;
}

/** Even out a playlist: every file track gets the volume that brings its part to the same loudness. */
export async function evenOutPlaylist(env, playlist) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const updates = [];
  let skipped = 0;
  for (const s of playlist.sounds) {
    if (!s.path) { skipped += 1; continue; }
    try {
      const res = await env.fetch(s.path);
      const buf = await env.game.audio.music.decodeAudioData(await res.arrayBuffer());
      const t = readTrack(s._source.flags?.[MODULE_ID]?.track);
      const from = Math.floor((t?.start ?? 0) * buf.sampleRate);
      const to = Math.floor((t?.end ?? buf.duration) * buf.sampleRate);
      updates.push({ _id: s.id, volume: evenVolume(rmsDb(buf.getChannelData(0), from, to)) });
    } catch { skipped += 1; }
  }
  if (updates.length) await playlist.updateEmbeddedDocuments("PlaylistSound", updates);
  notices.info(F("BUXA.Mp.EvenedList", { n: updates.length, skipped }));
  return { evened: updates.length, skipped, label: L("BUXA.Mp.EvenOut") };
}
