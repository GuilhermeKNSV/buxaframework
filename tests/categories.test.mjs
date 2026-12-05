import { describe, it, expect } from "vitest";
import { readCategories, addCategory, editCategory, removeCategory, toggleTag, validateCategoryTags, categoryMods, boostFormula, boostCosts, fieldsForPurpose, tagView } from "../src/core/categories/categories.mjs";
import { giveCatalog, targetOf } from "../src/core/gives/catalog.mjs";
import { rulesFor, validateRules } from "../src/core/effects/rules.mjs";
import { createCategoryBoost } from "../src/services/category-boost.mjs";

const L = (k) => k.split(".").at(-1);
const inc = (kind, key, field, value, mode = "flat") => ({ target: { kind, key, field }, mode, value, activation: "passive", discovery: "revealed" });

describe("categories list (board 95 A)", () => {
  it("adds by name, reuses a same-named one, keeps ids unique", () => {
    let r = addCategory(null, "Sword");
    expect(r.id).toBe("sword");
    r = addCategory(r.setting, "sword ");
    expect(r.setting.list).toHaveLength(1);
    r = addCategory(r.setting, "Sword!");
    expect(r.id).toBe("sword-2");
    expect(addCategory(r.setting, "  ").error).toBe("name");
  });
  it("reads safely, renames, removes", () => {
    expect(readCategories({ schemaVersion: 9, list: [{ id: "a", name: "A" }] }).list).toEqual([]);
    const s = readCategories({ schemaVersion: 1, list: [{ id: "fire", name: "Fire", color: "bad" }, { id: "fire", name: "Again" }, { id: "x" }] });
    expect(s.list).toEqual([{ id: "fire", name: "Fire", color: "#9098a6" }]);
    expect(editCategory(s, "fire", { name: "Flame", color: "#ff0000" }).list[0]).toEqual({ id: "fire", name: "Flame", color: "#ff0000" });
    expect(removeCategory(s, "fire").list).toEqual([]);
  });
  it("tags toggle on items and are validated", () => {
    let rules = toggleTag({}, "sword");
    expect(rules.categories).toEqual(["sword"]);
    rules = toggleTag(rules, "sword");
    expect(rules.categories).toBeUndefined();
    const errs = [];
    validateCategoryTags({ categories: ["a", "a"] }, (f, m) => errs.push(`${f}: ${m}`));
    validateCategoryTags({ categories: ["Bad Id"] }, (f, m) => errs.push(`${f}: ${m}`));
    expect(errs).toEqual(["categories: a category is picked twice", "categories: pick categories from the list"]);
    const v = tagView({ schemaVersion: 1, list: [{ id: "a", name: "A", color: "#111111" }, { id: "b", name: "B", color: "#222222" }] }, { categories: ["b"] });
    expect(v.picked.map((c) => c.id)).toEqual(["b"]);
    expect(v.all.map((c) => c.on)).toEqual([false, true]);
  });
});

describe("category bonuses", () => {
  const incs = [inc("category", "sword", "damage", 2), inc("category", "fire", "damage", 10, "percent"), inc("category", "magic", "cost", -2), inc("category", "sword", "roll", 1), inc("against", "undead", "damage", 25, "percent"), inc("attribute", "str", "value", 3)];
  it("sums only the item's categories and the asked part", () => {
    expect(categoryMods(incs, { tags: ["sword"], field: "damage" })).toEqual({ flat: 2, percent: 0 });
    expect(categoryMods(incs, { tags: ["sword", "fire"], field: "damage", against: ["undead"] })).toEqual({ flat: 2, percent: 35 });
    expect(categoryMods(incs, { tags: ["fire"], field: "healing" })).toEqual({ flat: 0, percent: 0 });
  });
  it("changes the formula and the cost", () => {
    expect(boostFormula("1d8", { flat: 0, percent: 0 })).toBe("1d8");
    expect(boostFormula("1d8", { flat: 2, percent: 0 })).toBe("1d8 + 2");
    expect(boostFormula("1d8", { flat: -1, percent: 50 })).toBe("floor((1d8 - 1) * 1.5)");
    expect(boostCosts([{ resource: "mp", amount: 5 }, { resource: "sta", amount: 1 }], { flat: -2, percent: 0 })).toEqual([{ resource: "mp", amount: 3 }]);
    expect(fieldsForPurpose("healing")).toEqual(["healing", "roll"]);
    expect(fieldsForPurpose(undefined)).toEqual(["damage", "roll"]);
    expect(fieldsForPurpose("check")).toEqual(["roll"]);
  });
  it("a use adds damage + roll bonuses; against needs every target in the category", () => {
    const actor = { items: [] };
    const undead = { items: [{ id: "d1", _source: { flags: { buxaframework: { dna: { schemaVersion: 1, active: { race: "d1" } } } } } }] };
    let targets = [];
    const svc = createCategoryBoost({ progression: { categoryIncs: () => incs }, targets: () => targets, extraTags: (a) => (a === undead ? ["undead"] : []) });
    const b = svc.boost({ actor }, { categories: ["sword"] });
    expect(b.forPurpose("damage")).toEqual({ flat: 3, percent: 0 });
    targets = [undead];
    expect(svc.boost({ actor }, { categories: ["sword"] }).forPurpose("damage")).toEqual({ flat: 3, percent: 25 });
    targets = [undead, actor];
    expect(svc.boost({ actor }, { categories: ["sword"] }).forPurpose("damage").percent).toBe(0);
    expect(svc.boost({ actor }, { categories: ["magic"] }).cost).toEqual({ flat: -2, percent: 0 });
  });
});

describe("catalog and stack rules", () => {
  it("each category gives seven targets in the Bonuses picker (two are roll modes, no amount)", () => {
    const cat = giveCatalog(null, null, L, { schemaVersion: 1, list: [{ id: "sword", name: "Sword", color: "#e07a7a" }] });
    const g = cat.groups.find((x) => x.id === "categories");
    expect(g.entries.map((e) => e.value)).toEqual(["category:sword:damage", "category:sword:healing", "category:sword:roll", "category:sword:cost", "against:sword:damage", "against:sword:advantage", "against:sword:disadvantage"]);
    expect(cat.find({ kind: "against", key: "sword", field: "advantage" })).toMatchObject({ noAmount: true, flatOnly: true });
    expect(cat.find({ kind: "category", key: "sword", field: "cost" }).label).toBe("ThingsIn Sword");
    expect(targetOf("category:sword:roll")).toEqual({ kind: "category", key: "sword", field: "roll" });
    expect(targetOf("against:sword:cost")).toBeNull();
  });
  it("'uses an item or skill' can ask for one category", () => {
    const rules = [{ id: "r", when: { kind: "used", cat: "fire" }, do: [] }, { id: "s", when: { kind: "used" }, do: [] }];
    expect(rulesFor(rules, { kind: "used", cats: ["fire"] }).map((x) => x.rule.id)).toEqual(["r", "s"]);
    expect(rulesFor(rules, { kind: "used", cats: ["ice"] }).map((x) => x.rule.id)).toEqual(["s"]);
    const errs = [];
    validateRules([{ id: "r", when: { kind: "used", cat: 3 }, do: [] }], (f) => errs.push(f), "effect");
    expect(errs).toEqual(["effect.rules.0.when.cat"]);
  });
});
