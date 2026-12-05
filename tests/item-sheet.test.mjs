import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { prepareItemSheetContext } from "../src/ui/sheets/item-sheet-context.mjs";
import { SAMPLES, sampleRules } from "../src/services/dev-samples.mjs";
import { validateItemRules } from "../src/core/items/rules.mjs";
import { RARITIES } from "../src/core/rarity.mjs";

const en = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
const ctx = (flagRules, over = {}) => prepareItemSheetContext({
  item: { name: "Thing", img: "x.webp", typeName: "Loot", weight: 1.5, flagRules, actor: null, ...over.item },
  isGM: over.isGM ?? false, framedArt: false, localize, format, targetLabel: (t) => t.key
});

describe("sample items", () => {
  it("one valid sample per rarity", () => {
    expect(SAMPLES.map((s) => s.rarity)).toEqual([...RARITIES]);
    for (const s of SAMPLES) expect(validateItemRules(sampleRules(s)), s.name).toEqual([]);
  });
});

describe("item sheet context", () => {
  it("an item without Buxa rules shows as Common with no warning", () => {
    const c = ctx(undefined);
    expect(c.view.rarity).toBe("common");
    expect(c.kindText).toBe("Common"); // never the dnd5e type (items R91)
    expect(c.warning).toBe("");
  });

  it("legacy (unversioned) data is ignored, never misread", () => {
    const c = ctx({ rarity: "special", increases: "legacy" });
    expect(c.view.rarity).toBe("common");
  });

  it("damaged rules warn the GM only and fall back to no rules", () => {
    const bad = { ...sampleRules(SAMPLES[4]), rarity: "nope" };
    expect(ctx(bad, { isGM: true }).warning).toMatch(/1 problem/);
    expect(ctx(bad, { isGM: false }).warning).toBe("");
  });

  it("sets rarity colors as CSS variables for first paint; secret uses its edge color", () => {
    const epic = ctx(sampleRules(SAMPLES[4]));
    expect(epic.rarityColor).toBe("var(--bxf-rarity-epic)");
    expect(epic.nameColor).toBe("var(--bxf-rarity-epic-name)");
    expect(ctx(sampleRules(SAMPLES[9])).rarityColor).toBe("var(--bxf-rarity-secret-edge)");
  });

  it("players see a placeholder for hidden lines and never GM-only text", () => {
    const crown = sampleRules(SAMPLES[5]);
    const player = ctx(crown);
    expect(player.lines.map((l) => l.tagText)).not.toContain("GM only");
    const vial = ctx(sampleRules(SAMPLES[9]));
    expect(vial.lines.filter((l) => l.kind === "hidden").every((l) => l.text === "Unknown property" && l.value === "")).toBe(true);
    expect(ctx(crown, { isGM: true }).lines.some((l) => l.tagText === "GM only")).toBe(true);
  });

  it("writes the requirement with the actor's level when unmet", () => {
    const c = ctx(sampleRules(SAMPLES[5]), { item: { actor: { abilities: {}, level: 9 } } });
    expect(c.requirementText).toBe("Requires Level 14 · you are 9");
  });

  it("main line note shows advantage and the real range", () => {
    const c = ctx(sampleRules(SAMPLES[4]), { item: { actor: { abilities: { dex: { value: 16, mod: 3 } }, level: 9 } } });
    expect(c.mainNote).toBe("Rolled with advantage");
    expect(c.mainRange).toBe("[5–15]"); // items R92
  });
});

describe("charges on the sheet", () => {
  const owned = { abilities: { dex: { value: 16, mod: 3 } }, level: 9 };
  const sheet = (usageFlag, over = {}) => ctx(sampleRules(SAMPLES[4]), { item: { actor: owned, usageFlag, owned: true, ...over } });

  it("shows a bar, the count and one sentence for how it recharges (board 19)", () => {
    const c = sheet({ schemaVersion: 1, used: 1 });
    expect(c.charges.text).toBe("2/3 charges");
    expect(c.charges.segmented).toBe(true);
    expect(c.charges.segments.map((p) => p.on)).toEqual([true, true, false]);
    // "Restores 0" means all: it reads "fully".
    expect(c.charges.recharge).toBe("Recharges fully every 3 of your turns in combat or fully with the Recharge button.");
    expect(c.charges.empty).toMatch(/^When empty/);
  });

  it("offers Use and Recharge only when they apply (R54)", () => {
    expect(sheet(undefined).actions).toMatchObject({ show: true, canUse: true, showRecharge: false });
    expect(sheet({ schemaVersion: 1, used: 1 }).actions.showRecharge).toBe(true);
    expect(sheet({ schemaVersion: 1, used: 3 }).actions).toMatchObject({ canUse: false, why: "No charges left." });
  });

  it("world items and items you do not own show no actions", () => {
    expect(ctx(sampleRules(SAMPLES[4])).actions.show).toBe(false);
    expect(sheet(undefined, { owned: false }).actions.show).toBe(false);
  });
});

import { defaultItemRules as freshRules } from "../src/core/items/rules.mjs";
import { normalizeItemDisplay, defaultItemDisplay } from "../src/core/items/display-defaults.mjs";
import { setGives, treeIconsOn, nodeStatText } from "../src/ui/base/gives.mjs";
describe("board 75: gives icons off, and the stack look", () => {
  const withGive = (display) => ({ ...freshRules(), rarity: "rare", display,
    increases: [{ id: "i0", target: { kind: "attribute", key: "wis", field: "value" }, mode: "flat", value: 2, activation: "equipped", discovery: "revealed" }] });
  it("an item may set gives icons and plain icon on its own (both valid)", () => {
    expect(validateItemRules(withGive({ giveIcons: false, plainIcon: true }))).toEqual([]);
    expect(validateItemRules(withGive({ giveIcons: "no" }))[0]).toMatch(/^display\.giveIcons/);
  });
  it("icons off: the stat line keeps its words with no icon, the name in its colour", () => {
    setGives(() => ({ cfg: { attributes: [{ id: "wis", ability: "wis", label: "Wisdom" }] }, icons: null, L: (k) => k }));
    // Board 80: icons are off by default now; on is an explicit choice.
    expect(ctx(withGive(undefined)).lines.find((l) => l.value === "+2").bare).toBe(true);
    const on = ctx(withGive({ giveIcons: true })).lines.find((l) => l.value === "+2");
    const off = ctx(withGive({ giveIcons: false })).lines.find((l) => l.value === "+2");
    expect(on.bare).toBeUndefined();
    expect(off).toMatchObject({ bare: true, give: null });
    expect(on.give.color).toBeTruthy();
    expect(off.nameColor).toBe(on.give.color);
    setGives(null);
  });
  it("tree nodes as text: +2 WIS in the stat's colour", () => {
    setGives(() => ({ cfg: { attributes: [{ id: "wis", ability: "wis", label: "Wisdom" }] }, icons: null, L: (k) => k, treeIcons: false }));
    expect(treeIconsOn()).toBe(false);
    expect(nodeStatText({ ranks: [{ rewards: [{ kind: "stat", target: { kind: "attribute", key: "wis" }, value: 2, mode: "flat" }] }] })).toMatchObject({ value: "+2", short: "WIS" });
    expect(nodeStatText({ ranks: [{ rewards: [{ kind: "item" }] }] })).toBeNull();
    setGives(null);
  });
  it("the world switch is the default; the item's own choice wins", () => {
    const world = { ...defaultItemDisplay(), item: { ...defaultItemDisplay().item, giveIcons: false } };
    const c = prepareItemSheetContext({ item: { name: "T", img: "x", typeName: "Loot", weight: 1, flagRules: withGive(undefined), actor: null }, isGM: false, defaults: world, localize, format, targetLabel: (t) => t.key });
    expect(c.view.display.giveIcons).toBe(false);
    const own = prepareItemSheetContext({ item: { name: "T", img: "x", typeName: "Loot", weight: 1, flagRules: withGive({ giveIcons: true }), actor: null }, isGM: false, defaults: world, localize, format, targetLabel: (t) => t.key });
    expect(own.view.display.giveIcons).toBe(true);
  });
  it("tree icons are a world switch, on by default", () => {
    expect(normalizeItemDisplay({}).value.treeIcons).toBe(true);
    expect(normalizeItemDisplay({ treeIcons: false }).value.treeIcons).toBe(false);
    expect(normalizeItemDisplay({ treeIcons: 1 }).errors).toContain("treeIcons: on or off");
  });
  it("a stack: count on the picture when there are several, the most as a label, no longer in the footer", () => {
    const rules = { ...freshRules(), stack: { key: "bx-p", max: 50 } };
    const c = ctx(rules, { item: { quantity: 12, weight: 0.1 } });
    expect(c.stack).toEqual({ max: "Stacks to 50", count: "×12" });
    expect(c.meta).not.toMatch(/Stacks/);
    expect(ctx(rules, { item: { quantity: 1 } }).stack.count).toBe("");
    expect(ctx(freshRules()).stack).toBeNull();
  });
});

import { damageTypeOf, damageColorOf, DAMAGE_COLORS } from "../src/core/items/damage-types.mjs";
import { ledgerOf } from "../src/ui/sheets/item-sheet-context.mjs";
import { resolveDice } from "../src/core/items/dice.mjs";

describe("board 80: ledger card without icons", () => {
  it("recognises the damage type in free text, in any language the names come in", () => {
    expect(damageTypeOf("Piercing Damage")).toBe("piercing");
    expect(damageTypeOf("Perfurante", { piercing: "Perfurante" })).toBe("piercing");
    expect(damageTypeOf("Dano Elétrico", { lightning: "Elétrico" })).toBe("lightning");
    expect(damageTypeOf("Some flavour")).toBeNull();
    // A Portuguese item in an English Foundry (owner 2026-11-24).
    expect(damageTypeOf("Perfurante", { piercing: "Piercing" })).toBe("piercing");
    expect(damageColorOf("fire damage")).toBe(DAMAGE_COLORS.fire);
    expect(damageColorOf("")).toBe("");
  });
  it("splits lines into rows (value, unknown, grants) and powers (words only)", () => {
    const lines = [{ kind: "stat", value: "+1", text: "Dex" }, { kind: "star", value: "", text: "Arc" }, { kind: "hidden", value: "", text: "Unknown" }];
    const { rows, powers } = ledgerOf(lines, [{ value: "Weapon", text: "", note: "equipment slot" }, { value: "+7", text: "Inventory cells", note: "equipped" }]);
    expect(rows.map((r) => r.value)).toEqual(["+1", "?", "Weapon", "+7"]);
    expect(rows[1].unknown).toBe(true);
    expect(rows[2]).toMatchObject({ grant: true, text: "equipment slot", condition: "" });
    expect(rows[3]).toMatchObject({ text: "Inventory cells", condition: "equipped" });
    expect(powers.map((p) => p.text)).toEqual(["Arc"]);
  });
  it("with no owner the dice keep a base formula without the modifier, for the +STR chip", () => {
    const e = { mode: "fixed", count: 1, faces: 6, modifier: { kind: "attribute", key: "str" }, bonus: 0 };
    expect(resolveDice(e, null, { modifierName: "Strength modifier" })).toMatchObject({ formula: "1d6 + Strength modifier", base: "1d6" });
    expect(resolveDice(e, { attributes: { str: { value: 14, mod: 2 } } }).base).toBeNull();
    expect(resolveDice(e, null)).toMatchObject({ baseMin: 1, baseMax: 6 });
  });
});

describe("damage type colours per world (owner 2026-11-27)", () => {
  it("the world's colour wins; a bad one is reported; missing ones use the built-in", () => {
    expect(damageColorOf("Fire damage", {}, { fire: "#123456" })).toBe("#123456");
    expect(damageColorOf("Cold", {}, { fire: "#123456" })).toBe(DAMAGE_COLORS.cold);
    const r = normalizeItemDisplay({ look: { damageColors: { fire: "#ff0000", nope: "#000000", cold: "blue" } } });
    expect(r.errors).toEqual(expect.arrayContaining(["look.damageColors.nope: unknown damage type", "look.damageColors.cold: a colour"]));
    expect(normalizeItemDisplay({}).value.look.damageColors).toEqual({});
  });
});

describe("picking one roll (owner 2026-12-05)", () => {
  const die = (id, faces, extra = {}) => ({ id, name: id, label: id, rollMode: "normal", mode: "fixed", count: 1, faces, modifier: { kind: "none" }, bonus: 0, ...extra });
  const rules = (dice) => ({ ...freshRules(), dice });
  const owned = { item: { actor: { id: "a1" } } };
  it("with two rolls each line is a button for its own roll", () => {
    const c = ctx(rules([die("Bolt", 4), die("Unleash", 8)]), owned);
    expect(c.rolls.map((r) => r.pick)).toEqual(["0", "1"]);
  });
  it("one roll, no owner, or a hidden roll: nothing to pick", () => {
    expect(ctx(rules([die("Bolt", 4)]), owned).rolls.map((r) => r.pick)).toEqual([undefined]);
    expect(ctx(rules([die("Bolt", 4), die("Unleash", 8)])).rolls.every((r) => r.pick === undefined)).toBe(true);
    const c = ctx(rules([die("Bolt", 4), die("Secret", 6, { discovery: "locked" }), die("Unleash", 8)]), { ...owned, isGM: true });
    expect(c.rolls.map((r) => r.pick)).toEqual(["0", undefined, "1"]);
  });
});
