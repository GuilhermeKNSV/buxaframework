import { describe, it, expect } from "vitest";
import { buildSettingsView } from "../src/ui/apps/buxa-settings-context.mjs";
import { SETTING_DEFINITIONS } from "../src/data/settings.mjs";

const L = (k) => k;
const rowOf = (stored) => buildSettingsView(SETTING_DEFINITIONS, (k) => (k === "visionDefaults" ? stored : undefined), { isGM: true, localize: L, format: L, group: "combat" })
  .rows.find((r) => r.kind === "vision");

describe("settings window: vision table (ADR 0001)", () => {
  it("shows a current-version value", () => {
    expect(rowOf({ schemaVersion: 1, kinds: { player: { range: 60, angle: null } } }).kinds.find((k) => k.id === "player").range).toBe(60);
  });
  it("an unknown-version value is not shown as if it were in use", () => {
    const row = rowOf({ schemaVersion: 99, kinds: { player: { range: 60, angle: 90 } } });
    expect(row.kinds.find((k) => k.id === "player")).toMatchObject({ range: "", angle: "" });
  });
});
