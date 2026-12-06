// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { diceOf, diceSlots } from "../src/core/attacks/dice-view.mjs";
import { installDiceLayer } from "../src/ui/combat/dice-layer.mjs";
import { newAttack } from "../src/core/attacks/attacks.mjs";
import { defaultCombatDefaults } from "../src/core/attacks/defaults.mjs";
import { newSession, addTargets, setCounter, addRolls, markApplied } from "../src/core/attacks/session.mjs";

const P1 = { id: "p1", isGM: false };
const GM = { id: "gm", isGM: true };
const sword = () => {
  const a = newAttack("normal", "Normal attack", "hit");
  a.test.label = "Attack";
  a.test.counter.label = "Dodge";
  a.results[0].name = "Sweep";
  a.results[0].dice = [{ id: "d1", label: "2d2", mode: "fixed", count: 2, faces: 2, modifier: { kind: "none" }, bonus: 0, purpose: "damage" }];
  return a;
};
const start = () => newSession({ item: "i", attack: "normal", name: "Normal attack", actor: "Actor.hero", user: "p1", test: { formula: "1d20", faces: [17], total: 17, natural: 17, mode: "normal" } });

describe("dice over tokens: which dice show", () => {
  it("the attacker's test die can be dragged to target; others can't", () => {
    const a = sword();
    expect(diceOf(start(), a, { me: P1, owns: () => false })).toEqual([expect.objectContaining({ key: "test", label: "Attack", value: 17, drag: { kind: "target" }, next: false })]);
    expect(diceOf(start(), a, { me: { id: "p2" }, owns: () => false })[0].drag).toBeNull();
    expect(diceOf(start(), a, { me: { id: "p2" }, owns: () => false, hidden: true })[0].value).toBe("???");
  });

  it("the target shows a ? die its owner clicks; then the winner's gold edge and the loser's ✕; › rolls the next", () => {
    const a = sword();
    let s = addTargets(start(), [{ actor: "Actor.g1", token: "Scene.s.Token.g1" }]).session;
    let d = diceOf(s, a, { me: { id: "p2" }, owns: (u) => u === "Actor.g1" });
    expect(d[1]).toMatchObject({ key: "counter:Actor.g1", value: "?", click: { kind: "counter", actor: "Actor.g1" }, host: { token: "Scene.s.Token.g1" } });
    expect(diceOf(s, a, { me: P1, owns: () => false })[1].click).toBeNull();
    s = setCounter(s, "Actor.g1", { formula: "1d20", faces: [12], total: 12 }, a, defaultCombatDefaults());
    d = diceOf(s, a, { me: P1, owns: () => false });
    expect(d.map((x) => [x.key, x.tone])).toEqual([["test", "win"], ["counter:Actor.g1", "loss"]]);
    expect(d[0]).toMatchObject({ next: true, drag: null });
  });

  it("a rolled die drags to apply; the test die slides aside small; applied to all → grey ✓", () => {
    const a = sword();
    let s = setCounter(addTargets(start(), [{ actor: "Actor.g1" }]).session, "Actor.g1", { formula: "1d20", faces: [3], total: 3 }, a, defaultCombatDefaults());
    s = addRolls(s, [{ id: "hit.d1", result: "hit", entry: "d1", label: "2d2", purpose: "damage", formula: "2d2", total: 3, max: 4 }]);
    let d = diceOf(s, a, { me: P1, owns: () => false });
    expect(d[2]).toMatchObject({ key: "roll:hit.d1", label: "Sweep · 2d2", value: 3, drag: { kind: "apply", part: "hit.d1" }, old: false });
    expect(d[0].old).toBe(true);
    const slots = diceSlots(d);
    expect(slots.get("test")).toMatchObject({ small: true });
    expect(slots.get("roll:hit.d1")).toMatchObject({ small: false, x: 0 });
    s = markApplied(s, "hit.d1", "Actor.g1", { kind: "damage", amount: 3, delta: 3 });
    d = diceOf(s, a, { me: GM, owns: () => true });
    expect(d[2]).toMatchObject({ tone: "done", drag: null });
  });
});

describe("dice over tokens: the layer", () => {
  it("draws dice for a message over its tokens, clicks › to roll, and clears them with the message", async () => {
    const hooks = {};
    const a = sword();
    let s = setCounter(addTargets(start(), [{ actor: "Actor.g1" }]).session, "Actor.g1", { formula: "1d20", faces: [3], total: 3 }, a, defaultCombatDefaults());
    const message = { id: "m1", visible: true, speaker: { token: "t1" }, flags: { buxaframework: { combatUse: s } } };
    const tok = (id, uuid, x) => ({ id, x, y: 100, w: 100, h: 100, center: { x: x + 50, y: 150 }, visible: true, actor: { uuid }, document: { uuid: `Scene.s.Token.${id}`, name: id } });
    const flow = { load: vi.fn(async () => ({ attack: a })), next: vi.fn(async () => ({ ok: true })), counter: vi.fn(), challenge: vi.fn(), apply: vi.fn() };
    const env = {
      document, matchMedia: () => ({ matches: true }), setTimeout, setInterval, clearInterval, requestAnimationFrame: () => 1,
      game: { user: P1, i18n: { localize: (k) => k } },
      foundry: { utils: { fromUuidSync: () => null } },
      canvas: { ready: true, tokens: { placeables: [tok("t1", "Actor.hero", 0), tok("g1", "Actor.g1", 300)] }, clientCoordinatesFromCanvas: (p) => p },
      Hooks: { on: (n, fn) => { hooks[n] = fn; } }
    };
    const layer = installDiceLayer({ env, flow, settings: () => ({ diceOverTokens: true, linger: 30 }), enabled: () => true, why: (r) => r, notify: { warn: vi.fn() } });
    await layer.sync(message);
    const dice = [...document.querySelectorAll(".bxf-die")];
    expect(dice.map((el) => el.dataset.key)).toEqual(["test", "counter:Actor.g1"]);
    expect(dice[0].classList.contains("is-win")).toBe(true);
    expect(dice[1].querySelector(".bxf-die__x")).not.toBeNull();
    const next = dice[0].querySelector("[data-die-next]");
    next.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
    expect(flow.next).toHaveBeenCalledWith("m1");
    hooks.deleteChatMessage(message);
    expect(document.querySelectorAll(".bxf-die")).toHaveLength(0);
  });

  it("a message deleted while its attack loads leaves no dice behind", async () => {
    const hooks = {};
    const a = sword();
    const s = setCounter(addTargets(start(), [{ actor: "Actor.g1" }]).session, "Actor.g1", { formula: "1d20", faces: [3], total: 3 }, a, defaultCombatDefaults());
    const message = { id: "m2", visible: true, speaker: { token: null }, flags: { buxaframework: { combatUse: s } } };
    let finish;
    const flow = { load: vi.fn(() => new Promise((r) => { finish = r; })), next: vi.fn(), counter: vi.fn(), challenge: vi.fn(), apply: vi.fn() };
    const env = {
      document, matchMedia: () => ({ matches: true }), setTimeout, setInterval, clearInterval, requestAnimationFrame: () => 1,
      game: { user: P1, i18n: { localize: (k) => k } }, foundry: { utils: { fromUuidSync: () => null } },
      canvas: { ready: true, tokens: { placeables: [] }, clientCoordinatesFromCanvas: (p) => p },
      Hooks: { on: (n, fn) => { hooks[n] = fn; } }
    };
    const layer = installDiceLayer({ env, flow, settings: () => ({ diceOverTokens: true, linger: 30 }), enabled: () => true, why: (r) => r, notify: { warn: vi.fn() } });
    const pending = layer.sync(message);
    hooks.deleteChatMessage(message);
    finish({ attack: a });
    await pending;
    expect(document.querySelectorAll(".bxf-die")).toHaveLength(0);
  });
});
