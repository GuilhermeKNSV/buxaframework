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
