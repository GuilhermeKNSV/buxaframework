import { describe, it, expect } from "vitest";
import { manyActorRows, readManyDraft, planManyActor, planIsEmpty, MANY_PAGES } from "../src/core/actors/many-actors.mjs";

const cfg = { attributes: [{ id: "str", label: "Strength" }], resources: [{ id: "hp", label: "Health" }, { id: "mana", label: "Mana" }] };
const bandit = (id, hp, str, extra = {}) => ({
  id, name: `Bandit ${id}`, img: "", type: "npc", kind: "mob",
  source: { prototypeToken: { width: 1, height: 1, disposition: -1, texture: { scaleX: 1, scaleY: 1 }, sight: { range: 30 } } },
  attributes: { str: { value: str, modifier: Math.floor(str / 2) } }, resources: { hp }, ...extra
});

describe("edit many actors at once (board 108 A, part 3)", () => {
  const five = [bandit("a", 12, 4), bandit("b", 15, 5), bandit("c", 18, 6), bandit("d", 11, 4), bandit("e", 20, 6)];

  it("lists rows per page with each row's current range", () => {
    const rows = manyActorRows(five, cfg);
    expect(rows.every((r) => MANY_PAGES.includes(r.page))).toBe(true);
    expect(rows.find((r) => r.key === "res:hp").now).toBe("11–20");
    expect(rows.find((r) => r.key === "res:mana")).toBeUndefined();
    expect(rows.find((r) => r.key === "attr:str:modifier").now).toBe("2–3");
    expect(rows.find((r) => r.key === "doc:sightRange").now).toBe("30");
    expect(rows.find((r) => r.key === "kind").now).toBe("mob");
  });

  it("the owner's example: Health max set to 20 and +2 Strength modifier for all five", () => {
    const rows = manyActorRows(five, cfg);
    const { ops, errors } = readManyDraft({ "res:hp": { value: "20" }, "attr:str:modifier": { mode: "add", value: "+2" }, "doc:sightRange": { value: "" } }, rows);
    expect(errors).toEqual({});
    expect(ops).toHaveLength(2);
    const plans = five.map((a) => planManyActor(a, ops));
    expect(plans.map((p) => p.resources.hp)).toEqual([20, 20, 20, 20, 20]);
    expect(plans.map((p) => p.overrides.str.modifier)).toEqual([4, 4, 5, 4, 5]);
    expect(plans[0].doc).toEqual({});
  });

  it("flags boxes that are not numbers and skips empty ones", () => {
    const rows = manyActorRows(five, cfg);
    const { ops, errors } = readManyDraft({ "res:hp": { value: "lots" }, "attr:str:value": { value: "1.5" }, "doc:size": { value: "" } }, rows);
    expect(ops).toEqual([]);
    expect(errors).toEqual({ "res:hp": true, "attr:str:value": true });
  });

  it("token fields write both paths; Add moves each actor's own number; limits hold", () => {
    const rows = manyActorRows(five, cfg);
    const { ops } = readManyDraft({ "doc:size": { value: "2" }, "doc:sightRange": { mode: "add", value: "10" }, "res:hp": { mode: "add", value: "-100" } }, rows);
    const p = planManyActor(five[0], ops);
    expect(p.doc).toEqual({ "prototypeToken.width": 2, "prototypeToken.height": 2, "prototypeToken.sight.range": 40 });
    expect(p.resources.hp).toBe(0);
  });

  it("leaves players' attributes and kind alone", () => {
    const hero = { ...bandit("h", 30, 8), type: "character", kind: null };
    const rows = manyActorRows([five[0], hero], cfg);
    const { ops } = readManyDraft({ kind: { value: "boss" }, "attr:str:value": { value: "10" } }, rows);
    expect(planIsEmpty(planManyActor(hero, ops))).toBe(true);
    const p = planManyActor(five[0], ops);
    expect(p.kind).toBe("boss");
    expect(p.overrides.str.value).toBe(10);
    expect(manyActorRows([hero], cfg).some((r) => r.key.startsWith("attr:") || r.key === "kind")).toBe(false);
  });
});

describe("categories in Edit many actors (board 109 A)", () => {
  const cats = [{ id: "undead", name: "Undead" }, { id: "bandit", name: "Bandit" }];
  const two = [bandit("a", 10, 4, { cats: ["undead"] }), bandit("b", 10, 4, { cats: [] })];
  it("one Add / Remove row per category on Basics with how many have it", () => {
    const rows = manyActorRows(two, { ...cfg, categories: cats });
    const r = rows.find((x) => x.key === "cat:undead");
    expect(r).toMatchObject({ page: "basics", kind: "choice", choices: ["add", "remove"], now: "1 / 2" });
  });
  it("plans only real changes", () => {
    const rows = manyActorRows(two, { ...cfg, categories: cats });
    const { ops } = readManyDraft({ "cat:undead": { value: "add" }, "cat:bandit": { value: "remove" } }, rows);
    expect(planManyActor(two[0], ops).cats).toEqual({});
    expect(planIsEmpty(planManyActor(two[0], ops))).toBe(true);
    expect(planManyActor(two[1], ops).cats).toEqual({ undead: true });
  });
});
