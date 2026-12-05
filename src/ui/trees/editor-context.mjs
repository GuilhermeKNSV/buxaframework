import * as E from "../../core/trees/edit.mjs";

/**
 * What the tree editor's menus hold (board 61): right-click on a node, a line or empty space, and the toolbar's
 * Add ▾ and ⋯ More. Items for ui/trees/editor-menu.mjs.
 * api (from the editor): { draft(), commit(tree, o?), select(ids), addAt(x, y, o?), tool(name), treeId, previewAs(),
 *   setPreview(id), snapOn() }
 * deps: { env, trees, share (editor-share), newId, openAssign?(treeId) }
 */
export function createEditorMenus({ env, trees, share, newId, openAssign = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const keep = { reindex: false };

  function templates(api, [x, y]) {
    const list = share.list();
    if (!list.length) return [{ label: L("BUXA.TreeEd.NoTemplates"), icon: "fa-regular fa-bookmark", disabled: true }];
    return list.map((tp) => ({ label: tp.name, icon: "fa-solid fa-bookmark", run: () => { const node = share.place(tp.id, x, y); if (node) { api.commit(E.addNode(api.draft(), node)); api.select([node.id]); } } }));
  }

  /** On a node (ids: the selection it belongs to, or just it). */
  const node = (api, id, ids) => [
    { label: L("BUXA.TreeEd.Duplicate"), icon: "fa-solid fa-clone", key: "Ctrl D", run: () => { const d = E.duplicate(api.draft(), ids, newId); api.commit(d.tree); api.select(d.ids); } },
    { label: L("BUXA.TreeEd.Copy"), icon: "fa-solid fa-copy", key: "Ctrl C", run: () => share.copy(api.draft(), ids, api.treeId) },
    { label: L("BUXA.TreeEd.StartNode"), icon: "fa-solid fa-flag", on: api.draft().nodes[id].start, run: () => api.commit(E.patchNode(api.draft(), id, { start: !api.draft().nodes[id].start }), keep) },
    { label: L("BUXA.TreeEd.SaveTemplate"), icon: "fa-solid fa-bookmark", run: () => share.saveTemplate(api.draft().nodes[id]) },
    { sep: true },
    { label: ids.length > 1 ? F("BUXA.TreeEd.DeleteN", { n: ids.length }) : L("BUXA.TreeEd.Delete"), icon: "fa-solid fa-trash", key: "Del", danger: true, run: () => api.commit(E.deleteNodes(api.draft(), ids)) }
  ];

  /** On a line (its index). */
  function line(api, i) {
    const mode = E.modeOfLink(api.draft().links[i]);
    const set = (m) => () => api.commit(E.setLinkType(api.draft(), i, m), keep);
    return [
      { title: L("BUXA.TreeEd.LinkType") },
      { label: L("BUXA.TreeEd.Link.to"), icon: "fa-solid fa-arrow-right-long", on: mode === "to", run: set("to") },
      { label: L("BUXA.TreeEd.Link.both"), icon: "fa-solid fa-arrows-left-right", on: mode === "both", run: set("both") },
      { label: L("BUXA.TreeEd.Link.orLong"), icon: "fa-solid fa-diamond", on: mode === "or", run: set("or") },
      ...(mode === "to" ? [{ label: L("BUXA.TreeEd.Flip"), icon: "fa-solid fa-right-left", run: () => api.commit(E.flipLink(api.draft(), i), keep) }] : []),
      { sep: true },
      { label: L("BUXA.TreeEd.RemoveLine"), icon: "fa-solid fa-xmark", danger: true, run: () => api.commit(E.disconnect(api.draft(), i), keep) }
    ];
  }

  /** On empty space (here: the snapped world point). */
  const empty = (api, here) => [
    { label: L("BUXA.TreeEd.NodeHere"), icon: "fa-solid fa-square-plus", run: () => api.addAt(here[0], here[1]) },
    { label: L("BUXA.TreeEd.BigHere"), icon: "fa-solid fa-square-plus", run: () => api.addAt(here[0], here[1], { size: "lg" }) },
    { label: L("BUXA.TreeEd.TemplateHere"), icon: "fa-solid fa-bookmark", sub: templates(api, here) },
    { label: L("BUXA.TreeEd.PasteHere"), icon: "fa-solid fa-paste", key: "Ctrl V", disabled: !share.hasClip(), run: () => { const d = share.paste(api.draft(), api.treeId, here, true); if (d?.ids.length) { api.commit(d.tree); api.select(d.ids); } } },
    { sep: true },
    { label: L("BUXA.TreeEd.SelectAll"), icon: "fa-regular fa-square", key: "Ctrl A", run: () => api.select(Object.keys(api.draft().nodes)) }
  ];

  const add = (api, center) => [
    { label: L("BUXA.TreeEd.AddNode"), icon: "fa-solid fa-square-plus", run: () => api.tool("node") },
    { label: L("BUXA.TreeEd.AddBig"), icon: "fa-solid fa-square-plus", run: () => api.tool("big") },
    { label: L("BUXA.TreeEd.AddGroup"), icon: "fa-regular fa-object-group", run: () => api.tool("group") },
    { label: L("BUXA.TreeEd.RingMenu"), icon: "fa-regular fa-circle", run: () => api.tool("ring") },
    { label: L("BUXA.TreeEd.ChainMenu"), icon: "fa-solid fa-ellipsis", run: () => api.tool("chain") },
    { sep: true },
    { title: L("BUXA.TreeEd.Templates") },
    ...templates(api, center)
  ];

  function more(api) {
    const t = trees.get(api.treeId);
    const people = [...env.game.actors].filter((a) => t && trees.isMember(t, a));
    const as = (id) => () => api.setPreview(id);
    return [
      { label: L("BUXA.TreeEd.PreviewAs"), icon: "fa-solid fa-eye", sub: people.length ? [{ label: L("BUXA.TreeEd.NoPreview"), icon: "fa-solid fa-pen", on: !api.previewAs(), run: as(null) }, ...people.map((a) => ({ label: a.name, icon: "fa-solid fa-user", on: api.previewAs() === a.id, run: as(a.id) }))] : [{ label: L("BUXA.Tree.NoCharacters"), icon: "fa-solid fa-user", disabled: true }] },
      // Owner 2026-12-05: give or take back points from the editor (the Assign window, per character).
      ...(openAssign ? [{ label: L("BUXA.TreeEd.People"), icon: "fa-solid fa-user-plus", run: () => openAssign(api.treeId) }] : []),
      { label: L("BUXA.TreeEd.Snap"), icon: "fa-solid fa-border-all", on: api.snapOn(), key: L(api.snapOn() ? "BUXA.TreeEd.On" : "BUXA.TreeEd.Off"), run: () => api.tool("snap") },
      { sep: true },
      { label: L("BUXA.TreeEd.ExportFile"), icon: "fa-solid fa-file-export", run: () => api.tool("export") },
      { label: L("BUXA.TreeEd.ImportFile"), icon: "fa-solid fa-file-import", run: () => api.tool("import") },
      { sep: true },
      { label: L("BUXA.TreeEd.ManageTemplates"), icon: "fa-solid fa-bookmark", run: () => api.tool("templates") }
    ];
  }

  return { node, line, empty, add, more };
}
