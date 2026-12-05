// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { diceOf } from "../src/core/attacks/dice-view.mjs";
import { installDiceLayer, fxLook } from "../src/ui/combat/dice-layer.mjs";
import { combatEdit } from "../src/ui/apps/combat-config.mjs";
import { newAttack } from "../src/core/attacks/attacks.mjs";
import { ITEM_RULES_VERSION, defaultItemRules, validateItemRules } from "../src/core/items/rules.mjs";
import { newSession, addRolls } from "../src/core/attacks/session.mjs";

const P1 = { id: "p1", isGM: false };
const sword = () => {
  const a = newAttack("normal", "Normal attack", "hit");
  a.results[0].dice = [{ id: "d1", label: "", mode: "fixed", count: 2, faces: 6, modifier: { kind: "none" }, bonus: 0, purpose: "damage" }];
  a.anims = [
    { id: "a1", basis: "natural", op: "max", value: null, max: null, preset: "angel" },
    { id: "a2", basis: "natural", op: "min", value: null, max: null, preset: "devil" },
    { id: "a3", basis: "total", op: "atLeast", value: 15, max: null, look: { glow: true, color: "#33cc66" } },
    { id: "a4", basis: "damage", op: "max", value: null, max: null, preset: "crown" }
  ];
  return a;
};
const at = (natural, total) => newSession({ item: "i", attack: "normal", name: "N", actor: "Actor.hero", user: "p1", test: { formula: "1d20", faces: [natural], total, natural, mode: "normal" } });

describe("dice animations: which one plays (board 114 section 4)", () => {
  it("the test die reads die face then total, first matching row wins; hidden rolls get none", () => {
    const a = sword();
    expect(diceOf(at(20, 24), a, { me: P1, owns: () => false })[0].anim).toEqual({ preset: "angel" });
    expect(diceOf(at(1, 5), a, { me: P1, owns: () => false })[0].anim).toEqual({ preset: "devil" });
    expect(diceOf(at(12, 16), a, { me: P1, owns: () => false })[0].anim).toEqual({ look: { glow: true, color: "#33cc66" } });
    expect(diceOf(at(8, 9), a, { me: P1, owns: () => false })[0].anim).toBeNull();
    expect(diceOf(at(20, 24), a, { me: P1, owns: () => false, hidden: true })[0].anim).toBeNull();
  });
  it("a result die reads its damage: 'is the max' uses the dice's own max", () => {
    const a = sword();
    const roll = (total) => diceOf(addRolls(at(8, 9), [{ id: "hit.d1", result: "hit", entry: "d1", label: "", purpose: "damage", formula: "2d6", total, max: 12, min: 2 }]), a, { me: P1, owns: () => false }).at(-1).anim;
    expect(roll(12)).toEqual({ preset: "crown" });
    expect(roll(7)).toBeNull();
  });
  it("classes: a preset, or a simple look's switches and colour", () => {
    expect(fxLook(null).cls).toBe("");
    expect(fxLook({ preset: "melt" }).cls).toBe(" has-fx fx-melt");
    expect(fxLook({ look: { glow: true, shake: true, color: "#112233" } }).cls).toBe(" has-fx fx-look lk-glow lk-shake lk-color");
  });
});

describe("Combat tab: a simple look instead of a preset", () => {
  it("switches between a preset and a look, and the result stays valid", () => {
    const a = sword();
    let d = { combat: { attacks: [a] } };
    d = combatEdit(d, "combat.attacks.0.anims.0.preset", "look");
    expect(d.combat.attacks[0].anims[0]).toMatchObject({ id: "a1", look: { glow: true } });
    expect(d.combat.attacks[0].anims[0].preset).toBeUndefined();
    d = combatEdit(d, "combat.attacks.0.anims.0.preset", "spin");
    expect(d.combat.attacks[0].anims[0]).toMatchObject({ preset: "spin" });
    expect(d.combat.attacks[0].anims[0].look).toBeUndefined();
    expect(combatEdit(d, "combat.attacks.0.anims.0.preset", "nope")).toBe(d);
  });
});

describe("dice layer: playing an animation", () => {
  it("plays once when the number lands, draws its pieces, and an unrelated update does not restart it", async () => {
    const a = sword();
    const s = at(20, 24);
    const message = { id: "m9", visible: true, speaker: { token: "t1" }, flags: { buxaframework: { combatUse: s } } };
    const tok = { id: "t1", x: 0, y: 100, w: 100, h: 100, center: { x: 50, y: 150 }, visible: true, actor: { uuid: "Actor.hero" }, document: { uuid: "Scene.s.Token.t1" } };
    const env = {
      document, matchMedia: () => ({ matches: false }), setTimeout: (fn) => { fn(); return 0; }, setInterval: () => 0, clearInterval: () => {}, requestAnimationFrame: () => 1,
      game: { user: P1, i18n: { localize: (k) => k } }, foundry: { utils: { fromUuidSync: () => null } },
      canvas: { ready: true, tokens: { placeables: [tok] }, clientCoordinatesFromCanvas: (p) => p }, Hooks: { on: () => {} }
    };
    const layer = installDiceLayer({ env, flow: { load: vi.fn(async () => ({ attack: a })) }, settings: () => ({ diceOverTokens: true, linger: 30 }), enabled: () => true, why: (r) => r, notify: { warn: vi.fn() } });
    await layer.sync(message);
    const die = document.querySelector('.bxf-die[data-key="test"]');
    expect(die.classList.contains("fx-angel")).toBe(true);
    expect(die.classList.contains("is-fx")).toBe(true);
    const halo = die.querySelector(".fx-halo");
    expect(halo).not.toBeNull();
    await layer.sync(message);
    expect(die.querySelector(".fx-halo")).toBe(halo);
    layer.drop("m9");
  });
});

describe("animation rows stay valid", () => {
  it("a look row and preset rows pass the item checks", () => {
    const a = sword();
    a.results[0].dice[0] = { ...a.results[0].dice[0], name: "", rollMode: "normal" };
    expect(validateItemRules({ ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, combat: { attacks: [a] } })).toEqual([]);
  });
});
