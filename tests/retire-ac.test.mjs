import { describe, it, expect, vi } from "vitest";
import { retireTargets, liveTarget, RETIRED_STATS } from "../src/core/gives/retired.mjs";
import { STAT_KEYS } from "../src/core/gives/catalog.mjs";
import { increaseTarget } from "../src/core/trees/rewards.mjs";
import { installRetireAc, retireAcDocs } from "../src/ui/retire-ac-setup.mjs";

const AC = { kind: "stat", key: "ac", field: "value" };
const DR = { kind: "stat", key: "damageReduction", field: "value" };

describe("armor class retired, damage reduction kept (owner 2026-12-05)", () => {
  it("armor class is no longer offered", () => {
    expect(STAT_KEYS).not.toContain("ac");
    expect(RETIRED_STATS).toEqual({ ac: "damageReduction" });
  });

  it("an old AC target counts as damage reduction; others are untouched (same object)", () => {
    expect(liveTarget(AC)).toEqual(DR);
    expect(liveTarget({ kind: "other", key: "ac" })).toEqual({ kind: "other", key: "damageReduction" });
    const speed = { kind: "stat", key: "speed", field: "value" };
    expect(liveTarget(speed)).toBe(speed);
    expect(liveTarget({ kind: "attribute", key: "ac", field: "value" }).key).toBe("ac");
  });

  it("a tree node that gave AC gives damage reduction", () => {
    expect(increaseTarget({ kind: "other", key: "ac" })).toEqual(DR);
  });

  it("rewrites every AC target inside stored data, copy on write", () => {
    const keep = { dice: [{ id: "d" }] };
    const flag = { schemaVersion: 1, keep, increases: [{ id: "a", target: { ...AC }, value: 2 }, { id: "b", target: { kind: "attribute", key: "str", field: "value" } }],
      nodes: { n1: { ranks: [{ rewards: [{ kind: "stat", target: { kind: "other", key: "ac" } }] }] } } };
    const { value, changed } = retireTargets(flag);
    expect(changed).toBe(2);
    expect(value.increases[0].target).toEqual(DR);
    expect(value.nodes.n1.ranks[0].rewards[0].target).toEqual({ kind: "other", key: "damageReduction" });
    expect(value.keep).toBe(keep);
    expect(flag.increases[0].target.key).toBe("ac");
    const same = { a: [1, { kind: "stat", key: "speed" }] };
    expect(retireTargets(same)).toEqual({ value: same, changed: 0 });
  });

  it("the active GM migrates items, actors, their items and effects, unlinked tokens and journals once ready", async () => {
    const doc = (name, flags) => ({ name, _source: { flags: { buxaframework: flags } } });
    const item = doc("Shirt", { item: { increases: [{ target: { ...AC } }] } });
    const clean = doc("Sword", { item: { increases: [{ target: DR }] } });
    const tree = doc("Tree", { tree: { nodes: { a: { ranks: [{ rewards: [{ target: { kind: "other", key: "ac" } }] }] } } } });
    const tokItem = doc("Hood", { item: { increases: [{ target: { ...AC } }] } });
    const linked = doc("Linked", {});
    const g = {
      user: { isGM: true }, users: { activeGM: { isSelf: true } },
      items: [item], actors: [{ ...doc("Aria", {}), items: [clean], effects: [] }], journal: [tree],
      scenes: [{ tokens: [{ actorLink: false, actor: { ...doc("Wolf", {}), items: [tokItem], effects: [] } }, { actorLink: true, actor: linked }] }]
    };
    expect(retireAcDocs(g)).not.toContain(linked);
    let ready;
    const updateFlag = vi.fn(async () => ({ ok: true }));
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    installRetireAc({ env: { game: g, Hooks: { once: (_n, f) => { ready = f; } } }, gateway: { updateFlag } });
    await ready();
    expect(updateFlag.mock.calls.map((c) => [c[0].name, c[1]])).toEqual([["Shirt", "item"], ["Hood", "item"], ["Tree", "tree"]]);
    expect(updateFlag.mock.calls[0][2]().increases[0].target).toEqual(DR);
    info.mockRestore();
  });

  it("only the active GM migrates", async () => {
    let ready;
    const updateFlag = vi.fn();
    installRetireAc({ env: { game: { user: { isGM: false }, items: [] }, Hooks: { once: (_n, f) => { ready = f; } } }, gateway: { updateFlag } });
    await ready();
    expect(updateFlag).not.toHaveBeenCalled();
  });
});

import { createProgression } from "../src/services/progression.mjs";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";
import { ITEM_RULES_VERSION, defaultItemRules } from "../src/core/items/rules.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

describe("an item not migrated yet", () => {
  it("its armor class give counts as damage reduction", () => {
    const gateway = createWriteGateway({ moduleId: "buxaframework", deleteOperator: () => new ForcedDeletion(), logger: silentLogger() });
    const svc = createProgression({ gateway, getConfig: () => defaultProgressionConfig(), getUser: () => ({ isGM: true }), now: () => 1, events: { emit() {} }, logger: silentLogger() });
    const actor = makeDoc({ system: { abilities: {}, attributes: { hp: { value: 1, max: 1 } } } });
    actor.items = [{ id: "c", uuid: "Actor.a.Item.c", name: "Old Cloak", _source: { system: { quantity: 1 }, flags: { buxaframework: { item: { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION,
      increases: [{ id: "i", target: { ...AC }, mode: "flat", value: 3, activation: "passive", discovery: "revealed" }] } } } } }];
    expect(svc.bonusFor(actor, "stat", "damageReduction").map((i) => i.value)).toEqual([3]);
    expect(svc.bonusFor(actor, "stat", "ac")).toEqual([]);
  });
});
