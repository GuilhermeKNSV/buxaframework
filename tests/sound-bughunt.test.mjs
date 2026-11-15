import { describe, it, expect, vi } from "vitest";
import { toGain } from "../src/core/sound/channels.mjs";
import { buildPlaylistView } from "../src/ui/sound/playlist-context.mjs";

describe("track volume slider (bug hunt 2026-11-15)", () => {
  it("shows the stored gain on Foundry's curve, like Foundry's playlist list and Equalize sound", () => {
    const view = buildPlaylistView({ playlists: [{ id: "p", name: "P", mode: 0, playing: true, sounds: [{ id: "s", name: "S", playing: true, repeat: false, volume: 0.5, flag: null }] }], expanded: new Set(), isGM: true, localize: (k) => k });
    // Foundry's list shows gain 0.5 at 63% (AudioHelper.volumeToInput, order 1.5), not 50%.
    expect(view.now.volume).toBe(63);
    expect(toGain(view.now.volume / 100)).toBeCloseTo(0.5, 2);
  });
});

import { createShowcaseMusic } from "../src/ui/sound/showcase-music.mjs";
describe("boss showcase music on YouTube (bug hunt 2026-11-15)", () => {
  const setup = () => {
    const track = { playing: true, bxfYouTube: false, volume: 0.8, sound: { fade: vi.fn() } };
    const plays = [];
    const yt = { play: (key, o) => plays.push({ key, o }), stop: vi.fn(), setVolume: vi.fn() };
    const env = { game: { settings: { get: () => 1 }, playlists: [{ sounds: [track] }] } };
    return { track, plays, music: createShowcaseMusic({ env, yt }) };
  };
  it("the playlists come back up when the YouTube part ends on its own", () => {
    const { track, plays, music } = setup();
    music.start({ source: "youtube", videoId: "dQw4w9WgXcQ", volume: 0.5 }, { duck: "quiet", after: "back" });
    expect(track.sound.fade).toHaveBeenLastCalledWith(0.16000000000000003, { duration: 800 });
    plays[0].o.onEnded("bxf-showcase-music");
    expect(track.sound.fade).toHaveBeenLastCalledWith(0.8, { duration: 1500 });
    expect(music.active()).toBe(false);
  });
  it("and when the video cannot play; a callback of an older run does nothing", () => {
    const { track, plays, music } = setup();
    music.start({ source: "youtube", videoId: "dQw4w9WgXcQ" }, { duck: "stop" });
    const old = plays[0].o.onError;
    music.start({ source: "youtube", videoId: "dQw4w9WgXcQ" }, { duck: "stop" });
    const calls = track.sound.fade.mock.calls.length;
    old("bxf-showcase-music", 150);
    expect(track.sound.fade.mock.calls.length).toBe(calls);
    expect(music.active()).toBe(true);
    plays[1].o.onError("bxf-showcase-music", 150);
    expect(music.active()).toBe(false);
  });
});

import { createYouTube } from "../src/integrations/youtube.mjs";
describe("YouTube player callbacks (bug hunt 2026-11-15)", () => {
  const el = () => ({ className: "", innerHTML: "", isConnected: true, setAttribute() {}, append() {}, remove() {}, classList: { toggle() {} }, querySelector: () => ({}) });
  it("a play's own end callback replaces the shared one (the showcase is not a playlist track)", async () => {
    vi.useFakeTimers();
    let player;
    const env = {
      document: { createElement: el, body: { append() {} }, head: { append() {} } },
      YT: { PlayerState: { ENDED: 0 }, Player: class { constructor(_el, o) { this.o = o; player = this; } destroy() {} } }
    };
    const shared = vi.fn();
    const own = vi.fn();
    const yt = createYouTube({ env, onEnded: shared });
    await yt.play("k", { videoId: "dQw4w9WgXcQ", onEnded: own });
    player.o.events.onStateChange({ data: 0, target: player });
    expect(own).toHaveBeenCalledWith("k");
    expect(shared).not.toHaveBeenCalled();
    expect(yt.has("k")).toBe(false);
    vi.useRealTimers();
  });
});

import { installPlaylistTracks } from "../src/integrations/playlist-tracks.mjs";
describe("a repeating trimmed file part at the file's natural end (bug hunt 2026-11-15)", () => {
  const setup = (track, repeat) => {
    const baseEnd = vi.fn();
    const env = { CONFIG: { PlaylistSound: { documentClass: class { _onEnd() { return baseEnd(); } } } }, Hooks: { on() {} }, foundry: { utils: {} }, game: { time: { serverTime: 0 }, audio: { locked: false }, users: {} } };
    const Cls = installPlaylistTracks({ env, yt: {}, moduleId: "buxaframework" });
    const s = new Cls();
    s._source = { flags: { buxaframework: { track: { schemaVersion: 1, source: "file", ...track } } } };
    Object.assign(s, { playing: true, repeat, volume: 0.4, sound: { play: vi.fn(async () => {}), playing: true, currentTime: 0, duration: 100 } });
    return { s, baseEnd };
  };
  it("loops back to the part's start instead of moving the playlist on", async () => {
    vi.useFakeTimers();
    const { s, baseEnd } = setup({ start: 12, end: null, fadeIn: 0, fadeOut: 0 }, true);
    await s._onEnd();
    expect(s.sound.play).toHaveBeenCalledWith({ offset: 12, volume: 0.4 });
    expect(baseEnd).not.toHaveBeenCalled();
    s.playing = false;
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });
  it("a part that does not repeat ends the Foundry way", async () => {
    const { s, baseEnd } = setup({ start: 12, end: null, fadeIn: 0, fadeOut: 0 }, false);
    await s._onEnd();
    expect(baseEnd).toHaveBeenCalledTimes(1);
    expect(s.sound.play).not.toHaveBeenCalled();
  });
});
