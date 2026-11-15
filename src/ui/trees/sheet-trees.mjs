import { MODULE_ID } from "../../data/module.mjs";
import { createTreeCanvas } from "./tree-canvas.mjs";
import { nodeCard } from "./node-card.mjs";
import { canRefund } from "../../core/trees/progress.mjs";
import { notices } from "../base/notices.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * The Skill Trees tab on the character sheet (board 59, owner 2026-11-14). One chip per tree (points to spend), the
 * tree drawn on a canvas (pan, zoom, search, minimap, fit, jump to a start node) and the node card on hover: what the
 * node gives now, its next rank and cost, its needs, its lore; Learn and Refund. Click a node to keep its card open.
 * Shared trees are written by the GM (players ask through the authority relay).
 * deps: { env, trees (services/trees), act(op, { treeId, actorUuid, nodeId }) → result, statLabel(target), openAssign(id) }
 */
export function createSheetTrees({ env, trees, act, statLabel = (t) => t?.key ?? "", openAssign = () => {} }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const state = new WeakMap(); // sheet → { treeId, views: Map(treeId → view), canvas, pinned }
  const reduced = () => env.document.documentElement.classList.contains("bxf-reduced-motion") || env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
  const info = (uuid) => { try { const d = env.foundry.utils.fromUuidSync?.(uuid); return d ? { name: d.name, img: d.img, rarity: d._source?.flags?.[MODULE_ID]?.item?.rarity ?? d.flags?.[MODULE_ID]?.item?.rarity } : null; } catch { return null; } };

  function stOf(sheet) {
    let s = state.get(sheet);
    if (!s) { s = { treeId: null, views: new Map(), canvas: null, pinned: null }; state.set(sheet, s); }
    return s;
  }

  function context(actor, sheet) {
    if (actor.type === "npc") return null;
    const mine = trees.treesOf(actor);
    if (!mine.length && !env.game.user.isGM) return null;
    const s = stOf(sheet);
    if (!mine.some((t) => t.id === s.treeId)) s.treeId = mine[0]?.id ?? null;
    const cur = s.treeId ? trees.view(s.treeId, actor) : null;
    return {
      none: !mine.length, isGM: env.game.user.isGM,
      trees: mine.map((t) => ({ id: t.id, name: t.tree.name, color: t.tree.color, img: t.tree.img, on: t.id === s.treeId, left: trees.view(t.id, actor)?.points.left ?? 0 })),
      points: cur ? { left: cur.points.left, text: cur.nextAt ? F("BUXA.TreeSheet.NextAt", { level: cur.nextAt }) : "" } : null
    };
  }

  function wire(sheet) {
    const root = sheet.element;
    root.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-tt-tree]");
      if (chip) { stOf(sheet).treeId = chip.dataset.ttTree; stOf(sheet).pinned = null; sheet.render({ parts: ["trees"] }); return; }
      const tool = e.target.closest("[data-tt]");
      if (!tool) return;
      const s = stOf(sheet);
      const c = s.canvas;
      switch (tool.dataset.tt) {
        case "fit": c?.fit(); break;
        case "in": c?.setView({ ...c.view, scale: Math.min(3, c.view.scale * 1.25) }); break;
        case "out": c?.setView({ ...c.view, scale: Math.max(0.06, c.view.scale / 1.25) }); break;
        case "start": { const v = trees.view(s.treeId, sheet.actor); const start = Object.values(v?.tree.nodes ?? {}).find((n) => n.start && (v.prog.ranks[n.id] ?? 0) > 0) ?? Object.values(v?.tree.nodes ?? {}).find((n) => n.start); if (start) c?.focus(start.id); break; }
        case "manage": openAssign(s.treeId); break;
        case "learn": run(sheet, "learn", tool.dataset.node); break;
        case "refund": run(sheet, "refund", tool.dataset.node); break;
        case "close": s.pinned = null; hideCard(sheet); break;
        case "open": { const d = env.foundry.utils.fromUuidSync?.(tool.dataset.uuid); d?.sheet?.render(true); break; }
        default: break;
      }
    });
    root.addEventListener("input", (e) => { if (e.target.matches("[data-tt-search]")) search(sheet, e.target.value); });
    root.addEventListener("keydown", (e) => { if (e.target.matches("[data-tt-search]") && e.key === "Enter") { e.preventDefault(); search(sheet, e.target.value, true); } });
  }

  async function run(sheet, op, nodeId) {
    const s = stOf(sheet);
    const r = await act(op, { treeId: s.treeId, actorUuid: sheet.actor.uuid, nodeId });
    if (r?.ok === false) notices.warn(L(`BUXA.TreeNode.Why.${r.reason}`));
    else s.pinned = nodeId;
  }

  function search(sheet, text, next = false) {
    const s = stOf(sheet);
    const v = trees.view(s.treeId, sheet.actor);
    const q = text.trim().toLowerCase();
    if (!v || !q) { s.canvas?.highlight([]); return; }
    const ids = Object.values(v.tree.nodes).filter((n) => v.states[n.id]?.state !== "hidden" && `${n.label} ${n.lore}`.toLowerCase().includes(q)).map((n) => n.id);
    s.canvas?.highlight(ids);
    if (ids.length) { s.hit = next ? ((s.hit ?? -1) + 1) % ids.length : 0; s.canvas?.focus(ids[s.hit]); }
  }

  /** After each render: (re)attach the canvas, keep this tree's view, redraw the minimap and a pinned card. */
  function afterRender(sheet) {
    const host = sheet.element.querySelector("[data-tt-stage]");
    const s = stOf(sheet);
    if (!host || !s.treeId) { s.canvas?.destroy(); s.canvas = null; return; }
    const v = trees.view(s.treeId, sheet.actor);
    if (!v) return;
    s.canvas?.destroy();
    const c = createTreeCanvas(host, {
      reduced,
      onHover: (id, x, y) => { if (s.pinned) return; if (id) showCard(sheet, id, x, y); else hideCard(sheet); },
      onClick: (id, x, y) => { s.pinned = id; if (id) showCard(sheet, id, x, y); else hideCard(sheet); },
      onView: (view) => { s.views.set(s.treeId, view); mini(sheet); }
    });
    s.canvas = c;
    c.set({ tree: v.tree, states: v.states, look: v.tree.look });
    const saved = s.views.get(s.treeId);
    if (saved) c.setView(saved); else c.fit();
    mini(sheet);
    if (s.pinned) showCard(sheet, s.pinned);
  }

  function showCard(sheet, id, x = null, y = null) {
    const s = stOf(sheet);
    const v = trees.view(s.treeId, sheet.actor);
    const node = v?.tree.nodes[id];
    const box = sheet.element.querySelector("[data-tt-card]");
    if (!node || !box) return;
    const st = v.states[id];
    const refundOk = (v.prog.ranks[id] ?? 0) > 0 && (v.tree.refunds === "players" || env.game.user.isGM) && canRefund(v.tree, v.prog, id).ok;
    const card = nodeCard(node, st, v.tree, { localize: L, format: F, info, statLabel, treeName: (tid) => trees.get(tid)?.tree.name, canRefund: refundOk });
    box.innerHTML = cardHtml(card, id, Boolean(s.pinned), L);
    box.style.setProperty("--c", card.color ?? "var(--bxf-accent)");
    box.hidden = false;
    const stage = sheet.element.querySelector("[data-tt-stage]").getBoundingClientRect();
    const r = box.getBoundingClientRect();
    if (x !== null) {
      let left = x - stage.left + 18;
      let top = y - stage.top - 20;
      if (left + r.width > stage.width - 8) left = x - stage.left - r.width - 18;
      top = Math.max(8, Math.min(top, stage.height - r.height - 8));
      s.cardPos = { left: Math.max(8, left), top };
    }
    // A redraw (after Learn / Refund) keeps the pinned card where it was.
    if (s.cardPos) { box.style.left = `${s.cardPos.left}px`; box.style.top = `${s.cardPos.top}px`; }
  }

  function hideCard(sheet) {
    const box = sheet.element.querySelector("[data-tt-card]");
    if (box) box.hidden = true;
  }

  /** The minimap: every node as a dot, the view as a frame; click to go there. */
  function mini(sheet) {
    const s = stOf(sheet);
    const cv = sheet.element.querySelector("[data-tt-mini]");
    const v = s.treeId ? trees.view(s.treeId, sheet.actor) : null;
    if (!cv || !v || !s.canvas) return;
    const nodes = Object.values(v.tree.nodes).filter((n) => v.states[n.id]?.state !== "hidden" || v.states[n.id]?.show);
    if (nodes.length < 25) { cv.hidden = true; return; }
    cv.hidden = false;
    const g = cv.getContext("2d");
    const W = cv.width;
    const H = cv.height;
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
    for (const n of nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
    const k = Math.min((W - 8) / Math.max(1, x1 - x0), (H - 8) / Math.max(1, y1 - y0));
    const px = (x) => 4 + (x - x0) * k;
    const py = (y) => 4 + (y - y0) * k;
    g.clearRect(0, 0, W, H);
    g.fillStyle = "rgba(7,9,15,.85)";
    g.fillRect(0, 0, W, H);
    for (const n of nodes) {
      const st = v.states[n.id]?.state;
      g.fillStyle = st === "learned" || st === "maxed" ? (n.color || v.tree.color) : st === "can" ? "#8b95a8" : "#2c3652";
      g.fillRect(px(n.x) - 1, py(n.y) - 1, 2, 2);
    }
    const r = s.canvas;
    const host = sheet.element.querySelector("[data-tt-stage]").getBoundingClientRect();
    const vw = host.width / r.view.scale;
    const vh = host.height / r.view.scale;
    g.strokeStyle = "#d9b25a";
    g.lineWidth = 1;
    g.strokeRect(px(r.view.x - vw / 2), py(r.view.y - vh / 2), vw * k, vh * k);
    cv.onclick = (e) => {
      const b = cv.getBoundingClientRect();
      const mx = ((e.clientX - b.left) / b.width) * W;
      const my = ((e.clientY - b.top) / b.height) * H;
      r.setView({ ...r.view, x: x0 + (mx - 4) / k, y: y0 + (my - 4) / k });
    };
  }

  /** Shared trees live on a Journal entry: redraw the sheets of its characters when it changes. */
  env.Hooks.on("updateJournalEntry", (doc) => {
    if (doc.getFlag?.(MODULE_ID, "tree") === undefined) return;
    for (const app of env.foundry.applications.instances.values()) if (app.document?.documentName === "Actor" && app.rendered && trees.get(doc.id)?.tree.assigned.includes(app.document.id)) app.render({ parts: ["trees"] });
  });

  /** The sheet closed: free its canvas (its observer and animation). */
  function close(sheet) {
    const s = state.get(sheet);
    s?.canvas?.destroy();
    if (s) s.canvas = null;
  }

  return { context, wire, afterRender, close };
}

function line(l) {
  const inner = `${l.img ? `<img src="${esc(l.img)}" alt="">` : ""}<span>${esc(l.text)}</span>${l.tag ? `<em>${esc(l.tag)}</em>` : ""}`;
  return l.uuid ? `<button type="button" class="bxf-tt__line" data-tt="open" data-uuid="${esc(l.uuid)}" style="--r: ${l.color || "var(--bxf-line-strong)"}">${inner}</button>` : `<div class="bxf-tt__line is-stat">${inner}</div>`;
}

/** The node card as HTML (pure; L = localize). */
export function cardHtml(c, id, pinned, L) {
  if (c.hidden) return `<h3>${esc(c.name)}</h3><p class="bxf-tt__sub">${esc(c.sub)}</p>${c.needs.map((n) => `<div class="bxf-tt__need ${n.ok ? "is-ok" : "is-no"}">${n.ok ? "✓" : "✕"} ${esc(n.text)}</div>`).join("")}`;
  const ranks = c.ranks.length ? `<div class="bxf-tt__ranks">${c.ranks.map((r) => `<i class="${r.on ? "is-on" : ""}"></i>`).join("")}</div>` : "";
  const now = c.now.length ? `<div class="bxf-tt__sec"><span class="bxf-tt__cap">${L("BUXA.TreeSheet.Now")}</span>${c.now.map(line).join("")}</div>` : "";
  const next = c.next ? `<div class="bxf-tt__sec"><span class="bxf-tt__cap">${L(c.now.length ? "BUXA.TreeSheet.NextRank" : "BUXA.TreeSheet.Gives")} · ${esc(c.next.costText)}</span>${c.next.lines.map(line).join("") || `<div class="bxf-tt__line is-stat"><span>${L("BUXA.TreeSheet.Nothing")}</span></div>`}</div>` : "";
  const needs = c.needs.length ? `<div class="bxf-tt__sec">${c.needs.map((n) => `<div class="bxf-tt__need ${n.ok ? "is-ok" : "is-no"}">${n.ok ? "✓" : "✕"} ${esc(n.text)}</div>`).join("")}</div>` : "";
  const lore = c.lore ? `<p class="bxf-tt__lore">${esc(c.lore)}</p>` : "";
  const buttons = `<div class="bxf-tt__btns">${c.canLearn ? `<button type="button" class="bxf-btn bxf-btn--primary" data-tt="learn" data-node="${esc(id)}">${L(c.now.length ? "BUXA.TreeSheet.LearnNext" : "BUXA.TreeSheet.Learn")}</button>` : c.why ? `<span class="bxf-tt__why">${esc(c.why)}</span>` : ""}${c.canRefund ? `<button type="button" class="bxf-btn" data-tt="refund" data-node="${esc(id)}">${L("BUXA.TreeSheet.Refund")}</button>` : ""}${pinned ? `<button type="button" class="bxf-btn bxf-btn--quiet" data-tt="close">${L("BUXA.Common.Close")}</button>` : ""}</div>`;
  return `<header class="bxf-tt__head">${c.img ? `<img src="${esc(c.img)}" alt="">` : ""}<div><h3>${esc(c.name)}</h3><p class="bxf-tt__sub">${esc(c.sub)}</p></div></header>${ranks}${now}${next}${needs}${lore}${c.maxed ? `<p class="bxf-tt__max">${L("BUXA.TreeSheet.Maxed")}</p>` : ""}${buttons}`;
}
