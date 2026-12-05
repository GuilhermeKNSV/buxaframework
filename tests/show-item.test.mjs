import { describe, it, expect, vi } from "vitest";
import { readShowItem, showItemContext, postShowItem, installShowItem, SHOW_ITEM_VERSION } from "../src/ui/chat/show-item.mjs";

const flags = (f) => ({ buxaframework: { showItem: f } });

describe("show item in chat (owner 2026-12-05)", () => {
  it("reads only its own versioned flag", () => {
    expect(readShowItem(flags({ schemaVersion: SHOW_ITEM_VERSION, uuid: "Actor.a.Item.i" }))).toEqual({ uuid: "Actor.a.Item.i" });
    expect(readShowItem(flags({ uuid: "Actor.a.Item.i" }))).toBeNull();
    expect(readShowItem(flags({ schemaVersion: SHOW_ITEM_VERSION, uuid: "" }))).toBeNull();
    expect(readShowItem({})).toBeNull();
  });

  it("the chat card has nothing to press", () => {
    const c = showItemContext({ name: "Fire Bolt", actions: { show: true, canUse: true }, rolls: [{ formula: "1d4", pick: "0" }], evoTab: { on: false }, warning: "bad" });
    expect(c.actions.show).toBe(false);
    expect(c.rolls).toEqual([{ formula: "1d4" }]);
    expect(c.evoTab).toBeNull();
    expect(c.warning).toBe("");
  });

  it("posts a public message with the uuid and the name", async () => {
    const create = vi.fn(async (d) => d);
    const env = { ChatMessage: { create, getSpeaker: ({ actor }) => ({ alias: actor?.name }) } };
    const d = await postShowItem(env, { name: "<Bolt>", uuid: "Actor.a.Item.i", actor: { name: "Aria" } });
    expect(d.whisper).toBeUndefined();
    expect(d.speaker).toEqual({ alias: "Aria" });
    expect(d.content).toContain("&#60;Bolt&#62;");
    expect(readShowItem(d.flags)).toEqual({ uuid: "Actor.a.Item.i" });
    // Owner 2026-12-05: players saw only the name; the card a player would see is saved in the message.
    const withCard = await postShowItem(env, { name: "Bolt", uuid: "Actor.a.Item.i", actor: null }, null, "<article>card</article>");
    expect(withCard.content).toBe('<div class="bxf bxf-showitem"><article>card</article></div>');
  });

  it("each client draws the card from the item; a gone item keeps the stored name", async () => {
    let hook;
    const item = { name: "Fire Bolt" };
    const renderTemplate = vi.fn(async (_t, ctx) => `<article>${ctx.name}${ctx.actions.show}</article>`);
    const env = { Hooks: { on: (_n, f) => { hook = f; } }, foundry: { utils: { fromUuidSync: (u) => (u === "Actor.a.Item.i" ? item : null) }, applications: { handlebars: { renderTemplate } } } };
    installShowItem({ env, contextOf: (it) => ({ name: it.name, actions: { show: true } }), template: "t.hbs" });
    const box = (html) => ({ innerHTML: html });
    const shown = box("<p>Fire Bolt</p>");
    hook({ flags: flags({ schemaVersion: 1, uuid: "Actor.a.Item.i" }) }, { querySelector: () => shown });
    await vi.waitFor(() => expect(shown.innerHTML).toBe('<div class="bxf bxf-showitem"><article>Fire Boltfalse</article></div>'));
    const gone = box("<p>Old</p>");
    hook({ flags: flags({ schemaVersion: 1, uuid: "Actor.b.Item.x" }) }, { querySelector: () => gone });
    await Promise.resolve();
    expect(gone.innerHTML).toBe("<p>Old</p>");
  });
});
