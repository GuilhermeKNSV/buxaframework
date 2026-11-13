import { describe, it, expect } from "vitest";
import { bagChain, itemIdOf } from "../src/ui/sheets/reveal-item.mjs";

describe("reveal source item (M11b, R23)", () => {
  it("finds the bags an item sits in, innermost first, and stops on a cycle", () => {
    const bags = { gem: { bag: "pouch" }, pouch: { bag: "pack" }, pack: {}, a: { bag: "b" }, b: { bag: "a" } };
    expect(bagChain(bags, "gem")).toEqual(["pouch", "pack"]);
    expect(bagChain(bags, "pack")).toEqual([]);
    expect(bagChain(bags, "a")).toEqual(["b"]);
    expect(bagChain(undefined, "x")).toEqual([]);
  });
  it("only embedded item uuids name an item (by id, never by name)", () => {
    expect(itemIdOf("Actor.abc.Item.xyz")).toBe("xyz");
    expect(itemIdOf("Scene.s.Token.t.Actor.abc.Item.xyz")).toBe("xyz");
    expect(itemIdOf("Item.xyz")).toBe("xyz");
    expect(itemIdOf("Actor.abc")).toBeNull();
    expect(itemIdOf("Actor.abc.Item.xyz.ActiveEffect.e")).toBeNull();
    expect(itemIdOf(null)).toBeNull();
  });
});
