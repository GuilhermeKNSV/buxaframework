import { describe, it, expect } from "vitest";
import { buildSettingsView, settingValue, WINDOW_KEYS, SETTINGS_GROUPS } from "../src/ui/apps/buxa-settings-context.mjs";
import { SETTING_DEFINITIONS } from "../src/data/settings.mjs";

const L = (k) => k;
const values = { skipEffectConfirm: false, playersRemoveHarmful: false, effectsShow: "auto", pdNoticeSeconds: 3, debug: false, gmTags: true, dragGhost: true, buxaDirectories: true };
const view = (isGM, group) => buildSettingsView(SETTING_DEFINITIONS, (k) => values[k], { isGM, localize: L, format: L, group });

describe("one Buxa settings window (board 21)", () => {
  it("every row points at a real setting; none of them is left in Foundry's flat list", () => {
    for (const k of WINDOW_KEYS) {
      expect(SETTING_DEFINITIONS[k], k).toBeTruthy();
      expect(SETTING_DEFINITIONS[k].config).toBe(false);
    }
    expect(Object.values(SETTING_DEFINITIONS).every((d) => d.config !== true)).toBe(true);
  });
  it("the GM sees every group; rows say World or Just me; 'wait for the GM' reads the skip setting the other way round", () => {
    const v = view(true, "effects");
    expect(v.nav.map((n) => n.id)).toEqual(SETTINGS_GROUPS.map((g) => g.id));
    const wait = v.rows.find((r) => r.key === "skipEffectConfirm");
    expect(wait).toMatchObject({ kind: "invert", on: true, world: true, scopeText: "BUXA.Set.World", name: "BUXA.Set.EffectsWaitForGm.Name" });
    expect(v.rows.find((r) => r.key === "effectsShow").options.find((o) => o.on).id).toBe("auto");
    expect(v.rows.some((r) => r.kind === "editor")).toBe(true);
  });
  it("players see only their own settings, and no editors", () => {
    const v = view(false, "effects");
    expect(v.rows.map((r) => r.key)).toEqual(["effectsShow"]);
    expect(view(false).nav.map((n) => n.id)).not.toContain("sheet");
    expect(view(false).nav.map((n) => n.id)).not.toContain("directories");
  });
  it("values are checked before they are written", () => {
    expect(settingValue(SETTING_DEFINITIONS.skipEffectConfirm, "invert", true)).toEqual({ ok: true, value: false });
    expect(settingValue(SETTING_DEFINITIONS.effectsShow, "choice", "cards")).toEqual({ ok: true, value: "cards" });
    expect(settingValue(SETTING_DEFINITIONS.effectsShow, "choice", "nope")).toEqual({ ok: false });
    expect(settingValue(SETTING_DEFINITIONS.pdNoticeSeconds, "number", "11")).toEqual({ ok: false });
    expect(settingValue(SETTING_DEFINITIONS.pdNoticeSeconds, "number", "5")).toEqual({ ok: true, value: 5 });
  });
  it("a blank number is refused, not saved as 0", () => {
    const def = { range: { min: 0, max: 10 } };
    expect(settingValue(def, "number", "")).toEqual({ ok: false });
    expect(settingValue(def, "range", "  ")).toEqual({ ok: false });
    expect(settingValue(def, "number", null)).toEqual({ ok: false });
    expect(settingValue(def, "number", "0")).toEqual({ ok: true, value: 0 });
  });
  it("an integer step refuses values off the step", () => {
    const def = { range: { min: 1, max: 20, step: 1 } };
    expect(settingValue(def, "number", "2.5")).toEqual({ ok: false });
    expect(settingValue(def, "number", "3")).toEqual({ ok: true, value: 3 });
    const five = { range: { min: 2, max: 30, step: 5 } };
    expect(settingValue(five, "range", "7")).toEqual({ ok: true, value: 7 });
    expect(settingValue(five, "range", "8")).toEqual({ ok: false });
    expect(settingValue({ range: { step: 2 } }, "number", "4")).toEqual({ ok: true, value: 4 });
    expect(settingValue({ range: { min: 0, max: 1, step: 0.1 } }, "range", "0.35")).toEqual({ ok: true, value: 0.35 });
  });
  it("the learn sound takes a sound file (its default is not flagged); effect paths still need a video or image", () => {
    const def = SETTING_DEFINITIONS.treeLearnSound;
    expect(settingValue(def, "path", "sounds/notify.wav")).toEqual({ ok: true, value: "sounds/notify.wav" });
    expect(settingValue(def, "path", "music/fanfare.ogg")).toEqual({ ok: true, value: "music/fanfare.ogg" });
    expect(settingValue(def, "path", "https://x/y.mp3")).toEqual({ ok: false });
    expect(settingValue(def, "path", "modules/a.png")).toEqual({ ok: false });
    expect(settingValue(SETTING_DEFINITIONS.lootFxPlaced, "path", "sounds/notify.wav")).toEqual({ ok: false });
    const row = buildSettingsView(SETTING_DEFINITIONS, (k) => (k === "treeLearnSound" ? def.default : values[k]), { isGM: true, localize: L, group: "items" }).rows.find((r) => r.key === "treeLearnSound");
    expect(row).toMatchObject({ kind: "path", bad: false, sound: true });
  });
});
