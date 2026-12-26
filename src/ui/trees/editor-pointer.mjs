import * as E from "../../core/trees/edit.mjs";
import * as B from "../../core/trees/build.mjs";
import { SIZE_PX } from "../../core/trees/tree.mjs";
import { openMenu } from "./editor-menu.mjs";

/**
 * The mouse on the board of the tree window (boards 59, 61, 134) and what is drawn over the tree for it.
 * Press a node: pick it (Shift adds), drag to move. The + on its four sides: click for the next node there, drag onto a
 * node to link the two, drag to empty space for a new linked node. Press a line or words: pick them. Drag a group's name
 * to move it with its nodes (Alt: the frame alone), its corner to resize it. Drag empty space: pick several (Shift adds).
 * A held tool (Node, Group, Text) takes the next press on empty space; Shift keeps it.
 * ed: the window ({ draft, sel, held (the tool), canvas, linkMode, snapOn, op, commit, select, paint, addAt, menus, api, idlers }).
 */
const PLUS = 9;

export function createEditorPointer(ed, { newId, menus }) {
  const grid = () => (ed.snapOn ? E.GRID : 0);
  const one = () => (ed.sel.nodes.length === 1 ? ed.draft.nodes[ed.sel.nodes[0]] ?? null : null);

  /** The four + of the picked node, in screen pixels. */
  function pluses() {
    const n = one();
    if (!n || (ed.op && ed.op.kind !== "link")) return [];
    const s = ed.canvas.view.scale;
    if (s < 0.3) return [];
    const [x, y] = ed.canvas.screenOf(n.x, n.y);
    const half = (SIZE_PX[n.size] ?? 44) * s / 2 * (n.shape === "diamond" ? 1.15 : 1);
    const words = ed.draft.names !== false && s >= 0.45 && (n.label || n.ranks[0].rewards.length) ? Math.max(9.5, Math.min(14, 12 * s + 0.5)) * 2 + 10 : 0;
    const gap = half + PLUS + 6;
    return Object.entries(B.SIDES).map(([side, [dx, dy]]) => ({ side, x: x + dx * gap, y: y + dy * (gap + (side === "down" ? words : 0)) }));
  }

  const at0 = (g, at) => at[0] >= g.x && at[0] <= g.x + g.w && at[1] >= g.y && at[1] <= g.y + g.h;
  function groupAt(at) {
    const k = 1 / ed.canvas.view.scale;
    for (const g of [...ed.draft.groups].reverse()) {
      if (Math.abs(at[0] - (g.x + g.w)) < 11 * k && Math.abs(at[1] - (g.y + g.h)) < 11 * k) return { g, part: "corner" };
      if (at[0] < g.x || at[0] > g.x + g.w) continue;
      if (at[1] >= g.y - 6 * k && at[1] <= g.y + Math.max(24, 30 * k * Math.min(1, ed.canvas.view.scale))) return { g, part: "title" };
      if (at[1] >= g.y + g.h && at[1] <= g.y + g.h + 22 * k) return { g, part: "title" };
    }
    return null;
  }

  function down(e, id, at) {
    const r = ed.canvas.el.getBoundingClientRect();
    const [sx, sy] = [e.clientX - r.left, e.clientY - r.top];
    ed.focusBoard();
    const plus = pluses().find((p) => Math.abs(p.x - sx) <= PLUS + 3 && Math.abs(p.y - sy) <= PLUS + 3);
    if (plus) return start(e, { kind: "link", from: one().id, side: plus.side, at, x: e.clientX, y: e.clientY });
    if (id) {
      const had = ed.sel.nodes.includes(id);
      const nodes = e.shiftKey || e.ctrlKey ? (had ? ed.sel.nodes.filter((x) => x !== id) : [...ed.sel.nodes, id]) : had ? ed.sel.nodes : [id];
      ed.select(nodes);
      if (nodes.includes(id)) start(e, { kind: "move", from: at, base: ed.draft, ids: [...nodes], id, had, moved: false });
      return true;
    }
    if (ed.held === "node") { ed.addAt(at[0], at[1]); if (!e.shiftKey) ed.hold("select"); return true; }
    // (On release: a press gives the board the keyboard, and the new words want it for typing.)
    if (ed.held === "text") return start(e, { kind: "newText", from: at, at, keep: e.shiftKey });
    if (ed.held === "group") return start(e, { kind: "newGroup", from: at, at, keep: e.shiftKey });
    const words = B.textAt(ed.draft, at[0], at[1]);
    if (words) { ed.select([], { text: words.id }); return start(e, { kind: "words", from: at, base: ed.draft, t: { ...words }, moved: false }); }
    const hit = groupAt(at);
    if (hit?.part === "corner") { ed.select([], { group: hit.g.id }); return start(e, { kind: "size", from: at, base: ed.draft, g: { ...hit.g }, moved: false }); }
    // Owner 2026-11-29: a click on a line picks it (its colour, style, ends in the side panel).
    const li = E.linkAt(ed.draft, at[0], at[1], 8 / ed.canvas.view.scale);
    if (li >= 0) { ed.select([], { link: li }); return true; }
    if (hit) {
      ed.select([], { group: hit.g.id });
      return start(e, { kind: "group", from: at, base: ed.draft, g: { ...hit.g }, ids: e.altKey ? [] : E.nodesIn(ed.draft, hit.g.x, hit.g.y, hit.g.x + hit.g.w, hit.g.y + hit.g.h), moved: false });
    }
    // Board 61: a drag on empty space selects (Shift adds to the selection).
    return start(e, { kind: "box", from: at, at, add: e.shiftKey });
  }

  function start(e, op) {
    ed.op = op;
    const el = ed.canvas.el;
    el.setPointerCapture(e.pointerId);
    const move = (ev) => { if (ev.pointerId === e.pointerId) onMove(ev); };
    // (Drops that waited for the drag to end go on once it has: library.drop → whenIdle.)
    const done = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", stop); for (const r of ed.idlers.splice(0)) r(); };
    const up = (ev) => { if (ev.pointerId !== e.pointerId) return; done(); onUp(ev); };
    // The press was taken away (touch scroll, a dialog, the window lost focus): drop what it was doing.
    const stop = (ev) => { if (ev.pointerId !== e.pointerId) return; done(); cancel(); };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", stop);
    return true;
  }

  function cancel() {
    const op = ed.op;
    ed.op = null;
    if (op?.base) { ed.draft = op.base; ed.paint(false); } else ed.canvas.redraw();
  }

  function onMove(e) {
    const op = ed.op;
    if (!op) return;
    const at = ed.canvas.worldAt(e.clientX, e.clientY);
    op.at = at;
    if (["link", "box", "newGroup"].includes(op.kind)) { ed.canvas.redraw(); return; }
    const dx = at[0] - op.from[0];
    const dy = at[1] - op.from[1];
    if (!op.moved && Math.hypot(dx, dy) * ed.canvas.view.scale < 4) return;
    op.moved = true;
    if (op.kind === "move") ed.draft = E.moveNodes(op.base, op.ids, dx, dy, grid(), op.base);
    if (op.kind === "group") {
      const [nx, ny] = [E.snap(op.g.x + dx, grid()), E.snap(op.g.y + dy, grid())];
      ed.draft = B.moveGroup(op.base, op.g, op.ids, nx - op.g.x, ny - op.g.y);
    }
    if (op.kind === "size") ed.draft = E.patchGroup(op.base, op.g.id, { w: Math.max(80, E.snap(op.g.w + dx, grid())), h: Math.max(80, E.snap(op.g.h + dy, grid())) });
    if (op.kind === "words") ed.draft = B.patchText(op.base, op.t.id, { x: Math.round(op.t.x + dx), y: Math.round(op.t.y + dy) });
    ed.paint(false);
  }

  function onUp(e) {
    const op = ed.op;
    ed.op = null;
    if (!op) return;
    if (op.kind === "link") return dropLink(e, op);
    const small = op.at ? Math.hypot(op.at[0] - op.from[0], op.at[1] - op.from[1]) * ed.canvas.view.scale < 4 : true;
    if (op.kind === "box") {
      // A click inside a group picks the group.
      const g = small && !op.add ? ed.draft.groups.findLast((x) => at0(x, op.from)) : null;
      if (g) return ed.select([], { group: g.id });
      const ids = small ? [] : E.nodesIn(ed.draft, op.from[0], op.from[1], op.at[0], op.at[1]);
      ed.select(op.add ? [...new Set([...ed.sel.nodes, ...ids])] : ids);
      return;
    }
    if (op.kind === "newText") { ed.addText(op.from); if (!op.keep) ed.hold("select"); return; }
    if (op.kind === "newGroup") {
      const [a, b] = [op.from, op.at];
      const box = small ? E.groupBox(ed.draft, [], a[0], a[1]) : { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.max(80, Math.abs(b[0] - a[0])), h: Math.max(80, Math.abs(b[1] - a[1])) };
      ed.addGroup(Object.fromEntries(Object.entries(box).map(([k, v]) => [k, E.snap(v, grid())])));
      if (!op.keep) ed.hold("select");
      return;
    }
    if (op.moved) { const moved = ed.draft; ed.draft = op.base; ed.commit(moved); return; }
    // A plain click on one of several picked nodes picks just it.
    if (op.kind === "move" && op.had && op.ids.length > 1 && !e.shiftKey && !e.ctrlKey) ed.select([op.id]);
  }

  /** The + let go: on a node = a line, in place = the next node on that side, on empty space = a new linked node. */
  function dropLink(e, op) {
    const to = ed.canvas.hitAt(e.clientX, e.clientY);
    const far = Math.hypot(e.clientX - op.x, e.clientY - op.y);
    if (to && to !== op.from) return ed.commit(E.connect(ed.draft, op.from, to, ed.linkMode), { reindex: false });
    if (far < 6) { const r = B.growNode(ed.draft, op.from, op.side, newId); return r.id ? ed.placed(r.tree, [r.id]) : ed.canvas.redraw(); }
    if (to) return ed.canvas.redraw();
    const from = ed.draft.nodes[op.from];
    const id = newId();
    const next = E.addNode(ed.draft, E.newNode(id, E.snap(op.at[0], grid()), E.snap(op.at[1], grid()), { size: from.size, shape: from.shape, color: from.color, rarity: from.rarity }));
    return next.nodes[id] ? ed.placed(E.connect(next, op.from, id, ed.linkMode), [id]) : ed.canvas.redraw();
  }

  /** Board 61: right-click opens the menu of what is under the mouse: a node, a line, a group, or empty space. */
  function context(e, id, at) {
    const o = { back: ed.stage };
    if (id) {
      if (!ed.sel.nodes.includes(id)) ed.select([id]);
      return openMenu(ed.board, e.clientX, e.clientY, menus.node(ed.api(), id, ed.sel.nodes), o);
    }
    const i = E.linkAt(ed.draft, at[0], at[1], 10 / ed.canvas.view.scale);
    if (i >= 0) {
      // The line the menu is about stays lit while it is open.
      ed.menuLine = ed.draft.links[i];
      ed.canvas.redraw();
      return openMenu(ed.board, e.clientX, e.clientY, menus.line(ed.api(), i), { ...o, onClose: () => { ed.menuLine = null; ed.canvas?.redraw(); } });
    }
    return openMenu(ed.board, e.clientX, e.clientY, menus.empty(ed.api(), [E.snap(at[0], grid()), E.snap(at[1], grid())]), o);
  }

  // --- drawn over the tree ---------------------------------------------------------------------------------------------
  const dashed = (ctx, x0, y0, x1, y1, fill = false) => {
    const [x, y, w, h] = [Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)];
    if (fill) { ctx.fillStyle = "rgba(217,178,90,.1)"; ctx.fillRect(x, y, w, h); }
    ctx.setLineDash(fill ? [] : [5, 4]);
    ctx.strokeRect(x, y, w, h);
    ctx.setLineDash([]);
  };
  function pickedLine(ctx, g) {
    const l = ed.menuLine && ed.draft.links.includes(ed.menuLine) ? ed.menuLine : ed.sel.link !== null ? ed.draft.links[ed.sel.link] ?? null : null;
    const [na, nb] = l ? [ed.draft.nodes[l.a], ed.draft.nodes[l.b]] : [];
    if (!na || !nb) return;
    const [ax, ay] = g.toScreen(na.x, na.y);
    const [bx, by] = g.toScreen(nb.x, nb.y);
    // From edge to edge, so it does not cover the two nodes.
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const [ux, uy] = [(bx - ax) / len, (by - ay) / len];
    const [ra, rb] = [g.size(na) / 2 + 4, g.size(nb) / 2 + 4];
    ctx.strokeStyle = "rgba(255,255,255,.55)";
    ctx.lineWidth = Math.max(4, 7 * g.scale);
    ctx.beginPath();
    ctx.moveTo(ax + ux * ra, ay + uy * ra);
    ctx.lineTo(bx - ux * rb, by - uy * rb);
    ctx.stroke();
  }
  function decorate(ctx, g) {
    ctx.save();
    const gr = ed.draft.groups.find((x) => x.id === ed.sel.group);
    if (gr) {
      const [x, y] = g.toScreen(gr.x, gr.y);
      const [x2, y2] = g.toScreen(gr.x + gr.w, gr.y + gr.h);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1;
      dashed(ctx, x - 4, y - 4, x2 + 4, y2 + 4);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x2 - 6, y2 - 6, 12, 12);
    }
    pickedLine(ctx, g);
    const op = ed.op;
    ctx.strokeStyle = "#d9b25a";
    ctx.lineWidth = 2;
    if (op?.kind === "link") {
      const a = ed.draft.nodes[op.from];
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(...g.toScreen(a.x, a.y));
      ctx.lineTo(...g.toScreen(op.at[0], op.at[1]));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.lineWidth = 1;
    if (op && ["box", "newGroup"].includes(op.kind)) dashed(ctx, ...g.toScreen(...op.from), ...g.toScreen(...op.at), true);
    for (const p of pluses()) {
      ctx.fillStyle = "#0b0a15";
      ctx.fillRect(p.x - PLUS - 2, p.y - PLUS - 2, PLUS * 2 + 4, PLUS * 2 + 4);
      ctx.fillStyle = "#d9b25a";
      ctx.fillRect(p.x - PLUS, p.y - PLUS, PLUS * 2, PLUS * 2);
      ctx.fillStyle = "#1a1406";
      ctx.fillRect(p.x - 5, p.y - 1, 10, 2);
      ctx.fillRect(p.x - 1, p.y - 5, 2, 10);
    }
    ctx.restore();
  }

  return { down, context, decorate };
}
