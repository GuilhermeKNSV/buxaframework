// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { createDropTable } from "../src/ui/sheets/drop-table.mjs";
import { createKillCanvas } from "../src/integrations/kill-canvas.mjs";
import { makeEntry } from "../src/core/combat/drops.mjs";

const i18n = { localize: (k) => k, format: (k, d) => `${k}:${JSON.stringify(d)}`, has: () => true };

describe("drop table on the NPC sheet (M10-3)", () => {
  const entries = [{ ...makeEntry("e1", { name: "Fang", img: "f.webp", flags: { buxaframework: { item: { rarity: "epic" } } } }), min: 1, max: 3, weights: { on: false, list: [1, 1, 1] }, chance: 60 }];
  const kill = { drops: () => ({ entries, problems: [] }), setDrops: vi.fn(async () => ({ ok: true })) };
  const env = (isGM) => ({ game: { user: { isGM }, i18n }, foundry: { utils: { randomID: () => "new1" } } });
  it("shows only to the GM on NPCs, with chance, quantity range and destination", () => {
    const t = createDropTable({ env: env(true), kill });
    const c = t.context({ type: "npc", name: "Wolf" });
    expect(c.rows[0]).toMatchObject({ id: "e1", name: "Fang", chance: 60, qty: "1–3", dest: "BUXA.Drops.Dest.corpse" });
    expect(c.rows[0].color).toContain("epic");
    expect(t.context({ type: "character" })).toBeNull();
    expect(createDropTable({ env: env(false), kill }).context({ type: "npc" })).toBeNull();
  });
  it("adds a copy of the item and respects the capacity", async () => {
    const t = createDropTable({ env: env(true), kill, capacity: () => 2 });
    expect(await t.add({ type: "npc" }, { _id: "real", name: "Pelt" })).toBe(true);
    const saved = kill.setDrops.mock.calls[0][1];
    expect(saved).toHaveLength(2);
    expect(saved[1]).toMatchObject({ id: "new1", item: { name: "Pelt" } });
    expect(saved[1].item._id).toBeUndefined();
    const full = createDropTable({ env: env(true), kill, capacity: () => 1 });
    expect(await full.add({ type: "npc" }, { name: "Pelt" })).toBe(false);
  });
});

describe("KILL button and corpse double-click (M10-3)", () => {
  function setup({ state = "kill", hp = 0 } = {}) {
    const hooks = {};
    const orig = vi.fn();
    const proto = { _onClickLeft2: orig };
    const docState = { s: state };
    const token = { id: "T1", name: "Wolf", x: 100, y: 100, w: 100, h: 100, visible: true, scene: {}, document: { id: "T1", parent: { id: "S1" } },
      actor: { type: "npc", system: { attributes: { hp: { value: hp, max: 10 } } }, testUserPermission: () => false } };
    const env = {
      document, game: { user: { isGM: true }, i18n },
      canvas: { clientCoordinatesFromCanvas: (p) => p, canvasCoordinatesFromClient: (p) => p, tokens: { placeables: [token] } },
      CONFIG: { Token: { objectClass: { prototype: proto } } },
      Hooks: { on: (n, f) => { hooks[n] = f; } }
    };
    const kill = { state: () => docState.s, kill: vi.fn(async () => { docState.s = "loot"; return { ok: true, corpse: 1, ground: 0 }; }) };
    const openCorpse = vi.fn();
    const ui = createKillCanvas({ env, kill, openCorpse, notify: { info: vi.fn(), warn: vi.fn() }, hover: true });
    ui.start();
    return { ui, hooks, token, kill, openCorpse, proto, docState, orig };
  }
  it("board 72 A: the token card asks what to offer and runs it (kill, then loot opens the corpse)", async () => {
    const w = setup();
    expect(w.ui.stateFor(w.token)).toBe("kill");
    expect((await w.ui.run(w.token)).ok).toBe(true);
    expect(w.kill.kill).toHaveBeenCalledWith({ sceneId: "S1", tokenId: "T1" });
    expect(w.ui.stateFor(w.token)).toBe("loot");
    expect(await w.ui.run(w.token)).toEqual({ ok: true, opened: true });
    expect(w.openCorpse).toHaveBeenCalledOnce();
    expect(setup({ hp: 5 }).ui.stateFor(setup({ hp: 5 }).token)).toBeNull();
  });
  it("hovering an NPC at 0 HP shows KILL above it; pressing kills and turns it to LOOT", async () => {
    const w = setup();
    w.hooks.hoverToken(w.token, true);
    const btn = document.querySelector(".bxf-killbtn");
    expect(btn.textContent).toBe("BUXA.Kill.kill");
    expect(btn.style.left).toBe("150px");
    await w.ui.press();
    expect(w.kill.kill).toHaveBeenCalledWith({ sceneId: "S1", tokenId: "T1" });
    expect(btn.textContent).toBe("BUXA.Kill.loot");
    await w.ui.press();
    expect(w.openCorpse).toHaveBeenCalledOnce();
    w.hooks.canvasTearDown();
    expect(document.querySelector(".bxf-killbtn")).toBeNull();
  });
  it("a kill that throws from the hover button does not lock the token card's Kill", async () => {
    const w = setup();
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    w.kill.kill.mockRejectedValueOnce(new Error("socket down"));
    w.hooks.hoverToken(w.token, true);
    await w.ui.press();
    expect(document.querySelector(".bxf-killbtn").classList.contains("is-busy")).toBe(false);
    expect((await w.ui.run(w.token)).ok).toBe(true);
    err.mockRestore();
    w.hooks.canvasTearDown();
  });
  it("a living NPC shows nothing; the button lingers then hides", async () => {
    vi.useFakeTimers();
    const w = setup({ hp: 5 });
    w.hooks.hoverToken(w.token, true);
    expect(document.querySelector(".bxf-killbtn")).toBeNull();
    w.token.actor.system.attributes.hp.value = 0;
    w.hooks.hoverToken(w.token, true);
    w.hooks.hoverToken(w.token, false);
    expect(document.querySelector(".bxf-killbtn")).not.toBeNull();
    vi.advanceTimersByTime(800);
    expect(document.querySelector(".bxf-killbtn")).toBeNull();
    vi.useRealTimers();
  });
  it("double-clicking a corpse opens it instead of the sheet; anything else keeps Foundry's behaviour", () => {
    const w = setup({ state: "loot" });
    w.proto._onClickLeft2.call(w.token, { stopPropagation() {} });
    expect(w.openCorpse).toHaveBeenCalledOnce();
    expect(w.orig).not.toHaveBeenCalled();
    w.docState.s = "kill";
    w.proto._onClickLeft2.call(w.token, {});
    expect(w.orig).toHaveBeenCalledOnce();
    expect(w.ui.corpseAt(150, 150)).toBeNull();
    w.docState.s = "loot";
    expect(w.ui.corpseAt(150, 150)).toBe(w.token);
    expect(w.ui.corpseAt(10, 10)).toBeNull();
  });
});
