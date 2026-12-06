import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { defaultHotbar, readHotbar, applyAction, slotsOf, placesOf, tabCount } from "../src/core/hotbar/hotbar.mjs";

const A = "Actor.a";
const run = (h, ...acts) => acts.reduce((cur, a) => { const r = applyAction(cur, a); return r.ok ? r.value : cur; }, h);

describe("hotbar data (M8, hotbar-hud R6, R13–R16, I1–I7)", () => {
  it("defaults: off, 3 tabs, 1 × 10, gold (R38)", () => {
    expect(readHotbar(undefined)).toMatchObject({ enabled: false, rows: 1, cols: 10, accent: "#bc965b", active: "t1" });
    expect(readHotbar({ schemaVersion: 1, rows: "3", cols: true }).rows).toBe(1);
  });

  it("assign, move (swap), remove; lock blocks them, not tab switching (R14)", () => {
    let h = run(defaultHotbar(), { type: "assign", actor: A, tab: "t1", key: "0,0", itemId: "sword" }, { type: "assign", actor: A, tab: "t1", key: "0,1", itemId: "pot" });
    h = run(h, { type: "move", actor: A, from: { tab: "t1", key: "0,0" }, to: { tab: "t1", key: "0,1" } });
    expect(h.bindings[A].t1).toEqual({ "0,0": "pot", "0,1": "sword" });
    h = run(h, { type: "lock", on: true });
    expect(applyAction(h, { type: "remove", actor: A, tab: "t1", key: "0,0" }).reason).toBe("locked");
    expect(applyAction(h, { type: "tab", tab: "t2" }).ok).toBe(true);
  });

  it("add: no duplicates, active tab first, reports full, turns the bar on (R13, R41)", () => {
    let h = run(defaultHotbar(), { type: "grid", rows: 1, cols: 4 });
    for (const id of ["a", "b", "c", "d"]) h = run(h, { type: "add", actor: A, itemId: id });
    expect(h.enabled).toBe(true);
    expect(applyAction(h, { type: "add", actor: A, itemId: "a" }).reason).toBe("already");
    const r = applyAction(h, { type: "add", actor: A, itemId: "e" });
    expect(r.placed.tab).toBe("t2");
  });

  it("shrinking then growing the grid returns every shortcut to its place (I2)", () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 3 }), fc.integer({ min: 0, max: 13 }), fc.integer({ min: 1, max: 4 }), fc.integer({ min: 4, max: 14 }), (r, c, rows, cols) => {
      let h = run(defaultHotbar(), { type: "grid", rows: 4, cols: 14 }, { type: "assign", actor: A, tab: "t1", key: `${r},${c}`, itemId: "x" });
      h = run(h, { type: "grid", rows, cols }, { type: "grid", rows: 4, cols: 14 });
      return slotsOf(h, A).find((s) => s.itemId === "x")?.key === `${r},${c}`;
    }));
  });

  it("refuses blank, boolean and non-numeric sizes (I6); tabs: max, last one stays, delete counts shortcuts", () => {
    for (const bad of ["", true, "3", 2.5, 0, 15]) expect(applyAction(defaultHotbar(), { type: "grid", rows: 1, cols: bad }).ok).toBe(false);
    let h = run(defaultHotbar(), { type: "assign", actor: A, tab: "t2", key: "0,0", itemId: "a" }, { type: "assign", actor: "Actor.b", tab: "t2", key: "0,1", itemId: "b" });
    expect(tabCount(h, "t2")).toBe(2);
    h = run(h, { type: "removeTab", tab: "t2" });
    expect(h.bindings).toEqual({});
    h = run(h, { type: "removeTab", tab: "t1" });
    expect(applyAction(h, { type: "removeTab", tab: "t3" }).reason).toBe("last-tab");
    for (let i = 0; i < 20; i++) h = run(h, { type: "addTab" });
    expect(h.tabs).toHaveLength(12);
  });

  it("remove by item clears it from every tab (R36); places are per actor (I7)", () => {
    let h = run(defaultHotbar(), { type: "assign", actor: A, tab: "t1", key: "0,0", itemId: "a" }, { type: "assign", actor: A, tab: "t3", key: "0,2", itemId: "a" }, { type: "assign", actor: "Actor.b", tab: "t1", key: "0,0", itemId: "a" });
    h = run(h, { type: "remove", actor: A, itemId: "a" });
    expect(placesOf(h, A, "a")).toEqual([]);
    expect(placesOf(h, "Actor.b", "a")).toHaveLength(1);
  });
});

import { createHotbarStore } from "../src/services/hotbar.mjs";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

describe("hotbar store (R20, I3, I4)", () => {
  it("rapid actions all land, in order; the view shows pending ones at once", async () => {
    const logger = silentLogger();
    const user = makeDoc({ flags: {} }, { uuid: "User.u" });
    const gateway = createWriteGateway({ moduleId: "buxaframework", deleteOperator: () => new ForcedDeletion(), logger });
    const store = createHotbarStore({ gateway, user: () => user, logger });
    const all = ["a", "b", "c", "d", "e"].map((id) => store.act({ type: "add", actor: A, itemId: id }));
    expect(Object.keys(store.view().bindings[A].t1)).toHaveLength(5);
    const results = await Promise.all(all);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(readHotbar(user._source.flags.buxaframework.hotbar).bindings[A].t1).toEqual({ "0,0": "a", "0,1": "b", "0,2": "c", "0,3": "d", "0,4": "e" });
  });

  it("a failed write reports and keeps the stored state plus later actions", async () => {
    const logger = silentLogger();
    const user = makeDoc({ flags: {} }, { uuid: "User.u", fail: true });
    const gateway = createWriteGateway({ moduleId: "buxaframework", deleteOperator: () => new ForcedDeletion(), logger });
    const errors = [];
    const store = createHotbarStore({ gateway, user: () => user, onError: (r) => errors.push(r), logger });
    const r = await store.act({ type: "add", actor: A, itemId: "a" });
    expect(r.ok).toBe(false);
    expect(errors.length).toBe(1);
    expect(store.view().bindings).toEqual({});
  });

  it("a listener that throws does not stall the queue: later actions still land", async () => {
    const logger = silentLogger();
    const user = makeDoc({ flags: {} }, { uuid: "User.u" });
    const gateway = createWriteGateway({ moduleId: "buxaframework", deleteOperator: () => new ForcedDeletion(), logger });
    let calls = 0;
    const onChange = () => { if (++calls === 2) throw new Error("redraw"); };
    const store = createHotbarStore({ gateway, user: () => user, onChange, logger });
    const first = store.act({ type: "add", actor: A, itemId: "a" });
    const second = store.act({ type: "add", actor: A, itemId: "b" });
    const settled = await Promise.race([Promise.all([first, second]), new Promise((r) => setTimeout(() => r("stuck"), 200))]);
    expect(settled).not.toBe("stuck");
    expect(store.pendingCount()).toBe(0);
    expect(readHotbar(user._source.flags.buxaframework.hotbar).bindings[A].t1).toEqual({ "0,0": "a", "0,1": "b" });
  });
});
