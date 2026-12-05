import { describe, it, expect } from "vitest";
import { thumbOf, sameListing } from "../src/ui/apps/image-thumbs.mjs";

describe("image library thumbnails (owner 2026-12-05: laggy picker)", () => {
  it("SVG, animated and data pictures are never shrunk; others wait for a thumbnail", () => {
    expect(thumbOf("icons/svg/aura.svg")).toBe("icons/svg/aura.svg");
    expect(thumbOf("art/fire.gif")).toBe("art/fire.gif");
    expect(thumbOf("art/sword.webp")).toBeNull();
  });
  it("a fresh folder read that changed nothing does not redraw", () => {
    const a = { dirs: ["x/a"], files: ["x/1.png", "x/2.png"] };
    expect(sameListing(a, { dirs: ["x/a"], files: ["x/1.png", "x/2.png"] })).toBe(true);
    expect(sameListing(a, { dirs: ["x/a"], files: ["x/1.png", "x/3.png"] })).toBe(false);
    expect(sameListing(a, { dirs: [], files: ["x/1.png", "x/2.png"] })).toBe(false);
    expect(sameListing(undefined, a)).toBe(false);
  });
});
