import { describe, it, expect } from "vitest";
import { defaultOpening, openingOf, validateOpening, decideOpen, findKey, keyOutcome } from "../src/core/storage/opening.mjs";
import { canUse } from "../src/core/items/uses.mjs";

const errs = (o) => { const out = []; validateOpening(o, (f, m) => out.push(`${f}: ${m}`)); return out; };
const ctx = (over = {}) => ({ isGM: false, isHolder: false, userId: "u1", isOwner: false, inReach: true, unlocked: false, ...over });
const key = { uuid: "Item.key", name: "Rusty Iron Key", match: "item" };

describe("opening rules (board 27)", () => {
  it("missing rules mean anyone in reach, no key; bad rules are named", () => {
    expect(openingOf(undefined)).toEqual(defaultOpening());
    expect(errs(defaultOpening())).toEqual([]);
    expect(errs({ ...defaultOpening(), who: "all" })[0]).toMatch(/who/);
    expect(errs({ ...defaultOpening(), key: { uuid: "", name: "x", match: "item" } })[0]).toMatch(/key/);
    expect(errs({ ...defaultOpening(), then: "turn", turnInto: null })[0]).toMatch(/turnInto/);
  });

  it("GM and the holder always open; players need reach and the right rule", () => {
    const gm = { ...defaultOpening(), who: "gm", key };
    expect(decideOpen(gm, ctx({ isGM: true }))).toEqual({ ok: true, needKey: false });
    expect(decideOpen(gm, ctx({ isHolder: true }))).toEqual({ ok: true, needKey: false });
    expect(decideOpen(gm, ctx()).reason).toBe("gm-only");
    expect(decideOpen({ ...defaultOpening(), who: "owner" }, ctx()).reason).toBe("not-owner");
    expect(decideOpen({ ...defaultOpening(), who: "owner" }, ctx({ isOwner: true })).ok).toBe(true);
    expect(decideOpen({ ...defaultOpening(), who: "players", players: ["u2"] }, ctx()).reason).toBe("not-chosen");
    expect(decideOpen(defaultOpening(), ctx({ inReach: false })).reason).toBe("too-far");
  });

  it("a key is needed until unlocked when 'once', every time otherwise", () => {
    const o = { ...defaultOpening(), key };
    expect(decideOpen(o, ctx()).needKey).toBe(true);
    expect(decideOpen(o, ctx({ unlocked: true })).needKey).toBe(false);
    expect(decideOpen({ ...o, once: false }, ctx({ unlocked: true })).needKey).toBe(true);
  });

  it("finds the key by item or by name; broken or empty keys don't open", () => {
    const o = { ...defaultOpening(), key };
    const copy = { id: "a", name: "Other name", origin: "Item.key", broken: false };
    expect(findKey(o, [copy]).item.id).toBe("a");
    expect(findKey(o, [{ ...copy, origin: "Item.x" }]).reason).toBe("no-key");
    expect(findKey({ ...o, key: { ...key, match: "name" } }, [{ id: "b", name: " rusty iron KEY ", origin: null }]).item.id).toBe("b");
    expect(findKey(o, [{ ...copy, broken: true }]).reason).toBe("key-broken");
    const charged = { ...o, then: "charge" };
    expect(findKey(charged, [{ ...copy, charges: { limited: true, remaining: 0 } }]).reason).toBe("key-empty");
    expect(findKey(charged, [{ ...copy, charges: { limited: true, remaining: 0 } }, { ...copy, id: "c", charges: { limited: true, remaining: 1 } }]).item.id).toBe("c");
  });

  it("what happens to the key", () => {
    const item = { charges: { limited: true } };
    expect(keyOutcome({ then: "stays" }, item).kind).toBe("none");
    expect(keyOutcome({ then: "charge" }, item).kind).toBe("charge");
    expect(keyOutcome({ then: "charge" }, { charges: { limited: false } }).kind).toBe("none");
    expect(keyOutcome({ then: "break" }, item).kind).toBe("break");
    expect(keyOutcome({ then: "turn", turnInto: { uuid: "Item.bent", name: "Bent Key" } }, item)).toEqual({ kind: "turn", into: { uuid: "Item.bent", name: "Bent Key" } });
    expect(keyOutcome({ then: "consume" }, item).kind).toBe("consume");
    expect(keyOutcome({ then: "consume" }, null).kind).toBe("none");
  });

  it("a broken item can't be used", () => {
    expect(canUse({ rules: {}, usageFlag: null, owned: true, quantity: 1, broken: true }).reason).toBe("broken");
  });
});
