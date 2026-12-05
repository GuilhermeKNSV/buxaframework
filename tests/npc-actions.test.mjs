import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import Handlebars from "handlebars";
import { readAction, isOwnAction, newActionData, shownMark, actionRows, applyOnce, bonusText, ACTION_VERSION } from "../src/core/items/actions.mjs";
import { defaultItemRules } from "../src/core/items/rules.mjs";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { createInventory } from "../src/services/inventory.mjs";
import { defaultInventoryConfig } from "../src/core/inventory/board.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

const M = "buxaframework";
const die = (o = {}) => ({ id: "d1", name: "Hit", label: "", mode: "fixed", count: 1, faces: 20, modifier: { kind: "none" }, bonus: 3, rollMode: "normal", ...o });

describe("NPC actions (board 110 A)", () => {
  it("the Actions part always draws one element, also on sheets without actions (Foundry refuses an empty part)", () => {
    const hb = Handlebars.create();
    hb.registerHelper("localize", (k) => k);
    const tpl = hb.compile(readFileSync(new URL("../templates/actor/actions.hbs", import.meta.url), "utf8"));
    for (const ctx of [{}, { actions: { gm: true, rows: [], empty: "none" } }]) {
      const html = tpl(ctx).trim();
      expect(html.startsWith("<div class=\"bxf-ps__part\">")).toBe(true);
      expect(html.endsWith("</div>")).toBe(true);
    }
  });
  it("a new action is a feature with empty Buxa rules, marked as the NPC's own", () => {
    const d = newActionData("Shoot arrow", M);
    expect(d).toMatchObject({ name: "Shoot arrow", type: "feat" });
    expect(isOwnAction(d.flags[M])).toBe(true);
    expect(d.flags[M].item).toEqual(defaultItemRules());
  });
  it("reads only its own version; a shown real item is not 'own'", () => {
    expect(readAction({ action: { schemaVersion: 99, own: true } })).toBeNull();
    expect(readAction({ action: shownMark(true) })).toEqual({ own: false });
    expect(shownMark(false)).toBeNull();
    expect(isOwnAction({ action: { schemaVersion: ACTION_VERSION, own: false } })).toBe(false);
  });
  it("rows list marked items only, in sheet order, with their dice in short", () => {
    const flags = (dice, own = true) => ({ action: { schemaVersion: ACTION_VERSION, own }, item: { ...defaultItemRules(), dice } });
    const rows = actionRows([
      { id: "b", name: "Scimitar", sort: 2, flags: flags([die(), die({ id: "d2", faces: 6, bonus: 1 })]) },
      { id: "x", name: "Rope", sort: 0, flags: {} },
      { id: "a", name: "Shoot arrow", sort: 1, flags: flags([die()], false) }
    ], null);
    expect(rows.map((r) => r.id)).toEqual(["a", "b"]);
    expect(rows[1].dice).toBe("1d20+3 · 1d6+1");
    expect(rows[0]).toMatchObject({ own: false, usable: true });
  });
  it("a one-off change touches only the first roll; a bonus is written with its sign", () => {
    const [a, b] = applyOnce([die(), die({ id: "d2" })], { rollMode: "advantage" });
    expect([a.rollMode, b.rollMode]).toEqual(["advantage", "normal"]);
    expect(applyOnce([die()], { bonus: 2 })[0].rollMode).toBe("normal");
    expect([bonusText({ bonus: 2 }), bonusText({ bonus: -1 }), bonusText({ bonus: 0 }), bonusText(null)]).toEqual(["+2", "-1", "", ""]);
  });
  it("the NPC's own actions never show in its inventory (so never dropped, given or looted); shown items stay", () => {
    const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger: silentLogger() });
    const actor = makeDoc({ flags: {} }, { uuid: "Actor.a" });
    actor.type = "npc";
    const mk = (id, flags) => Object.assign(makeDoc({ system: { quantity: 1 }, flags: { [M]: flags } }, { uuid: `Actor.a.Item.${id}` }), { id, name: id, img: "" });
    const items = [mk("bow", { action: shownMark(true) }), mk("arrow", { action: { schemaVersion: ACTION_VERSION, own: true } }), mk("rope", {})];
    actor.items = { get: (id) => items.find((i) => i.id === id), [Symbol.iterator]: () => items.values() };
    const inv = createInventory({ gateway, getConfig: () => ({ ...defaultInventoryConfig(), mode: "simple" }), docs: {}, logger: silentLogger() });
    expect(inv.itemsOf(actor).map((m) => m.id).sort()).toEqual(["bow", "rope"]);
  });
});
