import { PROGRESS, SIZE_PX, basePointsName, basePointsOn } from "../../core/trees/tree.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { esc } from "../../core/html.mjs";
import { notices } from "../base/notices.mjs";
import { paintFaces } from "./canvas-words.mjs";
import { historyLine } from "./tree-history.mjs";

/**
 * The Characters and History tabs of the tree window (board 134; the Assign and Overview windows before). They act on
 * the saved tree at once. Characters: who has the tree, points given or taken, reset; the tree shows who learned what
 * (round faces). With a character picked, a click on a node gives them a rank and a right-click takes one back, whatever
 * the path or points say. The table shows the same as nodes × characters. A shared tree has one Party line.
 * ed.who = { picked, table, query }
 * deps: { env, trees (services/trees), giveTable(id) }
 */
const ROWS = 200;
const LOG = 200;

export function createEditorPeople({ env, trees, giveTable = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const pictures = new Map();
  const nodeName = (tree, id) => tree.nodes[id]?.label || L("BUXA.TreeNode.Unnamed");
  const membersOf = (t) => [...env.game.actors].filter((a) => trees.isMember(t, a));

  /** One line per one who learns: each character, or the party of a shared tree. → [{ id, name, img, actor }] */
  function learners(t) {
    const list = membersOf(t);
    if (t.tree.progress !== "shared") return list.map((a) => ({ id: a.id, name: a.name, img: a.img, actor: a }));
    return list.length ? [{ id: "party", name: L("BUXA.TreeOverview.Party"), img: t.tree.img, actor: list[0] }] : [];
  }
  const pickedOf = (ed, t) => learners(t).find((x) => x.id === ed.who.picked) ?? null;

  // --- the board ---
  function states(ed) {
    const t = trees.get(ed.treeId);
    if (!t) return {};
    const one = pickedOf(ed, t);
    if (one) {
      const v = trees.view(t.id, one.actor)?.states ?? {};
      // The GM sees every node here, hidden or not.
      return Object.fromEntries(Object.entries(v).map(([id, s]) => [id, s.state === "hidden" ? { ...s, state: "locked" } : s]));
    }
    const progs = learners(t).map((x) => trees.progressOf(t, x.actor).ranks);
    return Object.fromEntries(Object.values(t.tree.nodes).map((n) => { const rank = Math.max(0, ...progs.map((r) => r[n.id] ?? 0)); return [n.id, { state: rank ? "learned" : "locked", rank, max: n.ranks.length }]; }));
  }
  function faces(ed, ctx, g) {
    const t = trees.get(ed.treeId);
    if (!t || g.scale < 0.2) return;
    const who = learners(t).map((x) => ({ ...x, ranks: trees.progressOf(t, x.actor).ranks }));
    const im = (src) => {
      if (!src) return null;
      if (!pictures.has(src)) { const p = new env.Image(); p.onload = () => ed.canvas?.redraw(); p.src = src; pictures.set(src, p); }
      const p = pictures.get(src);
      return p.complete && p.naturalWidth ? p : null;
    };
    for (const n of Object.values(t.tree.nodes)) {
      const list = who.filter((x) => x.ranks[n.id]).map((x) => ({ im: im(x.img), rank: n.ranks.length > 1 ? x.ranks[n.id] : 0, on: x.id === ed.who.picked }));
      if (!list.length) continue;
      const [x, y] = g.toScreen(n.x, n.y);
      paintFaces(ctx, { x, bottom: y - ((SIZE_PX[n.size] ?? 44) * g.scale) / 2 + 6 * g.scale, s: g.scale, faces: list });
    }
  }

  /** Which character of a shared tree gets the rewards of a given rank. */
  async function whoGets(t) {
    const list = membersOf(t);
    if (list.length < 2) return list[0] ?? null;
    const pick = await env.foundry.applications.api.DialogV2.wait({ window: { title: L("BUXA.TreeOverview.Who") }, classes: ["bxf", "bxf-dialog"], content: `<p>${L("BUXA.TreeOverview.WhoAsk")}</p>`, buttons: list.map((a) => ({ action: a.id, label: a.name })), rejectClose: false }).catch(() => null);
    return pick ? env.game.actors.get(pick) : null;
  }
  async function rank(ed, nodeId, give, who = ed.who.picked) {
    const t = trees.get(ed.treeId);
    const one = t ? learners(t).find((x) => x.id === who) : null;
    if (!one) return give ? notices.info(L(t && learners(t).length ? "BUXA.TreeEd.Who.pickFirst" : "BUXA.Tree.NoOne")) : null;
    const actor = give && t.tree.progress === "shared" ? await whoGets(t) : one.actor;
    if (!actor) return null;
    const r = await trees.gmRank(ed.treeId, actor, nodeId, give);
    if (r?.ok === false) notices.warn(L(`BUXA.TreeNode.Why.${r.reason}`));
    else if (give) ed.canvas?.celebrate(nodeId);
    return show(ed);
  }
  const show = (ed) => { if (!ed.rendered) return; ed.paint(); ed.refresh(); };

  // --- what is drawn ---
  function listView(ed, t) {
    const tree = t.tree;
    const base = basePointsOn(tree);
    const line = (x) => {
      const v = trees.view(t.id, x.actor);
      const p = trees.progressOf(t, x.actor);
      const party = x.id === "party";
      return {
        id: x.id, name: x.name, img: x.img, on: x.id === ed.who.picked, unlocked: !party && !tree.assigned.includes(x.id), canRemove: !party && tree.assigned.includes(x.id),
        n: Object.keys(p.ranks).length, of: Object.keys(tree.nodes).length, canReset: Object.keys(p.ranks).length > 0, canTable: party,
        points: [...(base ? [{ cur: "", name: basePointsName(tree, L("BUXA.TreeEd.Points")), left: v?.points.left ?? 0, gm: party ? t.doc._source.flags?.[MODULE_ID]?.shared?.gm ?? p.gm : p.gm }] : []),
          ...tree.currencies.map((c) => ({ cur: c.id, name: c.name, left: v?.currencies[c.id]?.left ?? 0, gm: p.cur?.[c.id]?.gm ?? 0 }))]
      };
    };
    const rows = learners(t).map(line);
    const inTree = new Set(membersOf(t).map((a) => a.id));
    return {
      progress: PROGRESS.map((id) => ({ id, label: L(`BUXA.Tree.ProgressShort.${id}`), on: id === tree.progress })), rows, many: rows.length > 1, table: ed.who.table,
      party: tree.progress === "shared" ? membersOf(t).map((a) => ({ id: a.id, name: a.name, img: a.img, canRemove: tree.assigned.includes(a.id) })) : [],
      others: env.game.actors.filter((a) => a.type === "character" && !inTree.has(a.id)).map((a) => ({ id: a.id, name: a.name, img: a.img })), none: !env.game.actors.some((a) => a.type === "character")
    };
  }
  function tableView(ed, t) {
    const cols = learners(t);
    const progs = cols.map((c) => trees.progressOf(t, c.actor).ranks);
    const q = ed.who.query.trim().toLowerCase();
    const nodes = Object.values(t.tree.nodes).filter((n) => (q ? (n.label || "").toLowerCase().includes(q) : progs.some((r) => r[n.id])))
      .sort((a, b) => (a.label || a.id).localeCompare(b.label || b.id)).slice(0, ROWS);
    return {
      query: ed.who.query, cols: cols.map((c) => ({ id: c.id, name: c.name, img: c.img, left: trees.view(t.id, c.actor)?.points.left ?? 0 })),
      rows: nodes.map((n) => ({ id: n.id, name: nodeName(t.tree, n.id), img: n.img, cells: cols.map((c, i) => { const r = progs[i][n.id] ?? 0; return { who: c.id, rank: r, text: r ? `${r}/${n.ranks.length}` : "—", full: r >= n.ranks.length }; }) }))
    };
  }
  function historyView(t) {
    const names = new Map([...env.game.actors].map((a) => [a.id, a.name]));
    const days = [];
    for (const e of trees.historyOf(t.id).slice(0, LOG)) {
      const day = new Date(e.t).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
      if (days.at(-1)?.day !== day) days.push({ day, lines: [] });
      days.at(-1).lines.push(historyLine(e, {
        format: F, actorName: (id) => names.get(id) ?? (id === "gm" ? "GM" : null), nodeName: (id) => nodeName(t.tree, id),
        curName: (id) => t.tree.currencies.find((c) => c.id === id)?.name, time: (ms) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      }));
    }
    return { days, canTable: Boolean(giveTable) };
  }

  /** Reset one learner, or everyone (asked). */
  async function reset(ed, id) {
    const t = trees.get(ed.treeId);
    const list = t ? learners(t).filter((x) => (id ? x.id === id : true) && Object.keys(trees.progressOf(t, x.actor).ranks).length) : [];
    if (!list.length) return notices.info(L("BUXA.TreeNode.Why.none-learned"));
    const who = id ? list[0].name : list.map((x) => x.name).join(", ");
    if (!(await ed.ask(L("BUXA.Tree.ResetTitle"), `<p>${F("BUXA.Tree.ResetAsk", { who: esc(who) })}</p>`))) return null;
    for (const x of list) {
      const r = await trees.reset(t.id, x.actor, { byGM: true });
      if (r?.ok === false) notices.warn(L(`BUXA.TreeNode.Why.${r.reason}`));
    }
    return show(ed);
  }
  const assign = (ed, fn) => trees.edit(ed.treeId, fn, "tree-settings").then(() => show(ed));

  return {
    states, faces, rank,
    draw(ed) {
      const t = trees.get(ed.treeId);
      if (!t) return;
      if (ed.tab === "history") { ed.draw(ed.part("page"), "history", historyView(t), "history"); return; }
      ed.draw(ed.part("people"), "people", listView(ed, t), "people");
      if (ed.who.table) ed.draw(ed.part("page"), "table", tableView(ed, t), "table");
    },
    click(ed, e) {
      const cell = e.target.closest("[data-tp-cell]");
      if (cell) return rank(ed, cell.closest("[data-node]").dataset.node, true, cell.dataset.tpCell);
      const b = e.target.closest("[data-tp]");
      if (!b) return null;
      const { tp, value, cur = "", n } = b.dataset;
      const t = trees.get(ed.treeId);
      if (!t) return null;
      const actor = learners(t).find((x) => x.id === value)?.actor;
      switch (tp) {
        case "pick": ed.who.picked = ed.who.picked === value ? null : value; return show(ed);
        case "table": ed.who.table = !ed.who.table; ed.part("page").hidden = !ed.who.table; return ed.refresh();
        case "progress": return value === t.tree.progress ? null : assign(ed, (x) => ({ ...x, progress: value }));
        case "add": return assign(ed, (x) => ({ ...x, assigned: [...new Set([...x.assigned, value])] }));
        case "remove": return assign(ed, (x) => ({ ...x, assigned: x.assigned.filter((a) => a !== value) }));
        case "give": return actor ? trees.givePoints(t.id, actor, Number(n) || 1, cur).then(() => show(ed)) : null;
        case "all": return (async () => { for (const x of learners(t)) await trees.givePoints(t.id, x.actor, 1, ""); return show(ed); })();
        case "reset": return reset(ed, value || null);
        case "chat": return giveTable?.(t.id);
        default: return null;
      }
    },
    context(ed, e) {
      const cell = e.target.closest("[data-tp-cell]");
      if (!cell) return null;
      e.preventDefault();
      return rank(ed, cell.closest("[data-node]").dataset.node, false, cell.dataset.tpCell);
    },
    input(ed, e) {
      if (!e.target.matches("[data-tp-search]")) return;
      ed.who.query = e.target.value;
      const t = trees.get(ed.treeId);
      if (t) ed.draw(ed.part("page"), "table", tableView(ed, t), "table");
    }
  };
}
