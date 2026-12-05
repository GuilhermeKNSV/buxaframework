import { describe, it, expect } from "vitest";
import { buildEvolutionView } from "../src/ui/sheets/evolution-view.mjs";
import { newEvolution, newQuest, readProgress, judgeQuest, setQuestValue, askQuest } from "../src/core/items/evolutions.mjs";
import { defaultItemRules } from "../src/core/items/rules.mjs";
import { setGives } from "../src/ui/base/gives.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";
import { readGiveIcons } from "../src/core/gives/catalog.mjs";

setGives(() => ({ cfg: defaultProgressionConfig(), icons: readGiveIcons(null), L: (k) => k.split(".").pop() }));
const L = (k) => k.split(".").pop();
const F = (k, d) => `${L(k)}${JSON.stringify(d)}`;
const q = (id, type, need = 1) => ({ ...newQuest(id, type), name: id, need });
const evo = (extra = {}) => ({ ...newEvolution("div"), name: "Divine", quests: [q("a", "counter", 3), q("b", "check")],
  reward: { increases: [{ id: "x", target: { kind: "attribute", key: "str", field: "value" }, mode: "flat", value: 2, activation: "passive", discovery: "revealed" }] }, ...extra });
const rules = (e) => ({ ...defaultItemRules(), evolutions: [e] });
const empty = readProgress(null);

describe("evolutions on the sheet (board 70 A)", () => {
  it("the first evolution in progress is open; the owner gets − / + and Mark done; no reward is shown (owner 2026-12-05)", () => {
    const v = buildEvolutionView(rules(evo()), empty, { L, F, isOwner: true });
    const e = v.evolutions[0];
    expect(e).toMatchObject({ open: true, approved: 0, needed: 2 });
    expect(e.reward).toBeUndefined();
    expect(e.quests[0]).toMatchObject({ canStep: true, canDown: false, canUp: true, canFinish: false, counter: true });
    expect(e.quests[1]).toMatchObject({ canCheck: true, checked: false });
  });

  it("a full counter offers Finish; a waiting quest and an approved one have no controls", () => {
    const r = rules(evo());
    let p = setQuestValue(r, empty, "div", "a", 3).progress;
    expect(buildEvolutionView(r, p, { L, F, isOwner: true }).evolutions[0].quests[0]).toMatchObject({ canFinish: true, done: true });
    p = askQuest(r, p, "div", "a").progress;
    expect(buildEvolutionView(r, p, { L, F, isOwner: true }).evolutions[0].quests[0]).toMatchObject({ asked: true, canStep: false, canFinish: false });
    p = judgeQuest(r, p, "div", "a", "approve").progress;
    const e = buildEvolutionView(r, p, { L, F, isOwner: true }).evolutions[0];
    expect(e.quests[0]).toMatchObject({ approved: true, canStep: false });
    expect(e.segs.map((s) => s.on)).toEqual([true, false]);
  });

  it("someone who doesn't own the item sees progress but no controls; in order shows what opens it", () => {
    const v = buildEvolutionView(rules(evo({ inOrder: true })), empty, { L, F, isOwner: false });
    expect(v.evolutions[0].quests[0]).toMatchObject({ canStep: false, canFinish: false });
    expect(v.evolutions[0].quests[1]).toMatchObject({ locked: true, lockedSay: expect.stringContaining("\"a\"") });
  });

  it("old no reward reads as everything / name only / secret for players; the GM sees the secret one, marked", () => {
    expect(buildEvolutionView(rules(evo({ show: "noReward" })), empty, { L, F }).evolutions[0]).toMatchObject({ showCount: true });
    const nameOnly = buildEvolutionView(rules(evo({ show: "nameOnly" })), empty, { L, F }).evolutions[0];
    expect(nameOnly).toMatchObject({ showCount: false, quests: [] });
    expect(buildEvolutionView(rules(evo({ show: "secret" })), empty, { L, F })).toBeNull();
    expect(buildEvolutionView(rules(evo({ show: "secret" })), empty, { L, F, isGM: true }).evolutions[0].gmSecret).toBe(true);
  });

  it("closed rows list no quests; an item without evolutions has no section", () => {
    expect(buildEvolutionView(rules(evo()), empty, { L, F, open: new Set() }).evolutions[0].quests).toEqual([]);
    expect(buildEvolutionView(defaultItemRules(), empty, { L, F })).toBeNull();
  });

  it("ready with nobody asked: the owner may ask, the GM may unlock", () => {
    const r = rules(evo());
    let p = judgeQuest(r, empty, "div", "a", "approve").progress;
    p = judgeQuest(r, p, "div", "b", "approve").progress;
    expect(buildEvolutionView(r, p, { L, F, isOwner: true }).evolutions[0]).toMatchObject({ canAsk: true, canUnlock: false });
    expect(buildEvolutionView(r, p, { L, F, isOwner: true, isGM: true }).evolutions[0]).toMatchObject({ canAsk: false, canUnlock: true });
  });
});
