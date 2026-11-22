import { describe, it, expect } from "vitest";
import { newEvolution, newQuest, evolutionErrors, readProgress, questProgress, questOpen, evolutionStatus, visibleParts, applyEvolutions, evolvedLook, evolutionOfEntry, setQuestValue, askQuest, judgeQuest, setEvolution } from "../src/core/items/evolutions.mjs";
import { defaultItemRules, validateItemRules } from "../src/core/items/rules.mjs";
import { readPlayedRules } from "../src/core/items/played.mjs";

// Example A of the owner's request: Divine Awakening, +20% Health max, four quests, all needed.
const q = (id, type, need = 1, extra = {}) => ({ ...newQuest(id, type), name: id, need, ...extra });
const divine = () => ({
  ...newEvolution("div"), name: "Divine Awakening", rarity: "divine",
  quests: [q("goblins", "counter", 20), q("fragments", "counter", 10), q("unbreakable", "check"), q("trial", "check")],
  reward: { increases: [{ id: "hp", target: { kind: "resource", key: "hp", field: "value" }, mode: "percent", value: 20, activation: "passive", discovery: "revealed" }] }
});
const sword = (evolutions) => ({ ...defaultItemRules(), rarity: "rare", increases: [{ id: "hp", target: { kind: "attribute", key: "str", field: "value" }, mode: "flat", value: 1, activation: "equipped", discovery: "revealed" }], evolutions });
const empty = () => readProgress(null);
const approveAll = (rules, p, evoId) => rules.evolutions.find((e) => e.id === evoId).quests.reduce((acc, x) => judgeQuest(rules, acc, evoId, x.id, "approve").progress, p);

describe("evolutions: setup (board 70 D)", () => {
  it("a valid setup passes inside the item's rules; the reward is checked like the item's own entries", () => {
    expect(validateItemRules(sword([divine()]))).toEqual([]);
    const bad = divine();
    bad.reward.increases[0].mode = "double";
    bad.quests[0].need = 0;
    const errs = validateItemRules(sword([bad])).join("\n");
    expect(errs).toMatch(/evolutions\.0\.reward\.increases/);
    expect(errs).toMatch(/evolutions\.0\.quests\.0\.need/);
  });
  it("links point at other evolutions of the item; 'any N' can't ask for more than the quests that count", () => {
    const a = { ...divine(), after: "nope", needs: { mode: "count", n: 9 } };
    const errs = evolutionErrors([a], () => []).join("\n");
    expect(errs).toMatch(/after/);
    expect(errs).toMatch(/needs\.n/);
  });
});

describe("evolutions: progress and status", () => {
  it("progress reads safely; a counter starts at its start and never goes past today's goal", () => {
    expect(readProgress({ schemaVersion: 9 })).toEqual(empty());
    const evo = divine();
    evo.quests[0].start = 5;
    expect(questProgress(evo.quests[0], empty(), "div")).toMatchObject({ value: 5, max: 20, done: false, state: "open" });
    const p = { ...empty(), evolutions: { div: { state: "locked", quests: { goblins: { value: 18, state: "open" } } } } };
    evo.quests[0].need = 10; // the GM lowered the goal
    expect(questProgress(evo.quests[0], readProgress({ ...p, schemaVersion: 1 }), "div")).toMatchObject({ value: 10, done: true });
  });

  it("the player counts, finishes, the GM approves or rejects (progress kept); 4 approvals make it ready", () => {
    const rules = sword([divine()]);
    let p = setQuestValue(rules, empty(), "div", "fragments", 10).progress;
    expect(askQuest(rules, empty(), "div", "fragments").ok).toBe(false);
    p = askQuest(rules, p, "div", "fragments").progress;
    expect(setQuestValue(rules, p, "div", "fragments", 3).ok).toBe(false); // waiting for the GM
    p = judgeQuest(rules, p, "div", "fragments", "reject").progress;
    expect(questProgress(rules.evolutions[0].quests[1], p, "div")).toMatchObject({ value: 10, state: "open" });
    p = judgeQuest(rules, p, "div", "fragments", "approve").progress;
    expect(evolutionStatus(rules.evolutions[0], rules.evolutions, p)).toMatchObject({ approved: 1, needed: 4, ready: false });
    p = approveAll(rules, p, "div");
    expect(evolutionStatus(rules.evolutions[0], rules.evolutions, p)).toMatchObject({ approved: 4, ready: true });
  });

  it("any 3 of 5, optional quests never count, in order opens one after another", () => {
    const evo = { ...divine(), needs: { mode: "count", n: 3 }, inOrder: true };
    evo.quests.push(q("extra", "check", 1, { optional: true }), q("fifth", "check"));
    const rules = sword([evo]);
    expect(questOpen(evo, 1, empty())).toBe(false);
    let p = judgeQuest(rules, empty(), "div", "goblins", "approve").progress;
    expect(questOpen(evo, 1, p)).toBe(true);
    expect(setQuestValue(rules, empty(), "div", "fragments", 2).ok).toBe(false);
    p = judgeQuest(rules, p, "div", "fragments", "approve").progress;
    p = judgeQuest(rules, p, "div", "extra", "approve").progress;
    expect(evolutionStatus(evo, [evo], p)).toMatchObject({ approved: 2, needed: 3, ready: false });
    p = judgeQuest(rules, p, "div", "unbreakable", "approve").progress;
    expect(evolutionStatus(evo, [evo], p).ready).toBe(true);
  });

  it("after and 'not with': Holy Blade or Cursed Blade, never both", () => {
    const holy = { ...newEvolution("holy"), name: "Holy", quests: [q("a", "check")], excludes: ["cursed"] };
    const cursed = { ...newEvolution("cursed"), name: "Cursed", quests: [q("b", "check")] };
    const later = { ...newEvolution("later"), name: "Later", quests: [q("c", "check")], after: "holy" };
    const rules = sword([holy, cursed, later]);
    expect(validateItemRules(rules)).toEqual([]);
    let p = approveAll(rules, empty(), "holy");
    p = approveAll(rules, p, "cursed");
    p = approveAll(rules, p, "later");
    expect(evolutionStatus(later, rules.evolutions, p).blocked).toBe("after");
    p = setEvolution(rules, p, "holy", "unlock").progress;
    expect(evolutionStatus(cursed, rules.evolutions, p)).toMatchObject({ blocked: "excludes", ready: false });
    expect(setEvolution(rules, p, "cursed", "unlock").ok).toBe(false);
    expect(evolutionStatus(later, rules.evolutions, p).ready).toBe(true);
  });
});

describe("evolutions: who sees what", () => {
  it("everything / no reward / name only / secret until revealed; the GM sees all; unlocked shows all", () => {
    const e = (show) => ({ ...divine(), show });
    expect(visibleParts(e("all"), [], empty(), false)).toEqual({ quests: true, reward: true });
    expect(visibleParts(e("noReward"), [], empty(), false)).toEqual({ quests: true, reward: false });
    expect(visibleParts(e("nameOnly"), [], empty(), false)).toEqual({ quests: false, reward: false });
    expect(visibleParts(e("secret"), [], empty(), false)).toBeNull();
    expect(visibleParts(e("secret"), [], empty(), true)).toEqual({ quests: true, reward: true });
    const rules = sword([e("secret")]);
    const shown = setEvolution(rules, empty(), "div", "reveal").progress;
    expect(visibleParts(e("secret"), [], shown, false)).toEqual({ quests: true, reward: false });
  });
});

describe("evolutions: the reward, added on top (once)", () => {
  it("unlocking adds the reward to the item as it plays; the item's own rules never change; locking takes it back", () => {
    const rules = sword([divine()]);
    expect(applyEvolutions(rules, empty())).toBe(rules);
    let p = approveAll(rules, empty(), "div");
    expect(setEvolution(rules, p, "div", "unlock", { force: false }).ok).toBe(true);
    p = setEvolution(rules, p, "div", "unlock").progress;
    const played = applyEvolutions(rules, p);
    expect(played.increases.map((i) => i.id)).toEqual(["hp", "evo-div-hp"]);
    expect(validateItemRules(played)).toEqual([]);
    expect(rules.increases).toHaveLength(1);
    expect(evolutionOfEntry(rules, "evo-div-hp")?.name).toBe("Divine Awakening");
    expect(setEvolution(rules, p, "div", "unlock").ok).toBe(false); // given once
    const locked = setEvolution(rules, p, "div", "lock").progress;
    expect(applyEvolutions(rules, locked).increases).toHaveLength(1);
  });

  it("the GM can unlock early (force); a reward can add moves, change rarity, name and picture", () => {
    const evo = { ...divine(), reward: { moves: ["Item.inferno"], look: { rarity: "divine", name: "Dawnblade", img: "dawn.webp" } } };
    const rules = { ...sword([evo]), kind: "branch", moves: ["Item.flame"] };
    expect(setEvolution(rules, empty(), "div", "unlock").ok).toBe(false);
    const p = setEvolution(rules, empty(), "div", "unlock", { force: true }).progress;
    const played = applyEvolutions(rules, p);
    expect(played.moves).toEqual(["Item.flame", "Item.inferno"]);
    expect(played.rarity).toBe("divine");
    expect(evolvedLook(played, p)).toEqual({ name: "Dawnblade", img: "dawn.webp" });
  });

  it("readPlayedRules reads the two flags of an item document", () => {
    const rules = sword([divine()]);
    const p = setEvolution(rules, approveAll(rules, empty(), "div"), "div", "unlock").progress;
    expect(readPlayedRules({ item: rules, evolution: p }).increases).toHaveLength(2);
    expect(readPlayedRules({ item: rules }).increases).toHaveLength(1);
    expect(readPlayedRules(null)).toBeNull();
  });

  it("asking and declining the unlock keeps every approval", () => {
    const rules = sword([divine()]);
    let p = approveAll(rules, empty(), "div");
    p = setEvolution(rules, p, "div", "ask").progress;
    p = setEvolution(rules, p, "div", "decline").progress;
    expect(evolutionStatus(rules.evolutions[0], rules.evolutions, p)).toMatchObject({ state: "locked", approved: 4, ready: true });
  });
});
