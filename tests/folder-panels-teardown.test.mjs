// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { createFolderPanels } from "../src/ui/directory/folder-panels.mjs";

// Opening panels in one directory closes the others'. A torn-down directory must leave that list, or it is kept
// alive forever and still told to close (and redraw) on every toggle.
function make() {
  const teardown = [];
  const renders = [];
  const s = { openFolders: [], sort: "manual" };
  const directory = {
    documentName: "Item", active: true, element: document.createElement("div"),
    _canCreateEntry: () => true, sortView: {}, render: (o) => renders.push(o), collection: { get: () => null },
    _getEntryContextOptions: () => [], _getFolderContextOptions: () => [],
    bxfScope: { add: (fn) => teardown.push(fn) }
  };
  const env = {
    document, innerWidth: 1000, addEventListener: () => {}, removeEventListener: () => {},
    game: { i18n: { localize: (k) => k, format: (k) => k }, folders: { get: () => null } },
    foundry: { applications: { handlebars: { renderTemplate: async (_t, v) => `<section data-panel="${v.id}"></section>` }, ux: { ContextMenu: { implementation: class { constructor() {} } } } } }
  };
  const folders = [{ id: "f1", name: "Loot", parent: null, type: "Item", sort: 0, color: "", flag: null }];
  const panels = createFolderPanels({ env, directory, data: () => ({ folders, docs: [] }), state: () => s, move: () => {}, moveFolder: () => {}, create: () => {}, createFolder: () => {} });
  return { panels, s, renders, tearDown: () => teardown.forEach((fn) => fn()) };
}

describe("folder panels: directory teardown", () => {
  it("a torn-down directory is no longer closed by another directory's toggle", () => {
    const dead = make();
    dead.panels.toggle("f1", 0);
    dead.tearDown();
    const live = make();
    dead.renders.length = 0;
    live.panels.toggle("f1", 0);
    expect(dead.s.openFolders).toEqual(["f1"]);
    expect(dead.renders).toEqual([]);
    live.tearDown();
  });
});
