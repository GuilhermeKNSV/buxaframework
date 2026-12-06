import { describe, it, expect, vi } from "vitest";
import { newActionData } from "../src/core/items/actions.mjs";

vi.mock("../src/ui/base/item-menu.mjs", () => ({ openItemMenu: vi.fn(async () => "remove") }));
const { createActionsTab } = await import("../src/ui/sheets/actions-tab.mjs");

function rig(name) {
  const confirm = vi.fn(async () => false);
  const env = {
    game: { user: { isGM: true }, i18n: { localize: (k) => k, format: (k, d) => `${k} ${d.name}` } },
    foundry: { applications: { api: { DialogV2: { confirm } } } }
  };
  const item = { id: "a1", name, _source: { flags: newActionData(name, "buxaframework").flags }, delete: vi.fn() };
  const actor = { type: "npc", items: { get: (id) => (id === "a1" ? item : null) } };
  return { tab: createActionsTab({ env, itemUse: {}, progression: null, openItemConfig: () => {} }), confirm, actor, item };
}

describe("actions tab", () => {
  it("escapes the action's name in the remove dialog (no HTML from a name)", async () => {
    const r = rig(`<img src=x onerror="alert(1)">`);
    await r.tab.menu(r.actor, "a1", null);
    expect(r.confirm).toHaveBeenCalledTimes(1);
    const html = r.confirm.mock.calls[0][0].content;
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
    expect(r.item.delete).not.toHaveBeenCalled();
  });
});
