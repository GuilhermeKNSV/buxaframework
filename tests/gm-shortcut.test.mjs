// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { relatedOf, giveView, resourcesView, amountOf, spreadBars } from "../src/ui/hud/gm-toolbox-context.mjs";
import { setupGmShortcut } from "../src/ui/hud/gm-shortcut.mjs";

const L = (k) => k.split(".").pop();
const F = (k, d) => `${L(k)}:${Object.values(d ?? {}).join(",")}`;

describe("GM Shortcut toolbox views (board 67)", () => {
  const templates = [
    { uuid: "b", name: "Bleed", img: "", rarity: "rare", stack: true, max: 3 },
    { uuid: "p", name: "Poison", img: "", rarity: "common", stack: true, max: 5 },
    { uuid: "h", name: "Holy Power", img: "", rarity: "epic", stack: true, max: 5 },
    { uuid: "burn", name: "Burning", img: "", rarity: "rare", stack: false, max: 0 }
  ];
  const on = new Map([["b", 3], ["burn", 1]]);
  const related = relatedOf(on, [{ from: "players", label: "Aria · Sword", uuids: ["b", "p"] }, { from: "self", label: "Breath", uuids: ["burn"] }]);

  it("related: on it, the players' items, its own items; with where they come from", () => {
    expect([...related.keys()].sort()).toEqual(["b", "burn", "p"]);
    expect(related.get("b").from.has("on")).toBe(true);
    expect(related.get("p").sub).toBe("Aria · Sword");
  });

  it("stacks tab: related first, then all; counts and the max; chips filter", () => {
    const v = giveView({ tab: "stacks", query: "", chip: "all" }, { templates, onActor: on, related, L, F });
    expect(v.related.map((t) => t.name)).toEqual(["Bleed", "Poison"]);
    expect(v.all.map((t) => t.name)).toEqual(["Bleed", "Holy Power", "Poison"]);
    expect(v.related[0]).toMatchObject({ count: 3, atMax: true });
    expect(v.chips.map((c) => c.id)).toEqual(["all", "on", "players"]);
    const players = giveView({ tab: "stacks", query: "", chip: "on" }, { templates, onActor: on, related, L, F });
    expect(players.related.map((t) => t.name)).toEqual(["Bleed"]);
  });

  it("effects tab shows plain effects; search narrows both lists", () => {
    const v = giveView({ tab: "effects", query: "", chip: "all" }, { templates, onActor: on, related, L, F });
    expect(v.all.map((t) => t.name)).toEqual(["Burning"]);
    const s = giveView({ tab: "stacks", query: "hol", chip: "all" }, { templates, onActor: on, related, L, F });
    expect(s.related).toEqual([]);
    expect(s.all.map((t) => t.name)).toEqual(["Holy Power"]);
    expect(giveView({ tab: "stacks", query: "zzz", chip: "all" }, { templates, onActor: on, related, L, F }).noMatch).toBe(true);
  });

  it("resources, amounts, and pin bars sliding apart", () => {
    expect(resourcesView([{ id: "hp", label: "HP", color: "", value: 5, max: 20 }])).toEqual([{ id: "hp", label: "HP", color: "#8c65c6", value: 5, max: 20, pct: 25, icon: "" }]);
    expect(amountOf("15")).toBe(15);
    expect(amountOf("-3")).toBe(3);
    expect(amountOf("")).toBe(1);
    const shift = spreadBars([{ id: "a", x: 0, y: 100, w: 100, h: 40 }, { id: "b", x: 50, y: 110, w: 100, h: 40 }, { id: "c", x: 500, y: 100, w: 100, h: 40 }]);
    expect(shift.get("a")).toBe(0);
    expect(shift.get("b")).toBe(34);
    expect(shift.get("c")).toBe(0);
  });
});

describe("GM Shortcut: the Alt tap and the token right-click", () => {
  function setup(isGM = true) {
    const bindings = {};
    class Token { _onClickRight() { return "hud"; } }
    const env = {
      game: { user: { isGM }, i18n: { localize: (k) => k, format: (k) => k }, keybindings: { register: (_m, id, b) => { bindings[id] = b; } } },
      CONFIG: { Token: { objectClass: Token } },
      Hooks: { on: vi.fn() }, canvas: { ready: false }
    };
    const toolbox = { openMenu: vi.fn(), close: vi.fn() };
    const layer = { root: document.createElement("div"), place: vi.fn() };
    const gms = setupGmShortcut({ env, moduleId: "buxaframework", layer, toolbox, gateway: { update: vi.fn(async () => ({ ok: true })) }, itemUse: { use: vi.fn() } });
    return { gms, key: bindings.gmShortcut, Token, toolbox };
  }

  it("a clean tap toggles; Alt with another key in between does not (Alt+Tab)", () => {
    const { gms, key } = setup();
    expect(key.restricted).toBe(true);
    key.onDown({ repeat: false }); key.onUp({});
    expect(gms.isOn()).toBe(true);
    expect(document.body.classList.contains("bxf-gms-on")).toBe(true);
    key.onDown({ repeat: false });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
    key.onUp({});
    expect(gms.isOn()).toBe(true);
    key.onDown({ repeat: false }); key.onUp({});
    expect(gms.isOn()).toBe(false);
  });

  it("never for players", () => {
    const { gms, key } = setup(false);
    key.onDown({ repeat: false }); key.onUp({});
    expect(gms.isOn()).toBe(false);
  });

  it("while on, right-clicking a token opens the toolbox instead of the token HUD", () => {
    const { gms, Token, toolbox } = setup();
    const t = new Token();
    t.actor = { id: "a" };
    expect(t._onClickRight({ stopPropagation() {} })).toBe("hud");
    gms.toggle(true);
    expect(t._onClickRight({ stopPropagation() {} })).toBeUndefined();
    expect(toolbox.openMenu).toHaveBeenCalledWith(t);
    gms.toggle(false);
  });

  it("an NPC's actions show by name before its pins, with no pinning; a click rolls, a right-click opens the menu (board 110)", () => {
    const bindings = {};
    const item = { id: "p1", img: "bow.png" };
    const actor = { id: "n1", name: "Bandit", type: "npc", _source: { flags: { buxaframework: { gmPins: ["p1", "a1"] } } }, items: { get: (id) => (id === "p1" ? item : id === "a1" ? { id, img: "" } : null) } };
    const token = { id: "t1", actor, visible: true, x: 0, y: 0, w: 100, h: 100 };
    const env = {
      game: { user: { isGM: true }, i18n: { localize: (k) => k, format: (k) => k }, keybindings: { register: (_m, id, b) => { bindings[id] = b; } } },
      CONFIG: { Token: { objectClass: class { _onClickRight() {} } } },
      Hooks: { on: vi.fn() }, canvas: { ready: true, tokens: { placeables: [token], get: () => token } }
    };
    const layer = { root: document.createElement("div"), place: vi.fn((el) => layer.root.append(el)) };
    const actions = { shows: (a) => a.type === "npc", rows: () => [{ id: "a1", name: "Shoot arrow", dice: "1d20+3", usable: true }, { id: "a2", name: "Broken", usable: false }], use: vi.fn(), menuRun: vi.fn() };
    const gms = setupGmShortcut({ env, moduleId: "buxaframework", layer, toolbox: { openMenu: vi.fn(), close: vi.fn() }, gateway: { update: vi.fn() }, itemUse: { use: vi.fn() }, actions });
    gms.toggle(true);
    const bar = layer.root.querySelector(".bxf-gmpins");
    expect([...bar.querySelectorAll(".bxf-gmpins__a")].map((b) => b.textContent)).toEqual(["Shoot arrow"]);
    expect([...bar.querySelectorAll(".bxf-gmpins__p")].map((b) => b.dataset.pin)).toEqual(["p1"]);
    bar.querySelector(".bxf-gmpins__a").click();
    expect(actions.use).toHaveBeenCalledWith(actor, "a1");
    bar.querySelector(".bxf-gmpins__a").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    expect(actions.menuRun).toHaveBeenCalledWith(actor, "a1", bar.querySelector(".bxf-gmpins__a"));
    gms.toggle(false);
  });

  it("the item menu offers Pin / Unpin to the GM", () => {
    const { gms } = setup();
    const actor = { documentName: "Actor", _source: { flags: { buxaframework: { gmPins: ["i1"] } } }, items: { get: (id) => (id === "i1" ? { id } : null) } };
    expect(gms.menu.entries({ actor }, { id: "i1" })[0].key).toBe("gms-unpin");
    expect(gms.menu.entries({ actor }, { id: "i2" })[0].key).toBe("gms-pin");
  });
});
