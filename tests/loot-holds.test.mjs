import { describe, it, expect } from "vitest";
import { applyHold, liveHold, firstClaim, HOLD_TTL } from "../src/core/loot/holds.mjs";
import { createLootShare } from "../src/integrations/loot-share.mjs";
import { makeSocketHub } from "./stubs.mjs";
import { tickerTween } from "../src/integrations/loot-canvas.mjs";

describe("ground item animations", () => {
  it("a 'collected' animation stops without touching a sprite destroyed mid-way (scene closed)", async () => {
    const fns = new Set();
    const ticker = { add: (f) => fns.add(f), remove: (f) => fns.delete(f) };
    let time = 0;
    const sprite = { destroyed: false, steps: 0 };
    const done = tickerTween(ticker, 100, () => { if (sprite.destroyed) throw new Error("touched"); sprite.steps++; }, { alive: () => !sprite.destroyed, now: () => time });
    time = 50; for (const f of [...fns]) f();
    sprite.destroyed = true;
    time = 80; for (const f of [...fns]) f();
    await done;
    expect(sprite.steps).toBe(1);
    expect(fns.size).toBe(0);
  });
});

const m = (op, more = {}) => ({ kind: "loot-hold", op, sceneId: "S", recordId: "r1", name: "Aria", color: "#f00", at: 100, x: 10, y: 20, ...more });

describe("shared drag of ground items (owner 2026-11-14)", () => {
  it("a hold, its moves and its release", () => {
    let h = applyHold(new Map(), m("hold"), "u1", 1000);
    expect(liveHold(h, "r1", 1000)).toMatchObject({ userId: "u1", name: "Aria", x: 10, y: 20, onBoard: true });
    h = applyHold(h, m("move", { x: 50, y: 60, onBoard: false }), "u1", 1100);
    expect(liveHold(h, "r1", 1100)).toMatchObject({ x: 50, y: 60, onBoard: false, at: 100 });
    h = applyHold(h, m("release"), "u2", 1200);
    expect(liveHold(h, "r1", 1200)).not.toBeNull();
    h = applyHold(h, m("release"), "u1", 1200);
    expect(liveHold(h, "r1", 1200)).toBeNull();
  });
  it("one holder: a later grab or a stranger's move changes nothing; the earlier grab wins a race", () => {
    let h = applyHold(new Map(), m("hold", { at: 100 }), "u1", 1000);
    h = applyHold(h, m("hold", { at: 200, name: "Borin" }), "u2", 1010);
    expect(liveHold(h, "r1", 1010).userId).toBe("u1");
    h = applyHold(h, m("move", { x: 999 }), "u2", 1020);
    expect(liveHold(h, "r1", 1020).x).toBe(10);
    h = applyHold(h, m("hold", { at: 50, name: "Borin" }), "u2", 1030);
    expect(liveHold(h, "r1", 1030).userId).toBe("u2");
    expect(firstClaim({ userId: "b", at: 5 }, { userId: "a", at: 5 }).userId).toBe("a");
  });
  it("a holder who goes quiet lets go; junk is ignored", () => {
    const h = applyHold(new Map(), m("hold"), "u1", 1000);
    expect(liveHold(h, "r1", 1000 + HOLD_TTL + 1)).toBeNull();
    expect(applyHold(h, { kind: "other" }, "u1", 1).size).toBe(1);
    expect(applyHold(new Map(), m("hold", { recordId: 5 }), "u1", 1).size).toBe(0);
  });
});

describe("shared drag between two players' screens", () => {
  const tick = () => new Promise((r) => setTimeout(r, 0));
  function client(hub, id, name, lost) {
    const env = { game: { user: { id, name, color: { css: "#123456" } }, socket: hub.connect(id) }, canvas: { scene: { id: "S" } }, requestAnimationFrame: () => 1, setTimeout: () => 0 };
    const share = createLootShare({ env, channel: "c", spriteOf: () => null, onLost: lost });
    share.start();
    return share;
  }
  it("the other player sees who holds it and cannot grab it; a release frees it; a lost race ends the later drag", async () => {
    const hub = makeSocketHub();
    const lost = [];
    const a = client(hub, "u1", "Aria", (id, n) => lost.push(["a", n]));
    const b = client(hub, "u2", "Borin", (id, n) => lost.push(["b", n]));
    const rec = { id: "r1", x: 0, y: 0, size: 50 };
    expect(a.hold(rec)).toEqual({ ok: true });
    await tick();
    expect(b.heldBy("r1")).toMatchObject({ name: "Aria" });
    expect(b.hold(rec)).toEqual({ ok: false, name: "Aria" });
    a.release(rec);
    await tick();
    expect(b.heldBy("r1")).toBeNull();
    // Both grab before hearing each other: the earlier claim stays, the other drag ends.
    const r2 = { id: "r2", x: 0, y: 0, size: 50 };
    const now = Date.now;
    Date.now = () => 1000; a.hold(r2);
    Date.now = () => 2000; b.hold(r2);
    Date.now = now;
    await tick();
    expect(lost).toEqual([["b", "Aria"]]);
  });
  it("an invisible item another player let go of stays hidden for players (faint for the GM)", async () => {
    const hub = makeSocketHub();
    const a = client(hub, "u1", "Aria", () => {});
    const sprite = (rec) => ({ rec, box: { destroyed: false, visible: false, alpha: 0.9, x: 5, y: 5, position: { set() {} } } });
    const watcher = (id, isGM, s) => {
      const env = { game: { user: { id, name: id, isGM }, socket: hub.connect(id) }, canvas: { scene: { id: "S" } }, requestAnimationFrame: () => 1, setTimeout: (fn) => fn() };
      createLootShare({ env, channel: "c", spriteOf: () => s }).start();
    };
    const rec = { id: "r9", x: 0, y: 0, size: 50, invisible: true };
    const player = sprite(rec);
    const gm = sprite(rec);
    watcher("u2", false, player);
    watcher("g1", true, gm);
    a.hold(rec);
    await tick();
    a.release(rec);
    await tick();
    expect([player.box.alpha, gm.box.alpha]).toEqual([0, 0.45]);
  });
});
