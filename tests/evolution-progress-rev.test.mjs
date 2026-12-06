import { describe, it, expect, vi } from "vitest";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { createEvolutionProgress } from "../src/services/evolution-progress.mjs";
import { newEvolution, newQuest, readProgress } from "../src/core/items/evolutions.mjs";
import { defaultItemRules } from "../src/core/items/rules.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

const M = "buxaframework";
const evo = () => ({ ...newEvolution("div"), name: "Div", quests: [{ ...newQuest("frag", "counter"), name: "Frag", need: 3 }] });

function setup(evolutionFlag) {
  const logger = silentLogger();
  const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
  const item = makeDoc({ flags: { [M]: { item: { ...defaultItemRules(), evolutions: [evo()] }, evolution: evolutionFlag } } }, { uuid: "Actor.a.Item.sword" });
  item.isOwner = true;
  const cards = { ask: vi.fn(async () => {}), unlocked: vi.fn(async () => {}) };
  const svc = createEvolutionProgress({ moduleId: M, gateway, cards, user: () => ({ id: "p1", name: "Aria", isGM: false }), logger });
  return { svc, item };
}

describe("evolution progress: the revision check uses the stored rev", () => {
  it("progress saved with an unknown schemaVersion (read as nothing done) can still be moved, not 'busy' forever", async () => {
    const { svc, item } = setup({ schemaVersion: 99, rev: 4, evolutions: { div: { state: "unlocked" } } });
    const res = await svc.step(item, "div", "frag", 1);
    expect(res.ok).toBe(true);
    expect(readProgress(item._source.flags[M].evolution).evolutions.div.quests.frag.value).toBe(1);
  });

  it("a damaged rev (not a whole number) does not lock the item either", async () => {
    const { svc, item } = setup({ schemaVersion: 1, rev: 2.5, evolutions: {} });
    expect((await svc.step(item, "div", "frag", 1)).ok).toBe(true);
  });
});
