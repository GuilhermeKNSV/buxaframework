// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { RARITIES } from "../src/core/rarity.mjs";
import { bannerMarkup, bannerRarity, fillBanner } from "../src/integrations/loot-banner.mjs";

describe("ground item banner (design m5/LootBanner)", () => {
  const css = readFileSync("styles/features/loot-banner.css", "utf8");
  it("every rarity has its own banner class, styled in the style sheet", () => {
    for (const r of RARITIES) {
      expect(bannerMarkup(r)).toContain(`bxf-ban--${r}`);
      expect(css).toContain(`.bxf-ban--${r}`);
    }
    // No two rarities share the same decoration, except the plain line pair of none.
    const decor = RARITIES.map((r) => bannerMarkup(r).replace(/bxf-ban--\w+/, ""));
    expect(new Set(decor).size).toBeGreaterThanOrEqual(11);
  });
  it("an unknown rarity falls back to common, never to an unknown class", () => {
    expect(bannerRarity("<script>")).toBe("common");
    expect(bannerMarkup("nope")).toContain("bxf-ban--common");
  });
  it("the name is written as text (never as markup), with the amount after it", () => {
    const tag = document.createElement("button");
    fillBanner(tag, { rarity: "relic", name: "<img src=x onerror=1> Heart", quantity: 3 });
    expect(tag.querySelector("img")).toBeNull();
    expect(tag.querySelector("b").textContent).toBe("<img src=x onerror=1> Heart ×3");
    expect(tag.style.getPropertyValue("--n")).toBe("var(--bxf-rarity-relic-name)");
    fillBanner(tag, { rarity: "secret", name: "Thing", quantity: 1 });
    // Secret is near-black: its lines use the lifted edge colour.
    expect(tag.style.getPropertyValue("--c")).toBe("var(--bxf-rarity-secret-edge)");
    expect(tag.querySelector("b").textContent).toBe("Thing");
  });
});
