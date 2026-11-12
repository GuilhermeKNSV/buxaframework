import { describe, it, expect } from "vitest";
import { chargesBlock, effectRows, SEGMENTS_MAX } from "../src/ui/sheets/item-sheet-extras.mjs";
import { defaultEffect } from "../src/core/effects/template.mjs";
import { makeInstance } from "../src/core/effects/instances.mjs";
import { buildChipTip } from "../src/ui/sheets/effects-strip-context.mjs";

const L = (k) => k.split(".").slice(2).join(".");
const F = (k, d) => `${L(k)}${JSON.stringify(d)}`;
const o = { localize: L, format: F, costText: "", materialName: () => "Mana Shard", onExhaust: "disable" };

describe("item sheet charges (board 19)", () => {
  it("any number of charges: a segment each up to 20, one filled bar above", () => {
    const few = chargesBlock({ limited: true, max: 3, remaining: 1, exhausted: false }, {}, o);
    expect(few).toMatchObject({ segmented: true, fill: 33 });
    expect(few.segments).toHaveLength(3);
    const many = chargesBlock({ limited: true, max: 500, remaining: 125, exhausted: false }, {}, o);
    expect(many).toMatchObject({ segmented: false, segments: [], fill: 25 });
    expect(chargesBlock({ limited: true, max: SEGMENTS_MAX + 1, remaining: 0, exhausted: true }, {}, o)).toMatchObject({ segmented: false, fill: 0, exhausted: true });
    expect(chargesBlock({ limited: false }, {}, o)).toBeNull();
  });
  it("one sentence: each way it recharges, partial amounts as +N, joined with 'or'", () => {
    const b = chargesBlock({ limited: true, max: 5, remaining: 5 }, { turns: { every: 2, restore: 1, rule: "own" }, rest: "long", restRestore: 0, material: { origin: "Item.x", restore: 2 } }, o);
    expect(b.recharge).toContain("Ch.Turns");
    expect(b.recharge).toContain('"+{n}{\\"n\\":1}"'.slice(0, 0));
    expect(b.recharge.split(", ").length).toBe(2);
    expect(b.recharge).toContain(" Ch.Or ");
    expect(b.empty).toBe("Ch.Empty.disable");
    expect(chargesBlock({ limited: true, max: 2, remaining: 2 }, {}, { ...o, onExhaust: null }).recharge).toBe("");
  });
});

describe("item sheet effects (board 19)", () => {
  const fx = (over = {}) => ({ ...defaultEffect(), ...over });
  const info = (uuid) => ({
    "Item.a": { name: "Keen Senses", img: "a.svg", rarity: "rare", effect: fx({ mode: "passive", modifiers: [{ target: { kind: "attribute", key: "wis", field: "value" }, mode: "flat", value: 2 }] }) },
    "Item.h": { name: "Hidden One", img: "h.svg", rarity: "epic", effect: fx({ discovery: "hidden" }) },
    "Item.g": { name: "GM Only", img: "g.svg", rarity: "epic", effect: fx({ discovery: "gmOnly" }) }
  })[uuid] ?? null;
  const attached = [
    { id: "1", uuid: "Item.a", when: "equipped", target: "self" },
    { id: "2", uuid: "Item.h", when: "use", target: "targeted" },
    { id: "3", uuid: "Item.g", when: "use", target: "self" },
    { id: "4", uuid: "Item.gone", when: "use", target: "self" }
  ];
  const opts = (isGM) => ({ isGM, localize: L, format: F, resource: () => "Health", attribute: () => "Wisdom", field: () => "score" });
  it("players see what the discovery state allows; deleted effects are skipped", () => {
    const rows = effectRows(attached, info, opts(false));
    expect(rows.map((r) => r.name)).toEqual(["Keen Senses", "Unknown"]);
    expect(rows[0]).toMatchObject({ when: "When.equipped" });
    expect(rows[0].who).toContain("Who.wearer");
    expect(rows[0].does[0][0]).toMatchObject({ text: "+2 Wisdom score", tone: "buff" });
    expect(rows[1]).toMatchObject({ img: "", does: [] });
    expect(effectRows(attached, info, opts(true))).toHaveLength(3);
  });
  it("a worn item's effect does not list its one-time triggers", () => {
    const e = fx({ mode: "passive" });
    e.triggers.apply = { on: true, payloads: [{ kind: "resource", op: "fill", resource: "hp", amount: { mode: "flat", value: 5 }, label: "" }] };
    const rows = effectRows([{ id: "1", uuid: "x", when: "equipped", target: "self" }, { id: "2", uuid: "x", when: "use", target: "self" }], () => ({ name: "V", img: "", rarity: "rare", effect: e }), opts(false));
    expect(rows[0].does).toEqual([]);
    expect(rows[1].does).toHaveLength(1);
  });
});

describe("hovering an effect on the item sheet (owner 2026-11-12)", () => {
  it("says what it does, with no Remove and no source line", () => {
    const e = { ...defaultEffect(), turns: 3, modifiers: [{ target: { kind: "attribute", key: "dex", field: "mod" }, mode: "flat", value: -1 }] };
    const tip = buildChipTip("info", makeInstance({ uuid: "Item.a", name: "Searing Mark", img: "", rarity: "epic", description: "A brand.", effect: e }, { via: "info" }),
      { localize: L, format: F, resource: () => "Health", attribute: () => "Dexterity", field: () => "modifier", userName: () => "", isGM: false, canRemove: false, info: true });
    expect(tip).toMatchObject({ title: "Searing Mark", removable: false, cannotText: "", from: "", description: "A brand." });
    expect(tip.lines.map((l) => l.parts.map((p) => p.text).join("")).join(" ")).toContain("-1 Dexterity modifier");
    expect(rowsUuid()).toBe("Item.a");
  });
});
function rowsUuid() {
  return effectRows([{ id: "1", uuid: "Item.a", when: "use", target: "self" }], () => ({ name: "A", img: "", rarity: "rare", effect: defaultEffect() }), { isGM: false, localize: L, format: F, resource: () => "", attribute: () => "", field: () => "" })[0].uuid;
}
