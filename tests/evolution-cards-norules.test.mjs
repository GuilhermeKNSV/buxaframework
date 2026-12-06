import { describe, it, expect } from "vitest";
import { wireEvolutionCards } from "../src/ui/chat/evolution-cards.mjs";

describe("evolution card on an item without Buxa rules", () => {
  it("settles the card instead of crashing on rules.evolutions", async () => {
    let hook = null;
    const updates = [];
    const created = [];
    const env = {
      game: { i18n: { localize: (k) => k, format: (k) => k }, user: { isGM: true, name: "GM" }, users: { get: () => null } },
      foundry: { utils: { fromUuid: async () => ({ uuid: "I1", name: "Sword" }), escapeHTML: (s) => s } },
      CONFIG: { ChatMessage: { documentClass: { create: async (d) => created.push(d) } } },
      Hooks: { on: (_n, fn) => { hook = fn; } }
    };
    const progress = {
      decide: async () => ({ ok: true }),
      setupOf: () => null,
      progressOf: () => ({})
    };
    let viewed = 0;
    const cards = { view: () => { viewed++; return null; }, render: async () => "" };
    wireEvolutionCards({ env, progress, cards });
    const message = { id: "m1", flags: { buxaframework: { evoCard: { kind: "ready", item: "I1", evo: "e1", by: "u1", done: false } } }, update: async (u) => updates.push(u) };
    let click = null;
    hook(message, { querySelector: () => ({ addEventListener: (_t, fn) => { click = fn; }, remove() {} }) });
    let caught = null;
    const onErr = (e) => { caught = e; };
    process.on("unhandledRejection", onErr);
    click({ target: { closest: () => ({ dataset: { evoAct: "approve" } }) } });
    await new Promise((r) => setTimeout(r, 10));
    process.off("unhandledRejection", onErr);
    expect(caught).toBe(null);
    expect(viewed).toBe(0);
    expect(updates).toEqual([{ "flags.buxaframework.evoCard.done": true }]);
    expect(created).toEqual([]);
  });
});
