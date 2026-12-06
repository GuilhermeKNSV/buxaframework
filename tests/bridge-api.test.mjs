import { describe, it, expect } from "vitest";
import { createBridgeApi } from "../src/services/bridge-api.mjs";

describe("AI Bridge door (board 74)", () => {
  const api = createBridgeApi({ cardHtml: async (item) => `<b>${item.name}</b>` });
  it("is version 1, read-only, and checks with Buxa's own rules", async () => {
    expect(api).toMatchObject({ apiVersion: 1, moduleId: "buxaframework", rulesVersion: 1 });
    expect(Object.isFrozen(api)).toBe(true);
    expect(api.rarities).toContain("legendary");
    expect(api.validateItemRules(api.defaultItemRules())).toEqual([]);
    expect(api.validateItemRules({ ...api.defaultItemRules(), rarity: "epik" })[0]).toMatch(/^rarity/);
    expect(await api.cardHtml({ name: "X" })).toBe("<b>X</b>");
  });
  it("gives a fresh default each time", () => {
    const a = api.defaultItemRules();
    a.dice.push(1);
    expect(api.defaultItemRules().dice).toEqual([]);
  });
  it("cardHtml answers empty text for something that is not an item, instead of failing inside Buxa", async () => {
    for (const bad of [null, undefined, 5, "Item.x"]) await expect(api.cardHtml(bad)).resolves.toBe("");
  });
});
