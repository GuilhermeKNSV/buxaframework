import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import Handlebars from "handlebars";
import { combatCardView } from "../src/ui/chat/combat-card.mjs";
import { newAttack, newResult } from "../src/core/attacks/attacks.mjs";
import { defaultCombatDefaults } from "../src/core/attacks/defaults.mjs";
import { newSession, addTargets, setCounter, addRolls, markApplied, decideAlone } from "../src/core/attacks/session.mjs";

const L = (k) => k;
const F = (k, d) => `${k}${JSON.stringify(d)}`;
const names = { "Actor.hero": "Aria", "Actor.g1": "Goblin", "Actor.g2": "Bandit" };
const o = (me, owned = []) => ({ L, F, me, owns: (u) => owned.includes(u), nameOf: (u) => names[u] ?? "?" });
const GM = { id: "gm", isGM: true };
const P1 = { id: "p1", isGM: false };
const P2 = { id: "p2", isGM: false };

const sword = () => {
  const a = newAttack("normal", "Normal attack", "hit");
  a.results[0].dice = [{ id: "d1", label: "Slashing", mode: "fixed", count: 1, faces: 8, modifier: { kind: "none" }, bonus: 0, purpose: "damage" }];
  a.results[0].attached = [{ id: "e", uuid: "Item.bleed", target: "target" }];
  return a;
};
const start = () => newSession({ item: "Actor.hero.Item.s", attack: "normal", name: "Normal attack", actor: "Actor.hero", user: "p1", test: { formula: "1d20+3", faces: [14], total: 17, natural: 14, mode: "normal" } });

describe("combat chat card", () => {
  it("asks the attacker for a target; others just wait", () => {
    const s = start();
    expect(combatCardView(s, sword(), o(P1))).toMatchObject({ needTarget: true, waitingTarget: false, test: { total: 17, faces: "14" } });
    expect(combatCardView(s, sword(), o(P2))).toMatchObject({ needTarget: false, waitingTarget: true });
  });

  it("the defender's owner (or the GM) gets Roll defense; then the outcome, Roll the results, Apply, ✓ and Undo", () => {
    const a = sword();
    let s = addTargets(start(), [{ actor: "Actor.g1", name: "Goblin" }]).session;
    expect(combatCardView(s, a, o(P2, ["Actor.g1"])).targets[0]).toMatchObject({ canRoll: true, waiting: false });
    expect(combatCardView(s, a, o(P1)).targets[0]).toMatchObject({ canRoll: false, waiting: true });
    expect(combatCardView(s, a, o(GM)).targets[0].canRoll).toBe(true);
    s = setCounter(s, "Actor.g1", { formula: "1d20", faces: [9], total: 9 }, a, defaultCombatDefaults());
    let v = combatCardView(s, a, o(P1));
    expect(v.targets[0]).toMatchObject({ counter: 9, outcome: { tone: "win", label: "BUXA.Atk.Out.win" } });
    expect(v.canNext).toBe(true);
    s = addRolls(s, [{ id: "hit.d1", result: "hit", entry: "d1", label: "Slashing", purpose: "damage", formula: "1d8", total: 6, max: 8 }]);
    v = combatCardView(s, a, o(P1));
    expect(v.canNext).toBe(false);
    expect(v.rolls[0].to).toEqual([{ part: "hit.d1", actor: "Actor.g1", label: 'BUXA.Atk.ApplyTo{"name":"Goblin","n":6}' }]);
    expect(v.extras[0].to[0]).toMatchObject({ part: "fx:hit", actor: "Actor.g1" });
    expect(combatCardView(s, a, o(P2)).rolls[0].to).toEqual([]);
    s = markApplied(s, "hit.d1", "Actor.g1", { kind: "damage", amount: 6, delta: 6 });
    v = combatCardView(s, a, o(GM));
    expect(v.rolls[0].to).toEqual([]);
    expect(v.rolls[0].done).toEqual([{ key: "hit.d1|Actor.g1", text: 'BUXA.Atk.Hurt{"name":"Goblin","n":6}', canUndo: true }]);
    expect(combatCardView(s, a, o(P1)).rolls[0].done[0].canUndo).toBe(false);
  });

  it("a CD test shows the difficulty and Miss; with no target, Apply goes to my targets", () => {
    const a = sword();
    Object.assign(a.test, { against: "cd", cd: { op: "atLeast", value: 20, max: null } });
    a.results.push(newResult("miss", "miss", { dice: [{ id: "d9", label: "Recoil", mode: "fixed", count: 1, faces: 4, modifier: { kind: "none" }, bonus: 0, purpose: "damage" }] }));
    let s = decideAlone(start(), a, defaultCombatDefaults());
    let v = combatCardView(s, a, o(P1));
    expect(v.cd).toMatchObject({ text: 'BUXA.Atk.Cd.atLeast{"v":20,"max":"?"}', outcome: { label: "BUXA.Atk.Out.miss", tone: "loss" } });
    expect(v.canNext).toBe(true);
    s = addRolls(s, [{ id: "miss.d9", result: "miss", entry: "d9", label: "Recoil", purpose: "damage", formula: "1d4", total: 2, max: 4 }]);
    v = combatCardView(s, a, o(P1));
    expect(v.rolls[0]).toMatchObject({ to: [], toTargets: { part: "miss.d9" } });
  });

  it("the template renders every state", () => {
    const hb = Handlebars.create();
    hb.registerHelper("localize", (k) => k);
    hb.registerHelper("or", (...a) => a.slice(0, -1).some(Boolean));
    hb.registerPartial("bxf-atk-apply", readFileSync(new URL("../templates/chat/combat-card-apply.hbs", import.meta.url), "utf8"));
    const tpl = hb.compile(readFileSync(new URL("../templates/chat/combat-card.hbs", import.meta.url), "utf8"));
    const a = sword();
    let s = addTargets(start(), [{ actor: "Actor.g1", name: "Goblin" }]).session;
    expect(tpl(combatCardView(s, a, o(GM)))).toContain('data-atk="counter" data-actor="Actor.g1"');
    s = setCounter(s, "Actor.g1", { formula: "1d20", faces: [9], total: 9 }, a, defaultCombatDefaults());
    expect(tpl(combatCardView(s, a, o(P1)))).toContain('data-atk="next"');
    s = markApplied(addRolls(s, [{ id: "hit.d1", result: "hit", entry: "d1", label: "Slashing", purpose: "damage", formula: "1d8", total: 8, max: 8 }]), "hit.d1", "Actor.g1", { kind: "damage", amount: 8, delta: 8 });
    const html = tpl(combatCardView(s, a, o(GM)));
    expect(html).toContain('data-atk="undo" data-key="hit.d1|Actor.g1"');
    expect(html).toContain("is-max");
    expect(html).toContain('data-atk="apply" data-part="fx:hit" data-actor="Actor.g1"');
  });
});

describe("combat chat card: fixes found in review", () => {
  const won = (a) => setCounter(addTargets(start(), [{ actor: "Actor.g1", name: "Goblin" }]).session, "Actor.g1", { formula: "1d20", faces: [9], total: 9 }, a, defaultCombatDefaults());
  it("check and other dice get no Apply buttons", () => {
    const a = sword();
    const s = addRolls(won(a), [{ id: "hit.d1", result: "hit", entry: "d1", label: "Perception", purpose: "check", formula: "1d8", total: 6, max: 8 },
      { id: "hit.d2", result: "hit", entry: "d2", label: "Note", purpose: "other", formula: "1d8", total: 3, max: 8 }]);
    expect(combatCardView(s, a, o(P1)).rolls.map((r) => [r.to, r.toTargets])).toEqual([[[], null], [[], null]]);
  });
  it("a heal reads as a positive number (its delta is negative)", () => {
    const a = sword();
    let s = addRolls(won(a), [{ id: "hit.d1", result: "hit", entry: "d1", label: "Mend", purpose: "healing", formula: "1d8", total: 8, max: 8 }]);
    s = markApplied(s, "hit.d1", "Actor.g1", { kind: "heal", amount: 8, delta: -8 });
    expect(combatCardView(s, a, o(GM)).rolls[0].done[0].text).toBe('BUXA.Atk.Healed{"name":"Goblin","n":8}');
  });
  it("extras that gave effects or stacks offer no Undo; a lone steal still does", () => {
    const a = sword();
    const fx = markApplied(won(a), "fx:hit", "Actor.g1", { kind: "extras", effects: [{ actor: "Actor.g1", res: { ok: true } }], stacks: [], steal: null });
    expect(combatCardView(fx, a, o(GM)).extras[0].done[0].canUndo).toBe(false);
    const steal = markApplied(won(a), "fx:hit", "Actor.g1", { kind: "extras", effects: [], stacks: [], steal: { resource: "mp", amount: 3 } });
    expect(combatCardView(steal, a, o(GM)).extras[0].done[0].canUndo).toBe(true);
  });
});
