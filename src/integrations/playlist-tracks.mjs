import { readTrack, positionAt } from "../core/sound/tracks.mjs";

/**
 * Playlist tracks with YouTube and trimmed parts (board 58 A, owner 2026-11-14).
 * Foundry drives playback per client through PlaylistSound#sync (verified, docs/foundry-api-notes.md "Playlists for
 * board 58"). This subclass, set as CONFIG.PlaylistSound.documentClass at init:
 * - YouTube tracks (path null): load() does nothing; sync() plays / stops the client's YouTube player at the table's
 *   position (startedAt in the flag, server time), so late joiners land in the right place;
 * - trimmed file tracks: start at the part's start, fade and end (or loop) at its end;
 * - the end of a part moves the playlist on (only the active GM's client, like Foundry's own end).
 * pausedTime is relative to the part's start for Buxa tracks.
 *
 * deps: { env, yt (integrations/youtube), moduleId }
 */
export function installPlaylistTracks({ env, yt, moduleId }) {
  const Base = env.CONFIG.PlaylistSound.documentClass;
  const isActiveGM = () => env.game.users?.activeGM?.isSelf === true;
  const now = () => env.game.time.serverTime;

  class BuxaPlaylistSound extends Base {
    get bxfTrack() { return readTrack(this._source.flags?.[moduleId]?.track); }
    get bxfYouTube() { return this.bxfTrack?.source === "youtube"; }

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

    /** Where this client is in the part (seconds from its start), for pausing. */
    bxfElapsed() {
      const t = this.bxfTrack;
      if (!t) return this.sound?.currentTime ?? 0;
      const at = t.source === "youtube" ? yt.time(this.uuid) : this.sound?.currentTime;
      return Math.max(0, (at ?? t.start) - t.start);
    }

    sync() {
      const t = this.bxfTrack;
      if (!t) return super.sync();
      if (t.source === "youtube") return this.#syncYouTube(t);
      if (t.start > 0 || t.end !== null || t.fadeOut > 0) return this.#syncPart(t);
      return super.sync();
    }

    /**
     * The file reached its natural end before the part watcher saw it (a background tab slows timers to once a
     * second): a repeating part loops back to its start, where Foundry would move the playlist on.
     */
    async _onEnd() {
      const t = this.bxfTrack;
      if (t && t.source !== "youtube" && (t.start > 0 || t.end !== null || t.fadeOut > 0) && this.repeat && this.playing && this.sound) {
        await this.sound.play({ offset: t.start, volume: this.volume });
        return this.#watchPart(t);
      }
      return super._onEnd?.();
    }

    #ended() {
      if (isActiveGM()) this.parent._onSoundEnd(this);
    }

    #syncYouTube(t) {
      const key = this.uuid;
      if (env.game.audio.locked && this.playing) return;
      if (!this.playing) return yt.stop(key);
      if (yt.has(key)) { yt.setVolume(key, this.volume); yt.setLoop(key, this.repeat); return; }
      const pos = positionAt(t, now(), this.repeat);
      if (pos.ended) return this.#ended();
      yt.play(key, {
        videoId: t.videoId, at: pos.at, start: t.start, end: t.end, volume: this.volume, loop: this.repeat,
        fadeIn: pos.at - t.start < 1 ? t.fadeIn : 0,
        resync: () => positionAt(this.bxfTrack ?? t, now(), this.repeat).at
      });
      // The GM stores the video length once it is known (for the list and the trim editor).
      if (!t.duration && isActiveGM()) yt.onReady(key, (p) => { const d = p.getDuration?.(); if (d) this.update({ [`flags.${moduleId}.track.duration`]: d }); });
    }

    #syncPart(t) {
      clearInterval(this.bxfTimer);
      if (!this.playing) return super.sync();
      if (env.game.audio.locked) return;
      this.sound ||= this._createSound();
      const sound = this.sound;
      if (!sound || sound.failed) return;
      if (sound.playing) { sound.loop = false; sound.fade(this.volume, { duration: 500 }); return this.#watchPart(t); }
      const pos = positionAt(t, now(), this.repeat);
      if (pos.ended) return this.#ended();
      sound.load({ autoplay: true, autoplayOptions: { loop: false, volume: this.volume, fade: pos.at - t.start < 1 ? t.fadeIn * 1000 : 0, offset: pos.at } })
        .then(() => this.#watchPart(t));
    }

    /** A file part: fade out before the end; at the end loop back or move the playlist on. */
    #watchPart(t) {
      clearInterval(this.bxfTimer);
      let fading = false;
      this.bxfTimer = setInterval(() => {
        const s = this.sound;
        if (!this.playing || !s) return clearInterval(this.bxfTimer);
        if (!s.playing) { if (!this.bxfLooping) clearInterval(this.bxfTimer); return; }
        const end = t.end ?? s.duration;
        if (!end) return;
        if (!fading && t.fadeOut > 0 && !this.repeat && s.currentTime >= end - t.fadeOut) { fading = true; s.fade(0, { duration: t.fadeOut * 1000 }); }
        if (s.currentTime < end - 0.1) return;
        if (this.repeat) {
          if (this.bxfLooping) return;
          this.bxfLooping = true;
          Promise.resolve(s.stop()).then(() => s.play({ offset: t.start, volume: this.volume })).finally(() => { this.bxfLooping = false; });
          return;
        }
        clearInterval(this.bxfTimer);
        s.stop();
        this.#ended();
      }, 100);
    }
  }

  env.CONFIG.PlaylistSound.documentClass = BuxaPlaylistSound;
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
  // Each player's music volume (Equalize sound) applies to YouTube too.
  env.Hooks.on("globalPlaylistVolumeChanged", () => yt.refreshVolumes());
  return BuxaPlaylistSound;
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
