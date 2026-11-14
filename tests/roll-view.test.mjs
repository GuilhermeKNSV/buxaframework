import { describe, it, expect } from "vitest";
import { rollView } from "../src/core/dice/roll-view.mjs";

const d = (faces, results, modifiers = []) => ({ class: "Die", faces, modifiers, results: results.map((r) => (typeof r === "number" ? { result: r, active: true } : r)) });
const op = (o) => ({ class: "OperatorTerm", operator: o });
const n = (number, flavor) => ({ class: "NumericTerm", number, options: flavor ? { flavor } : {} });

describe("roll cards (board 55 B)", () => {
  it("a check: the die face, the bonus and the total", () => {
    expect(rollView([d(20, [13]), op("+"), n(1)], { total: 14 })).toEqual({ dice: [{ face: 13, faces: 20, kept: true, minus: false }], bonus: ["+1"], total: 14, kind: "check", tag: null, nat: null });
  });
  it("advantage: the dropped die is marked; a natural 20 is noticed", () => {
    const v = rollView([d(20, [{ result: 20, active: true }, { result: 7, active: false, discarded: true }], ["kh"]), op("+"), n(4)], { total: 24 });
    expect(v.tag).toBe("advantage");
    expect(v.dice.map((x) => x.kept)).toEqual([true, false]);
    expect(v.nat).toBe("20");
    expect(rollView([d(20, [{ result: 1, active: true }, { result: 9, active: false }], ["kl"])], { total: 1 })).toMatchObject({ tag: "disadvantage", nat: "1" });
  });
  it("damage: several dice, minus bonuses, no natural marks", () => {
    const v = rollView([d(12, [8, 4]), op("+"), n(5, "slashing"), op("-"), n(2)], { total: 15, damage: true });
    expect(v.dice.map((x) => x.face)).toEqual([8, 4]);
    expect(v.bonus).toEqual(["+5", "−2"]);
    expect(v).toMatchObject({ kind: "damage", nat: null });
  });
  it("odd input reads as nothing", () => {
    expect(rollView(null, {})).toEqual({ dice: [], bonus: [], total: null, kind: "check", tag: null, nat: null });
  });
});
