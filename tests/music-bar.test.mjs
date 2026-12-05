import { describe, it, expect } from "vitest";
import { musicPlaying, toggleMute } from "../src/core/sound/music-bar.mjs";
import { toGain } from "../src/core/sound/channels.mjs";

describe("music bar", () => {
  it("shows only while a music-channel sound plays", () => {
    expect(musicPlaying([])).toBe(false);
    expect(musicPlaying([{ channel: "music", sounds: [{ playing: false }] }])).toBe(false);
    expect(musicPlaying([{ channel: "music", sounds: [{ playing: true }] }])).toBe(true);
    expect(musicPlaying([{ channel: "environment", sounds: [{ playing: true }] }])).toBe(false);
    expect(musicPlaying([{ channel: "environment", sounds: [{ playing: true, channel: "music" }] }])).toBe(true);
    expect(musicPlaying([{ sounds: [{ playing: true }] }])).toBe(true);
  });
  it("mute remembers the volume and unmute brings it back", () => {
    expect(toggleMute(0.4, null)).toEqual({ gain: 0, remember: 0.4 });
    expect(toggleMute(0, 0.4)).toEqual({ gain: 0.4, remember: null });
    expect(toggleMute(0, NaN)).toEqual({ gain: toGain(0.5), remember: null });
  });
});
