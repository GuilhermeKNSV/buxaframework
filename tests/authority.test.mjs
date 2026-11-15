import { describe, it, expect, vi } from "vitest";
import { createAuthority, AuthorityRejection, AUTHORITY_ERRORS } from "../src/services/authority.mjs";
import { makeSocketHub, silentLogger } from "./stubs.mjs";

let counter = 0;
function makeWorld({ gmOnline = true } = {}) {
  const hub = makeSocketHub();
  const users = { gm: { id: "gm", isGM: true, isActiveGM: gmOnline }, p1: { id: "p1", isGM: false, isActiveGM: false } };
  const client = (userId) => {
    const a = createAuthority({
      socket: hub.connect(userId),
      channel: "module.buxaframework",
      getUser: () => users[userId],
      getActiveGM: () => (gmOnline ? users.gm : null),
      newId: () => `r${++counter}`,
      logger: silentLogger(),
      timeoutMs: 50
    });
    a.start();
    return a;
  };
  return { gm: client("gm"), player: client("p1") };
}

describe("authority channel", () => {
  it("player request runs on the GM with the trusted sender id", async () => {
    const { gm, player } = makeWorld();
    const seen = vi.fn(({ payload, senderId }) => ({ echoed: payload.x, senderId }));
    gm.register("test.echo", seen);
    player.register("test.echo", () => { throw new Error("must not run on the player"); });
    const res = await player.request("test.echo", { x: 7, senderId: "forged" });
    expect(res).toEqual({ ok: true, result: { echoed: 7, senderId: "p1" } });
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("the GM runs its own requests locally", async () => {
    const { gm } = makeWorld();
    gm.register("op", () => 1);
    expect(await gm.request("op", {})).toEqual({ ok: true, result: 1 });
  });

  it("refuses when no GM is online", async () => {
    const { player } = makeWorld({ gmOnline: false });
    expect(await player.request("op", {})).toEqual({ ok: false, error: AUTHORITY_ERRORS.NO_GM });
  });

  it("returns rejections with their message and hides internal errors", async () => {
    const { gm, player } = makeWorld();
    gm.register("deny", () => { throw new AuthorityRejection("Too far away."); });
    gm.register("crash", () => { throw new Error("internal detail"); });
    expect(await player.request("deny", {})).toEqual({ ok: false, error: AUTHORITY_ERRORS.REJECTED, message: "Too far away." });
    expect(await player.request("crash", {})).toEqual({ ok: false, error: AUTHORITY_ERRORS.FAILED });
  });

  it("only the GM that was asked can answer a request (a forged answer from a player is ignored)", async () => {
    const hub = makeSocketHub();
    const users = { gm: { id: "gm", isActiveGM: true }, p1: { id: "p1", isActiveGM: false }, p2: { id: "p2", isActiveGM: false } };
    const player = createAuthority({ socket: hub.connect("p1"), channel: "c", getUser: () => users.p1, getActiveGM: () => users.gm, newId: () => "fixed", logger: silentLogger(), timeoutMs: 50 });
    player.start();
    const gmSocket = hub.connect("gm");
    const p2Socket = hub.connect("p2");
    gmSocket.on("c", (msg) => { if (msg.kind === "request") setTimeout(() => gmSocket.emit("c", { kind: "response", requestId: msg.requestId, response: { ok: false, error: "rejected", message: "no" } }, { recipients: ["p1"] }), 10); });
    p2Socket.on("c", () => {});
    const pending = player.request("op", {});
    p2Socket.emit("c", { kind: "response", requestId: "fixed", response: { ok: true, result: "forged" } }, { recipients: ["p1"] });
    expect(await pending).toEqual({ ok: false, error: "rejected", message: "no" });
  });

  it("times out instead of hanging and leaves nothing pending", async () => {
    const { player } = makeWorld();
    const res = await player.request("never.answered.unknown", {});
    expect(res.ok).toBe(false);
    expect(player.pendingCount()).toBe(0);
  });

  it("only the GM that was asked can answer (bug hunt 2026-11-15: a forged response was accepted)", async () => {
    const listeners = [];
    const sent = [];
    const a = createAuthority({
      socket: { on: (_c, fn) => listeners.push(fn), emit: (_c, msg) => sent.push(msg) },
      channel: "module.buxaframework", getUser: () => ({ id: "p1", isActiveGM: false }), getActiveGM: () => ({ id: "gm" }),
      newId: () => "fixed", logger: silentLogger(), timeoutMs: 50
    });
    a.start();
    const pending = a.request("loot.take", {});
    listeners[0]({ kind: "response", requestId: "fixed", response: { ok: true, result: "forged" } }, "p2");
    await Promise.resolve();
    listeners[0]({ kind: "response", requestId: "fixed", response: { ok: true, result: "real" } }, "gm");
    expect(await pending).toEqual({ ok: true, result: "real" });
  });

  it("a request the socket cannot send fails at once instead of throwing", async () => {
    const a = createAuthority({
      socket: { on: () => {}, emit: () => { throw new Error("socket closed"); } },
      channel: "module.buxaframework", getUser: () => ({ id: "p1", isActiveGM: false }), getActiveGM: () => ({ id: "gm" }),
      newId: () => "x", logger: silentLogger(), timeoutMs: 50
    });
    expect(await a.request("op", {})).toEqual({ ok: false, error: AUTHORITY_ERRORS.FAILED });
    expect(a.pendingCount()).toBe(0);
  });
});
