import { describe, it, expect, vi } from "vitest";
import { buildEvolutionConfigView, rewardDraft, rewardBack, wireEvolutionConfig } from "../src/ui/apps/evolution-config.mjs";
import { sampleRules, EVOLUTION_SAMPLE } from "../src/services/dev-samples.mjs";
import { validateItemRules, defaultItemRules } from "../src/core/items/rules.mjs";
import { readProgress } from "../src/core/items/evolutions.mjs";
import { setGives } from "../src/ui/base/gives.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";
import { readGiveIcons } from "../src/core/gives/catalog.mjs";

setGives(() => ({ cfg: defaultProgressionConfig(), icons: readGiveIcons(null), L: (k) => k.split(".").pop() }));
const L = (k) => k.split(".").pop();
const F = (k, d) => `${L(k)}${JSON.stringify(d)}`;

describe("Configure → Evolutions (board 70 D)", () => {
  it("lists the evolutions as tabs and edits the selected one; the GM sees a copy's progress only once saved", () => {
    const rules = sampleRules(EVOLUTION_SAMPLE);
    const v = buildEvolutionConfigView(rules, { e: 1, q: 1 }, { L, F, progressFlag: {}, savedIds: new Set(["div"]) });
    expect(v.tabs.map((t) => t.on)).toEqual([false, true, false]);
    expect(v.sel).toMatchObject({ base: "evolutions.1", name: "Divine Awakening", reward: { empty: false } });
    expect(v.sel.quest).toMatchObject({ base: "evolutions.1.quests.1", counter: true, need: 10 });
    expect(v.sel.after.find((o) => o.selected).value).toBe("awk");
    expect(v.sel.progress.quests).toHaveLength(4);
    expect(buildEvolutionConfigView(rules, { e: 2 }, { L, F, progressFlag: {}, savedIds: new Set() }).sel).toMatchObject({ progress: null, unsaved: true });
    expect(buildEvolutionConfigView(rules, { e: 0 }, { L, F, progressFlag: null }).sel.progress).toBeNull();
  });

  it("the reward is edited as an item of its own and goes back into the evolution, keeping its new look", () => {
    const rules = sampleRules(EVOLUTION_SAMPLE);
    rules.evolutions[1].reward.look = { name: "Dawnblade" };
    const r = rewardDraft(rules, 1);
    expect(r.increases).toHaveLength(1);
    expect(validateItemRules(r)).toEqual([]);
    const edited = { ...r, dice: [{ id: "d9", name: "Radiant", label: "Radiant", mode: "fixed", count: 1, faces: 6, modifier: { kind: "none" }, bonus: 0, rollMode: "normal" }] };
    const back = rewardBack(rules, 1, edited);
    expect(back.evolutions[1].reward).toMatchObject({ increases: [expect.anything()], dice: [expect.anything()], look: { name: "Dawnblade" } });
    expect(validateItemRules(back)).toEqual([]);
    expect(rules.evolutions[1].reward.dice).toBeUndefined();
  });

  it("add, link both ways with 'not with', and remove (links to it go too)", async () => {
    let draft = { ...defaultItemRules(), evolutions: [] };
    let ui = { e: 0, q: 0 };
    const handlers = {};
    const root = { contains: () => true };
    let n = 0;
    wireEvolutionConfig(root, { scope: { listen: (_t, type, fn) => { handlers[type] = fn; } }, get: () => draft, set: (next) => { draft = next; },
      ui: () => ui, select: (s) => { ui = s; }, newId: () => `id${(n += 1)}`, editReward: vi.fn(), act: vi.fn(), L });
    const click = (data) => handlers.click({ target: { closest: () => ({ dataset: data }) } });
    await click({ evoCfg: "add" });
    await click({ evoCfg: "add" });
    expect(draft.evolutions).toHaveLength(2);
    ui = { e: 0, q: 0 };
    await click({ evoCfg: "exclude", id: draft.evolutions[1].id });
    expect(draft.evolutions[0].excludes).toEqual([draft.evolutions[1].id]);
    expect(draft.evolutions[1].excludes).toEqual([draft.evolutions[0].id]);
    ui = { e: 1, q: 0 };
    await click({ evoCfg: "remove" });
    expect(draft.evolutions).toHaveLength(1);
    expect(draft.evolutions[0].excludes).toEqual([]);
    expect(validateItemRules(draft)).toEqual([]);
    expect(readProgress(null).evolutions).toEqual({});
  });
});
