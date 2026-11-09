import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { ownRuleKeys, followTemplate, pushTemplate, discoveryEntries, setAllDiscovery, rollableDice } from "../src/core/items/template.mjs";
import { validateItemRules, defaultItemRules } from "../src/core/items/rules.mjs";
import { buildDiscoveryView } from "../src/ui/apps/discovery-context.mjs";

const en = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const F = (key, d) => L(key).replace(/\{(\w+)\}/g, (_, k) => d[k]);

const inc = (id, value, discovery = "revealed") => ({ id, target: { kind: "attribute", key: "str", field: "value" }, mode: "flat", value, activation: "equipped", discovery });
const base = () => ({ ...defaultItemRules(), rarity: "epic", flavor: "Old.", increases: [inc("a", 1), inc("b", 2, "locked")] });

describe("world item and copies (items R63)", () => {
  it("discovery states never make a copy 'its own'", () => {
    const copy = { ...base(), increases: [inc("a", 1, "revealed"), inc("b", 2, "revealed")] };
    expect(ownRuleKeys(copy, base())).toEqual([]);
  });
  it("counts the rules a copy changed", () => {
    expect(ownRuleKeys({ ...base(), rarity: "rare", flavor: "Mine." }, base()).sort()).toEqual(["flavor", "rarity"]);
  });
  it("saving the world item updates copies for rules they did not change, keeping their discovery", () => {
    const oldT = base();
    const newT = { ...base(), rarity: "legendary", increases: [inc("a", 5), inc("b", 2, "locked")] };
    const copy = { ...base(), flavor: "Mine.", increases: [inc("a", 1, "revealed"), inc("b", 2, "revealed")] };
    const { rules, changed } = pushTemplate(copy, oldT, newT);
    expect(changed).toBe(true);
    expect(rules.rarity).toBe("legendary");
    expect(rules.flavor).toBe("Mine.");
    expect(rules.increases.map((i) => [i.value, i.discovery])).toEqual([[5, "revealed"], [2, "revealed"]]);
  });
  it("a copy that changed a rule keeps it when the world item changes it too", () => {
    const { rules, changed } = pushTemplate({ ...base(), rarity: "rare" }, base(), { ...base(), rarity: "legendary" });
    expect([rules.rarity, changed]).toEqual(["rare", false]);
  });
  it("following again takes every rule from the world item but keeps discovery", () => {
    const copy = { ...base(), rarity: "rare", increases: [inc("a", 9, "hidden"), inc("b", 2, "revealed")] };
    const next = followTemplate(copy, base());
    expect(next.rarity).toBe("epic");
    expect(next.increases.map((i) => [i.value, i.discovery])).toEqual([[1, "hidden"], [2, "revealed"]]);
  });
});

describe("discovery (items R69, R90) and kind (R62)", () => {
  it("lists dice, bonuses, effects and modular pieces", () => {
    const r = { ...base(), dice: [{ id: "d", discovery: "locked" }], effects: [{ id: "e", text: "Zap", discovery: "gmOnly" }], description: { mode: "modular", text: "", pieces: [{ id: "p", text: "Hi", discovery: "hidden", join: "space" }] } };
    expect(discoveryEntries(r, (k) => k).map((e) => [e.kind, e.state])).toEqual([["dice", "locked"], ["bonus", "revealed"], ["bonus", "locked"], ["effect", "gmOnly"], ["text", "hidden"]]);
  });
  it("reveal all / lock all", () => {
    expect(setAllDiscovery(base(), "revealed").increases.every((i) => i.discovery === "revealed")).toBe(true);
  });
  it("only Revealed dice can be rolled", () => {
    expect(rollableDice({ dice: [{ id: "x", discovery: "locked" }, { id: "y" }] }).map((d) => d.id)).toEqual(["y"]);
  });
  it("validates kind and dice discovery", () => {
    expect(validateItemRules({ ...base(), kind: "relic" }).some((e) => e.startsWith("kind"))).toBe(true);
    expect(validateItemRules({ ...base(), kind: "magic" })).toEqual([]);
  });
  it("the config says how many rules a copy changed and offers to follow again", () => {
    const v = buildDiscoveryView({ draft: { ...base(), rarity: "rare" }, copy: { actorName: "Aria", templateRules: base(), usageUsed: 0 }, isGM: true, localize: L, format: F });
    expect(v.copy.canFollow).toBe(true);
    expect(v.copy.text).toContain("1 thing");
    expect(v.secretCount).toBe(1);
  });
});
