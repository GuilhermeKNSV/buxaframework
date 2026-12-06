import { describe, it, expect } from "vitest";
import { defaultTree } from "../src/core/trees/tree.mjs";
import { readTreeRules } from "../src/core/party/party.mjs";
import { createTrees } from "../src/services/trees.mjs";
import { createTreeBuilds } from "../src/services/tree-builds.mjs";
import { partyTreeCard, partyMembers, rulesLine } from "../src/ui/party/party-trees-context.mjs";
import { createPartyTrees } from "../src/ui/party/party-trees.mjs";

const n = (o = {}) => ({ x: 0, y: 0, ranks: [{ cost: 1, rewards: [] }], ...o });
const stat = { kind: "stat", target: { kind: "attribute", key: "str", field: "value" }, mode: "flat", value: 2 };

/** A shared tree assigned to three characters, with party rules the test sets (board 64). */
function world({ rules = {}, gm = false, failOn = null, playersRefund = true } = {}) {
  const flags = { buxaframework: { tree: { ...defaultTree("Banner"), progress: "shared", assigned: ["aria", "borin", "sela"],
    earn: { levels: { on: false, every: 1, points: 1 }, gm: true, item: { on: false, uuids: [] } },
    nodes: { s: n({ start: true, ranks: [{ cost: 1, rewards: [{ kind: "item", uuid: "Item.flag" }, stat] }] }), a: n({ ranks: [{ cost: 1, rewards: [{ kind: "effect", uuid: "Effect.aura" }] }] }) },
    links: [{ a: "s", b: "a" }] }, shared: { schemaVersion: 1, gm: 9, item: 0, ranks: {}, ledger: [] } } };
  const doc = { id: "t1", _source: { flags } };
  const mk = (id) => ({ id, uuid: `Actor.${id}`, _source: { flags: {} } });
  const actors = { aria: mk("aria"), borin: mk("borin"), sela: mk("sela") };
  const given = { aria: [], borin: [], sela: [] };
  let made = 0;
  const rewards = {
    apply: async (actor, r) => {
      if (r.kind === "stat") return null;
      if (failOn && actor.id === failOn) return { ok: false, reason: "reward-failed" };
      made += 1;
      given[actor.id].push(r.uuid);
      return { made: `${r.uuid}#${made}`, uuid: r.uuid };
    },
    undo: async (actor, rec) => { const i = given[actor.id].indexOf(rec.uuid); if (i < 0) throw new Error(`nothing to undo on ${actor.id}`); given[actor.id].splice(i, 1); }
  };
  const write = (target, key, produce) => { const f = (target._source.flags.buxaframework ??= {}); f[key] = produce(f[key]); return { ok: true }; };
  const trees = createTrees({ gateway: { updateFlag: async (t, k, p) => write(t, k, p) }, docs: { all: () => [doc], create: async () => null, remove: async () => {}, actor: (id) => actors[id] ?? null }, levelOf: () => 1, isGM: () => gm, playersRefund: () => playersRefund, rewards });
  let current = readTreeRules({ treeId: "t1", ...rules });
  trees.setPartyRules((id) => (id === "t1" ? current : null));
  return { trees, actors, given, flags, setRules: (r) => { current = r ? readTreeRules({ treeId: "t1", ...r }) : null; } };
}

describe("party trees: who can spend points (board 64)", () => {
  it("everyone: any member learns", async () => {
    const { trees, actors } = world({ rules: { spend: "all" } });
    expect((await trees.learn("t1", actors.borin, "s")).ok).toBe(true);
  });
  it("only the GM: players are refused, the GM (or the GM relay for the GM) may", async () => {
    const { trees, actors } = world({ rules: { spend: "gm" } });
    expect(await trees.learn("t1", actors.aria, "s")).toEqual({ ok: false, reason: "gm-spends" });
    expect(trees.view("t1", actors.aria).states.s).toMatchObject({ canLearn: false, reason: "gm-spends" });
    expect((await trees.learn("t1", actors.aria, "s", { byGM: true })).ok).toBe(true);
  });
  it("chosen: only the chosen members", async () => {
    const { trees, actors } = world({ rules: { spend: "chosen", spenders: ["sela"] } });
    expect(await trees.learn("t1", actors.aria, "s")).toEqual({ ok: false, reason: "not-spender" });
    expect((await trees.learn("t1", actors.sela, "s")).ok).toBe(true);
  });
  it("a GM running a player's request (relay) still checks the player", async () => {
    const { trees, actors } = world({ rules: { spend: "gm" }, gm: true });
    expect(await trees.learn("t1", actors.aria, "s", { byGM: false })).toEqual({ ok: false, reason: "gm-spends" });
    expect((await trees.learn("t1", actors.aria, "s")).ok).toBe(true);
  });
  it("builds: a member who may not spend cannot swap", async () => {
    const { trees, actors } = world({ rules: { spend: "chosen", spenders: ["sela"] } });
    const builds = createTreeBuilds({ trees, inCombat: () => false, takeItem: async () => true });
    expect((await builds.swap("t1", actors.aria, 0)).reason).toBe("not-spender");
  });
});

describe("party trees: refunds (board 64)", () => {
  it("players can refund: No → only the GM; Yes → spenders may", async () => {
    const { trees, actors, setRules } = world({ rules: { spend: "all", refunds: false } });
    await trees.learn("t1", actors.aria, "s");
    expect(trees.view("t1", actors.aria).mayRefund).toBe(false);
    expect(await trees.refund("t1", actors.aria, "s")).toEqual({ ok: false, reason: "gm-only" });
    setRules({ spend: "all", refunds: true });
    expect(trees.view("t1", actors.aria).mayRefund).toBe(true);
    expect((await trees.refund("t1", actors.aria, "s")).ok).toBe(true);
  });
  it("the world setting off makes every refund the GM's (owner 2026-12-05)", async () => {
    const { trees, actors } = world({ rules: { spend: "all", refunds: true }, playersRefund: false });
    await trees.learn("t1", actors.aria, "s");
    expect(trees.view("t1", actors.aria).mayRefund).toBe(false);
    expect(await trees.refund("t1", actors.aria, "s")).toEqual({ ok: false, reason: "gm-only" });
    expect((await trees.refund("t1", actors.aria, "s", { byGM: true })).ok).toBe(true);
  });
  it("a member who may not spend cannot refund either", async () => {
    const { trees, actors } = world({ rules: { spend: "chosen", spenders: ["sela"], refunds: true } });
    await trees.learn("t1", actors.sela, "s");
    expect(await trees.refund("t1", actors.aria, "s")).toEqual({ ok: false, reason: "not-spender" });
    expect((await trees.refund("t1", actors.aria, "s", { byGM: true })).ok).toBe(true);
  });
});

describe("party trees: who gets the rewards (board 64)", () => {
  it("the whole party: every member gets the items and the stats; a refund takes each back", async () => {
    const { trees, actors, given, setRules } = world({ rules: { rewards: "party", refunds: true } });
    await trees.learn("t1", actors.aria, "s");
    expect(given).toEqual({ aria: ["Item.flag"], borin: ["Item.flag"], sela: ["Item.flag"] });
    for (const a of Object.values(actors)) expect(trees.increasesOf(a).map((x) => x.inc.value)).toEqual([2]);
    // Changing the rule later does not move what was already given (items and stats stay exact).
    setRules({ rewards: "learner", refunds: true });
    expect(trees.increasesOf(actors.borin)).toHaveLength(1);
    await trees.refund("t1", actors.borin, "s");
    expect(given).toEqual({ aria: [], borin: [], sela: [] });
    for (const a of Object.values(actors)) expect(trees.increasesOf(a)).toEqual([]);
  });
  it("who learned it: only the learner", async () => {
    const { trees, actors, given } = world({ rules: { rewards: "learner" } });
    await trees.learn("t1", actors.borin, "s");
    expect(given).toEqual({ aria: [], borin: ["Item.flag"], sela: [] });
    expect(trees.increasesOf(actors.borin)).toHaveLength(1);
    expect(trees.increasesOf(actors.aria)).toEqual([]);
  });
  it("chosen: only the chosen members (even when someone else learns)", async () => {
    const { trees, actors, given } = world({ rules: { rewards: "chosen", receivers: ["aria", "sela"] } });
    await trees.learn("t1", actors.borin, "s");
    expect(given).toEqual({ aria: ["Item.flag"], borin: [], sela: ["Item.flag"] });
    expect(trees.increasesOf(actors.borin)).toEqual([]);
    expect(trees.increasesOf(actors.sela)).toHaveLength(1);
  });
  it("a reward that fails for one receiver rolls back everyone and learns nothing", async () => {
    const { trees, actors, given, flags } = world({ rules: { rewards: "party" }, failOn: "sela" });
    const r = await trees.learn("t1", actors.aria, "s");
    expect(r).toEqual({ ok: false, reason: "reward-failed" });
    expect(given).toEqual({ aria: [], borin: [], sela: [] });
    expect(flags.buxaframework.shared.ranks).toEqual({});
  });
  it("a reset undoes each rank on the characters who got it", async () => {
    const { trees, actors, given, setRules } = world({ rules: { rewards: "party" }, gm: true });
    await trees.learn("t1", actors.aria, "s");
    setRules({ rewards: "learner" });
    await trees.learn("t1", actors.sela, "a");
    expect(given.sela).toEqual(["Item.flag", "Effect.aura"]);
    expect((await trees.reset("t1", actors.borin)).ok).toBe(true);
    expect(given).toEqual({ aria: [], borin: [], sela: [] });
  });
  it("trees with no party rules keep working as before (rewards to the learner)", async () => {
    const { trees, actors, given, setRules } = world();
    setRules(null);
    await trees.learn("t1", actors.aria, "s");
    expect(given).toEqual({ aria: ["Item.flag"], borin: [], sela: [] });
    expect(trees.increasesOf(actors.borin)).toHaveLength(1);
  });
});

describe("party trees tab: wiring", () => {
  it("reopening the same Party Sheet does not pile up render/close listeners", () => {
    const env = { game: { i18n: { localize: (k) => k, format: (k) => k }, user: { isGM: true }, actors: { get: () => null } }, Hooks: { on: () => {}, once: () => {} } };
    const tab = createPartyTrees({ env, party: { read: () => ({ trees: [] }) } });
    const listeners = [];
    const sheet = { tab: "people", addEventListener: (type) => listeners.push(type), element: { addEventListener: () => {} } };
    tab.wire(sheet);
    sheet.element = { addEventListener: () => {} }; // a reopen draws a new element and wires it again
    tab.wire(sheet);
    expect(listeners).toEqual(["render", "close"]);
  });
});

describe("party trees tab: context (board 64)", () => {
  const L = (k) => k;
  const F = (k, d) => `${k}${JSON.stringify(d)}`;
  it("members are the player characters", () => {
    const all = [{ id: "a", type: "character", hasPlayerOwner: true }, { id: "n", type: "npc", hasPlayerOwner: true }, { id: "g", type: "character", hasPlayerOwner: false }];
    expect(partyMembers(all).map((a) => a.id)).toEqual(["a"]);
  });
  it("a card: segments, chips and a players' line", () => {
    const tree = { ...defaultTree("Banner"), nodes: { s: n(), a: n() } };
    const members = [{ id: "a", name: "Aria" }, { id: "b", name: "Borin" }];
    const rules = readTreeRules({ treeId: "t1", spend: "chosen", spenders: ["b"], rewards: "learner" });
    const c = partyTreeCard({ id: "t1", tree }, rules, { members, left: 2, L, F });
    expect(c.spend.find((x) => x.on).id).toBe("chosen");
    expect(c.spenders).toEqual([{ id: "a", name: "Aria", on: false }, { id: "b", name: "Borin", on: true }]);
    expect(c.showSpenders).toBe(true);
    expect(c.showReceivers).toBe(false);
    expect(c.refunds.find((x) => x.on).id).toBe("no");
    expect(rulesLine(rules, members, L, F)).toContain("Borin");
  });
});
