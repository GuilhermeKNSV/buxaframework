import { describe, it, expect } from "vitest";
import { PREFS, readMine, effectivePref, setMine, resetMine, parsePref } from "../src/core/prefs/prefs.mjs";
import { bindingFromEvent, bindingLabel, sameBindings } from "../src/core/prefs/keys.mjs";
import { createPrefs } from "../src/services/prefs.mjs";
import { SETTING_DEFINITIONS } from "../src/data/settings.mjs";

describe("player settings (board 46)", () => {
  it("every setting has a world default setting of the right kind", () => {
    for (const p of PREFS) {
      const d = SETTING_DEFINITIONS[p.world];
      expect(d?.scope, p.id).toBe("world");
      expect(d.default, p.id).toEqual(p.def);
    }
  });
  it("mine, else the world default, else built-in; bad data is ignored", () => {
    expect(effectivePref("carouselSize", null, undefined)).toBe(100);
    expect(effectivePref("carouselSize", null, 80)).toBe(80);
    expect(effectivePref("carouselSize", null, 999)).toBe(100);
    const mine = { schemaVersion: 1, values: { carouselSize: 60, motion: "wild", nope: 1 } };
    expect(readMine(mine).values).toEqual({ carouselSize: 60 });
    expect(effectivePref("carouselSize", mine, 80)).toBe(60);
    expect(effectivePref("motion", mine, "reduced")).toBe("reduced");
    expect(readMine({ values: { carouselSize: 60 } }).values).toEqual({});
  });
  it("set, reset one, reset all; form values are parsed and checked", () => {
    let m = setMine(null, "carouselShow", false).mine;
    m = setMine(m, "hotbarSize", 120).mine;
    expect(setMine(m, "hotbarSize", 500).ok).toBe(false);
    expect(resetMine(m, "hotbarSize").values).toEqual({ carouselShow: false });
    expect(resetMine(m).values).toEqual({});
    expect(parsePref("carouselSize", "75")).toEqual({ ok: true, value: 75 });
    expect(parsePref("carouselShow", "true")).toEqual({ ok: true, value: true });
    expect(parsePref("carouselPosition", "left").ok).toBe(false);
  });
  it("the service follows the world default until the player changes it", async () => {
    const store = { pdCarouselSize: 90, myPrefs: { schemaVersion: 1, values: {} } };
    const events = [];
    const prefs = createPrefs({ get: (k) => store[k], set: async (k, v) => { store[k] = v; }, events: { emit: (e, p) => events.push([e, p]) } });
    expect(prefs.value("carouselSize")).toBe(90);
    await prefs.change("carouselSize", "70");
    expect([prefs.value("carouselSize"), prefs.changed("carouselSize"), prefs.anyChanged()]).toEqual([70, true, true]);
    store.pdCarouselSize = 110;
    expect(prefs.value("carouselSize")).toBe(70);
    await prefs.resetAll();
    expect(prefs.value("carouselSize")).toBe(110);
    expect(events.map((e) => e[0])).toEqual(["prefs.changed", "prefs.changed"]);
    expect((await prefs.change("carouselSize", "x")).ok).toBe(false);
  });
});

describe("keys in My settings", () => {
  it("a key press becomes a binding; modifiers alone wait; Escape cancels", () => {
    expect(bindingFromEvent({ code: "KeyI", shiftKey: true })).toEqual({ key: "KeyI", modifiers: ["Shift"] });
    expect(bindingFromEvent({ code: "ShiftLeft", shiftKey: true })).toBeNull();
    expect(bindingFromEvent({ code: "Escape" })).toBe("cancel");
    expect(bindingLabel({ key: "KeyI", modifiers: ["Control", "Shift"] }, (c) => c.replace("Key", ""))).toBe("Ctrl + Shift + I");
    expect(sameBindings([{ key: "KeyI", modifiers: [] }], [{ key: "KeyI" }])).toBe(true);
    expect(sameBindings([{ key: "KeyI" }], [{ key: "KeyJ" }])).toBe(false);
  });
});
