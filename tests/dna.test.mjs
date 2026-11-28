// ADR 0017 / board 86 (owner 2026-11-28): Special Fields and DNA, phase 1 core.
import { describe, it, expect } from "vitest";
import { readDna, setActive, forget, activeIds, canSwitch, dnaGate, fits, validateDnaRules, tabVisible, DNA_VERSION } from "../src/core/dna/dna.mjs";
import { stripForKind } from "../src/core/skills/skills.mjs";

const rules = { human: { kind: "dna", dna: { fields: ["race"] } }, wolf: { kind: "dna", dna: { fields: ["race", "subrace"] } }, sword: { kind: "dna", dna: { fields: ["class"] } } };
const rulesOf = (id) => rules[id];
const empty = () => readDna({ schemaVersion: DNA_VERSION });

describe("DNA core", () => {
  it("reads safely: broken or unversioned data is empty", () => {
    expect(readDna(null).active).toEqual({});
    expect(readDna({ active: { race: "x" } }).active).toEqual({});
    expect(readDna({ schemaVersion: DNA_VERSION, active: { race: "human", "bad id!": "x", class: 5 } }).active).toEqual({ race: "human" });
  });
  it("a field takes only DNA that fits it; a DNA is active in one field at a time", () => {
    expect(setActive(empty(), "class", "human", { rulesOf })).toMatchObject({ ok: false, reason: "does-not-fit" });
    let d = setActive(empty(), "race", "wolf", { rulesOf }).dna;
    d = setActive(d, "subrace", "wolf", { rulesOf }).dna;
    expect(d.active).toEqual({ subrace: "wolf" });
    d = setActive(d, "race", "human", { rulesOf }).dna;
    expect(setActive(d, "race", null).dna.active).toEqual({ subrace: "wolf" });
  });
  it("owning is not using: only active, still-owned DNA count", () => {
    const d = setActive(empty(), "race", "human", { rulesOf }).dna;
    expect([...activeIds(d, ["human", "wolf"])]).toEqual(["human"]);
    expect(activeIds(d, ["wolf"]).size).toBe(0);
    expect(dnaGate("dna", "wolf", activeIds(d, ["human", "wolf"]))).toEqual({ skip: true, equipped: false });
    expect(dnaGate("dna", "human", activeIds(d, ["human"]))).toEqual({ skip: false, equipped: true });
    expect(dnaGate("item", "sword", new Set())).toEqual({ skip: false, equipped: false });
  });
  it("forgetting a DNA empties its field and its sources", () => {
    const d = { ...setActive(empty(), "race", "wolf", { rulesOf }).dna, sources: { wolf: [{ id: "s", kind: "gm" }] } };
    expect(forget(d, "wolf")).toMatchObject({ active: {}, sources: {} });
  });
  it("who may switch a field, and who sees the tab", () => {
    expect(canSwitch({ switch: "player" }, { isGM: false, isOwner: true })).toBe(true);
    expect(canSwitch({ switch: "gm" }, { isGM: false, isOwner: true })).toBe(false);
    expect(canSwitch({ switch: "effect" }, { isGM: false, isOwner: true })).toBe(false);
    expect(canSwitch({ switch: "effect" }, { isGM: true })).toBe(true);
    expect(tabVisible("gm", false)).toBe(false);
    expect(tabVisible("gm", true)).toBe(true);
  });
  it("rules: fields it fits are checked; a kind switch away from DNA drops them", () => {
    const errs = [];
    validateDnaRules({ dna: { fields: ["race", "race"] } }, (f, m) => errs.push(`${f}: ${m}`));
    expect(errs).toEqual(["dna.fields: a field is picked twice"]);
    expect(fits(rules.wolf, "subrace")).toBe(true);
    expect(stripForKind({ kind: "item", dna: { fields: ["race"] } }).dna).toBeUndefined();
    expect(stripForKind({ kind: "dna", dna: { fields: ["race"] }, storage: {} })).toEqual({ kind: "dna", dna: { fields: ["race"] } });
  });
});

import { buildDnaView } from "../src/ui/dna/dna-view.mjs";
import { newItemData } from "../src/core/creation/new-document.mjs";
describe("DNA tab view", () => {
  const cfg = { general: { dnaTab: "everyone" }, fields: [{ id: "name", label: "Name" }, { id: "race", label: "Race", type: "dna", switch: "player" }, { id: "class", label: "Class", type: "dna", switch: "gm" }] };
  const owned = [
    { id: "h", name: "Human", img: "h.webp", rules: { kind: "dna", rarity: "common", dna: { fields: ["race"] } } },
    { id: "w", name: "Werewolf", img: "w.webp", rules: { kind: "dna", rarity: "epic", dna: { fields: ["race"] } } },
    { id: "x", name: "Sword", img: "x.webp", rules: { kind: "item", rarity: "rare" } }
  ];
  const L = (k) => k;
  it("fields show the active DNA; the player may change Race but not Class; header gets the small look", () => {
    const v = buildDnaView({ cfg, owned, flag: { schemaVersion: 1, active: { race: "w" } }, isGM: false, isOwner: true, L });
    expect(v.show).toBe(true);
    expect(v.fields.map((f) => [f.id, f.active?.name ?? null, f.locked])).toEqual([["race", "Werewolf", false], ["class", null, true]]);
    expect(v.header.race).toMatchObject({ name: "Werewolf", img: "w.webp" });
    expect(v.cards.map((c) => c.name)).toEqual(["Werewolf", "Human"]);
    expect(v.cards[0].activeIn).toBe("Race");
  });
  it("search and filter; GM-only tab hides it from players; no DNA fields, no tab", () => {
    expect(buildDnaView({ cfg, owned, flag: null, isGM: false, isOwner: true, query: "hum", L }).cards.map((c) => c.id)).toEqual(["h"]);
    expect(buildDnaView({ cfg, owned, flag: null, isGM: false, isOwner: true, filter: "class", L }).noMatch).toBe(true);
    expect(buildDnaView({ cfg: { ...cfg, general: { dnaTab: "gm" } }, owned, flag: null, isGM: false, isOwner: true, L }).show).toBe(false);
    expect(buildDnaView({ cfg: { fields: [] }, owned, flag: null, isGM: true, isOwner: true, L }).show).toBe(false);
  });
  it("the New item window makes a DNA as a dnd5e feature with no fields yet", () => {
    const r = newItemData({ name: "Werewolf", kind: "weapon", skill: "dna" });
    expect(r.data.type).toBe("feat");
    expect(r.data.flags.buxaframework.item).toMatchObject({ kind: "dna", dna: { fields: [] } });
  });
});

import { buildDnaSettingsView } from "../src/ui/dna/dna-settings-view.mjs";
import { fieldFor, tabFor } from "../src/core/dna/dna.mjs";
describe("DNA settings for one character (phase 3)", () => {
  const cfg = { general: { dnaTab: "everyone" }, fields: [{ id: "race", label: "Race", type: "dna", switch: "player" }] };
  const owned = [{ id: "w", name: "Werewolf", img: "", origin: "Item.w", rules: { kind: "dna", rarity: "epic", dna: { fields: ["race"] } } }];
  const flag = { schemaVersion: 1, active: { race: "w" }, rights: { race: "gm" }, tab: "gm", sources: { w: [{ id: "t", kind: "timed", left: 2 }] } };
  const L = (k) => k;
  const F = (k, d) => `${k}:${Object.values(d).join(",")}`;
  it("this character's own rules win over the world's; unknown values are dropped", () => {
    const d = readDna(flag);
    expect(fieldFor(cfg.fields[0], d).switch).toBe("gm");
    expect(tabFor("everyone", d)).toBe("gm");
    expect(readDna({ ...flag, rights: { race: "nope" }, tab: "x" })).toMatchObject({ rights: {}, tab: null });
  });
  it("shows fields, owned DNA with where it comes from, and what can still be given", () => {
    const v = buildDnaSettingsView({ cfg, owned, flag, world: [{ uuid: "Item.w", name: "Werewolf" }, { uuid: "Item.d", name: "Dragonkin" }], L, F });
    expect(v.fields[0].rightOpts.find((o) => o.selected).value).toBe("gm");
    expect(v.owned[0]).toMatchObject({ active: "Race", onlyTemp: true });
    expect(v.owned[0].sources[0].text).toBe("BUXA.Dna.Set.Src.timed:2");
    expect(v.giveOpts.map((o) => o.value)).toEqual(["", "Item.d"]);
  });
  it("the player sheet follows the character's own rules", () => {
    const v = buildDnaView({ cfg, owned, flag, isGM: false, isOwner: true, L });
    expect(v.show).toBe(false);
    expect(buildDnaView({ cfg, owned, flag: { ...flag, tab: null }, isGM: false, isOwner: true, L }).fields[0].locked).toBe(true);
  });
});
