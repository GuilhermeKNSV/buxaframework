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
