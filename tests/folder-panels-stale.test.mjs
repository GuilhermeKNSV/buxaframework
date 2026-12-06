// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { createFolderPanels } from "../src/ui/directory/folder-panels.mjs";

/** A folder deleted (here or by another GM) while its panel is open must leave the open list. */
describe("folder panels: a deleted open folder", () => {
  it("drops out of the open list, so Escape is not swallowed by an invisible panel", async () => {
    let folders = [{ id: "f1", name: "Loot", parent: null, type: "Item", sort: 0, color: "", flag: null }];
    const s = { openFolders: [], sort: "manual" };
    const directory = {
      documentName: "Item", active: true, element: document.createElement("div"),
      _canCreateEntry: () => true, sortView: {}, render: () => {}, collection: { get: () => null },
      _getEntryContextOptions: () => [], _getFolderContextOptions: () => []
    };
    const env = {
      document, innerWidth: 1000, addEventListener: () => {},
      game: { i18n: { localize: (k) => k, format: (k) => k }, folders: { get: () => null } },
      foundry: { applications: { handlebars: { renderTemplate: async (_t, v) => `<section data-panel="${v.id}"></section>` }, ux: { ContextMenu: { implementation: class { constructor() {} } } } } }
    };
    const panels = createFolderPanels({ env, directory, data: () => ({ folders, docs: [] }), state: () => s, move: () => {}, moveFolder: () => {}, create: () => {}, createFolder: () => {} });
    panels.toggle("f1", 0);
    await new Promise((r) => setTimeout(r, 0));
    expect(s.openFolders).toEqual(["f1"]);
    folders = [];
    await panels.refresh();
    expect(s.openFolders).toEqual([]);
    const host = document.querySelector(".bxf-dir-panels");
    expect(host.children.length).toBe(0);
    // No room kept for a panel that is not drawn.
    expect(host.style.width === "" || host.style.width === "0px").toBe(true);
  });
});
