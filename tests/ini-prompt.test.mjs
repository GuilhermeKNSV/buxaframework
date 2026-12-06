import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { readIniPrompt, playerOwners, iniPromptView, iniPromptHtml, installIniPrompt, INI_PROMPT_VERSION } from "../src/ui/combat/ini-prompt.mjs";

const en = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const L = (k) => k.split(".").reduce((o, x) => o?.[x], en) ?? k;
const esc = (s) => String(s);

describe("Roll initiative in chat (owner 2026-12-05)", () => {
  it("reads only its own versioned flag; prompts player owners, never GMs", () => {
    expect(readIniPrompt({ buxaframework: { iniPrompt: { schemaVersion: INI_PROMPT_VERSION, combat: "c", combatant: "x" } } })).toEqual({ combat: "c", combatant: "x" });
    expect(readIniPrompt({ buxaframework: { iniPrompt: { combat: "c", combatant: "x" } } })).toBeNull();
    expect(playerOwners([{ id: "p1", owns: true }, { id: "gm", isGM: true, owns: true }, { id: "p2", owns: false }])).toEqual(["p1"]);
  });
  it("shows 1d20 + the initiative bonus and a button for the owner; the number once rolled", () => {
    const ask = iniPromptView({ name: "Aria", initiative: null, canRoll: true }, 2, { L });
    expect(ask).toMatchObject({ formula: "1d20 + 2", canRoll: true });
    expect(iniPromptHtml(ask, { L, esc })).toContain('data-bxf-ini="roll"');
    expect(iniPromptView({ name: "Aria", initiative: null, canRoll: false }, 0, { L }).formula).toBe("1d20");
    const done = iniPromptView({ name: "Aria", initiative: 17 }, 2, { L });
    expect(iniPromptHtml(done, { L, esc })).toContain(">17<");
    expect(iniPromptHtml(done, { L, esc })).not.toContain("data-bxf-ini");
  });
  it("posts one whispered card when a player's character joins without initiative (on the adder's client only)", async () => {
    const hooks = {};
    const create = vi.fn(async () => ({}));
    const users = [{ id: "p1", isGM: false }, { id: "gm", isGM: true }];
    const env = { game: { user: { id: "gm" }, users, i18n: { localize: L }, messages: [], combats: new Map() }, Hooks: { on: (h, f) => { hooks[h] = f; } }, ChatMessage: { create } };
    installIniPrompt({ env });
    const actor = { testUserPermission: (u) => u.id === "p1" || u.isGM };
    const c = { id: "x", name: "Aria", actor, initiative: null, parent: { id: "c1" } };
    hooks.createCombatant(c, {}, "someone-else");
    hooks.createCombatant({ ...c, actor: { testUserPermission: (u) => u.isGM } }, {}, "gm");
    hooks.createCombatant({ ...c, initiative: 12 }, {}, "gm");
    hooks.createCombatant(c, {}, "gm");
    await new Promise((r) => setTimeout(r, 0));
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0]).toMatchObject({ whisper: ["p1", "gm"], flags: { buxaframework: { iniPrompt: { combat: "c1", combatant: "x" } } } });
  });
  it("a failed roll enables the button again (the event's currentTarget is gone after the await)", async () => {
    const hooks = {};
    const c = { id: "x", name: "Aria", isOwner: true, initiative: null, parent: { rollInitiative: vi.fn(async () => { throw new Error("no"); }) } };
    const combats = new Map([["c1", { combatants: new Map([["x", c]]) }]]);
    const env = { game: { user: { id: "p1" }, users: [], i18n: { localize: L }, messages: [], combats }, Hooks: { on: (h, f) => { hooks[h] = f; } } };
    installIniPrompt({ env });
    let click = null;
    const btn = { disabled: false, addEventListener: (_t, f) => { click = f; } };
    const box = { innerHTML: "", querySelector: () => btn };
    hooks.renderChatMessageHTML({ flags: { buxaframework: { iniPrompt: { schemaVersion: INI_PROMPT_VERSION, combat: "c1", combatant: "x" } } } }, { querySelector: () => box });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const e = { currentTarget: btn };
    const done = click(e);
    expect(btn.disabled).toBe(true);
    e.currentTarget = null;
    await done;
    expect(btn.disabled).toBe(false);
    warn.mockRestore();
  });
});
