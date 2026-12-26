import * as E from "../../core/trees/edit.mjs";
import * as B from "../../core/trees/build.mjs";
import { cleanRarity } from "../../core/rarity.mjs";
import { buxaRulesOf } from "../base/buxa-items.mjs";
import { openPicker } from "../base/doc-picker.mjs";
import { closeMenu, openMenu } from "./editor-menu.mjs";
import { importAskHtml } from "./tree-html.mjs";

/** The dock under the board (board 134). held: stays in hand until used · menu: opens one. */
export const TOOLS = Object.freeze([
  { id: "select", held: true }, { id: "node", held: true }, { id: "branch", menu: true }, { id: "ring" }, { id: "group", held: true },
  { id: "text", held: true }, { id: "library", held: true }, { id: "find", held: true }, { id: "more", menu: true }
]);
const TYPED = "input, select, textarea, [contenteditable=true]";

/**
 * The dock, the top bar's buttons, the keys and Find of the tree window (board 134). ed: the window (tree-editor.mjs).
 * deps: { env, share, library, menus, newId, say (node-say) } → { run(ed, what, button), key(ed, e), find(ed, text), template(ed, e), back(ed) }
 */
export function createEditorTools({ env, share, library, menus, newId, say }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);

  async function howMany(title, value) {
    const n = await env.foundry.applications.api.DialogV2.prompt({
      window: { title }, classes: ["bxf", "bxf-dialog"],
      content: `<label class="bxf-field"><span>${L("BUXA.TreeEd.HowMany")}</span><input type="number" name="n" min="2" max="64" value="${value}" autofocus></label>`,
      ok: { label: L("BUXA.TreeEd.Make"), callback: (_e, b) => Number(b.form.elements.n.value) }
    }).catch(() => null);
    return Number.isInteger(n) && n >= 2 ? Math.min(64, n) : null;
  }

  /** A menu over its button; a second click on the button closes it. */
  function menuOf(ed, b, items) {
    if (b.getAttribute("aria-expanded") === "true") return closeMenu();
    const r = b.getBoundingClientRect();
    openMenu(ed.board, r.left, r.top - 6, items, { back: ed.stage, trigger: b, onClose: () => b.setAttribute("aria-expanded", "false") });
    // Above the dock, not over it.
    const menu = ed.board.querySelector(".bxf-tm");
    if (menu) menu.style.top = `${Math.max(4, r.top - ed.board.getBoundingClientRect().top - menu.offsetHeight - 6)}px`;
    b.setAttribute("aria-expanded", "true");
    return null;
  }

  /** Where a new row of nodes starts: under the picked node (linked to it), else in the middle of the view. */
  function startOf(ed) {
    const from = ed.node() ? ed.draft.nodes[ed.node()] : null;
    const [cx, cy] = ed.center();
    return from ? { from: from.id, x: from.x, y: from.y + B.STEP } : { from: null, x: cx, y: cy - B.STEP };
  }
  async function branch(ed, how) {
    const at = startOf(ed);
    let things = [];
    if (how === "things") {
      for (const p of (await openPicker({ tab: "skills", multi: true })) ?? []) {
        const doc = await env.foundry.utils.fromUuid(p.uuid).catch(() => null);
        const rules = doc ? buxaRulesOf(doc) : null;
        if (rules) things.push({ uuid: p.uuid, name: doc.name, img: doc.img, rarity: cleanRarity(rules.rarity, "common"), kind: rules.kind });
      }
      if (!things.length || !ed.rendered) return;
      const r = B.branchOf(ed.draft, things, at.x, at.y, newId, at.from);
      ed.placed(r.tree, r.ids);
      return;
    }
    const n = await howMany(L("BUXA.TreeEd.ChainAsk"), 5);
    if (!n || !ed.rendered) return;
    let tree = ed.draft;
    let last = at.from;
    things = Array.from({ length: n }, (_, i) => E.newNode(newId(), at.x, at.y + i * B.STEP, { color: at.from ? ed.draft.nodes[at.from].color : "", start: !at.from && i === 0 && !Object.keys(ed.draft.nodes).length }));
    for (const node of things) { tree = E.addNode(tree, node); if (last) tree = E.connect(tree, last, node.id, "to"); last = node.id; }
    ed.placed(tree, things.map((x) => x.id));
  }
  async function ring(ed) {
    const n = await howMany(L("BUXA.TreeEd.RingAsk"), 8);
    if (!n || !ed.rendered) return;
    const [cx, cy] = ed.center();
    const r = E.ring(ed.draft, n, cx, cy, Math.max(120, n * 20), newId);
    ed.placed(r.tree, r.ids);
  }
  async function importFile(ed) {
    const tree = await share.pickFile();
    if (!tree || !(await ed.ask(L("BUXA.TreeEd.ImportTitle"), importAskHtml(tree.name, F)))) return;
    // Undoable until Save; the tree keeps its name and who has it.
    ed.commit({ ...tree, name: ed.draft.name, assigned: ed.draft.assigned });
    ed.fit();
  }

  // --- find ---
  const barOf = (ed) => ed.part("findbar");
  function openFind(ed, on = barOf(ed).hidden) {
    barOf(ed).hidden = !on;
    ed.element.querySelector('[data-te="find"]').setAttribute("aria-pressed", String(on));
    const input = ed.part("find");
    if (on) { input.focus(); input.select(); return find(ed, input.value); }
    input.value = "";
    ed.canvas.highlight([]);
    ed.focusBoard();
    return null;
  }
  function find(ed, text) {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    const tree = ed.tab === "people" ? ed.saved ?? ed.draft : ed.draft;
    const hits = words.length ? Object.values(tree.nodes).filter((n) => { const t = say.words(n); return words.every((w) => t.includes(w)); }).sort((a, b) => a.y - b.y || a.x - b.x).map((n) => n.id) : [];
    ed.found = { ids: hits, at: -1 };
    ed.canvas.highlight(hits);
    ed.part("found").textContent = words.length ? String(hits.length) : "";
  }
  function nextFound(ed, by = 1) {
    const f = ed.found;
    if (!f?.ids.length) return;
    f.at = (f.at + by + f.ids.length) % f.ids.length;
    ed.canvas.focus(f.ids[f.at]);
    if (ed.tab === "build" && !ed.trying) ed.select([f.ids[f.at]]);
    ed.part("found").textContent = `${f.at + 1} / ${f.ids.length}`;
  }

  async function run(ed, what, b) {
    switch (what) {
      case "select": return ed.hold("select");
      case "group": {
        // Picked nodes are framed at once; else drag the frame on the board.
        if (ed.sel.nodes.length) { const [cx, cy] = ed.center(); return ed.addGroup(E.groupBox(ed.draft, ed.sel.nodes, cx, cy)); }
        return ed.hold(ed.held === "group" ? "select" : "group");
      }
      case "node": case "text": return ed.hold(ed.held === what ? "select" : what);
      case "branch": return menuOf(ed, b, menus.branch(ed.api(), startOf(ed), (how) => branch(ed, how)));
      case "more": return menuOf(ed, b, menus.more(ed.api()));
      case "ring": return ring(ed);
      case "library": return library.show(ed.element);
      case "find": return openFind(ed);
      case "templates": {
        const box = ed.part("tpls");
        box.hidden = !box.hidden;
        if (!box.hidden) box.innerHTML = share.panelHtml();
        return null;
      }
      case "try": return ed.tryIt();
      case "undo": return ed.undo(true);
      case "redo": return ed.undo(false);
      case "save": return ed.save();
      case "discard": return ed.discard();
      case "snap": ed.snapOn = !ed.snapOn; return null;
      case "fit": return ed.fit();
      case "unpreview": ed.previewAs = null; ed.head(); return ed.paint();
      case "export": return share.download(ed.draft);
      case "import": return importFile(ed);
      case "fix": return ed.fix?.(b);
      default: return null;
    }
  }

  /** The templates panel: place one in the middle of the view, or delete it. */
  async function template(ed, e) {
    const b = e.target.closest("[data-te-tpl]");
    if (!b) return;
    if (b.dataset.teTpl === "delete") { await share.removeTemplate(b.dataset.id); ed.part("tpls").innerHTML = share.panelHtml(); return; }
    const node = share.place(b.dataset.id, ...ed.center());
    if (node) ed.placed(E.addNode(ed.draft, node), [node.id]);
  }

  function key(ed, e) {
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    const use = () => e.preventDefault();
    if (ctrl && k === "s") { use(); e.target.blur?.(); return ed.save(); }
    if (ctrl && k === "f" && ed.tab !== "rules" && ed.tab !== "history") { use(); return openFind(ed, true); }
    if (e.target === ed.part("find")) {
      if (e.key === "Enter") { use(); nextFound(ed, e.shiftKey ? -1 : 1); }
      if (e.key === "Escape") { use(); e.stopPropagation(); openFind(ed, false); }
      return null;
    }
    if (e.target.closest(TYPED)) {
      // Escape in a box keeps what was typed and goes back to the board; the window stays.
      if (e.key === "Escape" && !e.defaultPrevented) { use(); e.target.blur(); ed.focusBoard(); }
      return null;
    }
    if (ed.tab === "build" || ed.tab === "rules") {
      if (ctrl && k === "z") { use(); return ed.undo(!e.shiftKey); }
      if (ctrl && k === "y") { use(); return ed.undo(false); }
    }
    const { nodes: ids, group, link, text } = ed.sel;
    if (ed.tab !== "build" || ed.trying) return null;
    if (ctrl && k === "a") { use(); return ed.select(Object.keys(ed.draft.nodes)); }
    if (ctrl && k === "c" && ids.length) return share.copy(ed.draft, ids, ed.treeId);
    if (ctrl && (k === "v" || k === "d")) {
      use();
      const d = k === "d" ? (ids.length ? E.duplicate(ed.draft, ids, newId) : null) : share.paste(ed.draft, ed.treeId, ed.center());
      return d?.ids.length ? ed.placed(d.tree, d.ids) : null;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      use();
      const t = ed.draft;
      ed.select([]);
      if (link !== null) return ed.commit(E.disconnect(t, link));
      if (text) return ed.commit(B.deleteText(t, text), { reindex: false });
      return group ? ed.commit(E.deleteGroup(t, group)) : ids.length ? ed.commit(E.deleteNodes(t, ids)) : null;
    }
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (step && ids.length) {
      use();
      // Ctrl + arrow: the next node on that side.
      if (ctrl) { const side = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" }[e.key]; const r = ed.node() ? B.growNode(ed.draft, ed.node(), side, newId) : null; return r?.id ? ed.placed(r.tree, [r.id]) : null; }
      const d = E.GRID * (e.shiftKey ? 5 : 1);
      return ed.commit(E.moveNodes(ed.draft, ids, step[0] * d, step[1] * d, ed.snapOn ? E.GRID : 0));
    }
    if (step) return null;
    // Typing with nodes picked goes to "type to add".
    if (!ctrl && !e.altKey && e.key.length === 1 && /\S/.test(e.key) && ids.length && !e.target.closest("button")) ed.element.querySelector("[data-ins-type]")?.focus();
    return null;
  }

  /** Escape (ui/base/escape-stack): the Library's thing to place, the search, the templates, the tool in hand, Try it, what is picked; → false: close. */
  function back(ed) {
    const { nodes: ids, group, link, text } = ed.sel;
    if (library.putDown()) return true;
    if (!barOf(ed).hidden) openFind(ed, false);
    else if (!ed.part("tpls").hidden) ed.part("tpls").hidden = true;
    else if (ed.held !== "select") ed.hold("select");
    else if (ed.trying) ed.tryIt(false);
    else if (ed.tab === "build" && (ids.length || group || link !== null || text)) ed.select([]);
    else return false;
    return true;
  }

  return { run, key, find, template, back };
}
