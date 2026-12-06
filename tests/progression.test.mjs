import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { defaultProgressionConfig, normalizeProgressionConfig, tierStyle, newProficiency } from "../src/core/progression/config.mjs";
import { emptyLedger, readLedger, availableOf, awardsOf, spentOf, investedIn, POOLS } from "../src/core/progression/ledger.mjs";
import { spendPoints, refundPoints, changeLevel, recalculate, claimRebirth, revokeUnsupported } from "../src/core/progression/actions.mjs";
import { attributeState, rollOptions, rollFormula, displayNumber, proficiencyState } from "../src/core/progression/stats.mjs";
import { resourceState, editResource, levelResourceChange } from "../src/core/progression/resources.mjs";

const flat = (value) => ({ target: { kind: "attribute", key: "x" }, mode: "flat", value, activation: "passive", discovery: "revealed" });

function cfgWith(over = {}) {
  const cfg = defaultProgressionConfig();
  cfg.attributePoints = { ...cfg.attributePoints, enabled: true, starting: 10, grant: 2, every: 1, playersCanRefund: true };
  cfg.proficiencies.enabled = true;
  cfg.proficiencies.entries = [newProficiency("archery", "Archery", "dex")];
  cfg.proficiencies.points = { ...cfg.proficiencies.points, starting: 4, grant: 1, every: 2 };
  const wis = cfg.attributes.find((a) => a.id === "wis");
  wis.rebirth = { ...wis.rebirth, enabled: true, maxPoints: 10, dieEvery: 1, lockModifier: true, baseCap: 2, capPer: 1 };
  return Object.assign(cfg, over);
}

describe("config", () => {
  it("defaults validate and HP/MP are built in", () => {
    expect(normalizeProgressionConfig(undefined).errors).toEqual([]);
    const cfg = defaultProgressionConfig();
    cfg.resources = cfg.resources.filter((r) => r.id !== "mp");
    expect(normalizeProgressionConfig(cfg).errors).toContain("resources: mp is built in and cannot be removed");
  });
  it("a dnd5e link can be used by one resource only; the name field stays", () => {
    const cfg = defaultProgressionConfig();
    cfg.resources.push({ ...cfg.resources[1], id: "st", label: "Stamina" });
    cfg.fields = [];
    const { errors } = normalizeProgressionConfig(cfg);
    expect(errors).toContain("resources[2].link: already used by another resource");
    expect(errors).toContain("fields: the name field cannot be removed");
  });
  it("tier styles repeat the last one past the list", () => {
    const cfg = defaultProgressionConfig();
    expect(tierStyle(cfg, 1)).toMatchObject({ rarity: "uncommon", tag: "I" });
    expect(tierStyle(cfg, 500).n).toBe(500);
    expect(tierStyle(cfg, 0)).toBeNull();
  });
});

describe("ledger reading", () => {
  it("unversioned or unknown data reads as empty, never guessed (ADR 0001)", () => {
    expect(readLedger({ spends: [1] }).problem).toBe("unversioned");
    expect(readLedger({ schemaVersion: 99 }).problem).toBe("unknown-version");
    expect(readLedger(undefined)).toEqual({ ledger: emptyLedger(), problem: null });
  });
});

describe("spending", () => {
  const cfg = cfgWith();
  it("additive entry: 10 then 10 is 20 (R18)", () => {
    let l = emptyLedger();
    l = changeLevel(cfg, l, 6).ledger; // 10 + 2*5 = 20 points
    l = spendPoints(cfg, l, { pool: "attribute", target: "str", amount: 10 }).ledger;
    l = spendPoints(cfg, l, { pool: "attribute", target: "str", amount: 10 }).ledger;
    expect(investedIn(l, "attribute", "str")).toBe(20);
    expect(availableOf(l, cfg, "attribute")).toBe(0);
  });
  it("refuses bad input and overspending without changing anything (I9)", () => {
    const l = emptyLedger();
    expect(spendPoints(cfg, l, { pool: "attribute", target: "str", amount: 0 }).reason).toBe("bad-amount");
    expect(spendPoints(cfg, l, { pool: "attribute", target: "str", amount: 1.5 }).reason).toBe("bad-amount");
    expect(spendPoints(cfg, l, { pool: "attribute", target: "nope", amount: 1 }).reason).toBe("unknown-target");
    expect(spendPoints(cfg, l, { pool: "attribute", target: "str", amount: 11 })).toMatchObject({ ok: false, reason: "not-enough-points", have: 10 });
  });
  it("a cap is never overshot by a bonus-boosted value (R20)", () => {
    const c = cfgWith();
    c.attributes.find((a) => a.id === "str").maxValue = 8;
    const bonus = () => [flat(3)];
    const r = spendPoints(c, emptyLedger(), { pool: "attribute", target: "str", amount: 6 }, bonus);
    expect(r).toMatchObject({ ok: false, reason: "over-cap", room: 5 });
  });
  it("spending stops at a ready rebirth until it is claimed (R65)", () => {
    let l = spendPoints(cfg, emptyLedger(), { pool: "attribute", target: "wis", amount: 10 }).ledger;
    l = changeLevel(cfg, l, 3).ledger;
    expect(spendPoints(cfg, l, { pool: "attribute", target: "wis", amount: 1 }).reason).toBe("rebirth-ready");
  });
  it("players refund only when allowed; backed rebirth cycles are never refunded (R30)", () => {
    const strict = cfgWith();
    strict.attributePoints.playersCanRefund = false;
    let l = spendPoints(cfg, emptyLedger(), { pool: "attribute", target: "wis", amount: 10 }).ledger;
    expect(refundPoints(strict, l, { pool: "attribute", target: "wis", amount: 1 }).reason).toBe("not-allowed");
    l = claimRebirth(cfg, l, "wis").ledger;
    expect(refundPoints(cfg, l, { pool: "attribute", target: "wis", amount: 1 }, { isGM: true })).toMatchObject({ ok: false, reason: "below-floor", max: 0 });
  });
});

describe("level changes (owner answer 3)", () => {
  const cfg = cfgWith();
  it("level down refunds newest spends first and never leaves spends above awards (I3)", () => {
    let l = changeLevel(cfg, emptyLedger(), 3).ledger; // 14 points
    l = spendPoints(cfg, l, { pool: "attribute", target: "str", amount: 8 }).ledger;
    l = spendPoints(cfg, l, { pool: "attribute", target: "dex", amount: 6 }).ledger;
    const r = changeLevel(cfg, l, 1); // 10 points
    expect(r.refunds).toEqual([{ pool: "attribute", target: "dex", amount: 4 }]);
    expect(spentOf(r.ledger, "attribute")).toBeLessThanOrEqual(awardsOf(r.ledger, cfg, "attribute"));
  });
  it("the player may choose which spends are reduced (R14)", () => {
    let l = changeLevel(cfg, emptyLedger(), 3).ledger;
    l = spendPoints(cfg, l, { pool: "attribute", target: "str", amount: 8 }).ledger;
    l = spendPoints(cfg, l, { pool: "attribute", target: "dex", amount: 6 }).ledger;
    expect(changeLevel(cfg, l, 1, { prefer: ["attribute:str"] }).refunds).toEqual([{ pool: "attribute", target: "str", amount: 4 }]);
  });
  it("down then up gives the same points as never going down (I2)", () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 40 }), fc.integer({ min: 0, max: 40 }), (L, d) => {
      const at = changeLevel(cfg, emptyLedger(), L + 1).ledger;
      const down = changeLevel(cfg, at, Math.max(0, L + 1 - d - 1));
      const back = down.ok ? changeLevel(cfg, down.ledger, L + 1).ledger : at;
      for (const pool of POOLS) expect(awardsOf(back, cfg, pool)).toBe(awardsOf(at, cfg, pool));
    }));
  });
});

describe("rebirth (owner answer 4)", () => {
  const cfg = cfgWith();
  const gauntlet = (on) => (kind, id) => (on && id === "wis" ? [flat(3)] : []);
  const sources = () => [{ uuid: "Item.g", name: "Gauntlet", amount: 3 }];

  it("a bonus-assisted rebirth is allowed and records what it borrowed (R26, R27)", () => {
    const l = spendPoints(cfg, emptyLedger(), { pool: "attribute", target: "wis", amount: 7 }, gauntlet(true)).ledger;
    const r = claimRebirth(cfg, l, "wis", {}, gauntlet(true), sources);
    expect(r).toMatchObject({ ok: true, borrowed: 3, tier: 1 });
    expect(r.ledger.claims.wis[0].borrowed[0].name).toBe("Gauntlet");
  });
  it("a backed claim after a borrowed one keeps its full cycle out of refunds (R30)", () => {
    const rich = cfgWith();
    rich.attributePoints = { ...rich.attributePoints, starting: 30 };
    let l = spendPoints(rich, emptyLedger(), { pool: "attribute", target: "wis", amount: 7 }, gauntlet(true)).ledger;
    l = claimRebirth(rich, l, "wis", {}, gauntlet(true), sources).ledger;
    l = spendPoints(rich, l, { pool: "attribute", target: "wis", amount: 13 }).ledger;
    l = claimRebirth(rich, l, "wis").ledger;
    expect(l.claims.wis.map((c) => c.borrowed.length)).toEqual([1, 0]);
    expect(attributeState(rich, rich.attributes.find((a) => a.id === "wis"), l).refundFloor).toBe(20);
    expect(refundPoints(rich, l, { pool: "attribute", target: "wis", amount: 1 }, { isGM: true })).toMatchObject({ ok: false, reason: "below-floor", max: 0 });
  });
  it("removing the bonus revokes it; the bonus returning does not restore it (R28, R29)", () => {
    let l = spendPoints(cfg, emptyLedger(), { pool: "attribute", target: "wis", amount: 7 }, gauntlet(true)).ledger;
    l = claimRebirth(cfg, l, "wis", {}, gauntlet(true), sources).ledger;
    const off = revokeUnsupported(cfg, l, gauntlet(false));
    expect(off.revoked).toEqual([{ attribute: "wis", count: 1 }]);
    expect(investedIn(off.ledger, "attribute", "wis")).toBe(7);
    expect(revokeUnsupported(cfg, off.ledger, gauntlet(true)).ledger.claims.wis).toBeUndefined();
  });
  it("a fully backed rebirth survives a negative bonus (R30)", () => {
    let l = spendPoints(cfg, emptyLedger(), { pool: "attribute", target: "wis", amount: 10 }).ledger;
    l = claimRebirth(cfg, l, "wis").ledger;
    const curse = () => [{ ...flat(-50), mode: "percent" }];
    expect(revokeUnsupported(cfg, l, curse).revoked).toEqual([]);
  });
  it("tier adds dice and raises the modifier cap (R25)", () => {
    let l = changeLevel(cfg, emptyLedger(), 6).ledger;
    l = spendPoints(cfg, l, { pool: "attribute", target: "wis", amount: 10 }).ledger;
    l = claimRebirth(cfg, l, "wis").ledger;
    l = spendPoints(cfg, l, { pool: "attribute", target: "wis", amount: 10 }).ledger;
    const st = attributeState(cfg, cfg.attributes.find((a) => a.id === "wis"), l);
    expect(st).toMatchObject({ claimed: 1, dice: 2, value: 10, ready: true, modCap: 3, modifier: 2 });
    expect(st.tier).toMatchObject({ rarity: "uncommon", tag: "I" });
  });
  it("no sequence leaves a rebirth standing on bonuses that are gone (I4)", () => {
    const op = fc.oneof(
      fc.record({ k: fc.constant("spend"), n: fc.integer({ min: 1, max: 6 }), on: fc.boolean() }),
      fc.record({ k: fc.constant("claim"), on: fc.boolean() }),
      fc.record({ k: fc.constant("revoke"), on: fc.boolean() })
    );
    fc.assert(fc.property(fc.array(op, { maxLength: 25 }), (ops) => {
      let l = changeLevel(cfg, emptyLedger(), 40).ledger;
      for (const o of ops) {
        const b = gauntlet(o.on);
        if (o.k === "spend") { const r = spendPoints(cfg, l, { pool: "attribute", target: "wis", amount: o.n }, b); if (r.ok) l = r.ledger; }
        if (o.k === "claim") { const r = claimRebirth(cfg, l, "wis", {}, b, sources); if (r.ok) l = r.ledger; }
        if (o.k === "revoke") l = revokeUnsupported(cfg, l, b).ledger;
      }
      l = revokeUnsupported(cfg, l, gauntlet(false)).ledger;
      const claims = l.claims.wis ?? [];
      expect(investedIn(l, "attribute", "wis")).toBeGreaterThanOrEqual(claims.length * 10);
    }));
  });
});

describe("economy invariant (I1, I6, I9)", () => {
  it("for any sequence: awards - spends = available >= 0, refused actions change nothing", () => {
    const cfg = cfgWith();
    const targets = ["str", "dex", "wis"];
    const op = fc.oneof(
      fc.record({ k: fc.constant("spend"), t: fc.constantFrom(...targets), n: fc.integer({ min: -2, max: 12 }) }),
      fc.record({ k: fc.constant("refund"), t: fc.constantFrom(...targets), n: fc.integer({ min: 1, max: 8 }) }),
      fc.record({ k: fc.constant("level"), n: fc.integer({ min: 0, max: 20 }) }),
      fc.record({ k: fc.constant("grant"), n: fc.integer({ min: 0, max: 4 }) })
    );
    fc.assert(fc.property(fc.array(op, { maxLength: 40 }), (ops) => {
      let c = cfgWith();
      let l = emptyLedger();
      for (const o of ops) {
        const before = JSON.stringify(l);
        let r;
        if (o.k === "spend") r = spendPoints(c, l, { pool: "attribute", target: o.t, amount: o.n });
        if (o.k === "refund") r = refundPoints(c, l, { pool: "attribute", target: o.t, amount: o.n }, { isGM: true });
        if (o.k === "level") r = changeLevel(c, l, o.n);
        if (o.k === "grant") { c = cfgWith(); c.attributePoints.grant = o.n; r = { ok: true, ...recalculate(c, l) }; }
        if (r.ok) l = r.ledger;
        else expect(JSON.stringify(l)).toBe(before);
        for (const pool of POOLS) {
          expect(availableOf(l, c, pool)).toBe(awardsOf(l, c, pool) - spentOf(l, pool));
          expect(availableOf(l, c, pool)).toBeGreaterThanOrEqual(0);
        }
      }
    }));
    expect(cfg).toBeTruthy();
  });
  it("additive entry of a then b changes invested by a+b, or the second changes nothing (I6)", () => {
    const cfg = cfgWith();
    fc.assert(fc.property(fc.integer({ min: 1, max: 15 }), fc.integer({ min: 1, max: 15 }), (a, b) => {
      const l0 = changeLevel(cfg, emptyLedger(), 10).ledger;
      const r1 = spendPoints(cfg, l0, { pool: "attribute", target: "str", amount: a });
      if (!r1.ok) return;
      const r2 = spendPoints(cfg, r1.ledger, { pool: "attribute", target: "str", amount: b });
      const got = investedIn((r2.ok ? r2 : r1).ledger, "attribute", "str");
      expect(got).toBe(r2.ok ? a + b : a);
    }));
  });
});

describe("proficiencies, rolls, numbers", () => {
  it("attribute-style modifier = linked attribute + own (R67)", () => {
    const cfg = cfgWith();
    let l = spendPoints(cfg, emptyLedger(), { pool: "attribute", target: "dex", amount: 10 }).ledger;
    l = spendPoints(cfg, l, { pool: "proficiency", target: "archery", amount: 4 }).ledger;
    const dex = attributeState(cfg, cfg.attributes.find((a) => a.id === "dex"), l);
    const p = proficiencyState(cfg, cfg.proficiencies.entries[0], l, { dex });
    expect(p).toMatchObject({ own: 2, modifier: 4, linked: { label: "Dexterity", modifier: 2 } });
  });
  it("roll formulas: advantage adds a die, proficiency advantage is 2d20 (R66)", () => {
    const o = rollOptions(2, 6);
    expect(rollFormula(o.normal)).toBe("2d20kh + 6");
    expect(rollFormula(o.advantage)).toBe("3d20kh + 6");
    expect(rollFormula(o.disadvantage)).toBe("2d20kl + 6");
    expect(rollFormula(rollOptions(1, -1, { proficiency: true }).normal)).toBe("1d20 - 1");
  });
  it("number display modes", () => {
    expect([displayNumber(2.7), displayNumber(2.2, "ceil"), displayNumber(-2.5, "floor"), displayNumber(0.1 + 0.2, "full")]).toEqual([2, 3, -3, 0.3]);
  });
});

describe("resources", () => {
  const cfg = defaultProgressionConfig();
  const mp = { ...cfg.resources[1], startMax: 10, levelUp: { maxGain: 2, maxEvery: 1, restore: "full", restoreAmount: 0, restoreEvery: 1 } };
  it("typed max is converted net of item bonuses and refills current (R59)", () => {
    const bonus = [{ ...flat(5) }];
    expect(editResource(mp, { max: 10, value: 4 }, bonus, { field: "max", value: 25 })).toEqual({ max: 20, value: 25 });
    expect(editResource(mp, { max: 10, value: 4 }, [], { field: "value", value: 4 })).toBeNull();
  });
  it("level up grows max then restores; level down reverses growth and clamps (R46)", () => {
    expect(levelResourceChange(mp, { max: 10, value: 3 }, 1, 3)).toEqual({ max: 14, value: 14, maxDelta: 4 });
    expect(levelResourceChange(mp, { max: 14, value: 14 }, 3, 1)).toEqual({ max: 10, value: 10, maxDelta: -4 });
  });
  it("a level change keeps the current that item bonuses pay for, and a full restore fills the effective max", () => {
    const bonus = [{ ...flat(5) }];
    const keep = { ...mp, levelUp: { ...mp.levelUp, restore: "none" } };
    // Base 10 + 5 from items, current 14: going up must not cut current down to the base max.
    expect(levelResourceChange(keep, { max: 10, value: 14 }, 1, 2, bonus)).toEqual({ max: 12, value: 14, maxDelta: 2 });
    expect(levelResourceChange(mp, { max: 10, value: 3 }, 1, 2, bonus)).toEqual({ max: 12, value: 17, maxDelta: 2 });
    expect(levelResourceChange(keep, { max: 12, value: 17 }, 2, 1, bonus)).toEqual({ max: 10, value: 15, maxDelta: -2 });
  });
  it("current is clamped to 0..max with bonuses (R33)", () => {
    expect(resourceState(mp, { max: 10, value: 50 }, [])).toMatchObject({ value: 10, clamped: true });
  });
});
