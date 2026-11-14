import { describe, it, expect } from "vitest";
import { SOUND_CHANNELS, toGain, toInput, percentOf } from "../src/core/sound/channels.mjs";

describe("Equalize sound (board 58 A)", () => {
  it("uses Foundry's own three channels plus the showcase share", () => {
    expect(SOUND_CHANNELS.map((c) => `${c.ns}.${c.key}`)).toEqual(["core.globalPlaylistVolume", "core.globalAmbientVolume", "core.globalInterfaceVolume", "buxaframework.showcaseVolume"]);
  });
  it("follows Foundry's slider curve (order 1.5) both ways", () => {
    expect(toGain(1)).toBe(1);
    expect(toGain(0.5)).toBeCloseTo(0.3536, 3);
    expect(toInput(toGain(0.42))).toBeCloseTo(0.42, 6);
    expect(percentOf(0.5)).toBe(63);
    expect(toGain(-2)).toBe(0);
    expect(toGain("x")).toBe(0);
  });
});

import { parseYouTube, readTrack, positionAt, fmtTime, parseTime, trimProblems } from "../src/core/sound/tracks.mjs";
describe("YouTube tracks (board 58 A)", () => {
  it("reads every common link shape", () => {
    const id = "dQw4w9WgXcQ";
    for (const u of [`https://www.youtube.com/watch?v=${id}`, `youtu.be/${id}`, `https://m.youtube.com/watch?v=${id}&list=x`, `https://youtube.com/shorts/${id}`, `https://www.youtube.com/embed/${id}`, `https://music.youtube.com/watch?v=${id}`, id]) expect(parseYouTube(u)?.videoId).toBe(id);
    expect(parseYouTube(`https://youtu.be/${id}?t=1m30s`).start).toBe(90);
    expect(parseYouTube(`https://www.youtube.com/watch?v=${id}&t=75`).start).toBe(75);
    expect(parseYouTube("https://vimeo.com/123")).toBeNull();
    expect(parseYouTube("not a link")).toBeNull();
  });
  it("reads the flag safely", () => {
    expect(readTrack({ schemaVersion: 2, source: "youtube", videoId: "dQw4w9WgXcQ" })).toBeNull();
    expect(readTrack({ schemaVersion: 1, source: "youtube", videoId: "bad" })).toBeNull();
    expect(readTrack({ schemaVersion: 1, source: "file", start: 10, end: 5 })).toMatchObject({ start: 10, end: null });
  });
  it("late joiners land where the table is; repeat wraps the part; a part ends", () => {
    const t = readTrack({ schemaVersion: 1, source: "youtube", videoId: "dQw4w9WgXcQ", start: 40, end: 70, startedAt: 1000 });
    expect(positionAt(t, 11000)).toEqual({ at: 50, ended: false });
    expect(positionAt(t, 41000, true).at).toBeCloseTo(50);
    expect(positionAt(t, 41000)).toEqual({ at: 70, ended: true });
  });
  it("times read and print both ways", () => {
    expect(fmtTime(83.4)).toBe("1:23");
    expect(fmtTime(83.45, true)).toBe("1:23.4");
    expect(fmtTime(3725)).toBe("1:02:05");
    expect(parseTime("1:23.4")).toBeCloseTo(83.4);
    expect(parseTime("90")).toBe(90);
    expect(parseTime("x:1")).toBeNull();
    expect(trimProblems({ start: 10, end: 5 })).toEqual(["end"]);
    expect(trimProblems({ start: 0, end: null, fadeIn: 40 })).toEqual(["fadeIn"]);
  });
});

import { peaks, rmsDb, evenVolume, secAt, pctOf } from "../src/core/sound/wave.mjs";
describe("waveform and Even out (board 58 A)", () => {
  it("peaks are scaled to the loudest slice", () => {
    const s = new Float32Array(1000).map((_, i) => (i < 500 ? 0.25 : -0.5));
    expect(peaks(s, 4)).toEqual([0.5, 0.5, 1, 1]);
    expect(peaks(new Float32Array(0), 4)).toEqual([]);
  });
  it("loudness and the volume that evens it out", () => {
    const loud = new Float32Array(1000).fill(0.5);
    const quiet = new Float32Array(1000).fill(0.05);
    expect(rmsDb(loud)).toBeCloseTo(-6.02, 1);
    expect(evenVolume(rmsDb(loud))).toBeLessThan(evenVolume(rmsDb(quiet)));
    expect(evenVolume(-Infinity)).toBe(0.5);
    expect(evenVolume(-80)).toBe(1);
  });
  it("timeline maths", () => {
    expect(secAt(50, 200, 120)).toBe(30);
    expect(secAt(-5, 200, 120)).toBe(0);
    expect(pctOf(30, 120)).toBe(25);
  });
});

import { installPlaylistTracks } from "../src/integrations/playlist-tracks.mjs";
describe("YouTube sync stamp (bug hunt 2026-11-14)", () => {
  const setup = () => {
    const hooks = {};
    const setProperty = (o, path, v) => { const k = path.split("."); let x = o; for (const p of k.slice(0, -1)) x = (x[p] ??= {}); x[k.at(-1)] = v; };
    const env = { CONFIG: { PlaylistSound: { documentClass: class {} } }, Hooks: { on: (n, f) => { hooks[n] = f; } }, foundry: { utils: { setProperty } }, game: { time: { serverTime: 50000 }, audio: { locked: false }, users: {} } };
    const Cls = installPlaylistTracks({ env, yt: { refreshVolumes() {} }, moduleId: "buxaframework" });
    const s = new Cls();
    s._source = { flags: { buxaframework: { track: { schemaVersion: 1, source: "youtube", videoId: "dQw4w9WgXcQ", start: 10, startedAt: 1 } } } };
    s.playing = false;
    s.pausedTime = null;
    return { hooks, s, pl: { sounds: { get: () => s } } };
  };
  it("play / next through the playlist stamp when the part began (resume keeps the paused time)", () => {
    const { hooks, s, pl } = setup();
    const changed = { sounds: [{ _id: "x", playing: true }] };
    hooks.preUpdatePlaylist(pl, changed, {});
    expect(changed.sounds[0].flags.buxaframework.track.startedAt).toBe(50000);
    s.pausedTime = 12;
    const resumed = { sounds: [{ _id: "x", playing: true }] };
    hooks.preUpdatePlaylist(pl, resumed, {});
    expect(resumed.sounds[0].flags.buxaframework.track.startedAt).toBe(38000);
  });
  it("an update that does not start the track leaves the stamp alone; a forced replay restamps", () => {
    const { hooks, s, pl } = setup();
    s.playing = true;
    const vol = { sounds: [{ _id: "x", playing: true, volume: 0.4 }] };
    hooks.preUpdatePlaylist(pl, vol, {});
    expect(vol.sounds[0].flags).toBeUndefined();
    const again = { sounds: [{ _id: "x", playing: true }] };
    hooks.preUpdatePlaylist(pl, again, { diff: false });
    expect(again.sounds[0].flags.buxaframework.track.startedAt).toBe(50000);
  });
});
