import { describe, it, expect } from "vitest";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { createProgression } from "../src/services/progression.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";
import { ITEM_RULES_VERSION, defaultItemRules } from "../src/core/items/rules.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

const M = "buxaframework";
function setup({ isGM = false, items = [], level, type = "character" } = {}) {
  const cfg = defaultProgressionConfig();
  cfg.attributePoints = { ...cfg.attributePoints, enabled: true, starting: 10, grant: 2, every: 1 };
  const wis = cfg.attributes.find((a) => a.id === "wis");
  wis.rebirth = { ...wis.rebirth, enabled: true, maxPoints: 10 };
  cfg.resources[1].levelUp = { maxGain: 2, maxEvery: 1, restore: "full", restoreAmount: 0, restoreEvery: 1 };
  const logger = silentLogger();
  const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
  const actor = makeDoc({ system: { abilities: { str: { value: 10 } }, attributes: { hp: { value: 10, max: 10 } }, resources: { primary: { value: 2, max: 5 } } } });
  actor.items = items;
  actor.isOwner = true;
  actor.type = type;
  const events = [];
  const svc = createProgression({ gateway, getConfig: () => cfg, getUser: () => ({ isGM }), now: () => 1, events: { emit: (...a) => events.push(a) }, logger });
  return { cfg, actor, svc, events, level };
}
const gauntlet = (equipped) => ({
  uuid: "Actor.test.Item.g", name: "Gauntlet",
  _source: { system: { quantity: 1, equipped }, flags: { [M]: { item: { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION,
    increases: [{ id: "i1", target: { kind: "attribute", key: "wis", field: "value" }, mode: "flat", value: 3, activation: "equipped", discovery: "revealed" }] } } } }
});

describe("progression service", () => {
  it("spending writes the ledger and projects the dnd5e ability (R2)", async () => {
    const { actor, svc, events } = setup();
    const r = await svc.spend(actor, { pool: "attribute", target: "str", amount: 4 });
    expect(r.ok).toBe(true);
    expect(actor._source.flags[M].progression.spends).toHaveLength(1);
    expect(actor._source.system.abilities.str.value).toBe(4);
    expect(svc.state(actor).pools.attribute.available).toBe(6);
    expect(events[0][0]).toBe("progression:changed");
  });
  it("quick clicks: several spends at once all land, none lost or refused as busy", async () => {
    const { actor, svc } = setup();
    const rs = await Promise.all([1, 2, 3, 4].map(() => svc.spend(actor, { pool: "attribute", target: "str", amount: 1 })));
    expect(rs.map((r) => r.ok)).toEqual([true, true, true, true]);
    expect(svc.state(actor).attributes.str.invested).toBe(4);
    expect(svc.state(actor).pools.attribute.available).toBe(6);
  });
  it("a ledger write cancelled by a preUpdate hook is a failure: no projection, no event", async () => {
    const { actor, svc, events } = setup({ isGM: true });
    actor.update = async () => undefined; // Foundry resolves undefined when a hook cancels the update
    const r = await svc.spend(actor, { pool: "attribute", target: "str", amount: 4 });
    expect(r).toEqual({ ok: false, reason: "write-failed" });
    expect(actor._source.system.abilities.str.value).toBe(10);
    expect(events).toHaveLength(0);
    expect(await svc.setPower(actor, 5)).toEqual({ ok: false, reason: "write-failed" });
    expect(events).toHaveLength(0);
  });
  it("a refused spend writes nothing", async () => {
    const { actor, svc } = setup();
    expect((await svc.spend(actor, { pool: "attribute", target: "str", amount: 50 })).reason).toBe("not-enough-points");
    expect(actor.writes).toHaveLength(0);
  });
  it("players cannot change the level when permission is GM only; GM level up grows resources", async () => {
    const p = setup();
    expect((await p.svc.setLevel(p.actor, 3)).reason).toBe("not-allowed");
    const g = setup({ isGM: true });
    const r = await g.svc.setLevel(g.actor, 3);
    expect(r.ok).toBe(true);
    expect(g.actor._source.system.resources.primary).toEqual({ value: 9, max: 9 });
  });
  it("a level up never adds the hidden per-level gain to a max that follows a formula; restore still runs", async () => {
    const g = setup({ isGM: true });
    Object.assign(g.cfg.resources[1], { maxSource: "formula", maxFormula: "10 + {lv}" });
    const r = await g.svc.setLevel(g.actor, 3);
    expect(r.ok).toBe(true);
    expect(g.actor._source.system.resources.primary).toEqual({ value: 13, max: 13 });
    expect(g.svc.state(g.actor).resources.find((x) => x.id === "mp")).toMatchObject({ value: 13, max: 13 });
  });
  it("removing the item that enabled a rebirth revokes it on recalc (R28)", async () => {
    const item = gauntlet(true);
    const { actor, svc } = setup({ items: [item] });
    await svc.spend(actor, { pool: "attribute", target: "wis", amount: 7 });
    const reb = await svc.rebirth(actor, "wis");
    expect(reb).toMatchObject({ ok: true, borrowed: 3 });
    item._source.system.equipped = false;
    const r = await svc.recalc(actor);
    expect(r.revoked).toEqual([{ attribute: "wis", count: 1 }]);
    expect(svc.state(actor).attributes.wis.claimed).toBe(0);
  });
  it("a refund that leaves a borrowed rebirth unsupported revokes it at once, like a level down (R28)", async () => {
    const { actor, svc } = setup({ isGM: true, items: [gauntlet(true)] });
    await svc.spend(actor, { pool: "attribute", target: "wis", amount: 7 });
    expect((await svc.rebirth(actor, "wis")).ok).toBe(true);
    const r = await svc.refund(actor, { pool: "attribute", target: "wis", amount: 7 });
    expect(r).toMatchObject({ ok: true, revoked: [{ attribute: "wis", count: 1 }] });
    expect(svc.state(actor).attributes.wis).toMatchObject({ claimed: 0, invested: 0, value: 3 });
  });
  it("a skill's 'while equipped' increase follows the Skills panel loadout, like its equipped effects (board 57 A)", () => {
    const skill = (id, kind, extra = {}) => ({
      id, uuid: `Actor.test.Item.${id}`, name: id,
      _source: { system: { quantity: 1 }, flags: { [M]: { ...extra, item: { ...defaultItemRules(), kind, schemaVersion: ITEM_RULES_VERSION,
        increases: [{ id: "i1", target: { kind: "attribute", key: "wis", field: "value" }, mode: "flat", value: 2, activation: "equipped", discovery: "revealed" }] } } } }
    });
    const items = [skill("tough", "passive"), skill("br", "branch"), skill("move", "magic", { skill: { schemaVersion: 1, branchOf: "br" } }), skill("idle", "magic")];
    const { actor, svc } = setup({ items });
    expect(svc.state(actor).attributes.wis.effective).toBe(0);
    actor._source.flags = { ...(actor._source.flags ?? {}) };
    actor._source.flags[M] = { ...(actor._source.flags[M] ?? {}), skills: { schemaVersion: 1, equipped: ["br"], passive: ["tough"], open: [] } };
    // passive slot (2) + equipped branch (2) + its move (2); the unequipped skill gives nothing.
    expect(svc.state(actor).attributes.wis.effective).toBe(6);
  });
  it("typed max on a linked resource writes the dnd5e path; same value writes nothing (R59)", async () => {
    const { actor, svc } = setup();
    await svc.editResource(actor, "mp", "max", 8);
    expect(actor._source.system.resources.primary).toEqual({ value: 8, max: 8 });
    const before = actor.writes.length;
    await svc.editResource(actor, "mp", "max", 8);
    expect(actor.writes.length).toBe(before);
  });
  it("an NPC keeps Mana (linked to Primary) in Buxa's flag: dnd5e NPCs have no Primary slot (owner 2026-12-02)", async () => {
    const { actor, svc } = setup({ type: "npc" });
    await svc.editResource(actor, "mp", "max", 12);
    expect(actor._source.flags[M].resources.mp).toMatchObject({ max: 12 });
    expect(actor._source.system.resources.primary).toEqual({ value: 2, max: 5 });
    expect(svc.state(actor).resources.find((r) => r.id === "mp").max).toBe(12);
    await svc.editResource(actor, "hp", "max", 30);
    expect(actor._source.system.attributes.hp.max).toBe(30);
  });
  it("an NPC's typed max wins over a formula max; a player keeps the formula (owner 2026-12-05)", async () => {
    for (const type of ["npc", "character"]) {
      const { cfg, actor, svc } = setup({ type });
      const hp = cfg.resources.find((r) => r.id === "hp");
      Object.assign(hp, { maxSource: "formula", maxFormula: "10 + 5" });
      expect(svc.state(actor).resources.find((r) => r.id === "hp").max).toBe(15);
      await svc.editResource(actor, "hp", "max", 40);
      const after = svc.state(actor).resources.find((r) => r.id === "hp");
      if (type === "npc") { expect(after.max).toBe(40); expect(after.formulaMax).toBeUndefined(); expect(actor._source.system.attributes.hp.max).toBe(40); }
      else expect(after.max).toBe(15);
    }
  });
  it("an NPC's typed max whose saved number a preUpdate hook cancelled changes nothing else", async () => {
    const { cfg, actor, svc } = setup({ type: "npc" });
    Object.assign(cfg.resources.find((r) => r.id === "hp"), { maxSource: "formula", maxFormula: "10 + 5" });
    const orig = actor.update.bind(actor);
    actor.update = async (changes, ...rest) => (JSON.stringify(changes).includes("npcMax") ? undefined : orig(changes, ...rest));
    expect((await svc.editResource(actor, "hp", "max", 40)).ok).toBe(false);
    expect(actor._source.system.attributes.hp.max).toBe(10);
  });
  it("a current value is kept within the max the sheet shows, formula max included (token card bug 2026-12-05)", async () => {
    const { cfg, actor, svc } = setup({ type: "npc" });
    const mp = cfg.resources.find((r) => r.id === "mp");
    Object.assign(mp, { startMax: 0, maxSource: "formula", maxFormula: "10" });
    actor._source.flags = { [M]: { resources: { mp: { value: 10 } } } };
    expect(svc.state(actor).resources.find((r) => r.id === "mp")).toMatchObject({ value: 10, max: 10 });
    await svc.editResource(actor, "mp", "value", 7);
    expect(svc.state(actor).resources.find((r) => r.id === "mp").value).toBe(7);
    await svc.editResource(actor, "mp", "value", 99);
    expect(svc.state(actor).resources.find((r) => r.id === "mp").value).toBe(10);
  });
  it("an actor with empty dnd5e HP gets the HP Buxa shows written before damage, players too (2026-12-05)", async () => {
    const { cfg, actor, svc } = setup({ type: "npc" });
    cfg.resources.find((r) => r.id === "hp").startMax = 10;
    actor._source.system.attributes.hp = { value: null, max: null };
    const shown = svc.state(actor).resources.find((r) => r.id === "hp");
    await svc.syncHp(actor);
    expect(actor._source.system.attributes.hp).toMatchObject({ value: shown.value, max: shown.max });
    expect(shown.max).toBe(10);
    const pc = setup();
    pc.actor._source.system.attributes.hp = { value: null, max: null };
    await pc.svc.syncHp(pc.actor);
    expect(pc.actor._source.system.attributes.hp).toEqual({ value: pc.svc.state(pc.actor).resources.find((r) => r.id === "hp").value, max: pc.svc.state(pc.actor).resources.find((r) => r.id === "hp").max });
  });
  it("a token whose HP has a value but no max (the second wolf) gets the shown max, keeping its value", async () => {
    const { cfg, actor, svc } = setup({ type: "npc" });
    cfg.resources.find((r) => r.id === "hp").startMax = 10;
    actor._source.system.attributes.hp = { value: 6, max: null };
    expect(svc.state(actor).resources.find((r) => r.id === "hp")).toMatchObject({ value: 6, max: 10 });
    await svc.syncHp(actor);
    expect(actor._source.system.attributes.hp).toMatchObject({ value: 6, max: 10 });
    expect((await svc.syncHp(actor)).changed).toBe(false);
  });
  it("only the GM can award points", async () => {
    const { actor, svc } = setup();
    expect((await svc.award(actor, { pool: "attribute", amount: 5 })).reason).toBe("not-allowed");
  });
  it("GM awards (also negative) go into the ledger and refund shortfalls", async () => {
    const { actor, svc } = setup({ isGM: true });
    await svc.spend(actor, { pool: "attribute", target: "str", amount: 10 });
    const r = await svc.award(actor, { pool: "attribute", amount: -4, note: "penalty" });
    expect(r.refunds).toEqual([{ pool: "attribute", target: "str", amount: 4 }]);
    expect(svc.state(actor).pools.attribute.available).toBe(0);
  });
  it("startup check skips a failing actor and keeps going (foundation R57)", async () => {
    const good = setup({ isGM: true });
    const broken = { name: "Broken", get _source() { throw new Error("bad data"); }, items: [] };
    const res = await good.svc.sweep([broken, good.actor]);
    expect(res).toEqual({ checked: 1, failed: 1 });
  });
});

describe("extra bonus sources (board 59: skill trees)", () => {
  it("a tree's stat counts in the attribute's total and lists its source", () => {
    const { actor, svc } = setup();
    svc.addBonusSource(() => [{ inc: { target: { kind: "attribute", key: "wis", field: "value" }, mode: "flat", value: 2, activation: "always", discovery: "revealed" }, from: { uuid: "tree:t:iw", name: "Mage · Iron Will", img: "" } }]);
    const before = setup().svc.state(setup().actor).attributes.wis.value;
    const wis = svc.state(actor).attributes.wis;
    expect(wis.value).toBe(before + 2);
    expect(wis.sources.map((s) => s.name)).toContain("Mage · Iron Will");
  });
});

describe("ADR 0018 in the progression service", () => {
  it("the GM gives or sets an attribute without changing the points to spend; players cannot", async () => {
    const { actor, svc } = setup({ isGM: true });
    expect((await svc.gmAttribute(actor, { attrId: "str", mode: "give", amount: 3 })).ok).toBe(true);
    expect(svc.state(actor).attributes.str.value).toBe(3);
    expect(svc.state(actor).pools.attribute.available).toBe(10);
    await svc.gmAttribute(actor, { attrId: "str", mode: "set", amount: 1 });
    expect(svc.state(actor).attributes.str.value).toBe(1);
    expect(svc.state(actor).pools.attribute.available).toBe(10);
    const player = setup();
    expect((await player.svc.gmAttribute(player.actor, { attrId: "str", mode: "give", amount: 3 })).reason).toBe("not-allowed");
  });
  it("the GM 'set' lands on the shown value through flat and percent bonuses", async () => {
    const belt = { uuid: "Actor.test.Item.b", name: "Belt", _source: { system: { quantity: 1, equipped: true }, flags: { [M]: { item: { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION,
      increases: [{ id: "i1", target: { kind: "attribute", key: "str", field: "value" }, mode: "percent", value: 50, activation: "equipped", discovery: "revealed" }] } } } } };
    const { actor, svc } = setup({ isGM: true, items: [belt, gauntlet(true)] });
    await svc.gmAttribute(actor, { attrId: "str", mode: "set", amount: 15 });
    expect(svc.state(actor).attributes.str).toMatchObject({ invested: 10, value: 15 });
    await svc.gmAttribute(actor, { attrId: "wis", mode: "set", amount: 5 });
    expect(svc.state(actor).attributes.wis).toMatchObject({ invested: 2, value: 5 });
    expect(svc.state(actor).pools.attribute.available).toBe(10);
  });
  it("recalc writes a formula max when only a bonus changed, and writes nothing when nothing changed", async () => {
    const item = gauntlet(false);
    const { cfg, actor, svc } = setup({ items: [item] });
    Object.assign(cfg.resources.find((r) => r.id === "hp"), { maxSource: "formula", maxFormula: "10 + {a:wis} * 2" });
    await svc.recalc(actor);
    const before = actor._source.system.attributes.hp.max;
    const n = actor.writes.length;
    expect(await svc.recalc(actor)).toMatchObject({ ok: true, changed: false });
    expect(actor.writes.length).toBe(n);
    item._source.system.equipped = true;
    expect(await svc.recalc(actor)).toMatchObject({ changed: false });
    expect(actor._source.system.attributes.hp.max).toBe(before + 6);
    const m = actor.writes.length;
    await svc.recalc(actor);
    expect(actor.writes.length).toBe(m);
  });
  it("calculated values, a formula max and a GM-set Power Level come out of the state", async () => {
    const { cfg, actor, svc } = setup({ isGM: true });
    cfg.attributes.find((a) => a.id === "con").ability = "none";
    cfg.calculated = [{ id: "kie", label: "Ki Efetivo", tag: "", formula: "{a:str} * 2", show: true }];
    cfg.resources[0] = { ...cfg.resources[0], maxSource: "formula", maxFormula: "10 + {c:kie}" };
    cfg.level.custom = { enabled: true, label: "Power Level", source: "gm", formula: "" };
    await svc.gmAttribute(actor, { attrId: "str", mode: "set", amount: 4 });
    const st = svc.state(actor);
    expect(st.calculated[0].value).toBe(8);
    expect(st.resources.find((r) => r.id === "hp").max).toBe(18);
    expect(actor._source.system.attributes.hp.max).toBe(18);
    expect(actor._source.system.abilities.con).toBeUndefined();
    await svc.setPower(actor, 12);
    expect(svc.state(actor).power).toEqual({ label: "Power Level", value: 12, gm: true });
    expect(svc.diceStats(actor).formula.resolve({ kind: "lv" })).toBe(12);
  });
});

describe("ADR 0018: proficiencies from a formula", () => {
  it("a proficiency's bonus can be a formula; one that uses itself is refused", async () => {
    const { cfg, actor, svc } = setup({ isGM: true });
    cfg.proficiencies.enabled = true;
    cfg.proficiencies.entries = [{ id: "dodge", label: "Esquiva", enabled: true, attributeId: "dex", icon: { enabled: false, path: "" }, accent: "", modEvery: 2, features: { dice: true, rollModes: true, number: true, modifier: true }, modSource: "formula", modFormula: "{a:str} * 2" }];
    await svc.gmAttribute(actor, { attrId: "str", mode: "set", amount: 3 });
    expect(svc.state(actor).proficiencies[0].modifier).toBe(6);
    expect(svc.diceStats(actor).proficiencies.dodge.mod).toBe(6);
    const { normalizeProgressionConfig } = await import("../src/core/progression/config.mjs");
    cfg.proficiencies.entries[0].modFormula = "{p:dodge} + 1";
    expect(normalizeProgressionConfig(cfg).errors).toContain("proficiencies.entries[0].modFormula: uses itself");
  });
});

describe("resource max from an attribute (owner 2026-11-28)", () => {
  it("1 HP for every 1 CON on top of the starting max", async () => {
    const { cfg, actor, svc } = setup({ isGM: true });
    cfg.resources[0] = { ...cfg.resources[0], maxSource: "attribute", startMax: 10, maxAttr: { id: "con", per: 1, gain: 1 } };
    await svc.gmAttribute(actor, { attrId: "con", mode: "set", amount: 7 });
    expect(svc.state(actor).resources.find((r) => r.id === "hp").max).toBe(17);
    cfg.resources[0].maxAttr = { id: "con", per: 2, gain: 3 };
    expect(svc.state(actor).resources.find((r) => r.id === "hp").max).toBe(19);
    const { normalizeProgressionConfig } = await import("../src/core/progression/config.mjs");
    cfg.resources[0].maxAttr = { id: "nope" };
    expect(normalizeProgressionConfig(cfg).errors).toContain("resources[0].maxAttr.id: pick an attribute");
  });
});

describe("dice read the sheet's modifier (owner 2026-12-05)", () => {
  it("a dnd5e key linked to a Buxa attribute uses that attribute's modifier, not dnd5e's (value − 10) / 2", async () => {
    const { cfg, actor, svc } = setup({ isGM: true });
    const dex = cfg.attributes.find((a) => a.id === "dex");
    dex.ability = "dex";
    await svc.gmAttribute(actor, { attrId: "dex", mode: "set", amount: 10 });
    actor.system = { abilities: { dex: { value: 20, mod: 5 } } };
    const st = svc.state(actor).attributes.dex;
    expect(st.modifier).toBe(2);
    expect(svc.diceStats(actor).attributes.dex).toMatchObject({ value: st.value, mod: 2, label: dex.label });
  });
});

describe("dice stats carry each attribute's dice (owner 2026-12-05)", () => {
  it("linked and Buxa-only attributes both say how many dice they roll", async () => {
    const { cfg, actor, svc } = setup({ isGM: true });
    cfg.attributes.find((a) => a.id === "dex").ability = "dex";
    await svc.gmAttribute(actor, { attrId: "dex", mode: "set", amount: 25 });
    actor.system = { abilities: { dex: { value: 25, mod: 7 } } };
    const s = svc.diceStats(actor);
    expect(s.attributes.dex).toMatchObject({ dice: svc.state(actor).attributes.dex.dice, mod: svc.state(actor).attributes.dex.modifier });
    expect(s.attributes.dex.dice).toBe(1);
  });
});
