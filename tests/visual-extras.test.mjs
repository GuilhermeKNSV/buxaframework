import { describe, it, expect } from "vitest";
import { stackArtFor, sceneLookOf, autoLayers, layerStyle, validateSceneLook } from "../src/core/items/looks.mjs";
import { lookStyle, beamOpacityOf, normalizeItemDisplay, resolveItemDisplay } from "../src/core/items/display-defaults.mjs";
import { validateItemRules, defaultItemRules } from "../src/core/items/rules.mjs";
import { publicView } from "../src/core/loot/records.mjs";

const rules = (extra) => ({ ...defaultItemRules(), ...extra });

describe("stack artwork (items R79)", () => {
  const r = rules({ stackArt: [{ min: 5, layers: autoLayers(3) }, { min: 20, img: "icons/coins.webp" }] });
  it("uses the highest threshold reached", () => {
    expect(stackArtFor(r, 1)).toBeNull();
    expect(stackArtFor(r, 7).layers).toHaveLength(3);
    expect(stackArtFor(r, 25)).toEqual({ img: "icons/coins.webp" });
  });
  it("validates thresholds, layers and images", () => {
    expect(validateItemRules(r)).toEqual([]);
    expect(validateItemRules(rules({ stackArt: [{ min: 5, img: "a.webp" }, { min: 5, img: "b.webp" }] })).some((e) => e.includes("only once"))).toBe(true);
    expect(validateItemRules(rules({ stackArt: [{ min: 5, layers: autoLayers(1).slice(0, 1) }] })).some((e) => e.startsWith("stackArt.0.layers"))).toBe(true);
    expect(validateItemRules(rules({ stackArt: [{ min: 5, img: "<script>" }] })).some((e) => e.startsWith("stackArt.0.img"))).toBe(true);
  });
  it("layers place copies around the centre", () => {
    expect(autoLayers(20)).toHaveLength(12);
    expect(layerStyle({ x: 10, y: -5, size: 70, rot: 15, opacity: 50 })).toContain("rotate(15deg)");
  });
});

describe("look on the map (items R80)", () => {
  it("the picture can sit off-centre within the item's square (owner 2026-11-14)", () => {
    expect(sceneLookOf(rules({}))).toMatchObject({ x: 0, y: 0 });
    expect(sceneLookOf(rules({ scene: { x: -12, y: 30 } }))).toMatchObject({ x: -12, y: 30 });
    const errs = [];
    validateSceneLook({ x: 140, y: -20 }, (f) => errs.push(f));
    expect(errs).toEqual(["scene.x"]);
  });
  it("fills defaults and travels with ground records (public)", () => {
    expect(sceneLookOf(rules({ scene: { scale: 150 } }))).toMatchObject({ img: "", scale: 150, rot: 0, beam: { scale: 100 } });
    const rec = { id: "r", x: 0, y: 0, size: 100, rot: 0, quantity: 6, name: "Coins", img: "c.webp", rarity: "common",
      data: { flags: { buxaframework: { item: rules({ scene: { rot: 20 }, stackArt: [{ min: 5, img: "pile.webp" }] }) } } } };
    const v = publicView(rec);
    expect(v.look.rot).toBe(20);
    expect(v.stack).toEqual({ img: "pile.webp" });
  });
  it("carries the inventory art and plain icon so the carried tile matches the real one", () => {
    const rec = { id: "r", x: 0, y: 0, size: 100, rot: 0, quantity: 1, name: "Sword", img: "s.webp", rarity: "epic",
      data: { flags: { buxaframework: { item: rules({ art: { scale: 180, rot: -45, x: 0, y: 10 }, display: { plainIcon: true } }) } } } };
    expect(publicView(rec).art).toEqual({ scale: 180, rot: -45, x: 0, y: 10 });
    expect(publicView(rec).plain).toBe(true);
    expect(publicView({ ...rec, data: { flags: { buxaframework: { item: rules({ art: { scale: 999, rot: 0, x: 0, y: 0 } }) } } } }).art).toBeNull();
  });
  it("validates ranges", () => {
    expect(validateItemRules(rules({ scene: { scale: 1000 } })).some((e) => e.startsWith("scene.scale"))).toBe(true);
  });
});

describe("rarity look (decision D9) and plain icons (R84)", () => {
  it("switches become classes, strength and brightness become variables", () => {
    const s = lookStyle({ animated: false, nameColor: false, background: "full", bgOpacity: 150, bgBrightness: 75, beamOpacity: {} });
    expect(s.classes).toEqual({ "bxf-look-still": true, "bxf-look-plainname": true, "bxf-look-full": true });
    expect(s.vars).toEqual({ "--bxf-look-k": "1.5", "--bxf-look-light": "0%", "--bxf-look-dark": "10%" });
  });
  it("beam opacity per rarity, 100% when not set", () => {
    expect(beamOpacityOf({ beamOpacity: { epic: 40 } }, "epic")).toBe(0.4);
    expect(beamOpacityOf({ beamOpacity: {} }, "rare")).toBe(1);
  });
  it("validates the look", () => {
    expect(normalizeItemDisplay({ look: { background: "neon", bgOpacity: 300, beamOpacity: { epic: 150, made: 1 } } }).errors.length).toBe(4);
  });
  it("plain icon follows the world default unless the item says otherwise", () => {
    const world = normalizeItemDisplay({ item: { plainIcon: true } }).value;
    expect(resolveItemDisplay({}, world).plainIcon).toBe(true);
    expect(resolveItemDisplay({ plainIcon: false }, world).plainIcon).toBe(false);
  });
});
