// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { readHotbar, applyAction, slotRef, attackSlot, placesOf } from "../src/core/hotbar/hotbar.mjs";
import { buildHotbarView } from "../src/ui/hotbar/hotbar-context.mjs";
import { arcPoints, openAttackRing, openModeStrip } from "../src/ui/hotbar/attack-ring.mjs";
import { createCombatFlow } from "../src/services/combat-flow.mjs";
import { newAttack } from "../src/core/attacks/attacks.mjs";
import { defaultCombatDefaults } from "../src/core/attacks/defaults.mjs";
import { readSession, stageOf } from "../src/core/attacks/session.mjs";

const L = (k) => k;
const F = (k, d) => `${k}${JSON.stringify(d)}`;

describe("hotbar: a slot holding one attack", () => {
  it("is stored as itemId~attackId; the item and the attack slot can both be on the bar", () => {
    expect(slotRef("abc~fire")).toEqual({ itemId: "abc", attack: "fire" });
    expect(slotRef("abc")).toEqual({ itemId: "abc", attack: null });
    let h = applyAction(null, { type: "add", actor: "A", itemId: "abc" }).value;
    h = applyAction(h, { type: "assign", actor: "A", tab: "t1", key: "0,5", itemId: attackSlot("abc", "fire") }).value;
    expect(readHotbar(h).bindings.A.t1).toEqual({ "0,0": "abc", "0,5": "abc~fire" });
    expect(placesOf(h, "A", "abc~fire", { exact: true })).toEqual([{ tab: "t1", key: "0,5" }]);
    // Removing the item from the bar (inventory "Remove shortcut") takes its attack slots too.
    expect(placesOf(h, "A", "abc")).toHaveLength(2);
    expect(applyAction(h, { type: "add", actor: "A", itemId: "abc~fire" }).reason).toBe("already");
  });
  it("shows the item's picture with the attack's name as a tag; a deleted attack is missing", () => {
    const h = applyAction(applyAction(null, { type: "toggle", on: true }).value, { type: "assign", actor: "A", tab: "t1", key: "0,1", itemId: "abc~fire" }).value;
    const items = new Map([["abc", { name: "Sword", img: "s.webp", rarity: "rare", quantity: 1, uses: null, attacks: [{ id: "fire", name: "Flame" }] }]]);
    const slot = buildHotbarView(readHotbar(h), { uuid: "A", name: "Aria" }, { items, localize: L, format: F }).slots[1];
    expect(slot).toMatchObject({ itemId: "abc", attack: "fire", tag: "Flame", name: "Sword · Flame" });
    const gone = new Map([["abc", { ...items.get("abc"), attacks: [] }]]);
    expect(buildHotbarView(readHotbar(h), { uuid: "A", name: "Aria" }, { items: gone, localize: L, format: F }).slots[1]).toMatchObject({ missing: true });
  });
});

describe("the attack half circle", () => {
  it("lays choices left to right on an upper arc", () => {
    const p = arcPoints(3, 150, 90);
    expect(p[0].x).toBe(-150);
    expect(p[2].x).toBe(150);
    expect(p[1]).toEqual({ x: 0, y: -104 });
    expect(arcPoints(1)).toEqual([{ x: 0, y: -92 }]);
  });
  it("hovering an attack shows the roll modes; a mode or + Bonus rolls with it; Remove is last", () => {
    const anchor = document.createElement("div");
    document.body.append(anchor);
    const onPick = vi.fn();
    openAttackRing({ doc: document, anchor, L, onPick, attacks: [{ id: "n", name: "Normal attack", lit: "normal" }, { id: "f", name: "Flame attack", lit: "advantage" }] });
    const opts = [...document.querySelectorAll(".bxf-ring__opt")];
    expect(opts.map((o) => o.textContent)).toEqual(["Normal attack", "Flame attack", "BUXA.Atk.DiceOnly", "BUXA.Hotbar.Remove"]);
    expect(opts[3].classList.contains("is-remove")).toBe(true);
    opts[1].dispatchEvent(new PointerEvent("pointermove", { bubbles: true }));
    const strip = document.querySelector(".bxf-ring__strip");
    expect(strip.hidden).toBe(false);
    expect(strip.querySelector(".is-on").dataset.ringMode).toBe("advantage");
    strip.querySelector("[data-ring-mode=disadvantage]").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onPick).toHaveBeenCalledWith({ kind: "attack", attack: "f", mode: "disadvantage", bonus: 0 });
    expect(document.querySelector(".bxf-ring")).toBeNull();
    openAttackRing({ doc: document, anchor, L, onPick, attacks: [{ id: "n", name: "Normal attack" }] });
    document.querySelector(".bxf-ring__opt").dispatchEvent(new PointerEvent("pointermove", { bubbles: true }));
    document.querySelector("[data-ring-bonus]").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const box = document.querySelector(".bxf-ring__bonus");
    box.value = "3";
    box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(onPick).toHaveBeenLastCalledWith({ kind: "attack", attack: "n", mode: "normal", bonus: 3 });
  });
  it("Escape closes; the strip alone answers the inventory menu", async () => {
    const anchor = document.createElement("div");
    document.body.append(anchor);
    openAttackRing({ doc: document, anchor, L, onPick: vi.fn(), attacks: [{ id: "n", name: "A" }] });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(document.querySelector(".bxf-ring")).toBeNull();
    const p = openModeStrip({ doc: document, anchor, lit: "normal", L });
    document.querySelector("[data-ring-mode=advantage]").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(await p).toEqual({ mode: "advantage", bonus: 0 });
  });
});

describe("Roll dice only", () => {
  it("skips the test: no target needed, the Hit results are ready to roll", async () => {
    const a = newAttack("normal", "Normal attack", "hit");
    a.results[0].dice = [{ id: "d1", label: "", mode: "fixed", count: 1, faces: 6, modifier: { kind: "none" }, bonus: 0, purpose: "damage" }];
    const store = new Map();
    const actor = { uuid: "Actor.hero", isOwner: true };
    const item = { uuid: "Actor.hero.Item.s", name: "Sword", actor, rules: { combat: { attacks: [a] } } };
    const flow = createCombatFlow({
      roll: vi.fn(async () => ({ total: 4, dice: [{ results: [{ result: 4, active: true }] }] })), statsOf: () => null, defaults: defaultCombatDefaults, rulesOf: (it) => it.rules,
      fromUuid: async (u) => (u === item.uuid ? item : null), user: () => ({ id: "p1", isActiveGM: true }), userById: (id) => ({ id }), resources: null, logger: null, authority: { register() {} },
      messages: { create: async (s) => { const m = { id: "m1", flags: { buxaframework: { combatUse: s } } }; store.set("m1", m); return m; }, get: (id) => store.get(id), update: async (m, s) => { m.flags.buxaframework.combatUse = s; } }
    });
    const res = await flow.start(item, "normal", { skipTest: true });
    expect(res.ok).toBe(true);
    const s = readSession(store.get("m1").flags.buxaframework);
    expect(s).toMatchObject({ test: null, skipTest: true, alone: [{ result: "hit", scale: 1 }] });
    expect(stageOf(s, a)).toBe("results");
    expect((await flow.challenge("m1", [{ actor: "Actor.g1" }])).reason).toBe("no-counter");
    expect((await flow.next("m1")).rolls[0]).toMatchObject({ id: "hit.d1", total: 4 });
  });
});
