import { describe, it, expect, vi } from "vitest";
import { installDropGuard } from "../src/ui/sheets/item-drop-guard.mjs";

function setup({ isGM = false } = {}) {
  const hooks = {};
  const a = { uuid: "Actor.a", documentName: "Actor", isOwner: true };
  const b = { uuid: "Actor.b", documentName: "Actor", isOwner: true };
  const sword = { uuid: "Actor.a.Item.s", parent: a };
  const env = {
    Hooks: { on: (n, fn) => { hooks[n] = fn; } },
    game: { user: { isGM }, i18n: { localize: (k) => k } },
    foundry: { utils: { fromUuidSync: (u) => (u === sword.uuid ? sword : null) } }
  };
  const transfers = { give: vi.fn(async () => ({ ok: true })) };
  installDropGuard({ env, transfers });
  return { drop: hooks.dropActorSheetData, transfers, a, b, sword };
}
const dnd5eSheet = { options: { classes: ["dnd5e2", "sheet", "actor"] } };

describe("no copies between actors on non-Buxa sheets (2026-11-22)", () => {
  it("a player's drag from one actor to another moves the item through the GM instead of copying it", () => {
    const { drop, transfers, b, sword } = setup();
    expect(drop(b, dnd5eSheet, { type: "Item", uuid: sword.uuid })).toBe(false);
    expect(transfers.give).toHaveBeenCalledWith({ itemUuid: sword.uuid, targetUuid: b.uuid });
  });
  it("left alone: the GM, Buxa sheets, the same actor, world or compendium items", () => {
    const gm = setup({ isGM: true });
    expect(gm.drop(gm.b, dnd5eSheet, { type: "Item", uuid: gm.sword.uuid })).toBeUndefined();
    const p = setup();
    expect(p.drop(p.b, { options: { classes: ["bxf", "bxf-actor-sheet"] } }, { type: "Item", uuid: p.sword.uuid })).toBeUndefined();
    expect(p.drop(p.a, dnd5eSheet, { type: "Item", uuid: p.sword.uuid })).toBeUndefined();
    expect(p.drop(p.b, dnd5eSheet, { type: "Item", uuid: "Item.world" })).toBeUndefined();
    expect(p.transfers.give).not.toHaveBeenCalled();
  });
});
