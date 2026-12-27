import { readTrack, positionAt, WHOLE } from "../core/sound/tracks.mjs";
import { readTurn } from "../core/sound/turn-music.mjs";
import { readList } from "../core/sound/library.mjs";
import { createPlayer } from "./playlist-player.mjs";

/**
 * Playlist tracks with YouTube and trimmed parts (board 58 A, owner 2026-11-14; turn music and playlist settings, board
 * 124 A, 2026-12-22). Foundry drives playback per client through PlaylistSound#sync (verified, docs/foundry-api-notes.md
 * "Playlists for board 58"). This subclass, set as CONFIG.PlaylistSound.documentClass at init:
 * - YouTube tracks (path null): load() does nothing; sync() plays / stops the client's YouTube player at the table's
 *   position (startedAt in the flag, server time), so late joiners land in the right place;
 * - trimmed file tracks: start at the part's start, fade and end (or loop) at its end;
 * - a track playing for someone's turn loops until the turn ends;
 * - the playlist's own volume (flags.list.gain) multiplies each track's; its fade applies to parts and YouTube too;
 * - flags.hush { ms, at }: this change fades (turn music), for a few seconds after it was written;
 * - the end of a part moves the playlist on (only the active GM's client, like Foundry's own end).
 * pausedTime is relative to the part's start for Buxa tracks.
 * - in a playlist that plays in order or shuffled, looping is the playlist's (repeat one), never the track's own: a
 *   looping track would hold the playlist forever.
 * What plays next, and what a new song replaces, is playlist-player's.
 *
 * deps: { env, yt (integrations/youtube), moduleId }
 */
const HUSH_FOR = 5000;

export function installPlaylistTracks({ env, yt, moduleId }) {
  const Base = env.CONFIG.PlaylistSound.documentClass;
  const isActiveGM = () => env.game.users?.activeGM?.isSelf === true;
  const now = () => env.game.time.serverTime;

  class BuxaPlaylistSound extends Base {
    get bxfFlags() { return this._source.flags?.[moduleId] ?? {}; }
    get bxfTrack() { return readTrack(this.bxfFlags.track); }
    get bxfTurn() { return readTurn(this.bxfFlags.turn); }
    get bxfYouTube() { return this.bxfTrack?.source === "youtube"; }
    /** Playing for someone's turn or as a look's theme: it goes on until that is over. */
    get bxfHeld() { return this.bxfTurn?.on === true || this.bxfFlags.hold === true; }
    get bxfLoops() { return this.repeat || this.bxfHeld; }
    /** The volume the GM set on the track itself (this.volume already has the playlist's in it). */
    get bxfVolume() { return this._source.volume ?? 0.5; }
    /** Seconds this change fades over, when the change asked for it. */
    get bxfHush() {
      const h = this.bxfFlags.hush;
      return h && Math.abs(now() - h.at) < HUSH_FOR ? h.ms / 1000 : null;
    }

    prepareDerivedData() {
      super.prepareDerivedData?.();
      const { gain, ends } = readList(this.parent?._source?.flags?.[moduleId]?.list);
      // Runs inside the constructor too, before private members exist: nothing private here.
      this.repeat = [0, 1].includes(this.parent?._source?.mode) ? ends === "one" : this._source?.repeat === true;
      if (gain !== 1) this.volume = this.bxfVolume * gain;
    }

    async load() {
      if (this.bxfYouTube) return;
      return super.load();
    }

    async _preUpdate(changed, options, user) {
      const r = await super._preUpdate(changed, options, user);
      if (r === false) return false;
      // Starting (or resuming): remember when the part began, in server time, for everyone's sync.
      if (this.bxfTrack && changed.playing === true && !this.playing) {
        const paused = changed.pausedTime ?? this.pausedTime ?? 0;
        env.foundry.utils.setProperty(changed, `flags.${moduleId}.track.startedAt`, now() - paused * 1000);
      }
      return r;
    }

    /** Where the table is in the part (seconds from its start), for pausing. The clock helps where nothing plays here. */
    bxfElapsed() {
      const t = this.bxfTrack;
      if (!t) return this.sound?.currentTime ?? 0;
      const at = t.source === "youtube" ? yt.time(this.uuid) : this.sound?.currentTime;
      return Math.max(0, (at ?? positionAt(t, now(), this.bxfLoops).at) - t.start);
    }

    /** What this client needs from the part: its own fades, or the playlist's "fade between tracks". */
    #part() {
      const t = this.bxfTrack ?? WHOLE;
      const between = (this.fadeDuration ?? 0) / 1000;
      return { ...t, fadeIn: t.fadeIn || between, fadeOut: t.fadeOut || between };
    }

    get #isPart() {
      const t = this.bxfTrack;
      return this.bxfHeld || Boolean(t && (t.start > 0 || t.end !== null || t.fadeOut > 0 || t.fadeIn > 0));
    }

    /** Foundry fades out before the file's own end; a part or a loop has its own end. */
    _scheduleFadeOut() { if (!this.#isPart && !this.bxfYouTube) super._scheduleFadeOut?.(); }

    sync() {
      if (!this.playing) return this.#silence();
      // A sound that is still fading out cannot start again: a new one takes over.
      const STATES = this.sound?.constructor.STATES;
      if (STATES && this.sound._state === STATES.STOPPING) this.sound = env.game.audio.locked ? null : this._createSound();
      if (this.bxfYouTube) return this.#syncYouTube();
      if (this.#isPart) return this.#syncPart();
      return super.sync();
    }

    #silence() {
      clearInterval(this.bxfTimer);
      const fade = this.bxfHush ?? (this.pausedTime ? 0 : (this.fadeDuration ?? 0) / 1000);
      if (this.bxfYouTube) return yt.stop(this.uuid, fade);
      if (this.sound?.playing) this.sound.stop({ fade: fade * 1000, volume: 0 });
    }

    /**
     * The file reached its natural end before the part watcher saw it (a background tab slows timers to once a
     * second): a repeating part loops back to its start, where Foundry would move the playlist on.
     */
    async _onEnd() {
      const t = this.bxfTrack ?? WHOLE;
      if (t.source !== "youtube" && this.#isPart && this.bxfLoops && this.playing && this.sound) {
        await this.sound.play({ offset: t.start, volume: this.volume });
        return this.#watchPart();
      }
      return super._onEnd?.();
    }

    #ended() {
      if (isActiveGM()) this.parent._onSoundEnd(this);
    }

    /** Where to begin now, and over how many seconds it comes in. */
    #entry(t) {
      const pos = positionAt(t, now(), this.bxfLoops);
      const at = t.startedAt === null ? t.start + (this.pausedTime ?? 0) : pos.at;
      return { at, ended: pos.ended, fade: this.bxfHush ?? (at - t.start < 1 ? t.fadeIn : 0) };
    }

    #syncYouTube() {
      const key = this.uuid;
      const t = this.#part();
      if (env.game.audio.locked) return;
      if (yt.has(key)) {
        yt.setVolume(key, this.volume);
        yt.setLoop(key, this.bxfLoops);
        yt.setPart?.(key, { start: t.start, end: t.end, fadeIn: t.fadeIn, fadeOut: t.fadeOut });
        const at = yt.time(key);
        if (at !== null && at !== undefined && (at < t.start - 1 || (t.end !== null && at > t.end + 0.5))) yt.seek?.(key, t.start);
        return;
      }
      const from = this.#entry(t);
      if (from.ended) return this.#ended();
      yt.play(key, {
        videoId: t.videoId, at: from.at, start: t.start, end: t.end, volume: this.volume, loop: this.bxfLoops, fadeIn: t.fadeIn, fadeOut: t.fadeOut,
        resync: () => positionAt(this.bxfTrack ?? t, now(), this.bxfLoops).at
      });
      // The GM stores the video length once it is known (for the list and the trim editor).
      if (!t.duration && isActiveGM()) yt.onReady(key, (p) => { const d = p.getDuration?.(); if (d) this.update({ [`flags.${moduleId}.track.duration`]: d }); });
    }

    #syncPart() {
      clearInterval(this.bxfTimer);
      if (env.game.audio.locked) return;
      const t = this.#part();
      this.sound ||= this._createSound();
      const sound = this.sound;
      if (!sound || sound.failed) return;
      if (sound.playing) {
        sound.loop = false;
        const at = sound.currentTime ?? t.start;
        // The cut moved while it plays.
        if (at < t.start - 0.5 || (t.end !== null && at > t.end + 0.5)) return this.#again(t);
        sound.fade(this.volume, { duration: 500 });
        return this.#watchPart();
      }
      const from = this.#entry(t);
      if (from.ended) return this.#ended();
      sound.load({ autoplay: true, autoplayOptions: { loop: false, volume: this.volume, fade: from.fade * 1000, offset: from.at } })
        .then(() => this.#watchPart());
    }

    /** Back to the part's start. */
    #again(t) {
      const s = this.sound;
      if (this.bxfLooping || !s) return;
      this.bxfLooping = true;
      return Promise.resolve(s.stop()).then(() => (this.playing && this.sound === s ? s.play({ offset: t.start, volume: this.volume }) : null))
        .finally(() => { this.bxfLooping = false; this.#watchPart(); });
    }

    /** A file part: fade out before the end; at the end loop back or move the playlist on. */
    #watchPart() {
      clearInterval(this.bxfTimer);
      const t = this.#part();
      let fading = false;
      this.bxfTimer = setInterval(() => {
        const s = this.sound;
        if (!this.playing || !s) return clearInterval(this.bxfTimer);
        if (!s.playing) { if (!this.bxfLooping) clearInterval(this.bxfTimer); return; }
        const end = t.end ?? s.duration;
        if (!end || this.bxfLooping) return;
        if (!fading && t.fadeOut > 0 && !this.bxfLoops && s.currentTime >= end - t.fadeOut) { fading = true; s.fade(0, { duration: t.fadeOut * 1000 }); }
        if (s.currentTime < end - 0.1) return;
        if (this.bxfLoops) return void this.#again(t);
        clearInterval(this.bxfTimer);
        s.stop();
        this.#ended();
      }, 100);
    }
  }

  env.CONFIG.PlaylistSound.documentClass = BuxaPlaylistSound;
  const player = createPlayer({ env, moduleId });
  BuxaPlaylistSound.player = player;
  if (env.CONFIG.Playlist?.documentClass) env.CONFIG.Playlist.documentClass = buxaPlaylist(env, player, isActiveGM);

  // Play / next / end go through Playlist#update({ sounds }), where PlaylistSound#_preUpdate does not run
  // (client-backend runs it on the top document only): stamp when the part began there too, for everyone's sync.
  env.Hooks.on("preUpdatePlaylist", (pl, changed, options) => {
    for (const u of changed.sounds ?? []) {
      const s = pl.sounds.get(u._id);
      if (!s?.bxfTrack || u.playing !== true || (s.playing && options.diff !== false)) continue;
      const paused = ("pausedTime" in u ? u.pausedTime : s.pausedTime) ?? 0;
      env.foundry.utils.setProperty(u, `flags.${moduleId}.track.startedAt`, now() - paused * 1000);
    }
  });
  // The playlist's own volume, fade or repeat moved: Foundry only syncs when a track changed.
  env.Hooks.on("updatePlaylist", (pl, changed) => {
    const list = changed.flags?.[moduleId]?.list;
    if (list?.gain === undefined && list?.ends === undefined && changed.fade === undefined && changed.mode === undefined) return;
    for (const s of pl.sounds) if (s.playing) s.sync();
  });
  // Each player's music volume (Equalize sound) applies to YouTube too.
  env.Hooks.on("globalPlaylistVolumeChanged", () => yt.refreshVolumes());
  return BuxaPlaylistSound;
}

/** The playlist, with its music going through the player: also from a macro, a journal link or Foundry's own list. */
function buxaPlaylist(env, player, isActiveGM) {
  const PlaylistBase = env.CONFIG.Playlist.documentClass;
  const isGM = () => env.game.user?.isGM === true;
  return class BuxaPlaylist extends PlaylistBase {
    async _preUpdate(changed, options, user) {
      const r = await super._preUpdate(changed, options, user);
      if (r === false) return false;
      // From "together" to one after the other: the first one stays.
      const playing = this.sounds.filter((s) => s.playing);
      if (changed.mode !== undefined && changed.mode !== env.CONST.PLAYLIST_MODES.SIMULTANEOUS && !changed.sounds && playing.length > 1) {
        changed.sounds = playing.slice(1).map((s) => ({ _id: s.id, playing: false, pausedTime: null }));
      }
      return r;
    }

    async playSound(sound) { if (!isGM()) return super.playSound(sound); await player.play(sound); return this; }

    async playAll() {
      if (!isGM() || player.isEffects(this)) return super.playAll();
      await player.playList(this);
      return this;
    }

    async playNext(soundId, options = {}) {
      const sound = this.sounds.get(soundId) ?? this.sounds.find((s) => s.playing);
      if (!isGM() || !sound || player.isLayers(this)) return super.playNext(soundId, options);
      await player.go(this, sound, { dir: options.direction ?? 1 });
      return this;
    }

    async _onSoundEnd(sound) {
      // Every GM's client hears the end; one of them moves on.
      if (env.game.users?.activeGM && !isActiveGM()) return this;
      if ((await player.ended(this, sound)) === false) return super._onSoundEnd(sound);
      return this;
    }
  };
}

const soundAt = (env, key) => { try { return env.foundry.utils.fromUuidSync?.(key) ?? null; } catch { return null; } };

/** The YouTube player's end: the active GM moves the playlist on. */
export function youtubeEnded(env, key) {
  if (env.game.users?.activeGM?.isSelf !== true || !String(key).includes(".")) return;
  const sound = soundAt(env, key);
  sound?.parent?._onSoundEnd?.(sound);
}

/** A video that cannot play: the active GM stops that track and says why (never skips through the playlist). */
export function youtubeFailed(env, key, code) {
  if (env.game.users?.activeGM?.isSelf !== true || !String(key).includes(".")) return;
  const sound = soundAt(env, key);
  if (!sound?.playing) return;
  sound.update({ playing: false, pausedTime: null });
  const why = [101, 150].includes(code) ? "BUXA.Pl.ErrEmbed" : code === 100 ? "BUXA.Pl.ErrGone" : "BUXA.Pl.ErrPlay";
  env.ui?.notifications?.warn(env.game.i18n.format(why, { name: sound.name }));
}
