import { describe, it, expect, vi } from "vitest";
import { readTree } from "../src/core/trees/tree.mjs";
import { needsOf } from "../src/core/trees/progress.mjs";
import { createTreeRewards } from "../src/services/tree-rewards.mjs";
import { readQuest, questEdit, rewardsToGive, rewardKindFor, REWARD_GROUPS, REWARD_KINDS } from "../src/core/journal/quest.mjs";
import { evolutionErrors, newEvolution, newQuest, doneBy } from "../src/core/items/evolutions.mjs";
import { readSummon, summonEdit, readGrow, growNumbers } from "../src/core/summons/summon.mjs";
import { findUses, matchesUuid } from "../src/core/links/used-in.mjs";

const node = (extra) => ({ id: "n", x: 0, y: 0, ranks: [{ cost: 1, rewards: [] }], ...extra });

describe("board 101 · one rewards list for quests", () => {
  it("quests take the skill tree kinds, in three groups", () => {
    expect(Object.values(REWARD_GROUPS).flat().sort()).toEqual([...REWARD_KINDS].sort());
    const q = readQuest({ rewards: [
      { id: "a", kind: "effect", uuid: "Item.blessed" }, { id: "b", kind: "dna", uuid: "Item.dragon" },
      { id: "c", kind: "points", treeId: "ranger", amount: 3 }, { id: "d", kind: "tree", treeId: "wyrm" },
      { id: "e", kind: "journal", uuid: "JournalEntry.secret" }, { id: "f", kind: "coins", coin: "gold", amount: 120 },
      { id: "g", kind: "points", amount: 2 }, { id: "h", kind: "nonsense" }
    ] });
    expect(q.rewards.map((r) => r.kind)).toEqual(["effect", "dna", "points", "tree", "journal", "coins", "points"]);
    expect(rewardsToGive(q)).toEqual([
      { kind: "effect", uuid: "Item.blessed", amount: 1 }, { kind: "dna", uuid: "Item.dragon", amount: 1 },
      { kind: "points", treeId: "ranger", amount: 3 }, { kind: "tree", treeId: "wyrm", amount: 1 },
      { kind: "journal", uuid: "JournalEntry.secret", amount: 1 }, { kind: "coins", uuid: "gold", amount: 120 }
    ]);
  });
  it("the add menu and a drop make a reward of the right kind", () => {
    const q = questEdit(readQuest({}), { kind: "add", list: "rewards", id: "x1", rewardKind: "dna", uuid: "Item.d" });
    expect(q.rewards[0]).toMatchObject({ kind: "dna", uuid: "Item.d", hidden: false });
    expect(questEdit(readQuest({}), { kind: "add", list: "rewards", id: "x2" }).rewards[0]).toMatchObject({ kind: "unknown", hidden: true });
    expect([rewardKindFor("JournalEntry"), rewardKindFor("Item", "dna"), rewardKindFor("Item", "effect"), rewardKindFor("Item", "passive"), rewardKindFor("Item", "item"), rewardKindFor("Actor")])
      .toEqual(["journal", "dna", "effect", "skill", "item", null]);
  });
});

describe("board 101 · a finished quest and DNA open skill tree nodes", () => {
  it("reads the new needs and checks them", () => {
    const tree = readTree({ schemaVersion: 1, name: "T", nodes: { n: node({ needs: [{ kind: "quest", uuid: "JournalEntry.q" }, { kind: "dna", uuid: "Item.dragon", how: "active" }, { kind: "dna" }] }) } });
    const n = tree.nodes.n;
    expect(n.needs).toEqual([{ kind: "quest", uuid: "JournalEntry.q" }, { kind: "dna", uuid: "Item.dragon", how: "active" }]);
    const hasDna = vi.fn((u, how) => u === "Item.dragon" && how === "active");
    expect(needsOf(n, { questDone: () => false, hasDna }).map((x) => x.ok)).toEqual([false, true]);
    expect(needsOf(n, { questDone: (u) => u === "JournalEntry.q", hasDna }).every((x) => x.ok)).toBe(true);
  });
  it("a DNA reward is given by the DNA service and let go on refund", async () => {
    const tree = readTree({ schemaVersion: 1, name: "T", nodes: { n: node({ ranks: [{ cost: 1, rewards: [{ kind: "dna", uuid: "Item.elder", mode: "evolve", from: "Item.dragon", activate: "replace" }, { kind: "dna", uuid: "Item.x", mode: "evolve" }] }] }) } });
    expect(tree.nodes.n.ranks[0].rewards).toEqual([{ kind: "dna", uuid: "Item.elder", mode: "evolve", from: "Item.dragon", activate: "replace" }, { kind: "dna", uuid: "Item.x", mode: "give", activate: "no" }]);
    const dna = { grant: vi.fn(async () => ({ ok: true })), release: vi.fn() };
    const r = createTreeRewards({ moduleId: "buxaframework", docs: {}, skills: {}, effects: {}, dna });
    const rec = await r.apply({}, tree.nodes.n.ranks[0].rewards[0], { treeId: "t", nodeId: "n", rank: 1 });
    expect(dna.grant).toHaveBeenCalledWith({}, { dna: "Item.elder", mode: "evolve", from: "Item.dragon", activate: "replace" }, "tree:t:n:1");
    await r.undo({}, rec);
    expect(dna.release).toHaveBeenCalledWith({}, rec.grant, "tree:t:n:1");
  });
});

describe("board 101 · evolution quests done by a journal quest", () => {
  it("by hand, by reading, or by a quest finishing; older quests keep reading", () => {
    const base = { ...newQuest("q", "check"), name: "Wake the blade" };
    expect(doneBy(base)).toBe("");
    expect(doneBy({ ...base, read: "JournalEntry.a" })).toBe("read");
    expect(doneBy({ ...base, read: "JournalEntry.a", by: "quest", quest: "JournalEntry.q" })).toBe("quest");
    expect(doneBy({ ...newQuest("c", "counter"), by: "quest" })).toBe("");
    const evo = { ...newEvolution("e"), name: "E", quests: [{ ...base, by: "quest", quest: "JournalEntry.q" }] };
    expect(evolutionErrors([evo], () => [])).toEqual([]);
    expect(evolutionErrors([{ ...evo, quests: [{ ...evo.quests[0], by: "dance" }] }], () => []).join()).toContain("by");
  });
});

describe("board 101 · summons that grow with their summoner", () => {
  it("keeps formulas, drops empty ones, works out HP and attributes", () => {
    let s = summonEdit(readSummon(undefined), { kind: "grow", key: "hp", formula: "10 + 5 * {lv}" });
    s = summonEdit(s, { kind: "grow", key: "str", formula: "8 + {a:str} / 2" });
    s = summonEdit(s, { kind: "grow", key: "dex", formula: "  " });
    expect(s.grow).toEqual({ hp: "10 + 5 * {lv}", str: "8 + {a:str} / 2" });
    expect(readGrow({ "__proto__": "1", constructor: "2", ok: "3" })).toEqual({ ok: "3" });
    const values = { "10 + 5 * {lv}": 50, "8 + {a:str} / 2": 12.6 };
    const out = growNumbers(s.grow, (f) => values[f] ?? null, { schemaVersion: 1, kind: "summon", overrides: { str: { dice: "d8" } } });
    expect(out).toEqual({ hp: 50, npc: { schemaVersion: 1, kind: "summon", overrides: { str: { dice: "d8", value: 13 } } } });
    expect(growNumbers({}, () => 1, null)).toEqual({ hp: null, npc: null });
  });
});

describe("board 101 · used in", () => {
  it("finds where a document is named, with what it is there", () => {
    const uuid = "Item.crystal0000000001";
    const sources = [
      { kind: "tree", uuid: "JournalEntry.t", name: "Ranger", data: { tree: { nodes: { s1: { id: "s1", label: "Stormcall", ranks: [{ rewards: [{ kind: "item", uuid }] }], needs: [] } } } } },
      { kind: "quest", uuid: "JournalEntry.q", name: "Free the Shrine", data: { journal: { quest: { rewards: [{ kind: "item", uuid: `Compendium.world.items.${uuid}` }] } } } },
      { kind: "item", uuid: "Item.gauntlet", name: "Gauntlet", data: { item: { uses: { recharge: { material: { origin: uuid } } } } } },
      { kind: "skill", uuid: "Item.arc", name: "Arc Bolt", data: { item: { useItem: { uuid, amount: 1 } } } },
      { kind: "shop", uuid: "Scene.s", name: "Market Row", data: { loot: { records: [{ data: { _stats: { duplicateSource: uuid } } }] } } },
      { kind: "item", uuid, name: "Storm Crystal", data: { item: { self: uuid } } }
    ];
    expect(findUses(uuid, sources).map((u) => [u.name, u.role, u.where])).toEqual([
      ["Ranger", "reward", "Stormcall"], ["Free the Shrine", "reward", ""], ["Gauntlet", "recharge", ""], ["Arc Bolt", "needed", ""], ["Market Row", "stock", ""]
    ]);
    expect(matchesUuid("hp", "Item.hp")).toBe(false);
    expect(findUses("", sources)).toEqual([]);
  });
});
