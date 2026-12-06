import { describe, it, expect } from "vitest";
import { readSummon, summonEdit, readSummonRule, callPlan, summonedFlag, readSummoned, upkeepCheck, tickSummon, tickLingers, auraTargets, auraChange } from "../src/core/summons/summon.mjs";
import { summonRuleEdit } from "../src/ui/summons/summon-config.mjs";

describe("summon setup (board 100)", () => {
  it("starts empty; the GM turns on attributes, sections and auras", () => {
    let s = readSummon(undefined);
    expect(s).toMatchObject({ attributes: [], resources: [], skills: false, inventory: false, auras: [] });
    s = summonEdit(summonEdit(s, { kind: "list", field: "attributes", id: "str" }), { kind: "list", field: "attributes", id: "agi" });
    s = summonEdit(s, { kind: "toggle", field: "skills" });
    s = summonEdit(s, { kind: "addAura", id: "a1", name: "Pack" });
    s = summonEdit(s, { kind: "aura", id: "a1", patch: { range: 99, who: "enemies", how: "turn" } });
    expect(s.attributes).toEqual(["str", "agi"]);
    expect(s.skills).toBe(true);
    expect(s.auras[0]).toMatchObject({ name: "Pack", range: 30, who: "enemies", how: "turn" });
    expect(summonEdit(s, { kind: "list", field: "attributes", id: "str" }).attributes).toEqual(["agi"]);
  });
});

describe("calling and keeping a summon", () => {
  const rule = readSummonRule({ uuid: "Actor.wolf", count: "one", lasts: "turns", turns: 2, upkeep: { resource: "mp", amount: 5 }, need: { uuid: "Item.totem", how: "equipped" } });
  it("checks the item and how many may be out", () => {
    expect(callPlan(rule, [], { owned: true, equipped: true })).toEqual({ ok: true, replace: [] });
    expect(callPlan(rule, [], { owned: true, equipped: false }).reason).toBe("needs-equipped");
    expect(callPlan(rule, ["t1"]).reason).toBe("already-out");
    expect(callPlan({ ...rule, need: null, count: "replace" }, ["t1"])).toEqual({ ok: true, replace: ["t1"] });
    expect(callPlan({ ...rule, need: null, count: "several", max: 2 }, ["t1", "t2"]).reason).toBe("too-many");
  });
  it("keep-up at the start of the summoner's turn; time at its end", () => {
    const s = readSummoned(summonedFlag(rule, { by: "Actor.aria", from: "Item.call" }));
    expect(s.left).toBe(2);
    expect(upkeepCheck(s, { resource: () => ({ value: 7 }), item: { owned: true, equipped: true } })).toEqual({ pay: { resource: "mp", amount: 5 }, consume: null, end: null });
    expect(upkeepCheck(s, { resource: () => ({ value: 3 }), item: { owned: true, equipped: true } }).end).toBe("cant-pay");
    expect(upkeepCheck(s, { resource: () => ({ value: 9 }), item: { owned: true, equipped: false } }).end).toBe("item-gone");
    expect(tickSummon(s)).toEqual({ left: 1, end: false });
    expect(tickSummon({ ...s, left: 1 })).toEqual({ left: 0, end: true });
    expect(tickSummon({ ...s, left: null }).end).toBe(false);
    // Turns jumped over count too (R10): 3 left, 2 jumped.
    expect(tickSummon({ ...s, left: 3 }, 2)).toEqual({ left: 1, end: false });
    expect(tickSummon({ ...s, left: 2 }, 5)).toEqual({ left: 0, end: true });
    // Lingering auras count jumped-over turns the same way.
    const lingers = [{ actor: "A", left: 3 }, { actor: "A", left: 1 }, { actor: "B", left: 1 }];
    expect(tickLingers(lingers, "A", 2)).toEqual({ next: [{ actor: "A", left: 1 }, { actor: "B", left: 1 }], ended: [{ actor: "A", left: 1 }] });
    expect(tickLingers(lingers, "B").ended).toEqual([{ actor: "B", left: 1 }]);
  });
  it("the Summons page edits the rule", () => {
    let d = summonRuleEdit({ kind: "magic" }, "summon.uuid", "Actor.wolf");
    d = summonRuleEdit(d, "summon.upkeep.resource", "mp");
    d = summonRuleEdit(d, "summon.ends", "summonerDown");
    expect(readSummonRule(d.summon)).toMatchObject({ uuid: "Actor.wolf", upkeep: { resource: "mp", amount: 1 }, ends: { summonerDown: true } });
    expect(summonRuleEdit(d, "summon.uuid", "").summon).toBeUndefined();
  });
});

describe("auras", () => {
  const tokens = [{ id: "me", actorUuid: "A", x: 0, y: 0, disposition: 1 }, { id: "ally", actorUuid: "B", x: 200, y: 0, disposition: 1 }, { id: "foe", actorUuid: "C", x: 300, y: 0, disposition: -1, tags: ["undead"] }, { id: "far", actorUuid: "D", x: 900, y: 0, disposition: -1 }, { id: "wolf", actorUuid: "W", x: 100, y: 0, disposition: 1 }];
  const base = { center: { x: 100, y: 0 }, summon: { id: "wolf", disposition: 1, by: "A" }, tokens, gridSize: 100 };
  const aura = (who, range = 3, cat = "") => ({ id: "a", who, range, cat });
  it("reaches the right group within range", () => {
    expect(auraTargets(aura("allies"), base)).toEqual(["me", "ally"]);
    expect(auraTargets(aura("enemies"), base)).toEqual(["foe"]);
    expect(auraTargets(aura("everyone", 1), base)).toEqual(["me", "ally"]);
    expect(auraTargets(aura("summoner"), base)).toEqual(["me"]);
    expect(auraTargets(aura("category", 9, "undead"), base)).toEqual(["foe"]);
    expect(auraChange(["me", "ally"], ["ally", "foe"])).toEqual({ entered: ["foe"], left: ["me"] });
  });
});
