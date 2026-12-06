import { describe, it, expect, vi } from "vitest";
import { createTokenPanels } from "../src/ui/hud/token-menu-panels.mjs";

function setup({ isGM = true } = {}) {
  const stack = { stack: { max: 5 }, kind: "stack", counter: { max: 5, timers: "none", again: "keep", atMax: "ignore" }, nature: "harmful" };
  const fx = [
    { id: "a", instance: { name: "Bleed", img: "b.svg", rarity: "rare", template: "Item.bleed", stacks: 3, effect: { ...stack, kind: "stack" }, remaining: 2 } },
    { id: "b", instance: { name: "Blessed", img: "x.svg", rarity: "uncommon", template: "Item.bless", stacks: 1, effect: { mode: "passive", nature: "helpful" }, remaining: null } }
  ];
  const items = new Map([["i1", { id: "i1", name: "Fire Bolt", img: "f.svg", _source: { flags: {} } }]]);
  const actor = { isOwner: true, items: { get: (id) => items.get(id) }, sheet: { render: vi.fn() } };
  const doc = { inCombat: false, hidden: false, elevation: 0, id: "t1", update: vi.fn(), sheet: { render: vi.fn() } };
  const token = { actor, document: doc, isTargeted: false, setTarget: vi.fn(), layer: { _sendToBackOrBringToFront: vi.fn() } };
  const env = {
    game: { user: { isGM }, i18n: { localize: (k) => k.split(".").pop(), format: (k, d) => `${k.split(".").pop()}${JSON.stringify(d)}` } },
    foundry: { utils: { escapeHTML: (s) => s } },
    canvas: { tokens: { controlled: [token] }, scene: { grid: { distance: 5, units: "ft" }, updateEmbeddedDocuments: vi.fn() } },
    CONFIG: { Token: { documentClass: { createCombatants: vi.fn(), deleteCombatants: vi.fn() } } }
  };
  const effectRuntime = { list: () => fx, remove: vi.fn(async () => ({ ok: true })), takeStacks: vi.fn(), apply: vi.fn() };
  const panels = createTokenPanels({ env, moduleId: "buxaframework", effectRuntime, gms: { pinsOf: () => ["i1"] }, toolbox: { openGive: vi.fn() }, itemUse: { use: vi.fn(async () => ({ ok: true })) } });
  const click = (data) => panels.act({ target: { closest: () => ({ dataset: data }) } }, [token]);
  return { panels, token, env, effectRuntime, click };
}

describe("the token card's options (board 72 A)", () => {
  it("GM: Effects (count), Give, Pins (count), GM; a player: Effects, Pins, Sheet; several tokens: no Give or Pins", () => {
    const gm = setup();
    expect(gm.panels.chips([gm.token], null).map((c) => `${c.id}${c.n ?? ""}`)).toEqual(["effects2", "give", "pins1", "gm"]);
    const p = setup({ isGM: false });
    expect(p.panels.chips([p.token], "pins").map((c) => [c.id, c.on])).toEqual([["effects", false], ["pins", true], ["sheet", false]]);
    expect(gm.panels.chips([gm.token, gm.token], null).map((c) => c.id)).toEqual(["gm"]);
  });

  it("Effects: a stack has ± for the GM; a player can take off a helpful one, not a harmful one", () => {
    const gm = setup();
    const html = gm.panels.html("effects", [gm.token]);
    expect(html).toContain('data-tmp="less"');
    expect((html.match(/data-tmp="off"/g) ?? []).length).toBe(2);
    const p = setup({ isGM: false });
    const ph = p.panels.html("effects", [p.token]);
    expect(ph).not.toContain('data-tmp="less"');
    expect((ph.match(/data-tmp="off"/g) ?? []).length).toBe(1);
  });

  it("GM actions use Foundry's own calls; Give opens the toolbox beside the card", async () => {
    const { panels, token, env, effectRuntime, click } = setup();
    await click({ tmp: "combat" });
    expect(env.CONFIG.Token.documentClass.createCombatants).toHaveBeenCalledWith([token.document]);
    await click({ tmp: "hide" });
    expect(env.canvas.scene.updateEmbeddedDocuments).toHaveBeenCalledWith("Token", [{ _id: "t1", hidden: true }]);
    await click({ tmp: "higher" });
    expect(token.document.update).toHaveBeenCalledWith({ elevation: 5 });
    await click({ tmp: "front" });
    expect(token.layer._sendToBackOrBringToFront).toHaveBeenCalledWith(true);
    await click({ tmp: "more", tpl: "Item.bleed" });
    expect(effectRuntime.apply).toHaveBeenCalledWith(token.actor, "Item.bleed", expect.objectContaining({ count: 1 }));
    const anchor = {};
    expect(panels.chip("give", [token], anchor)).toBe(false);
  });

  it("a player's click on a GM-only action does nothing", async () => {
    const { token, env, effectRuntime, click } = setup({ isGM: false });
    for (const tmp of ["less", "more", "combat", "hide", "lower", "higher"]) expect(await click({ tmp, fx: "a", tpl: "Item.bleed" })).toBe(false);
    expect(effectRuntime.takeStacks).not.toHaveBeenCalled();
    expect(effectRuntime.apply).not.toHaveBeenCalled();
    expect(env.CONFIG.Token.documentClass.createCombatants).not.toHaveBeenCalled();
    expect(env.canvas.scene.updateEmbeddedDocuments).not.toHaveBeenCalled();
    expect(token.document.update).not.toHaveBeenCalled();
  });
});
