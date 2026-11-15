// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { createEditorLibrary } from "../src/ui/trees/editor-library.mjs";
import { createPanelInput } from "../src/ui/trees/editor-panel.mjs";
import { defaultTree, readTree } from "../src/core/trees/tree.mjs";
import { defaultItemRules } from "../src/core/items/rules.mjs";
// Buxa items only (owner): test items carry a Buxa item configuration.
const buxa = () => ({ buxaframework: { item: defaultItemRules() } });

// Editor bug hunt (2026-11-15, library drawer and side panel): each test failed before its fix.
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const n = (o = {}) => ({ x: 0, y: 0, ranks: [{ cost: 1, rewards: [] }], ...o });
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

function makeEnv({ docs = {}, items = [], packs = [], localStorage = store(), delay = 0 } = {}) {
  let k = 0;
  return {
    localStorage,
    game: { i18n: { localize: (x) => x, format: (x) => x }, items, packs },
    foundry: { utils: { randomID: () => `new${++k}`, fromUuid: async (u) => { await wait(delay); return docs[u] ?? null; } } }
  };
}
const share = { list: () => [{ id: "t1", name: "Tpl", node: { img: "", rarity: "common" } }], place: () => null };
const item = (uuid, name = "Sword") => ({ uuid, name, img: "", documentName: "Item", flags: buxa() });

function makeApi(tree) {
  const api = {
    tree, commits: [], selected: null, alive: true, idle: null,
    draft: () => api.tree,
    commit: (t) => { api.commits.push(t); api.tree = t; },
    select: (ids) => { api.selected = ids; },
    snapOn: () => false, hitAt: () => api.hit ?? null, worldAt: () => [100, 50],
    rankOf: () => 0, flash: () => {}, showRanks: () => {},
    isAlive: () => api.alive, whenIdle: () => api.idle
  };
  return api;
}
const dropOf = (data, o = {}) => ({ clientX: 0, clientY: 0, shiftKey: false, ...o, dataTransfer: { getData: () => (typeof data === "string" ? data : JSON.stringify(data)) } });
const tree = () => readTree({ ...defaultTree("T"), nodes: { a: n({ start: true }), b: n({ x: 200 }) }, links: [] });

describe("tree editor library: drops", () => {
  it("a uuid that is not an Item (an Actor, a Journal page) is ignored", async () => {
    const env = makeEnv({ docs: { "Actor.x": { uuid: "Actor.x", name: "Bob", documentName: "Actor" } } });
    const lib = createEditorLibrary({ env, share });
    const api = makeApi(tree());
    expect(await lib.drop(dropOf({ type: "Item", uuid: "Actor.x" }), api)).toBe(true);
    expect(api.commits).toEqual([]);
  });

  it("plain text, a Folder or an Actor drag is not ours", async () => {
    const lib = createEditorLibrary({ env: makeEnv(), share });
    const api = makeApi(tree());
    expect(await lib.drop(dropOf("hello"), api)).toBe(false);
    expect(await lib.drop(dropOf("null"), api)).toBe(false);
    expect(await lib.drop(dropOf({ type: "Actor", uuid: "Actor.x" }), api)).toBe(false);
    expect(await lib.drop(dropOf({ type: "Folder", uuid: "Folder.x" }), api)).toBe(false);
    expect(api.commits).toEqual([]);
  });

  it("Shift-drop beside a node that was deleted while the item loaded: no crash, a free node at the drop point", async () => {
    const env = makeEnv({ docs: { "Item.s": item("Item.s") }, delay: 5 });
    const lib = createEditorLibrary({ env, share });
    const api = makeApi(tree());
    api.hit = "b";
    const p = lib.drop(dropOf({ type: "Item", uuid: "Item.s" }, { shiftKey: true }), api);
    const { b: _gone, ...rest } = api.tree.nodes;
    api.tree = { ...api.tree, nodes: rest };
    await p;
    expect(api.commits).toHaveLength(1);
    const made = Object.values(api.tree.nodes).find((x) => x.label === "Sword");
    expect([made.x, made.y]).toEqual([100, 50]);
    expect(api.tree.links).toEqual([]);
  });

  it("a drop on a node that was deleted while the item loaded makes a node instead of a lost reward", async () => {
    const env = makeEnv({ docs: { "Item.s": item("Item.s") }, delay: 5 });
    const lib = createEditorLibrary({ env, share });
    const api = makeApi(tree());
    api.hit = "b";
    const p = lib.drop(dropOf({ type: "Item", uuid: "Item.s" }), api);
    const { b: _gone, ...rest } = api.tree.nodes;
    api.tree = { ...api.tree, nodes: rest };
    await p;
    expect(Object.values(api.tree.nodes).some((x) => x.label === "Sword")).toBe(true);
    expect(api.selected?.every((id) => api.tree.nodes[id])).toBe(true);
  });

  it("the editor closed while the item loaded: nothing is committed", async () => {
    const env = makeEnv({ docs: { "Item.s": item("Item.s") }, delay: 5 });
    const lib = createEditorLibrary({ env, share });
    const api = makeApi(tree());
    const p = lib.drop(dropOf({ type: "Item", uuid: "Item.s" }), api);
    api.alive = false;
    await p;
    expect(api.commits).toEqual([]);
  });

  it("a node drag begun while the item loaded: the drop waits for it to end (not lost by the move)", async () => {
    const env = makeEnv({ docs: { "Item.s": item("Item.s") }, delay: 5 });
    const lib = createEditorLibrary({ env, share });
    const api = makeApi(tree());
    let release;
    api.idle = new Promise((r) => { release = r; });
    const p = lib.drop(dropOf({ type: "Item", uuid: "Item.s" }), api);
    await wait(20);
    expect(api.commits).toEqual([]);
    api.idle = null;
    release();
    await p;
    expect(api.commits).toHaveLength(1);
  });
});

describe("tree editor library: drawer", () => {
  const mount = () => {
    const root = document.createElement("div");
    root.innerHTML = '<div class="bxf-te"><aside data-te-lib hidden></aside></div>';
    document.body.append(root);
    return root;
  };

  it("a remembered tab or source that no longer exists falls back to the default", () => {
    const localStorage = store();
    localStorage.setItem("bxf-tree-library", JSON.stringify({ tab: "spells", source: 7, query: 3, open: "yes" }));
    const lib = createEditorLibrary({ env: makeEnv({ localStorage }), share });
    expect(lib.isOpen()).toBe(false);
    const root = mount();
    lib.show(root, true);
    expect(root.querySelector(".bxf-tl__tab.is-on")?.dataset.tlTab).toBe("skill");
    expect(root.querySelector("[data-tl-src].is-on")?.dataset.tlSrc).toBe("all");
  });

  it("a slow compendium list does not overwrite the tab picked after it", async () => {
    let finish;
    const pack = { documentName: "Item", getIndex: () => new Promise((r) => { finish = r; }) };
    const lib = createEditorLibrary({ env: makeEnv({ packs: [pack] }), share });
    const root = mount();
    lib.show(root, true); // "skill" tab, waits for the pack
    root.querySelector('[data-tl-tab="template"]').click();
    await wait();
    finish([{ uuid: "Compendium.x.Item.1", name: "Fire", img: "", flags: buxa() }]);
    await wait();
    expect(root.querySelector(".bxf-tl__tab.is-on").dataset.tlTab).toBe("template");
    expect(root.querySelector("[data-tl-tpl]")).not.toBeNull();
  });

  it("typing in the search keeps the same field (focus and caret stay while the list redraws)", async () => {
    const lib = createEditorLibrary({ env: makeEnv({ items: [item("Item.a", "Apple"), item("Item.b", "Bread")] }), share });
    const root = mount();
    lib.show(root, true);
    root.querySelector('[data-tl-tab="item"]').click();
    await wait();
    const find = root.querySelector("[data-tl-find]");
    find.focus();
    find.value = "app";
    find.dispatchEvent(new Event("input", { bubbles: true }));
    await wait(260);
    expect(root.querySelector("[data-tl-find]")).toBe(find);
    expect([...root.querySelectorAll(".bxf-tl__row b")].map((b) => b.textContent)).toEqual(["Apple"]);
  });

  it("a compendium that failed to index is asked again when the drawer opens again", async () => {
    let calls = 0;
    const pack = { documentName: "Item", getIndex: async () => { calls++; if (calls === 1) throw new Error("offline"); return [{ uuid: "Compendium.x.Item.1", name: "Fire", img: "", flags: buxa() }]; } };
    const lib = createEditorLibrary({ env: makeEnv({ packs: [pack] }), share });
    const root = mount();
    lib.show(root, true);
    await wait();
    lib.show(root, false);
    lib.show(root, true);
    await wait();
    root.querySelector('[data-tl-tab="item"]').click();
    await wait();
    expect(calls).toBe(2);
    expect(root.querySelector("[data-tl-uuid]")?.dataset.tlUuid).toBe("Compendium.x.Item.1");
  });
});

describe("tree editor side panel", () => {
  it("one rank less on a one-rank node keeps the rank shown valid", () => {
    const panel = createPanelInput({ env: makeEnv(), share });
    const t = tree();
    const ed = { draft: t, sel: { nodes: ["a"], group: null }, rankAt: 0, node: () => "a", commits: 0, commit() { this.commits++; }, inspector() {}, select() {} };
    const b = document.createElement("button");
    b.dataset.insDo = "rankLess";
    panel.click(ed, { target: b });
    expect(ed.rankAt).toBe(0);
    expect(ed.commits).toBe(0);
  });
});

describe("Buxa items only (owner 2026-11-15)", () => {
  it("a plain dnd5e item (no Buxa configuration) is refused on drop", async () => {
    const env = makeEnv({ docs: { "Item.plain": { uuid: "Item.plain", name: "Acid", img: "", documentName: "Item", flags: { dnd5e: {} } } } });
    const lib = createEditorLibrary({ env, share });
    const api = makeApi(tree());
    expect(await lib.drop(dropOf({ type: "Item", uuid: "Item.plain" }), api)).toBe(true);
    expect(api.commits).toEqual([]);
  });
  it("plain items never show in the library, from the world or a compendium", async () => {
    const plain = { uuid: "Item.p", name: "Acid", img: "", flags: {} };
    const pack = { documentName: "Item", getIndex: async () => [{ uuid: "Compendium.x.Item.1", name: "Abyssal Glaive", img: "", flags: {} }, { uuid: "Compendium.x.Item.2", name: "Fire", img: "", flags: buxa() }] };
    const env = makeEnv({ items: [plain, item("Item.s", "Sword")], packs: [pack] });
    const root = document.createElement("div");
    root.innerHTML = '<div class="bxf-te"><aside data-te-lib hidden></aside></div>';
    const lib = createEditorLibrary({ env, share });
    lib.show(root, true);
    root.querySelector('[data-tl-tab="item"]').click();
    await wait(20);
    const names = [...root.querySelectorAll(".bxf-tl__name b")].map((b) => b.textContent);
    expect(names).toEqual(["Fire", "Sword"]);
  });
});
