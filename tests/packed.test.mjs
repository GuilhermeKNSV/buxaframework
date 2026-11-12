import { describe, it, expect } from "vitest";
import { OUTER, subtree, extractEntry, insertEntry, moveEntries, packedOf, withPacked } from "../src/core/storage/packed.mjs";

const at = (bag, x = 0) => ({ bag, comp: "c1", x, y: 0, rot: 0 });
const list = [
  { id: "pouch", place: at(OUTER, 0), data: { name: "Pouch" } },
  { id: "gem", place: at("pouch", 0), data: { name: "Gem" } },
  { id: "coin", place: at("pouch", 1), data: { name: "Coin" } },
  { id: "rope", place: at(OUTER, 1), data: { name: "Rope" } }
];

describe("packed bag contents (ground bags)", () => {
  it("subtree finds everything inside, at any depth", () => {
    expect(subtree(list, "pouch").map((c) => c.id)).toEqual(["gem", "coin"]);
    expect(subtree(list, "rope")).toEqual([]);
  });

  it("taking a bag out of a bag carries its contents, re-rooted; nothing stays behind", () => {
    const r = extractEntry(list, "pouch");
    expect(r.rest.map((c) => c.id)).toEqual(["rope"]);
    expect(packedOf(r.data).map((c) => [c.id, c.place.bag])).toEqual([["gem", OUTER], ["coin", OUTER]]);
    expect(extractEntry(list, "nope").reason).toBe("gone");
  });

  it("putting a bag in unpacks its contents under new ids; round trip keeps every item", () => {
    let n = 0;
    const out = extractEntry(list, "pouch");
    const back = insertEntry(out.rest, out.data, at(OUTER, 2), () => `n${++n}`);
    expect(back.packed).toHaveLength(4);
    expect(back.packed.find((c) => c.id === back.id).data.flags.buxaframework.bagContents).toBeUndefined();
    expect(subtree(back.packed, back.id).map((c) => c.data.name).sort()).toEqual(["Coin", "Gem"]);
  });

  it("moves and writes back", () => {
    const moved = moveEntries(list, { rope: at(OUTER, 5) });
    expect(moved.find((c) => c.id === "rope").place.x).toBe(5);
    expect(packedOf(withPacked({ name: "Bag" }, list))).toHaveLength(4);
    expect(withPacked({ name: "Bag", flags: { buxaframework: { bagContents: list } } }, []).flags.buxaframework.bagContents).toBeUndefined();
  });
});
