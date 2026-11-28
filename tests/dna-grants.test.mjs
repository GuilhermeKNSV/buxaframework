// ADR 0017 phase 2 (owner brief §8, §11, §13): items and skills give, evolve and lend DNA.
import { describe, it, expect } from "vitest";
import { addSource, endSources, tickTurns, wantedHeld, heldNow, evolveIn, validateDnaGrants } from "../src/core/dna/grants.mjs";
import { readDna, setActive, DNA_VERSION } from "../src/core/dna/dna.mjs";

const wolfRules = { kind: "dna", dna: { fields: ["race", "subrace"] } };
const humanRules = { kind: "dna", dna: { fields: ["race"] } };
const start = () => {
  const d = readDna({ schemaVersion: DNA_VERSION });
  const r = setActive({ ...d, sources: { human: [{ id: "g1", kind: "gm" }] } }, "race", "human", { rulesOf: () => humanRules });
  return r.dna;
};

describe("DNA grants", () => {
  it("a temporary Werewolf replaces Human and gives it back when it ends (Example C)", () => {
    let { dna, activated } = addSource(start(), "wolf", { id: "t1", kind: "timed", left: 3 }, { dnaRules: wolfRules, fieldIds: ["race", "subrace"], grant: { activate: "replace", field: "race" } });
    expect(activated).toBe("race");
    expect(dna.active.race).toBe("wolf");
    for (let i = 0; i < 2; i++) { const t = tickTurns(dna); dna = t.dna; expect(t.ended).toEqual([]); }
    const t = tickTurns(dna);
    expect(t.ended).toEqual(["t1"]);
    const e = endSources(t.dna, t.ended, ["human", "wolf"]);
    expect(e.dna.active.race).toBe("human");
    expect(e.removeIds).toEqual(["wolf"]);
    expect(e.restored).toEqual([{ field: "race", itemId: "human" }]);
  });
  it("a ring lending Vampire never removes a Vampire owned for good (§13)", () => {
    let { dna } = addSource(start(), "vamp", { id: "perm", kind: "permanent" }, { dnaRules: wolfRules, fieldIds: ["race"], grant: { activate: "no" } });
    ({ dna } = addSource(dna, "vamp", { id: "ring:g", kind: "item", from: "ring:g" }, { dnaRules: wolfRules, fieldIds: ["race"], grant: { activate: "no" } }));
    const e = endSources(dna, ["ring:g"], ["human", "vamp"]);
    expect(e.removeIds).toEqual([]);
    expect(e.dna.sources.vamp.map((s) => s.id)).toEqual(["perm"]);
  });
  it("'if empty' does not push out what is active; while-worn sources follow worn items", () => {
    const { activated } = addSource(start(), "wolf", { id: "x", kind: "item" }, { dnaRules: wolfRules, fieldIds: ["race"], grant: { activate: "empty", field: "race" } });
    expect(activated).toBeNull();
    const items = [{ id: "ring", quantity: 1, equipped: false, rules: { dnaGrants: [{ id: "g", dna: "Item.v", mode: "give", lasts: "equipped" }] } },
      { id: "claw", quantity: 1, equipped: false, rules: { dnaGrants: [{ id: "g", dna: "Item.w", mode: "give", lasts: "carried" }, { id: "u", dna: "Item.w", mode: "give", lasts: "permanent" }] } }];
    expect(wantedHeld(items).map((w) => w.sourceId)).toEqual(["claw:g"]);
    expect([...heldNow({ sources: { w: [{ id: "claw:g", kind: "item" }, { id: "p", kind: "permanent" }] } }).keys()]).toEqual(["claw:g"]);
  });
  it("evolve keeps the fields and sources of the DNA it grows out of (Example B)", () => {
    const d = { ...start(), sources: { human: [{ id: "g1", kind: "gm" }] } };
    const r = evolveIn(d, ["human"], (id) => ({ human: "Item.semi" })[id], "Item.semi", "wolf");
    expect(r.oldId).toBe("human");
    expect(r.dna.active.race).toBe("wolf");
    expect(r.dna.sources.wolf.map((s) => s.id)).toEqual(["g1"]);
    expect(evolveIn(d, ["human"], () => "Item.other", "Item.semi", "wolf")).toBeNull();
  });
  it("rules are checked in words", () => {
    const errs = [];
    validateDnaGrants({ dnaGrants: [{ id: "a", dna: "Item.w", mode: "evolve", lasts: "turns", turns: 0 }] }, (f, m) => errs.push(`${f}: ${m}`));
    expect(errs).toEqual(expect.arrayContaining(["dnaGrants.0.from: pick the DNA it evolves from", "dnaGrants.0.lasts: an evolution is for good", "dnaGrants.0.turns: 1 to 99 turns"]));
  });
});
