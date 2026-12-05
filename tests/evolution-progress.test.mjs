import { describe, it, expect, vi } from "vitest";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { createEvolutionProgress } from "../src/services/evolution-progress.mjs";
import { newEvolution, newQuest, readProgress } from "../src/core/items/evolutions.mjs";
import { defaultItemRules } from "../src/core/items/rules.mjs";
import { readPlayedRules } from "../src/core/items/played.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

const M = "buxaframework";
const evo = () => ({
  ...newEvolution("div"), name: "Divine Awakening", rarity: "divine",
  quests: [{ ...newQuest("frag", "counter"), name: "Ancient Fragments", need: 3 }, { ...newQuest("trial", "check"), name: "Final Trial" }],
  reward: { increases: [{ id: "hp", target: { kind: "resource", key: "hp", field: "value" }, mode: "percent", value: 20, activation: "passive", discovery: "revealed" }] }
});

function setup({ gm = false, owner = true } = {}) {
  const logger = silentLogger();
  const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
  const item = makeDoc({ flags: { [M]: { item: { ...defaultItemRules(), evolutions: [evo()] } } } }, { uuid: "Actor.a.Item.sword" });
  item.isOwner = owner;
  const who = { isGM: gm };
  const cards = { ask: vi.fn(async () => {}), unlocked: vi.fn(async () => {}) };
  const svc = createEvolutionProgress({ moduleId: M, gateway, cards, user: () => ({ id: who.isGM ? "gm" : "p1", name: who.isGM ? "GM" : "Aria", isGM: who.isGM }), logger });
  return { svc, item, cards, who };
}
const prog = (item) => readProgress(item._source.flags[M].evolution);

describe("evolution progress (board 70, part 3)", () => {
  it("the owner counts up and down; others can't; the setup is never written", async () => {
    const { svc, item } = setup();
    await svc.step(item, "div", "frag", 1);
    await svc.step(item, "div", "frag", 1);
    await svc.step(item, "div", "frag", -1);
    expect(prog(item).evolutions.div.quests.frag.value).toBe(1);
    expect(item._source.flags[M].item.evolutions[0].quests[0].need).toBe(3);
    const stranger = setup({ owner: false });
    expect(await stranger.svc.step(stranger.item, "div", "frag", 1)).toEqual({ ok: false, reason: "not-owner" });
  });

  it("Finish asks the GM once the goal is reached; Approve from the card; a second click on the same card does nothing", async () => {
    const { svc, item, cards, who } = setup();
    expect((await svc.finish(item, "div", "frag")).ok).toBe(false);
    await svc.set(item, "div", "frag", 3);
    expect((await svc.finish(item, "div", "frag")).ok).toBe(true);
    expect(cards.ask).toHaveBeenCalledWith(expect.objectContaining({ kind: "quest", evo: "div", quest: "frag" }));
    expect(await svc.judge(item, "div", "frag", "approve")).toEqual({ ok: false, reason: "gm-only" });
    who.isGM = true;
    expect((await svc.judge(item, "div", "frag", "approve", { expectAsked: true })).ok).toBe(true);
    expect((await svc.judge(item, "div", "frag", "approve", { expectAsked: true })).reason).toBe("stale");
    expect(prog(item).evolutions.div.quests.frag.state).toBe("approved");
  });

  it("Reject keeps the progress; the last approval sends the Complete card; Complete changes nothing on the item (an old reward included) and tells everyone", async () => {
    const { svc, item, cards, who } = setup();
    await svc.set(item, "div", "trial", 1);
    await svc.finish(item, "div", "trial");
    who.isGM = true;
    await svc.judge(item, "div", "trial", "reject", { expectAsked: true });
    expect(prog(item).evolutions.div.quests.trial).toEqual({ value: 1, state: "open" });
    await svc.judge(item, "div", "trial", "approve");
    expect(cards.ask).toHaveBeenCalledTimes(1);
    await svc.judge(item, "div", "frag", "approve");
    expect(cards.ask).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "evolution", evo: "div" }));
    expect(prog(item).evolutions.div.state).toBe("asked");
    expect((await svc.decide(item, "div", "unlock", { expectAsked: true })).ok).toBe(true);
    expect(cards.unlocked).toHaveBeenCalledOnce();
    expect(readPlayedRules(item._source.flags[M]).increases).toEqual([]);
    expect((await svc.decide(item, "div", "unlock")).reason).toBe("already");
  });

  it("Not yet keeps every approval; the GM can unlock early or lock again", async () => {
    const { svc, item, who } = setup({ gm: true });
    await svc.judge(item, "div", "frag", "approve");
    await svc.judge(item, "div", "trial", "approve");
    expect((await svc.decide(item, "div", "decline", { expectAsked: true })).ok).toBe(true);
    expect(prog(item).evolutions.div).toMatchObject({ state: "locked", quests: { frag: { state: "approved" }, trial: { state: "approved" } } });
    const early = setup({ gm: true });
    expect((await early.svc.decide(early.item, "div", "unlock", { force: true })).ok).toBe(true);
    expect((await early.svc.decide(early.item, "div", "lock")).ok).toBe(true);
    expect(readPlayedRules(early.item._source.flags[M]).increases).toEqual([]);
    who.isGM = false;
    expect((await svc.decide(item, "div", "unlock")).reason).toBe("gm-only");
  });

  it("Reset through the real gateway takes the quest back to its start (a nested key is deleted, not left behind)", async () => {
    const { svc, item } = setup({ gm: true });
    await svc.set(item, "div", "frag", 2);
    await svc.judge(item, "div", "frag", "approve");
    expect(prog(item).evolutions.div.quests.frag.state).toBe("approved");
    expect((await svc.judge(item, "div", "frag", "reset")).ok).toBe(true);
    expect(prog(item).evolutions.div.quests.frag).toBeUndefined();
  });

  it("after Not yet, the owner can ask again (the GM gets the Unlock card once more)", async () => {
    const { svc, item, cards, who } = setup({ gm: true });
    await svc.judge(item, "div", "frag", "approve");
    await svc.judge(item, "div", "trial", "approve");
    await svc.decide(item, "div", "decline");
    who.isGM = false;
    expect((await svc.askUnlock(item, "div")).ok).toBe(true);
    expect(prog(item).evolutions.div.state).toBe("asked");
    expect(cards.ask).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "evolution" }));
    expect((await svc.askUnlock(item, "div")).ok).toBe(false);
  });
});
