import { describe, it, expect, vi, beforeEach } from "vitest";
import { isHpDrop, setResourceValue } from "../src/ui/base/hp-drop.mjs";
import { setupFormulaContext } from "../src/ui/base/formula-context.mjs";

const config = { resources: [{ id: "hp", link: "hp" }, { id: "mp", link: "buxa" }] };

function rig({ on = true, hp = 10 } = {}) {
  const values = { hp, mp: 8 };
  const actor = { applyDamage: vi.fn(async (n) => { values.hp = Math.max(0, values.hp - Math.max(0, n - 3)); }) }; // DR 3
  const progression = {
    state: () => ({ resources: [{ id: "hp", value: values.hp, max: 20 }, { id: "mp", value: values.mp, max: 10 }] }),
    editResource: vi.fn(async (_a, id, _f, v) => { values[id] = v; return { ok: true }; })
  };
  const env = { game: { settings: { get: (_m, k) => (k === "hpDropIsDamage" ? on : undefined) } } };
  return { actor, progression, env, values };
}

describe("lowering HP by hand is a hit (owner 2026-12-05)", () => {
  beforeEach(() => setupFormulaContext({ registry: { get: (k) => (k === "progression" ? config : null) } }));

  it("isHpDrop: only a lower HP with the setting on", () => {
    expect(isHpDrop({ link: "hp", on: true, current: 10, value: 5, canDamage: true })).toBe(true);
    expect(isHpDrop({ link: "hp", on: true, current: 10, value: 12, canDamage: true })).toBe(false);
    expect(isHpDrop({ link: "hp", on: false, current: 10, value: 5, canDamage: true })).toBe(false);
    expect(isHpDrop({ link: "buxa", on: true, current: 10, value: 5, canDamage: true })).toBe(false);
    expect(isHpDrop({ link: "hp", on: true, current: 10, value: Number.NaN, canDamage: true })).toBe(false);
  });

  it("10 → 5 goes through applyDamage, so damage reduction applies", async () => {
    const r = rig();
    const res = await setResourceValue({ ...r, id: "hp", value: 5 });
    expect(r.actor.applyDamage).toHaveBeenCalledWith(5);
    expect(r.progression.editResource).not.toHaveBeenCalled();
    expect(res).toMatchObject({ ok: true, via: "damage", lost: 2 });
    expect(r.values.hp).toBe(8);
  });

  it("a drop fully absorbed reports no change (the sheet redraws the old number)", async () => {
    const r = rig();
    const res = await setResourceValue({ ...r, id: "hp", value: 8 });
    expect(res).toMatchObject({ via: "damage", changed: false, lost: 0 });
  });

  it("raising HP, other resources and the setting off set the value as typed", async () => {
    const up = rig();
    expect((await setResourceValue({ ...up, id: "hp", value: 15 })).via).toBe("set");
    expect(up.values.hp).toBe(15);
    const mp = rig();
    await setResourceValue({ ...mp, id: "mp", value: 2 });
    expect(mp.values.mp).toBe(2);
    expect(mp.actor.applyDamage).not.toHaveBeenCalled();
    const off = rig({ on: false });
    await setResourceValue({ ...off, id: "hp", value: 5 });
    expect(off.values.hp).toBe(5);
    expect(off.actor.applyDamage).not.toHaveBeenCalled();
  });
});
