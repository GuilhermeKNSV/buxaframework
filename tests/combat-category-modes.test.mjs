import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { rollModeSources, isRollModeTarget, isCategoryTarget, categoryMods } from "../src/core/categories/categories.mjs";
import { targetOf } from "../src/core/gives/catalog.mjs";
import { newAttack, newResult } from "../src/core/attacks/attacks.mjs";
import { defaultCombatDefaults } from "../src/core/attacks/defaults.mjs";
import { readSession, newSession, addTargets, markApplied } from "../src/core/attacks/session.mjs";
import { createCombatFlow } from "../src/services/combat-flow.mjs";
import { combatCardView } from "../src/ui/chat/combat-card.mjs";
import { combatConfigView } from "../src/ui/apps/combat-config.mjs";
import { attackSummary } from "../src/core/attacks/summary.mjs";
import { ITEM_RULES_VERSION, defaultItemRules, validateItemRules } from "../src/core/items/rules.mjs";
import { buildItemView } from "../src/core/items/view.mjs";

const en = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const L = (k) => k.split(".").reduce((o, x) => o?.[x], en) ?? k;
const F = (k, d) => L(k).replace(/\{(\w+)\}/g, (_, x) => d[x]);
const adv = (key, from = "") => ({ target: { kind: "against", key, field: "advantage" }, mode: "flat", value: 1, from });

describe("a roll mode against a category, as a give", () => {
  it("is a category target with no amount, and never adds to damage", () => {
    expect(targetOf("against:spider:advantage")).toEqual({ kind: "against", key: "spider", field: "advantage" });
    expect(targetOf("against:spider:roll")).toBeNull();
    expect(isRollModeTarget({ kind: "against", key: "spider", field: "disadvantage" })).toBe(true);
    expect(isCategoryTarget({ kind: "against", key: "spider", field: "advantage" })).toBe(true);
    expect(categoryMods([adv("spider")], { tags: [], field: "damage", against: ["spider"] })).toEqual({ flat: 0, percent: 0 });
  });
  it("counts only when every target is in the category, and names what gives it", () => {
    const incs = [adv("spider", "Ring of Webs"), { target: { kind: "against", key: "undead", field: "disadvantage" }, value: 1, mode: "flat" }];
    expect(rollModeSources(incs, ["spider"], () => "Spiders")).toEqual([{ mode: "advantage", why: "Ring of Webs · vs Spiders" }]);
    expect(rollModeSources(incs, [])).toEqual([]);
  });
  it("reads as words on the item, with no +1", () => {
    const rules = { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, increases: [{ id: "i", ...adv("spider"), activation: "equipped", discovery: "revealed" }] };
    expect(validateItemRules(rules)).toEqual([]);
    const v = buildItemView({ rules, isGM: true, stats: null, targetLabel: () => "Advantage against Spiders" });
    expect(v.lines[0]).toMatchObject({ value: "", text: "Advantage against Spiders" });
  });
});

describe("a roll mode against a category, on the attack", () => {
  const attack = () => {
    const a = newAttack("normal", "Normal attack", "hit");
    a.test.vsCats = [{ id: "v1", cat: "spider", mode: "advantage" }];
    return a;
  };
  it("is valid, shows in the Combat tab under More, and reads on the item sheet", () => {
    const a = attack();
    expect(validateItemRules({ ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, combat: { attacks: [a] } })).toEqual([]);
    const bad = attack();
    bad.test.vsCats[0].mode = "normal";
    expect(validateItemRules({ ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, combat: { attacks: [bad] } }).join()).toMatch(/vsCats\[0\]\.mode/);
    const view = combatConfigView({ combat: { attacks: [a] } }, { L, F, defaults: defaultCombatDefaults(), cats: [{ id: "spider", name: "Spiders" }] });
    expect(view.a.test.vsCats[0].cat.find((c) => c.selected).label).toBe("Spiders");
    expect(view.a.test.canVsCat).toBe(true);
    const s = attackSummary(a, { defaults: defaultCombatDefaults(), L, F, short: (m) => m.key, resource: () => null, catName: () => "Spiders" });
    expect(s.rows.find((r) => r.when === "vs Spiders").what[0].text).toBe("advantage");
  });
  it("the test rolls with advantage against targeted spiders, and the card names why; both kinds cancel", async () => {
    const store = new Map();
    const rolled = [];
    const actor = { uuid: "Actor.hero", isOwner: true };
    const a = attack();
    const item = { uuid: "Actor.hero.Item.s", name: "Sword", actor, rules: { combat: { attacks: [a] } } };
    const make = (catModes) => createCombatFlow({
      roll: vi.fn(async (f) => { rolled.push(f); return { total: 14, dice: [{ results: [{ result: 14, active: true }] }] }; }), statsOf: () => null, defaults: defaultCombatDefaults, rulesOf: (it) => it.rules,
      fromUuid: async (u) => (u === item.uuid ? item : null), user: () => ({ id: "p1" }), resources: null, logger: null, authority: { register() {} }, catModes,
      messages: { create: async (s) => { const m = { id: `m${store.size}`, flags: { buxaframework: { combatUse: s } } }; store.set(m.id, m); return m; }, get: (id) => store.get(id), update: async (m, s) => { m.flags.buxaframework.combatUse = s; } }
    });
    await make(() => ({ against: ["spider"], catName: () => "Spiders", sources: [] })).start(item, "normal");
    let s = readSession(store.get("m0").flags.buxaframework);
    expect(s.test).toMatchObject({ mode: "advantage", why: ["Normal attack · vs Spiders"] });
    expect(rolled[0]).toMatch(/2d20kh/);
    let card = combatCardView(s, a, { L, F, me: { id: "p1" }, owns: () => true, nameOf: () => "?" });
    expect(card.test).toMatchObject({ mode: "Advantage", why: "Normal attack · vs Spiders" });
    await make(() => ({ against: ["spider"], catName: () => "Spiders", sources: [{ mode: "disadvantage", why: "Cursed · vs Spiders" }] })).start(item, "normal");
    s = readSession(store.get("m1").flags.buxaframework);
    expect(s.test.mode).toBe("normal");
    card = combatCardView(s, a, { L, F, me: { id: "p1" }, owns: () => true, nameOf: () => "?" });
    expect(card.test.mode).toBe("advantage and disadvantage cancel");
    await make(() => ({ against: [], catName: () => "", sources: [] })).start(item, "normal");
    expect(readSession(store.get("m2").flags.buxaframework).test.mode).toBe("normal");
  });
});

describe("resource steal on the card", () => {
  it("says what was given and how much was stolen", () => {
    const a = newAttack("normal", "Drain", "hit");
    a.results[0] = newResult("hit", "hit", { attached: [{ id: "x", uuid: "fx.burn", target: "target" }], steal: { amount: "damage", resource: "mp" } });
    let s = addTargets(newSession({ item: "i", attack: "normal", name: "Drain", actor: "Actor.hero", user: "p1", test: null }), [{ actor: "Actor.g1", name: "Goblin" }]).session;
    s.targets[0].rows = [{ result: "hit", scale: 1 }];
    s = markApplied(s, "fx:hit", "Actor.g1", { kind: "extras", effects: [], stacks: [], steal: { resource: "mp", amount: 5 } });
    const names = { "fx.burn": "Burn", "Actor.g1": "Goblin" };
    const card = combatCardView(s, a, { L, F, me: { id: "gm", isGM: true }, owns: () => true, nameOf: (u) => names[u] ?? "?", resName: () => "MP" });
    expect(card.extras[0].done[0].text).toBe("Goblin: Burn, 5 MP stolen");
    const dry = markApplied(s, "fx:hit", "Actor.g2", { kind: "extras", effects: [], stacks: [], steal: { resource: "mp", amount: 0 } });
    expect(combatCardView(dry, a, { L, F, me: { id: "gm", isGM: true }, owns: () => true, nameOf: (u) => ({ "fx.burn": "Burn" }[u] ?? "Orc"), resName: () => "MP" }).extras[0].done[1].text).toBe("Orc: Burn, no MP left to steal");
  });
});
