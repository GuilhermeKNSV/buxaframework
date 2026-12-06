import { describe, it, expect, vi } from "vitest";
import { createLifecycle } from "../src/services/lifecycle.mjs";
import { createEventBus } from "../src/services/events.mjs";
import { runTransaction } from "../src/services/transactions.mjs";
import { createSettingsRegistry } from "../src/services/settings-registry.mjs";
import { SETTING_DEFINITIONS } from "../src/data/settings.mjs";
import { makeSettings, silentLogger } from "./stubs.mjs";

describe("lifecycle (leak guard)", () => {
  const fakeEnv = () => {
    const timers = new Set();
    let id = 0;
    const add = () => { const n = ++id; timers.add(n); return n; };
    return {
      timers,
      setTimeout: add, clearTimeout: (n) => timers.delete(n),
      setInterval: add, clearInterval: (n) => timers.delete(n),
      requestAnimationFrame: add, cancelAnimationFrame: (n) => timers.delete(n)
    };
  };

  it("disposing a scope removes every listener, timer and frame it owns", () => {
    const env = fakeEnv();
    const lc = createLifecycle({ env });
    const target = new EventTarget();
    const fn = vi.fn();
    const s = lc.scope("sheet");
    s.listen(target, "x", fn);
    s.timeout(() => {}, 100);
    s.interval(() => {}, 100);
    s.frame(() => {});
    const custom = vi.fn();
    s.add(custom);
    expect(s.size).toBe(5);
    s.dispose();
    target.dispatchEvent(new Event("x"));
    expect(fn).not.toHaveBeenCalled();
    expect(custom).toHaveBeenCalledOnce();
    expect(env.timers.size).toBe(0);
    expect(lc.report()).toEqual([]);
  });

  it("anything added after dispose is released immediately", () => {
    const lc = createLifecycle({ env: fakeEnv() });
    const s = lc.scope("x");
    s.dispose();
    const d = vi.fn();
    s.add(d);
    expect(d).toHaveBeenCalledOnce();
  });
});

describe("event bus", () => {
  it("isolates a failing listener and unsubscribes cleanly", () => {
    const logger = silentLogger();
    const bus = createEventBus({ logger });
    const good = vi.fn();
    const off = bus.on("a", () => { throw new Error("boom"); });
    bus.on("a", good);
    bus.emit("a", 1);
    expect(good).toHaveBeenCalledWith(1);
    expect(logger.calls.error).toHaveLength(1);
    off();
    expect(bus.count()).toBe(1);
  });
});

describe("transactions", () => {
  it("undoes completed steps in reverse when a step fails", async () => {
    const order = [];
    const res = await runTransaction("move", [
      { name: "a", run: () => order.push("run a"), undo: () => order.push("undo a") },
      { name: "b", run: () => order.push("run b"), undo: () => order.push("undo b") },
      { name: "c", run: () => { throw new Error("nope"); } }
    ]);
    expect(res).toMatchObject({ ok: false, failedStep: "c", rolledBack: true });
    expect(order).toEqual(["run a", "run b", "undo b", "undo a"]);
  });

  it("records an unfinished rollback in the journal", async () => {
    const journal = { record: vi.fn() };
    const res = await runTransaction("move", [
      { name: "a", run: () => 1, undo: () => { throw new Error("cannot undo"); } },
      { name: "b", run: () => { throw new Error("fail"); } }
    ], { journal });
    expect(res).toMatchObject({ ok: false, rolledBack: false, unresolved: ["a"] });
    expect(journal.record).toHaveBeenCalledWith(expect.objectContaining({ transaction: "move", unresolved: ["a"] }));
  });

  it("still returns the failure result when the journal write throws", async () => {
    const journal = { record: vi.fn(async () => { throw new Error("journal down"); }) };
    const logger = { warn: vi.fn(), error: vi.fn() };
    const res = await runTransaction("move", [
      { name: "a", run: () => 1, undo: () => { throw new Error("cannot undo"); } },
      { name: "b", run: () => { throw new Error("fail"); } }
    ], { journal, logger });
    expect(res).toMatchObject({ ok: false, failedStep: "b", rolledBack: false, unresolved: ["a"] });
    expect(logger.error).toHaveBeenCalledTimes(2);
  });
});

describe("settings registry", () => {
  const make = (initial) => {
    const settings = makeSettings(initial);
    const registry = createSettingsRegistry({ settings, moduleId: "buxaframework", definitions: SETTING_DEFINITIONS, logger: silentLogger() });
    registry.register();
    return { settings, registry };
  };

  it("reads legacy (unversioned) data as the default and never writes", () => {
    const { settings, registry } = make({ journal: { old: "legacy shape" } });
    expect(registry.get("journal")).toEqual({ schemaVersion: 1, entries: [] });
    expect(registry.safeMode).toBe(false);
    expect(settings.writes).toBe(0);
  });

  it("enters safe mode on damaged current-version data, without writing", () => {
    const { settings, registry } = make({ journal: { schemaVersion: 1, entries: "broken" } });
    expect(registry.get("journal").entries).toEqual([]);
    expect(registry.safeMode).toBe(true);
    expect(settings.writes).toBe(0);
  });

  it("skips no-op sets and stamps the schema version", async () => {
    const { settings, registry } = make();
    expect(await registry.set("journal", { entries: [] })).toMatchObject({ changed: false });
    await registry.set("journal", { entries: [{ a: 1 }] });
    expect(settings.store.get("journal")).toEqual({ entries: [{ a: 1 }], schemaVersion: 1 });
    expect(settings.writes).toBe(1);
  });

  it("returns frozen values so callers cannot edit settings in place", () => {
    const { registry } = make();
    expect(Object.isFrozen(registry.get("journal"))).toBe(true);
  });
});
