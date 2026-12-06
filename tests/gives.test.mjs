import { describe, it, expect } from "vitest";
import { giveCatalog, targetOf, valueOf, readGiveIcons, STAT_KEYS } from "../src/core/gives/catalog.mjs";
import { increaseTarget } from "../src/core/trees/rewards.mjs";
import { defaultProgressionConfig, newProficiency } from "../src/core/progression/config.mjs";
import { giveIconsView, withIcon } from "../src/ui/apps/give-icons-context.mjs";
import { setGives, giveLabel, giveIcon, nodeIcon, treeTargetOf } from "../src/ui/base/gives.mjs";
import { createDnd5eProgression } from "../src/integrations/dnd5e-progression.mjs";

const L = (k) => k.split(".").pop();
const cfg = () => {
  const c = defaultProgressionConfig();
  c.proficiencies = { ...c.proficiencies, enabled: true, entries: [newProficiency("stealth", "Stealth")] };
  c.attributes[0] = { ...c.attributes[0], icon: { enabled: false, path: "my/str.webp" } };
  return c;
};

describe("give catalog (board 65)", () => {
  it("lists attributes (score and modifier), proficiencies, resources and combat stats", () => {
    const cat = giveCatalog(cfg(), readGiveIcons({ stats: { speed: "my/sp.svg" } }), L);
    expect(cat.groups.map((g) => g.id)).toEqual(["attributes", "proficiencies", "resources", "combat"]);
    const str = cat.find({ kind: "attribute", key: "str", field: "mod" });
    expect(str).toMatchObject({ label: "Strength", sub: "mod", icon: "my/str.webp", own: true });
    expect(cat.find({ kind: "attribute", key: "dex", field: "value" })).toMatchObject({ own: false, icon: "icons/svg/wingfoot.svg" });
    expect(cat.find({ kind: "proficiency", key: "stealth", field: "value" })?.label).toBe("Stealth");
    expect(cat.find({ kind: "stat", key: "speed", field: "value" })).toMatchObject({ icon: "my/sp.svg", own: true, flatOnly: true });
    expect(cat.find({ kind: "stat", key: "ac", field: "value" })).toBeNull(); // armor class retired 2026-12-05
    expect(cat.find({ kind: "stat", key: "damageReduction", field: "value" }).flatOnly).toBe(false);
    expect(cat.search("stea").flatMap((g) => g.entries).map((e) => e.label)).toEqual(["Stealth"]);
  });

  it("values and targets round-trip; unknown kinds are refused", () => {
    const t = { kind: "attribute", key: "str", field: "mod" };
    expect(targetOf(valueOf(t))).toEqual(t);
    expect(targetOf("resource:mp:max")).toEqual({ kind: "resource", key: "mp", field: "value" });
    expect(targetOf("nope:x")).toBeNull();
  });

  it("the stat icons setting keeps only known stats", () => {
    expect(readGiveIcons({ stats: { speed: " a.svg ", bogus: "b", ac: "c", initiative: 3 } })).toEqual({ schemaVersion: 1, stats: { speed: "a.svg" }, colors: {} });
  });

  it("tree rewards reach the new targets", () => {
    expect(increaseTarget({ kind: "proficiency", key: "stealth" })).toEqual({ kind: "proficiency", key: "stealth", field: "value" });
    for (const k of STAT_KEYS) expect(increaseTarget({ kind: "other", key: k })).toEqual({ kind: "stat", key: k, field: "value" });
    expect(increaseTarget(treeTargetOf({ kind: "resource", key: "mp", field: "value" }))).toEqual({ kind: "resource", key: "mp", field: "value" });
    expect(increaseTarget(treeTargetOf({ kind: "stat", key: "speed", field: "value" }))).toEqual({ kind: "stat", key: "speed", field: "value" });
  });
});

describe("gives in the UI", () => {
  it("labels, icons and a node without a picture", () => {
    setGives(() => ({ cfg: cfg(), icons: readGiveIcons(null), L }));
    expect(giveLabel({ kind: "attribute", key: "str", field: "mod" })).toBe("Strength mod");
    expect(giveLabel({ kind: "attribute", key: "gone", field: "value" })).toBe("gone");
    expect(giveIcon({ kind: "stat", key: "speed", field: "value" })).toEqual({ src: "icons/svg/walk.svg", color: "#5fd08a" });
    const node = { img: "", ranks: [{ rewards: [{ kind: "item" }, { kind: "stat", target: { kind: "attribute", key: "dex", field: "value" } }] }] };
    expect(nodeIcon(node)).toBe("icons/svg/wingfoot.svg");
    expect(nodeIcon({ ...node, img: "own.webp" })).toBe("own.webp");
    expect(nodeIcon({ img: "", ranks: [] })).toBe("");
  });

  it("the Icons page shows each attribute once and saves to the right place", () => {
    const c = cfg();
    const cat = giveCatalog(c, readGiveIcons(null), L);
    const v = giveIconsView(cat, "attributes", L);
    expect(v.tiles.length).toBe(6);
    expect(v.tiles[0]).toMatchObject({ key: "attribute:str", own: true, ownText: "Own" });
    expect(v.group.anyOwn).toBe(true);
    const a = withIcon({ prog: c, icons: readGiveIcons(null) }, "attribute:dex", "x.svg");
    expect(a.prog.attributes.find((x) => x.id === "dex").icon.path).toBe("x.svg");
    const b = withIcon({ prog: c, icons: readGiveIcons(null) }, "stat:ac", "ac.svg");
    expect(b.prog).toBe(c);
    expect(b.icons.stats.ac).toBe("ac.svg");
    expect(withIcon(b, "stat:ac", "").icons.stats).toEqual({});
    expect(withIcon({ prog: c, icons: null }, "proficiency:stealth", "p.png").prog.proficiencies.entries[0].icon.path).toBe("p.png");
  });
});

describe("dnd5e: speed and initiative given by items (armor class retired 2026-12-05)", () => {
  const incs = { ac: [{ mode: "flat", value: 5, discovery: "revealed" }], speed: [{ mode: "flat", value: 2, discovery: "revealed" }, { mode: "percent", value: 50, discovery: "revealed" }, { mode: "flat", value: 10, discovery: "hidden" }], initiative: [{ mode: "flat", value: 3, discovery: "locked" }] };
  const progression = { impactInput: () => ({ bonusFor: (_k, key) => incs[key] ?? [] }), bonusFor: (_a, _k, key) => incs[key] ?? [], state: () => ({ attributes: {} }) };
  const link = createDnd5eProgression({ env: {}, progression, getConfig: () => ({ otherStats: { initiative: { enabled: false } } }), logger: { error: () => {} } });

  it("adds flat speed to the bonus formula; hidden entries do not count; percent is ignored; AC is never touched", () => {
    const actor = { system: { attributes: { ac: { bonus: "1d4" }, movement: { bonus: "1d4" } } } };
    link.addDerivedBonuses(actor);
    expect(actor.system.attributes.ac.bonus).toBe("1d4");
    expect(actor.system.attributes.movement.bonus).toBe("1d4 + 2");
  });

  it("adds initiative to the roll", () => {
    const roll = { parts: [], data: {} };
    link.onInitiative({}, roll);
    expect(roll).toEqual({ parts: ["@buxaInitiative"], data: { buxaInitiative: 3 } });
  });

  it("still wraps applyDamage when applyActiveEffects was wrapped earlier (and only once)", async () => {
    const synced = [];
    class B { applyActiveEffects() {} async applyDamage(n) { return n; } }
    const first = createDnd5eProgression({ env: { CONFIG: { Actor: { documentClass: B } } }, progression: { ...progression, syncHp: undefined }, getConfig: () => ({}), logger: { error: () => {} } });
    first.patchActors();
    expect(B.prototype.applyActiveEffects.bxfWrapped).toBe(true);
    expect(B.prototype.applyDamage.bxfWrapped).toBeUndefined();
    const second = createDnd5eProgression({ env: { CONFIG: { Actor: { documentClass: B } } }, progression: { ...progression, syncHp: async (a) => { synced.push(a); } }, getConfig: () => ({}), logger: { error: () => {} } });
    second.patchActors();
    second.patchActors();
    const b = new B();
    expect(await b.applyDamage(4)).toBe(4);
    expect(synced).toEqual([b]);
  });

  it("wraps the actor class once, only after the initial phase", () => {
    const calls = [];
    class A { applyActiveEffects(phase) { calls.push(phase); } }
    const l2 = createDnd5eProgression({ env: { CONFIG: { Actor: { documentClass: A } } }, progression, getConfig: () => ({}), logger: { error: () => {} } });
    l2.patchActors();
    l2.patchActors();
    const a = new A();
    a.system = { attributes: { ac: { bonus: 0 }, movement: { bonus: 0 } } };
    a.applyActiveEffects("final");
    expect(a.system.attributes.movement.bonus).toBe(0);
    a.applyActiveEffects("initial");
    expect(a.system.attributes.movement.bonus).toBe(2);
    expect(a.system.attributes.ac.bonus).toBe(0);
    expect(calls).toEqual(["final", "initial"]);
  });
});
