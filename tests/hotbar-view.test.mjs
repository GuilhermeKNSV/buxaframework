import { describe, it, expect } from "vitest";
import { buildHotbarView } from "../src/ui/hotbar/hotbar-context.mjs";
import { defaultHotbar, readHotbar, applyAction } from "../src/core/hotbar/hotbar.mjs";

const L = (k) => k;
const F = (k) => k;

describe("hotbar view, board 54 B (owner 2026-11-14)", () => {
  it("portrait and level beside the bars; no level when unknown", () => {
    const h = readHotbar(defaultHotbar());
    const v = buildHotbarView(h, { uuid: "A", name: "Aria", img: "aria.webp", level: 12 }, { resources: [{ id: "hp", label: "Health", value: 41, max: 64, color: "red" }], localize: L, format: F });
    expect(v).toMatchObject({ portrait: "aria.webp", level: "12" });
    expect(v.orbs[0]).toMatchObject({ pct: 64, color: "red" });
    expect(buildHotbarView(h, { uuid: "A", name: "Aria" }, { localize: L, format: F }).level).toBe("");
  });
  it("pages are numbered squares; a page's own name shows over the strip only when the player named it", () => {
    let h = readHotbar(defaultHotbar());
    const v0 = buildHotbarView(h, null, { localize: L, format: F });
    expect(v0.tabs.map((t) => t.num)).toEqual(h.tabs.map((_, i) => String(i + 1)));
    expect(v0.pageName).toBe("");
    const r = applyAction(h, { type: "renameTab", tab: h.active, name: "Combat" });
    h = readHotbar(r.value ?? r);
    expect(buildHotbarView(h, null, { localize: L, format: F }).pageName).toBe("Combat");
    expect(buildHotbarView(h, { uuid: "A", name: "Aria", alert: true }, { localize: L, format: F }).alert).toBe(true);
    expect(buildHotbarView(h, { uuid: "A", name: "Aria" }, { localize: L, format: F }).alert).toBe(false);
  });
});

describe("more than two resources (owner 2026-12-05)", () => {
  const res = (id) => ({ id, label: id, value: 5, max: 10, color: "red" });
  it("a third and fourth resource show as bars on their own; an old two-bar hotbar reads the same", () => {
    const h = readHotbar(defaultHotbar());
    const v = buildHotbarView(h, { uuid: "A", name: "Aria" }, { resources: ["hp", "mp", "spin"].map(res), localize: L, format: F });
    expect(v.orbs.map((o) => o.id)).toEqual(["hp", "mp", "spin"]);
    expect(v.manyBars).toBe(true);
    const old = readHotbar({ ...defaultHotbar(), orbs: [{ resource: "auto", show: true }, { resource: "auto", show: true }] });
    expect(old.orbs).toHaveLength(4);
    const two = buildHotbarView(old, { uuid: "A", name: "Aria" }, { resources: ["hp", "mp"].map(res), localize: L, format: F });
    expect([two.orbs.length, two.manyBars]).toEqual([2, false]);
  });
  it("each bar can be picked or hidden", () => {
    let h = readHotbar(defaultHotbar());
    h = readHotbar(applyAction(h, { type: "orb", index: 3, resource: "none", show: true }).value);
    h = readHotbar(applyAction(h, { type: "orb", index: 2, resource: "spin", show: false }).value);
    expect(applyAction(h, { type: "orb", index: 4, resource: "hp" }).ok).toBe(false);
    const v = buildHotbarView(h, { uuid: "A", name: "Aria" }, { resources: ["hp", "mp", "x", "spin"].map(res), localize: L, format: F });
    expect(v.orbs.map((o) => [o.id, o.value])).toEqual([["hp", "5"], ["mp", "5"], ["spin", ""]]);
  });
});
