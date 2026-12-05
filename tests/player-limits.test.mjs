import { describe, it, expect } from "vitest";
import { installPlayerLimits } from "../src/ui/hud/player-limits.mjs";

const fakeEnv = (allowed) => {
  const hooks = {};
  const Sidebar = { TABS: { chat: { documentName: "ChatMessage" }, actors: { documentName: "Actor" }, items: { documentName: "Item" }, skilltrees: { gmOnly: true } } };
  return { Sidebar, hooks, env: { Hooks: { once: (h, fn) => { hooks[h] = fn; }, on: (h, fn) => { hooks[h] = fn; } }, game: { settings: { get: () => allowed }, users: { get: (id) => ({ isGM: id === "gm" }) } }, foundry: { applications: { sidebar: { Sidebar } } } } };
};

describe("player limits (owner 2026-12-05)", () => {
  it("the Items sidebar is GM only by default, at setup, keeping the other tabs and their order", () => {
    const { Sidebar, hooks, env } = fakeEnv(false);
    installPlayerLimits({ env, moduleId: "buxaframework" });
    expect(Sidebar.TABS.items.gmOnly).toBeUndefined();
    hooks.setup();
    expect(Sidebar.TABS.items).toEqual({ documentName: "Item", gmOnly: true });
    expect(Object.keys(Sidebar.TABS)).toEqual(["chat", "actors", "items", "skilltrees"]);
    expect(Sidebar.TABS.actors.gmOnly).toBeUndefined();
  });
  it("the GM can let players see it", () => {
    const { Sidebar, hooks, env } = fakeEnv(true);
    installPlayerLimits({ env, moduleId: "buxaframework" });
    hooks.setup();
    expect(Sidebar.TABS.items.gmOnly).toBeUndefined();
  });
  it("a player never switches a character or item to another sheet; the GM can (owner 2026-12-05)", () => {
    const { hooks, env } = fakeEnv(false);
    installPlayerLimits({ env, moduleId: "buxaframework" });
    const sheet = { flags: { core: { sheetClass: "dnd5e.CharacterActorSheet" } } };
    expect(hooks.preUpdateActor({}, sheet, {}, "p1")).toBe(false);
    expect(hooks.preUpdateItem({}, sheet, {}, "p1")).toBe(false);
    expect(hooks.preUpdateActor({}, sheet, {}, "gm")).toBe(true);
    expect(hooks.preUpdateActor({}, { system: { attributes: { hp: { value: 3 } } } }, {}, "p1")).toBe(true);
  });
});
