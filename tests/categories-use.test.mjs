import { describe, it, expect } from "vitest";
import { readActorCategories, withActorCategory, categoryUse } from "../src/core/categories/categories.mjs";

describe("actor categories and usage counts (board 109 A)", () => {
  it("reads only versioned, valid, unique ids", () => {
    expect(readActorCategories(null)).toEqual([]);
    expect(readActorCategories({ list: ["undead"] })).toEqual([]);
    expect(readActorCategories({ schemaVersion: 1, list: ["undead", "undead", "Bad Id", 3, "fire"] })).toEqual(["undead", "fire"]);
  });

  it("puts on, takes off and flips one category", () => {
    const a = withActorCategory(undefined, "undead", true);
    expect(a).toEqual({ schemaVersion: 1, list: ["undead"] });
    expect(withActorCategory(a, "undead", true).list).toEqual(["undead"]);
    expect(withActorCategory(a, "fire").list).toEqual(["undead", "fire"]);
    expect(withActorCategory(a, "undead").list).toEqual([]);
    expect(withActorCategory(a, "undead", false).list).toEqual([]);
  });

  it("counts items and actors per category, once each", () => {
    const m = categoryUse([{ categories: ["sword", "sword", "fire"] }, { categories: ["sword"] }, {}], [{ schemaVersion: 1, list: ["sword"] }, null]);
    expect(m.get("sword")).toEqual({ items: 2, actors: 1 });
    expect(m.get("fire")).toEqual({ items: 1, actors: 0 });
    expect(m.has("undead")).toBe(false);
  });
});

describe("the against bonus sees an actor's own categories (board 109 A)", () => {
  it("tagged actors and unlinked tokens of them count", async () => {
    const { createCategoryBoost } = await import("../src/services/category-boost.mjs");
    const flag = { schemaVersion: 1, list: ["undead"] };
    const ghoul = { items: [], _source: { flags: { buxaframework: { categories: flag } } } };
    const token = { items: [], isToken: true, _source: { flags: {} }, baseActor: ghoul };
    const svc = createCategoryBoost({ progression: { categoryIncs: () => [] } });
    expect(svc.actorTags(ghoul)).toEqual(["undead"]);
    expect(svc.actorTags(token)).toEqual(["undead"]);
    expect(svc.actorTags({ items: [] })).toEqual([]);
  });
});
