// Board 82 (owner 2026-11-27): one player moves a shared item at a time; everyone sees who.
import { describe, it, expect } from "vitest";
import { tryClaim, sweep, createItemClaims, CLAIM_TTL } from "../src/services/item-claims.mjs";

describe("item claims", () => {
  it("first come first served; the holder can renew; it runs out on its own", () => {
    let m = new Map();
    const a = tryClaim(m, "k", "u1", 0);
    expect(a.ok).toBe(true);
    m = a.map;
    expect(tryClaim(m, "k", "u2", 100)).toMatchObject({ ok: false, by: "u1" });
    expect(tryClaim(m, "k", "u1", 100).ok).toBe(true);
    expect(tryClaim(m, "k", "u2", CLAIM_TTL + 1).ok).toBe(true);
  });
  it("sweep drops expired claims and claims of players who left", () => {
    const m = new Map([["a", { userId: "u1", until: 50 }], ["b", { userId: "u2", until: 500 }], ["c", { userId: "u3", until: 500 }]]);
    const r = sweep(m, 100, (id) => id !== "u3");
    expect([...r.map.keys()]).toEqual(["b"]);
    expect(r.changed).toBe(true);
  });
  it("on the GM: a second player is refused with the holder; release frees it; everyone is told", async () => {
    const handlers = {};
    const sent = [];
    let sender = "u1";
    const authority = { register: (op, fn) => { handlers[op] = fn; }, request: async (op, payload) => ({ ok: true, result: await handlers[op]({ payload, senderId: sender }) }) };
    const c = createItemClaims({ authority, socket: { emit: (_ch, msg) => sent.push(msg), on: () => {} }, channel: "x", getUser: () => ({ id: "gm", isActiveGM: true }), isActiveGM: () => true, env: { setInterval: () => 0, clearInterval: () => {} } });
    c.register();
    expect((await c.claim("Actor.p", "i1")).ok).toBe(true);
    sender = "u2";
    expect(await c.claim("Actor.p", "i1")).toMatchObject({ ok: false, by: "u1" });
    expect(c.holder("Actor.p", "i1")).toBe("u1");
    sender = "u1";
    await c.release("Actor.p", "i1");
    expect(c.holder("Actor.p", "i1")).toBeNull();
    expect(sent.every((m) => m.kind === "claims")).toBe(true);
    expect(sent.length).toBe(2);
  });
  it("a release before the GM answers the claim starts no renewal (no claim held forever)", async () => {
    let answer;
    const requests = [];
    const authority = { register: () => {}, request: (op) => { requests.push(op); return op === "item.claim" ? new Promise((r) => { answer = r; }) : Promise.resolve({ ok: true, result: { ok: true } }); } };
    const intervals = [];
    const c = createItemClaims({ authority, socket: { emit: () => {}, on: () => {} }, channel: "x", getUser: () => ({ id: "u1", isActiveGM: false }), isActiveGM: () => false, env: { setInterval: (fn) => { intervals.push(fn); return intervals.length; }, clearInterval: () => {} } });
    const pending = c.claim("Actor.p", "i1");
    await c.release("Actor.p", "i1");
    answer({ ok: true, result: { ok: true } });
    expect((await pending).ok).toBe(true);
    expect(intervals.length).toBe(0);
    expect(requests).toEqual(["item.claim", "item.release"]);
  });
});
