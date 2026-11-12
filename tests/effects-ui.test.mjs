import { describe, it, expect } from "vitest";
import { defaultEffect } from "../src/core/effects/template.mjs";
import { makeInstance } from "../src/core/effects/instances.mjs";
import { buildAttachView } from "../src/ui/apps/attach-config-context.mjs";
import { buildTargetRows } from "../src/ui/apps/target-picker.mjs";
import { buildStripView, buildChipTip } from "../src/ui/sheets/effects-strip-context.mjs";
import { buildEffectEditorView } from "../src/ui/apps/effects-context.mjs";
import { useCardHtml, effectLine } from "../src/ui/chat/use-card.mjs";

const L = (k) => k.split(".").slice(2).join(".");
const F = (k, d) => `${L(k)}${JSON.stringify(d)}`;
const fx = (uuid, name, over = {}) => ({ uuid, name, img: "x.svg", rarity: "epic", effect: { ...defaultEffect(), ...over } });
const effects = [fx("Item.a", "Searing Mark", { turns: 3 }), fx("Item.b", "Keen Senses", { mode: "passive" }), fx("Item.c", "Rested", { mode: "permanent" })];

describe("M5-6 screens: views", () => {
  it("Configure → Effects: rows, a deleted effect, what happens, the attach list", () => {
    const draft = { attached: [{ id: "1", uuid: "Item.a", when: "use", target: "targeted" }, { id: "2", uuid: "Item.b", when: "equipped", target: "self" }, { id: "3", uuid: "Item.gone", when: "use", target: "self" }] };
    const v = buildAttachView({ draft, effects, localize: L, format: F });
    expect(v.rows.map((r) => r.missing === true)).toEqual([false, false, true]);
    expect(v.rows[0].onUse).toBe(true);
    expect(v.rows[1].onUse).toBe(false);
    expect(v.rows[0].target.find((t) => t.on).value).toBe("targeted");
    expect(v.used.map((u) => u.name)).toEqual(["Searing Mark"]);
    expect(v.equipped.map((u) => u.name)).toEqual(["Keen Senses"]);
    expect(v.needsTarget).toBe(true);
    expect(v.count).toBe(3);
    // The list offers only effects not attached yet, and follows the search.
    expect(v.choices.map((c) => c.name)).toEqual(["Rested"]);
    expect(buildAttachView({ draft, effects, search: "zzz", localize: L, format: F }).choices).toEqual([]);
    const empty = buildAttachView({ draft: {}, effects: [], localize: L, format: F });
    expect(empty).toMatchObject({ nothing: true, noEffects: true, full: false });
  });
  it("the picker lists you first, then targeted (ticked), then the nearest; one row per actor", () => {
    const rows = buildTargetRows([
      { uuid: "A.wolf", name: "Dire Wolf", img: "", self: false, targeted: false, distance: 40 },
      { uuid: "A.g", name: "Goblin", img: "", self: false, targeted: true, distance: 25 },
      { uuid: "A.b", name: "Brannoc", img: "", self: false, targeted: false, distance: 5 },
      { uuid: "A.g", name: "Goblin", img: "", self: false, targeted: true, distance: 30 },
      { uuid: "A.me", name: "Aria", img: "", self: true, targeted: false, distance: null }], { units: "ft", localize: L });
    expect(rows.map((r) => r.uuid)).toEqual(["A.me", "A.g", "A.b", "A.wolf"]);
    expect(rows.map((r) => r.checked)).toEqual([false, true, false, false]);
    expect(rows[1].distance).toBe("25 ft");
    expect(rows[0].distance).toBe("");
  });
  it("the strip: a chip per effect with stacks, time and the harmful mark; hidden when there is nothing to show", () => {
    const mark = { ...makeInstance(fx("Item.a", "Searing Mark", { turns: 3, nature: "harmful" }), { via: "use" }), stacks: 2 };
    const rested = makeInstance(fx("Item.c", "Rested", { mode: "permanent" }), { via: "condition" });
    const v = buildStripView([{ id: "1", instance: mark }, { id: "2", instance: rested }], { canDrop: true, format: F });
    expect(v.chips[0]).toMatchObject({ stacks: 2, harmful: true, label: "Searing Mark ×2" });
    expect(v.chips[0].time).toContain("3");
    expect(v.chips[1]).toMatchObject({ stacks: 0, harmful: false, time: "∞" });
    expect(buildStripView([], { canDrop: false, format: F }).show).toBe(false);
    expect(buildStripView([], { canDrop: true, format: F })).toMatchObject({ show: true, empty: true });
  });
  it("the hover card shows amounts at the current stacks and who may remove", () => {
    const e = { ...defaultEffect(), turns: 3, nature: "harmful", modifiers: [{ target: { kind: "attribute", key: "dex", field: "mod" }, mode: "flat", value: -1 }] };
    e.triggers.end = { on: true, payloads: [{ kind: "resource", op: "drain", resource: "hp", amount: { mode: "dice", value: "1d4" }, label: "" }] };
    const inst = { ...makeInstance({ uuid: "Item.a", name: "Searing Mark", img: "", rarity: "epic", effect: e }, { via: "use", source: { item: "I", name: "Flame Brand" }, by: "u2" }), stacks: 2 };
    const o = { localize: L, format: F, resource: () => "Health", attribute: () => "Dexterity", field: () => "modifier", userName: (id) => (id === "u2" ? "Brannoc" : "") };
    const tip = buildChipTip("x", inst, { ...o, canRemove: false });
    const text = tip.lines.map((l) => l.parts.map((p) => p.text).join("")).join(" | ");
    expect(text).toContain("×2");
    expect(text).toContain("-2 Dexterity modifier");
    expect(tip).toMatchObject({ title: "Searing Mark ×2", removable: true, canRemove: false });
    expect(tip.from).toContain("Flame Brand");
    expect(tip.from).toContain("Brannoc");
    const worn = buildChipTip("y", makeInstance({ uuid: "Item.b", name: "Keen Senses", img: "", rarity: "rare", effect: { ...defaultEffect(), mode: "passive" } }, { via: "equipped", source: { item: "I", name: "Owl Helm" }, sourceItemId: "h", attachment: "a" }), { ...o, canRemove: true });
    expect(worn.removable).toBe(false);
  });
  it("the effect editor offers Helpful / Harmful, helpful for effects made before it existed", () => {
    const old = { ...defaultEffect() };
    delete old.nature;
    const v = buildEffectEditorView({ name: "X", img: "", rarity: "common", effect: old, description: "", dirty: false }, {}, { L, F, resources: [], attributes: [] });
    expect(v.natures.find((n) => n.on).value).toBe("helpful");
  });
  it("the use card: one line per target with the amount really applied; text is escaped", () => {
    const html = useCardHtml({ actorName: "Aria", itemName: "Flame Brand", rarity: "epic", localize: L, format: F, effects: [
      { ok: true, name: "Searing <Mark>", rarity: "epic", stacks: 2, turns: 3, targetName: "Goblin", lines: [{ kind: "resource", name: "Health", delta: -7, label: "fire" }] },
      { ok: false, reason: "limit", targetName: "Wolf" }] });
    expect(html).toContain("Searing &lt;Mark&gt; ×2");
    expect(html).toContain("−7 Health");
    expect(html).toContain("is-failed");
    expect(html).not.toContain("<Mark>");
  });
  it("an effect on someone else waits for the GM: Apply and Missed buttons; a missed one says so", () => {
    const html = useCardHtml({ actorName: "Aria", itemName: "Flame Brand", localize: L, format: F, effects: [{ ok: true, pending: true, id: "p1", name: "Searing Mark", rarity: "epic", targetName: "Goblin" }] });
    expect(html).toContain('data-fx-pending="p1"');
    expect(html).toContain('data-fx-confirm="p1"');
    expect(html).toContain('data-fx-dismiss="p1"');
    expect(html).toContain("FxWaiting");
    expect(effectLine({ dismissed: true, name: "Searing Mark", targetName: "Goblin" }, L, F)).toContain("FxDismissed");
  });
});
