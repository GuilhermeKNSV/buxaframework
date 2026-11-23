import { describe, it, expect } from "vitest";
import { newRoleplayImage, validateRoleplay, roleplayImage, roleplayTitle, pictureWindowSize, zoomStep, zoomAt, readTableShow, safeImageSrc, ZOOM_MAX, ZOOM_MIN } from "../src/core/items/roleplay.mjs";
import { defaultItemRules, validateItemRules } from "../src/core/items/rules.mjs";

const errs = (rp) => { const out = []; validateRoleplay(rp, (f) => out.push(f)); return out; };
const img = (x = {}) => ({ ...newRoleplayImage(), src: "worlds/a/letter.webp", ...x });

describe("roleplay image (board 73 A)", () => {
  it("a new image is valid, and no roleplay at all is valid", () => {
    expect(errs({ image: newRoleplayImage() })).toEqual([]);
    expect(errs(undefined)).toEqual([]);
    expect(errs({ image: null })).toEqual([]);
    expect(validateItemRules({ ...defaultItemRules(), roleplay: { image: img() } })).toEqual([]);
  });

  it("names every bad field", () => {
    expect(errs({ image: { ...img(), fit: "x", size: "huge", title: "?", zoom: "yes", table: 1, card: null, titleText: "y".repeat(81) } }).sort())
      .toEqual(["roleplay.image.card", "roleplay.image.fit", "roleplay.image.size", "roleplay.image.table", "roleplay.image.title", "roleplay.image.titleText", "roleplay.image.zoom"]);
    expect(errs({ image: img({ src: "javascript:alert(1)" }) })).toEqual(["roleplay.image.src"]);
    expect(validateItemRules({ ...defaultItemRules(), roleplay: { image: img({ fit: "x" }) } })).toHaveLength(1);
  });

  it("only pictures and web addresses go in the picture", () => {
    for (const ok of ["worlds/x/map.webp", "https://e.com/a.png", "data:image/png;base64,AA", "/icons/svg/fire.svg"]) expect(safeImageSrc(ok)).toBe(true);
    for (const bad of ["javascript:x", "data:text/html,<b>", "vbscript:x", "", "  ", 5, "a".repeat(501)]) expect(safeImageSrc(bad)).toBe(false);
  });

  it("the sheet shows the picture only when it is on, set and valid", () => {
    expect(roleplayImage({ roleplay: { image: img() } })?.src).toBe("worlds/a/letter.webp");
    expect(roleplayImage({ roleplay: { image: img({ src: "" }) } })).toBeNull();
    expect(roleplayImage({ roleplay: { image: img({ size: "x" }) } })).toBeNull();
    expect(roleplayImage({})).toBeNull();
    expect(roleplayImage(null)).toBeNull();
  });

  it("the title is the name, nothing or the custom text", () => {
    expect(roleplayTitle(img(), "Sealed Letter")).toBe("Sealed Letter");
    expect(roleplayTitle(img({ title: "none" }), "Sealed Letter")).toBe("");
    expect(roleplayTitle(img({ title: "custom", titleText: " To whoever finds this " }), "Sealed Letter")).toBe("To whoever finds this");
    expect(roleplayTitle(img({ title: "custom", titleText: "" }), "Sealed Letter")).toBe("Sealed Letter");
  });

  it("the window keeps the picture's shape and stays on screen", () => {
    expect(pictureWindowSize("auto", { w: 600, h: 800 }, { w: 1920, h: 1080 })).toEqual({ width: 600, height: 800 });
    const big = pictureWindowSize("auto", { w: 4000, h: 2000 }, { w: 1920, h: 1080 });
    expect(big.width).toBeLessThanOrEqual(1728);
    expect(big.width / big.height).toBeCloseTo(2, 1);
    expect(pictureWindowSize("small", { w: 600, h: 800 }, { w: 1920, h: 1080 })).toEqual({ width: 420, height: 560 });
    expect(pictureWindowSize("large", { w: 1000, h: 500 }, { w: 1920, h: 1080 }, 40)).toEqual({ width: 760, height: 420 });
    expect(pictureWindowSize("auto", { w: 0, h: 0 }, { w: 1920, h: 1080 })).toEqual({ width: 600, height: 400 });
  });

  it("zoom steps stay in range and zoom around the cursor", () => {
    expect(zoomStep(1, 1)).toBe(1.25);
    expect(zoomStep(1, -1)).toBe(0.8);
    expect(zoomStep(ZOOM_MAX, 1)).toBe(ZOOM_MAX);
    expect(zoomStep(ZOOM_MIN, -1)).toBe(ZOOM_MIN);
    expect(zoomAt({ zoom: 1, x: 0, y: 0 }, 2, { x: 100, y: 50 })).toEqual({ zoom: 2, x: -100, y: -50 });
  });

  it("a table show message is checked when it arrives", () => {
    expect(readTableShow({ kind: "rp-show", id: "a", src: "worlds/x/map.webp", title: "Map", by: "Aria", zoom: true, fit: "cover" }))
      .toEqual({ kind: "rp-show", id: "a", src: "worlds/x/map.webp", title: "Map", by: "Aria", zoom: true, fit: "cover" });
    expect(readTableShow({ kind: "rp-show", src: "javascript:x" })).toBeNull();
    expect(readTableShow({ kind: "fx", src: "a.png" })).toBeNull();
    expect(readTableShow({ kind: "rp-show", src: "a.png", fit: "bad", title: 5 })).toMatchObject({ fit: "contain", title: "", zoom: false });
  });
});

import { buildRoleplayView, roleplayEdit } from "../src/ui/apps/roleplay-config.mjs";

describe("Configure → Roleplay (board 73 A)", () => {
  const L = (k) => k;
  it("off: one switch; on: a new image card that the switch removes again", () => {
    expect(buildRoleplayView({}, { L })).toMatchObject({ on: false, count: 0 });
    const on = roleplayEdit({ kind: "item" }, "roleplay.image.on", true);
    expect(on.roleplay.image).toEqual(newRoleplayImage());
    expect(roleplayEdit(on, "roleplay.image.on", false).roleplay.image).toBeNull();
    expect(roleplayEdit(on, "roleplay.image.fit", "cover")).toBeNull();
  });
  it("shows the choices as they are, with the zoom choice as on/off", () => {
    const v = buildRoleplayView({ roleplay: { image: img({ zoom: true, size: "large", title: "custom" }) } }, { L, errors: { "roleplay.image.src": "bad" } });
    expect(v.shown.find((o) => o.selected)).toMatchObject({ value: "true", type: "bool" });
    expect(v.size.find((o) => o.selected).value).toBe("large");
    expect(v).toMatchObject({ on: true, custom: true, thumb: "worlds/a/letter.webp", err: { src: "bad" } });
    expect(buildRoleplayView({ roleplay: { image: img({ src: "javascript:x" }) } }, { L }).thumb).toBe("");
  });
});
