import { describe, it, expect } from "vitest";
import { normalizeHideRolls, toggleHide, pickHidden, unpickHidden, isRollMessage, asksPlayers, shouldHide } from "../src/core/chat/hidden-rolls.mjs";

describe("hide rolls (owner 2026-12-02)", () => {
  it("starts with nothing hidden and keeps only known switches", () => {
    expect(normalizeHideRolls(undefined).value).toEqual({ schemaVersion: 1, kinds: ["npc", "mob", "boss"], actors: [], gm: false, players: false }); // owner 2026-12-05
    expect(normalizeHideRolls({ schemaVersion: 1, kinds: ["mob", "dragon"], actors: ["Actor.a", "Actor.a", 3], gm: "yes" }).value).toEqual({ schemaVersion: 1, kinds: ["mob"], actors: ["Actor.a"], gm: false, players: false });
  });
  it("flips switches and picks / unpicks actors", () => {
    let v = toggleHide(undefined, "kind:boss");
    v = toggleHide(v, "gm");
    expect(v).toMatchObject({ kinds: ["npc", "mob"], gm: true }); // boss was on by default
    expect(toggleHide(v, "kind:boss").kinds).toEqual(["npc", "mob", "boss"]);
    v = pickHidden(v, ["Actor.x", "Actor.y"]);
    expect(unpickHidden(v, "Actor.x").actors).toEqual(["Actor.y"]);
  });
  it("hides by kind, by picked actor, or every GM / player roll", () => {
    const v = { schemaVersion: 1, kinds: ["mob"], actors: ["Actor.cap"], gm: false, players: true };
    expect(shouldHide(v, { authorIsGM: true, actorType: "npc", npcKind: "mob" })).toBe(true);
    expect(shouldHide(v, { authorIsGM: true, actorType: "npc", npcKind: "boss" })).toBe(false);
    expect(shouldHide(v, { authorIsGM: true, actorType: "npc", npcKind: "boss", actorUuids: ["Scene.s.Token.t.Actor.cap", "Actor.cap"] })).toBe(true);
    expect(shouldHide(v, { authorIsGM: false, actorType: "character" })).toBe(true);
    expect(shouldHide({ ...v, players: false }, { authorIsGM: false, actorType: "character" })).toBe(false);
    expect(shouldHide({ ...v, kinds: ["npc"] }, { authorIsGM: true, actorType: "npc" })).toBe(true);
  });
  it("counts rolls, dnd5e cards and Buxa use cards, never plain speech", () => {
    expect(isRollMessage({ rolls: 1 })).toBe(true);
    expect(isRollMessage({ dnd5e: true })).toBe(true);
    expect(isRollMessage({ content: '<div class="bxf-usecard">…</div>' })).toBe(true);
    expect(isRollMessage({ content: "Hello there" })).toBe(false);
    // 2026-12-05: a spell card with a save button asks players to act, so it is never hidden.
    expect(asksPlayers('<button data-action="rollSave" data-ability="dex">DC 15</button>')).toBe(true);
    expect(asksPlayers('<button data-action="rollAttack">Attack</button>')).toBe(false);
  });
});
