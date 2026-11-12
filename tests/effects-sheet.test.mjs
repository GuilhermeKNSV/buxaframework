import { describe, it, expect } from "vitest";
import { defaultEffect, effectDoes, describeEffect } from "../src/core/effects/template.mjs";
import { makeInstance } from "../src/core/effects/instances.mjs";
import { buildStripView, buildCardsView, buildChipTip, faceOf } from "../src/ui/sheets/effects-strip-context.mjs";
import { buildEffectSheetView, effectUsedBy, mayOpen } from "../src/ui/apps/effect-sheet-context.mjs";
import { createSettingsRegistry } from "../src/services/settings-registry.mjs";
import { SETTING_DEFINITIONS } from "../src/data/settings.mjs";
import { makeSettings, silentLogger } from "./stubs.mjs";

const L = (k) => k.split(".").slice(2).join(".");
const F = (k, d) => `${L(k)}${JSON.stringify(d)}`;
const o = { localize: L, format: F, L, F, resource: () => "Health", attribute: () => "Dexterity", field: () => "modifier", userName: (id) => (id === "u2" ? "Brannoc" : "") };

function mark(over = {}) {
  const e = { ...defaultEffect(), turns: 3, nature: "harmful", tickLabel: "Burning", stack: { rule: "stack", max: 3 }, modifiers: [{ target: { kind: "attribute", key: "dex", field: "mod" }, mode: "flat", value: -1 }], ...over };
  e.triggers = { ...defaultEffect().triggers, end: { on: true, payloads: [{ kind: "resource", op: "drain", resource: "hp", amount: { mode: "dice", value: "1d4" }, label: "fire" }] } };
  return e;
}
const tpl = (effect, name = "Searing Mark") => ({ uuid: "Item.a", name, img: "fire.svg", rarity: "epic", description: "A brand.", effect });
const running = (effect, extra = {}, via = { via: "use", source: { item: "I", name: "Flame Brand" }, by: "u2" }) => ({ ...makeInstance(tpl(effect), via), ...extra });
const text = (lines) => lines.map((l) => l.parts.map((p) => p.text).join("")).join(" | ");

describe("M5-7 what an effect does, piece by piece", () => {
  it("lists switched-on triggers with their payloads, and modifiers; a lowering modifier reads as a penalty", () => {
    const does = effectDoes(mark(), o);
    expect(does.triggers.map((t) => t.trigger)).toEqual(["end"]);
    expect(does.triggers[0].payloads[0][0]).toMatchObject({ tone: "dmg" });
    expect(does.modifiers[0][0]).toMatchObject({ text: "-1 Dexterity modifier", tone: "debuff" });
    expect(effectDoes({ ...mark(), modifiers: [{ target: { kind: "attribute", key: "dex", field: "mod" }, mode: "flat", value: 2 }] }, o).modifiers[0][0].tone).toBe("buff");
    // The summary still says the same things in the same order.
    const lines = describeEffect(mark(), o);
    expect(lines).toHaveLength(4);
    expect(text(lines)).toContain("Burning");
  });
});

describe("M5-7 discovery on the sheet (effects R29)", () => {
  const list = ["revealed", "locked", "hidden", "gmOnly"].map((discovery, n) => ({ id: `e${n}`, instance: running(mark({ discovery }), { stacks: 2 }) }));
  it("players: GM-only effects are not drawn; a Hidden one shows no name, picture, stacks or nature", () => {
    const v = buildStripView(list, { canDrop: false, format: F, localize: L, isGM: false });
    expect(v.chips.map((c) => c.id)).toEqual(["e0", "e1", "e2"]);
    expect(v.chips[2]).toMatchObject({ name: "Unknown", img: "", stacks: 0, harmful: false, tag: "" });
    expect(v.chips[1]).toMatchObject({ name: "Searing Mark", stacks: 2, harmful: false });
    expect(v.chips[0]).toMatchObject({ harmful: true });
    const cards = buildCardsView(list, { isGM: false, localize: L, format: F, allowed: () => true });
    expect(cards.count).toBe(3);
    // What a player cannot read, a player cannot remove.
    expect(cards.cards.map((c) => c.canRemove)).toEqual([true, false, false]);
  });
  it("the GM sees all four, tagged", () => {
    const cards = buildCardsView(list, { isGM: true, localize: L, format: F, allowed: () => true });
    expect(cards.cards.map((c) => c.tag)).toEqual(["", "Tag.Locked", "Tag.Hidden", "Tag.GmOnly"]);
    expect(cards.cards.every((c) => c.name === "Searing Mark" && c.canRemove)).toBe(true);
  });
  it("the hover card of a Locked effect says nothing about what it does; a Hidden one only that something is there", () => {
    const locked = buildChipTip("x", list[1].instance, { ...o, isGM: false, canRemove: true });
    expect(locked).toMatchObject({ title: "Searing Mark ×2", lines: [], description: "", removable: false });
    expect(locked.unknown).toBe("Unknown");
    expect(locked.sub).not.toContain("Harmful");
    const hidden = buildChipTip("x", list[2].instance, { ...o, isGM: false, canRemove: true });
    expect(hidden).toMatchObject({ title: "Unknown", lines: [], removable: false, from: "Something" });
    expect(hidden.sub).not.toContain("Rarity");
    expect(faceOf(list[3].instance, { isGM: false, localize: L })).toBeNull();
    expect(mayOpen(list[3].instance.effect, false)).toBe(false);
    expect(mayOpen(list[3].instance.effect, true)).toBe(true);
  });
});

describe("M5-7 cards beside the sheet", () => {
  it("a card: time in words, a bar for timed effects, last turn, worn item, who may remove", () => {
    const list = [
      { id: "a", instance: running(mark(), { stacks: 2, remaining: 2 }) },
      { id: "b", instance: running({ ...defaultEffect(), turns: 4 }, { remaining: 1 }) },
      { id: "c", instance: running({ ...defaultEffect(), mode: "passive" }, {}, { via: "equipped", source: { item: "I", name: "Owl Helm" }, sourceItemId: "h", attachment: "x" }) },
      { id: "d", instance: running({ ...defaultEffect(), mode: "permanent" }, {}, { via: "condition" }) }
    ];
    const { cards } = buildCardsView(list, { isGM: false, localize: L, format: F, allowed: (i) => i.effect.nature !== "harmful" });
    expect(cards[0]).toMatchObject({ stacks: 2, harmful: true, hasBar: true, bar: 67, expiring: false, canRemove: false });
    expect(cards[0].time).toContain("2");
    expect(cards[1]).toMatchObject({ time: "Last", expiring: true, bar: 25, canRemove: true });
    expect(cards[2]).toMatchObject({ time: "Equipped", hasBar: false, canRemove: false });
    expect(cards[3]).toMatchObject({ time: "Mode.permanent", hasBar: false, canRemove: true });
    // An unchanged card keeps its signature; one more stack changes it (R41: changed in place).
    const again = buildCardsView(list, { isGM: false, localize: L, format: F, allowed: (i) => i.effect.nature !== "harmful" }).cards;
    expect(again.map((c) => c.sig)).toEqual(cards.map((c) => c.sig));
    const more = buildCardsView([{ id: "a", instance: { ...list[0].instance, stacks: 3 } }], { isGM: false, localize: L, format: F }).cards[0];
    expect(more.sig).not.toBe(cards[0].sig);
  });
  it("the strip knows the user's choice: hidden for Cards and Off, automatic gives way to the cards", () => {
    const one = [{ id: "a", instance: running(mark()) }];
    const view = (mode) => buildStripView(one, { canDrop: true, format: F, localize: L, mode });
    expect(view("auto")).toMatchObject({ auto: true, quiet: false });
    expect(view("both")).toMatchObject({ auto: false, quiet: false });
    expect(view("cards")).toMatchObject({ quiet: true });
    expect(view("off")).toMatchObject({ quiet: true, show: true });
  });
});

describe("M5-7 the effect sheet (effects R31, R43)", () => {
  const view = (src, extra = {}) => buildEffectSheetView(src, { ...o, isGM: false, canEdit: false, ...extra });
  const onActor = (instance, canRemove = false) => ({ name: instance.name, img: instance.img, rarity: instance.rarity, description: instance.description, effect: instance.effect, active: { id: "e1", instance, actorName: "Aria", canRemove }, usedBy: null });

  it("on a character: the Active block, amounts at the current stacks, behaviour, description", () => {
    const v = view(onActor(running(mark(), { stacks: 2 })));
    expect(v.active).toMatchObject({ stacks: 2, hasBar: true, bar: 100, expiring: false });
    expect(v.active.who).toContain("Aria");
    expect(v.active.sub).toContain("Flame Brand");
    expect(v.active.sub).toContain("Brannoc");
    // A harmful effect: Remove is shown greyed with the reason.
    expect(v.active.remove).toMatchObject({ can: false });
    expect(v.blocks.map((b) => b.label)).toEqual(["Say.when.end", "While"]);
    expect(text(v.blocks[0].lines)).toContain("×2");
    expect(text(v.blocks[1].lines)).toContain("-2 Dexterity modifier");
    expect(v.behaviour.map((b) => b.label)).toEqual(["Type", "Duration", "Say.again", "Label"]);
    expect(v.badges.map((b) => b.text)).toHaveLength(2);
    expect(v).toMatchObject({ doesCap: "DoesNow", description: "A brand.", empty: false, usedBy: null });
  });
  it("from a worn item there is no Remove: take the item off", () => {
    const worn = running({ ...defaultEffect(), mode: "passive" }, {}, { via: "equipped", source: { item: "I", name: "Owl Helm" }, sourceItemId: "h", attachment: "x" });
    const v = view(onActor(worn, true));
    expect(v.active).toMatchObject({ big: "Equipped", hasBar: false, remove: null });
    expect(v.active.sub).toContain("Owl Helm");
    expect(v.behaviour.map((b) => b.label)).toEqual(["Type"]);
  });
  it("last turn is marked; one turn is spelled without a plural", () => {
    const v = view(onActor(running({ ...defaultEffect(), turns: 1 }), true));
    expect(v.active).toMatchObject({ expiring: true, big: "Last" });
    expect(v.active.remove).toMatchObject({ can: true });
    expect(v.behaviour[1].value).toContain("OneTurn");
  });
  it("the Effect itself: no Active block; the GM sees the tag and the items that carry it", () => {
    const usedBy = effectUsedBy("Item.a", [
      { name: "Flame Brand", rules: { rarity: "epic", attached: [{ id: "1", uuid: "Item.a", when: "use", target: "targeted" }, { id: "2", uuid: "Item.zzz", when: "use", target: "self" }] } },
      { name: "Owl Helm", rules: { rarity: "rare", attached: [{ id: "1", uuid: "Item.a", when: "equipped", target: "self" }] } },
      { name: "Plain", rules: null }
    ], { localize: L, format: F });
    expect(usedBy.map((u) => u.name)).toEqual(["Flame Brand", "Owl Helm"]);
    expect(usedBy[1].text).toBe("UsedEquipped");
    const src = { ...tpl(mark({ discovery: "locked" })), active: null, usedBy };
    const gm = view(src, { isGM: true, canEdit: true });
    expect(gm).toMatchObject({ active: null, doesCap: "Does" });
    expect(gm.badges.at(-1)).toMatchObject({ text: "Tag.Locked", gm: true });
    expect(gm.usedBy).toHaveLength(2);
    expect(text(gm.blocks[1].lines)).toContain("-1 Dexterity modifier");
    // A player opening the same Locked effect learns its name only.
    const player = view(src);
    expect(player).toMatchObject({ name: "Searing Mark", blocks: [], behaviour: [], description: "", usedBy: null });
    expect(player.locked).toBe("Unknown");
    expect(player.badges).toHaveLength(1);
  });
  it("Hidden: no name, picture or details; nothing set up: the empty state", () => {
    const hidden = view(onActor(running(mark({ discovery: "hidden" }))));
    expect(hidden).toMatchObject({ unknown: true, name: "Unknown", img: "", badges: [], blocks: [], behaviour: [], description: "" });
    expect(hidden.active).toMatchObject({ sub: "Something", remove: null, stacks: 0 });
    const empty = view({ ...tpl(defaultEffect(), "New effect"), description: "", active: null, usedBy: [] }, { isGM: true, canEdit: true });
    expect(empty).toMatchObject({ empty: true, emptyHint: true, usedBy: null });
  });
});

describe("M5-7 settings", () => {
  it("choice settings register a translated list and announce their changes", () => {
    const settings = makeSettings();
    const seen = [];
    const registry = createSettingsRegistry({ settings, moduleId: "buxaframework", definitions: SETTING_DEFINITIONS, localize: (k) => `t:${k}`, logger: silentLogger(), onChange: (key, value) => seen.push([key, value]) });
    registry.register();
    const show = settings.registered.get("buxaframework.effectsShow");
    expect(show.default).toBe("auto");
    expect(Object.keys(show.choices)).toEqual(["auto", "cards", "strip", "both", "off"]);
    expect(show.choices.auto).toBe("t:BUXA.Settings.EffectsShow.auto");
    show.onChange("strip");
    expect(seen).toEqual([["effectsShow", "strip"]]);
    expect(settings.registered.get("buxaframework.debug").choices).toBeUndefined();
    expect(settings.registered.has("buxaframework.effectsStrip")).toBe(false);
  });
});
