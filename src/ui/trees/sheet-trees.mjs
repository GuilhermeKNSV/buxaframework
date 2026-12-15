import { richHtml } from "../base/text-tools.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { itemInfoHtml } from "../base/item-info.mjs";
import { readEconomy } from "../../core/economy/economy.mjs";
import { createTreeCanvas } from "./tree-canvas.mjs";
import { nodeCard } from "./node-card.mjs";
import { canRefund, pathTo } from "../../core/trees/progress.mjs";
import { basePointsOn } from "../../core/trees/tree.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { notices } from "../base/notices.mjs";
import { createSheetBuilds } from "./sheet-builds.mjs";
import { createSheetParty } from "./sheet-party.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * The Skill Trees tab on the character sheet (board 59, owner 2026-11-14). One chip per tree (points to spend), the
 * tree drawn on a canvas (pan, zoom, search, minimap, fit, jump to a start node) and the node card on hover: what the
 * node gives now, its next rank and cost, its needs, its lore; Learn and Refund. Click a node to keep its card open.
 * Shared trees are written by the GM (players ask through the authority relay).
 * deps: { env, trees (services/trees), act(op, { treeId, actorUuid, nodeId }) → result, statLabel(target), openAssign(id),
 *         builds? (services/tree-builds, board 60 C) }
 */
export function createSheetTrees({ env, trees, act, statLabel = (t) => t?.key ?? "", openAssign = () => {}, builds = null }) {
  const buildUi = builds ? createSheetBuilds({ env, builds, act }) : null;
  const party = createSheetParty({ env });
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const state = new WeakMap(); // sheet → { treeId, views: Map(treeId → view), canvas, pinned }
  const reduced = () => env.document.documentElement.classList.contains("bxf-reduced-motion") || env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
  /** Points and point types left in a tree (the unspent cues). */
  const leftIn = (id, actor) => { const v = trees.view(id, actor); return v ? Math.max(0, v.points.left) + Object.values(v.currencies ?? {}).reduce((n, c) => n + Math.max(0, c.left), 0) : 0; };
  const info = (uuid) => {
    try {
      const d = env.foundry.utils.fromUuidSync?.(uuid);
      if (!d) return null;
      const rules = readItemRules(d._source?.flags?.[MODULE_ID]?.item ?? d.flags?.[MODULE_ID]?.item);
      // A small preview line (board 60): its kind and its main dice, e.g. "Skill · 3d6 Fire".
      const dice = rules?.dice?.[0];
      const sub = [rules?.kind ? L(`BUXA.Disc.ItemKind.${rules.kind}`) : "", dice ? `${dice.mode === "fixed" ? dice.count : ""}d${dice.faces}${dice.bonus ? ` + ${dice.bonus}` : ""} ${dice.name ?? ""}`.trim() : ""].filter(Boolean).join(" · ");
      return { name: d.name, img: d.img, rarity: rules?.rarity, sub };
    } catch { return null; }
  };

  function stOf(sheet) {
    let s = state.get(sheet);
    if (!s) { s = { treeId: null, views: new Map(), canvas: null, pinned: null, plans: new Map(), celebrate: null }; state.set(sheet, s); }
    return s;
  }

  /** Owner 2026-12-12: the node card floats over everything (a long card was cut off by the tree's frame). */
  function cardBox(sheet) {
    const s = stOf(sheet);
    if (s.float?.isConnected) return s.float.firstElementChild;
    const wrap = env.document.createElement("div");
    wrap.className = "bxf bxf-tt-float";
    wrap.innerHTML = `<div class="bxf-tt__card" data-tt-card hidden role="dialog"></div>`;
    env.document.body.append(wrap);
    wrap.addEventListener("click", (e) => sheet.bxfTtClick?.(e));
    s.float = wrap;
    return wrap.firstElementChild;
  }

  function context(actor, sheet) {
    if (actor.type === "npc") return null;
    const mine = trees.treesOf(actor);
    if (!mine.length && !env.game.user.isGM) return null;
    const s = stOf(sheet);
    if (!mine.some((t) => t.id === s.treeId)) s.treeId = mine[0]?.id ?? null;
    const cur = s.treeId ? trees.view(s.treeId, actor) : null;
    // Board 91 A: only the points this tree's nodes cost (its own points, and the point types any rank asks for).
    const ranks = cur ? Object.values(cur.tree.nodes).flatMap((n) => n.ranks ?? []) : [];
    const usesPoints = !ranks.length || ranks.some((r) => !r.cur && (r.cost ?? 0) > 0);
    const usedCur = new Set(ranks.map((r) => r.cur).filter(Boolean));
    return {
      none: !mine.length, isGM: env.game.user.isGM,
      trees: mine.map((t) => { const left = leftIn(t.id, actor); return { id: t.id, name: t.tree.name, color: t.tree.color, img: t.tree.img, on: t.id === s.treeId, left, ready: left > 0 }; }),
      unspent: mine.some((t) => leftIn(t.id, actor) > 0),
      // Owner 2026-12-12: removed or switched-off tree points stay hidden unless some are still left to spend.
      points: cur && usesPoints && (basePointsOn(cur.tree) || cur.points.left > 0) ? { left: cur.points.left, text: cur.nextAt ? F("BUXA.TreeSheet.NextAt", { level: cur.nextAt }) : "" } : null,
      // Board 60 B: the tree's point types beside its points.
      currencies: cur ? cur.tree.currencies.filter((c) => usedCur.has(c.id) || !ranks.length).map((c) => ({ name: c.name, img: c.img, color: c.color, left: cur.currencies?.[c.id]?.left ?? 0 })) : [],
      build: cur ? buildUi?.context(s.treeId, actor) ?? null : null
    };
  }

  /**
   * Board 91 A: the tree's Build menu and the GM's Manage button sit in the sheet's window bar (they show only while
   * the Skill trees tab is open; CSS). Called after each render: the freshly drawn ones move up.
   */
  function mountHead(sheet) {
    const header = sheet.window?.header;
    if (!header) return;
    let box = header.querySelector("[data-tt-head]");
    if (!box) {
      box = env.document.createElement("div");
      box.className = "bxf-tt-head";
      box.dataset.ttHead = "";
      header.querySelector(".window-title")?.after(box);
    }
    const bar = sheet.element.querySelector(".bxf-tt__bar");
    // A freshly drawn bar hands its buttons up (once); no Skill trees tab at all empties the box.
    if (bar && !bar.dataset.moved) { box.replaceChildren(...bar.querySelectorAll(".bxf-tt__build, .bxf-tt__manage")); bar.dataset.moved = "1"; }
    else if (!sheet.element.querySelector(".bxf-tt")) box.replaceChildren();
  }

  function wire(sheet) {
    const root = sheet.element;
    const onClick = (e) => {
      // Another tab: a pinned card must not stay over it.
      if (e.target.closest(".bxf-tab[data-bxf-tab], [data-tab]") && !e.target.closest("[data-tt-tree]")) { stOf(sheet).pinned = null; hideCard(sheet); }
      const chip = e.target.closest("[data-tt-tree]");
      if (chip) { stOf(sheet).treeId = chip.dataset.ttTree; stOf(sheet).pinned = null; sheet.render({ parts: ["trees"] }); return; }
      const tool = e.target.closest("[data-tt]");
      const s = stOf(sheet);
      // A click outside the build menu closes it.
      if (!e.target.closest("[data-tt-buildbox]")) buildUi?.close(sheet, s.treeId);
      if (!tool) return;
      if (buildUi && tool.closest("[data-tt-buildbox]")) { buildUi.handle(sheet, s.treeId, tool); return; }
      const c = s.canvas;
      switch (tool.dataset.tt) {
        case "fit": c?.fit(); break;
        case "in": c?.setView({ ...c.view, scale: Math.min(3, c.view.scale * 1.25) }); break;
        case "out": c?.setView({ ...c.view, scale: Math.max(0.06, c.view.scale / 1.25) }); break;
        case "start": { const v = trees.view(s.treeId, sheet.actor); const start = Object.values(v?.tree.nodes ?? {}).find((n) => n.start && (v.prog.ranks[n.id] ?? 0) > 0) ?? Object.values(v?.tree.nodes ?? {}).find((n) => n.start); if (start) c?.focus(start.id); break; }
        case "manage": openAssign(s.treeId); break;
        case "learn": run(sheet, "learn", tool.dataset.node); break;
        case "plan": togglePlan(sheet, tool.dataset.node); showCard(sheet, tool.dataset.node); break;
        case "suggest": act("suggest", { treeId: s.treeId, actorUuid: sheet.actor.uuid, nodeId: tool.dataset.node }).then((r) => { if (r?.ok === false) notices.warn(L(`BUXA.TreeNode.Why.${r.reason}`)); else s.pinned = tool.dataset.node; }); break;
        case "learnplan": learnPlan(sheet); break;
        case "clearplan": s.plans.delete(s.treeId); s.canvas?.plan([]); planBar(sheet); break;
        case "refund": run(sheet, "refund", tool.dataset.node); break;
        case "close": s.pinned = null; hideCard(sheet); break;
        case "open": { const d = env.foundry.utils.fromUuidSync?.(tool.dataset.uuid); d?.sheet?.render(true); break; }
        default: break;
      }
    };
    root.addEventListener("click", onClick);
    sheet.bxfTtClick = onClick;
    root.addEventListener("input", (e) => { if (e.target.matches("[data-tt-search]")) search(sheet, e.target.value); });
    root.addEventListener("keydown", (e) => { if (e.target.matches("[data-tt-search]") && e.key === "Enter") { e.preventDefault(); search(sheet, e.target.value, true); } });
  }

  async function run(sheet, op, nodeId, quiet = false) {
    const s = stOf(sheet);
    // The learn moment plays on the canvas the next render draws (the update re-renders the sheet).
    if (op === "learn") s.celebrate = nodeId;
    const r = await act(op, { treeId: s.treeId, actorUuid: sheet.actor.uuid, nodeId });
    if (r?.ok === false) { s.celebrate = null; if (!quiet) notices.warn(L(`BUXA.TreeNode.Why.${r.reason}`)); return r; }
    s.pinned = quiet ? null : nodeId;
    // A completed group gives its capstone: it bursts too (board 60 B).
    for (const f of r?.free ?? []) s.canvas?.celebrate(f);
    if (op === "learn") { const plan = (s.plans.get(s.treeId) ?? []).filter((x) => x !== nodeId || !maxed(sheet, x)); s.plans.set(s.treeId, plan); }
    return r;
  }

  const maxed = (sheet, id) => { const v = trees.view(stOf(sheet).treeId, sheet.actor); return !v || (v.prog.ranks[id] ?? 0) >= (v.tree.nodes[id]?.ranks.length ?? 0); };

  /** Plan (board 60): add the path to a node to the ghost plan, or take that node out. */
  function togglePlan(sheet, id) {
    const s = stOf(sheet);
    const v = trees.view(s.treeId, sheet.actor);
    if (!v) return;
    const plan = s.plans.get(s.treeId) ?? [];
    if (plan.includes(id)) s.plans.set(s.treeId, plan.filter((x) => x !== id));
    else {
      const ahead = { ...v.prog, ranks: { ...v.prog.ranks, ...Object.fromEntries(plan.map((x) => [x, 1])) } };
      const p = pathTo(v.tree, ahead, id);
      if (!p) return notices.warn(L("BUXA.TreeSheet.NoPath"));
      s.plans.set(s.treeId, [...plan, ...p.ids.filter((x) => !plan.includes(x))]);
    }
    s.canvas?.plan(s.plans.get(s.treeId));
    planBar(sheet);
  }

  /** Learn the plan in order; stop at the first node that cannot be learned and say why. */
  async function learnPlan(sheet) {
    const s = stOf(sheet);
    const plan = [...(s.plans.get(s.treeId) ?? [])];
    let done = 0;
    for (const id of plan) {
      const r = await run(sheet, "learn", id, true);
      if (r?.ok === false) { notices.warn(F("BUXA.TreeSheet.PlanStopped", { n: done, why: L(`BUXA.TreeNode.Why.${r.reason}`) })); break; }
      done += 1;
      s.plans.set(s.treeId, (s.plans.get(s.treeId) ?? []).filter((x) => x !== id));
    }
    if (done) notices.info(F("BUXA.TreeSheet.PlanDone", { n: done }));
    s.canvas?.plan(s.plans.get(s.treeId) ?? []);
    planBar(sheet);
  }

  /** The bar under the tree while there is a plan: its size, its cost, Learn the plan, clear. */
  function planBar(sheet) {
    const s = stOf(sheet);
    const bar = sheet.element.querySelector("[data-tt-planbar]");
    if (!bar) return;
    const v = trees.view(s.treeId, sheet.actor);
    const plan = (s.plans.get(s.treeId) ?? []).filter((id) => v?.tree.nodes[id]);
    if (!plan.length) { bar.hidden = true; return; }
    // Each rank is paid in the tree's points or in its point type: the plan needs enough of each.
    const need = {};
    for (const id of plan) { const r = v.tree.nodes[id].ranks[v.prog.ranks[id] ?? 0]; if (r) need[r.cur || ""] = (need[r.cur || ""] ?? 0) + r.cost; }
    const cost = Object.values(need).reduce((n, x) => n + x, 0);
    const short = Object.entries(need).some(([cur, n]) => n > (cur ? v.currencies?.[cur]?.left ?? 0 : v.points.left));
    bar.hidden = false;
    bar.innerHTML = `<span>${F("BUXA.TreeSheet.PlanSize", { n: plan.length, cost })}</span><button type="button" class="bxf-btn bxf-btn--primary" data-tt="learnplan"${short ? " disabled" : ""}>${L("BUXA.TreeSheet.LearnPlan")}</button><button type="button" class="bxf-tt__tool" data-tt="clearplan" aria-label="${L("BUXA.TreeSheet.ClearPlan")}"><i class="fa-solid fa-xmark" inert></i></button>`;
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
    mountHead(sheet);
    const host = sheet.element.querySelector("[data-tt-stage]");
    const s = stOf(sheet);
    if (!host || !s.treeId) { s.canvas?.destroy(); s.canvas = null; hideCard(sheet); return; }
    const v = trees.view(s.treeId, sheet.actor);
    if (!v) return;
    s.canvas?.destroy();
    const c = createTreeCanvas(host, {
      reduced, bounded: true,
      onHover: (id, x, y) => {
        const p = id && !(v.prog.ranks[id] > 0) ? pathTo(trees.view(s.treeId, sheet.actor)?.tree ?? v.tree, trees.view(s.treeId, sheet.actor)?.prog ?? v.prog, id) : null;
        c.preview(p && p.ids.length > 1 ? p.ids : []);
        if (s.pinned) return;
        if (id) showCard(sheet, id, x, y); else hideCard(sheet);
      },
      onClick: (id, x, y, e) => {
        if (id && e?.shiftKey) { togglePlan(sheet, id); return; }
        s.pinned = id;
        if (id) showCard(sheet, id, x, y); else hideCard(sheet);
      },
      onView: (view) => { s.views.set(s.treeId, view); mini(sheet); },
      // Shared trees (board 60 D): who learned each node, and the party's suggestions.
      decorate: v.tree.progress === "shared" ? (ctx, g) => party.decorate(ctx, g, trees.view(s.treeId, sheet.actor) ?? v, () => s.canvas?.redraw()) : null
    });
    s.canvas = c;
    c.set({ tree: v.tree, states: v.states, look: v.tree.look });
    const saved = s.views.get(s.treeId);
    if (saved) c.setView(saved); else c.fit();
    c.plan(s.plans.get(s.treeId) ?? []);
    planBar(sheet);
    if (s.celebrate) { c.celebrate(s.celebrate); s.celebrate = null; }
    mini(sheet);
    if (s.pinned) showCard(sheet, s.pinned);
  }

  function showCard(sheet, id, x = null, y = null) {
    const s = stOf(sheet);
    const v = trees.view(s.treeId, sheet.actor);
    const node = v?.tree.nodes[id];
    const box = node ? cardBox(sheet) : null;
    if (!box) return;
    const st = v.states[id];
    const refundOk = (v.prog.ranks[id] ?? 0) > 0 && (v.mayRefund ?? (v.tree.refunds === "players" || env.game.user.isGM)) && canRefund(v.tree, v.prog, id).ok;
    const nodeName = (tid, nid) => { const n = (tid ? trees.get(tid)?.tree : v.tree)?.nodes[nid]; return n ? n.label || L("BUXA.TreeNode.Unnamed") : null; };
    const groupName = (gid) => (gid ? v.tree.groups.find((g) => g.id === gid)?.name || L("BUXA.TreeEd.NewGroup") : v.tree.name);
    const attrName = (k) => { const a = env.CONFIG.DND5E?.abilities?.[k]; return a ? L(a.label ?? k) : k; };
    const card = nodeCard(node, st, v.tree, { localize: L, format: F, info, statLabel, currencyName: (id) => readEconomy(env.game.settings.get(MODULE_ID, "economy")).currencies.find((c) => c.id === id)?.name ?? id, treeName: (tid) => trees.get(tid)?.tree.name, canRefund: refundOk, nodeName, groupName, attrName });
    if (card.why && st.reason === "excluded") card.why = F("BUXA.TreeSheet.Chose", { name: v.tree.nodes[st.excludedBy]?.label || L("BUXA.TreeNode.Unnamed") });
    const plan = s.plans.get(s.treeId) ?? [];
    const path = !(v.prog.ranks[id] > 0) ? pathTo(v.tree, v.prog, id) : null;
    card.path = path && path.ids.length > 1 ? F("BUXA.TreeSheet.Path", { n: path.ids.length, cost: path.cost }) : "";
    card.planned = plan.includes(id);
    card.canPlan = Boolean(path) && !card.maxed;
    card.party = party.card(v, id, sheet.actor);
    box.innerHTML = cardHtml(card, id, Boolean(s.pinned), L);
    box.dataset.node = id;
    // Owner 2026-12-12: no lore of its own: the card shows what the item it gives is (its hover card).
    const given = !card.lore && !card.hidden ? [...card.now, ...(card.next?.lines ?? [])].find((l) => l.uuid) : null;
    if (given) {
      const slot = env.document.createElement("div");
      slot.className = "bxf-tt__info";
      box.querySelector(".bxf-tt__btns")?.before(slot);
      itemInfoHtml(given.uuid).then((h) => { if (h && box.dataset.node === id && slot.isConnected) { slot.innerHTML = h; place(); } else slot.remove(); });
    }
    box.style.setProperty("--c", card.color ?? "var(--bxf-accent)");
    box.hidden = false;
    // Beside the pointer, always whole on screen (it grows when the given item's card arrives: placed again then).
    const W = env.innerWidth ?? env.document.documentElement.clientWidth;
    const H = env.innerHeight ?? env.document.documentElement.clientHeight;
    if (x !== null) {
      const r = box.getBoundingClientRect();
      let left = x + 18;
      if (left + r.width > W - 8) left = x - r.width - 18;
      s.cardPos = { left: Math.max(8, Math.min(left, W - r.width - 8)), top: y - 20 };
    }
    // A redraw (after Learn / Refund) keeps the pinned card where it was.
    function place() {
      if (!s.cardPos) return;
      const h = box.getBoundingClientRect().height;
      box.style.left = `${s.cardPos.left}px`;
      box.style.top = `${Math.max(8, Math.min(s.cardPos.top, H - h - 8))}px`;
    }
    place();
  }

  function hideCard(sheet) {
    const box = state.get(sheet)?.float?.firstElementChild;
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
    s?.float?.remove();
    if (s) { s.canvas = null; s.float = null; }
  }

  /** Show this tree (the Party Sheet draws one tree, board 64). */
  const select = (sheet, treeId) => { const s = stOf(sheet); if (s.treeId !== treeId) { s.treeId = treeId; s.pinned = null; } };

  return { context, wire, afterRender, close, select };
}

function line(l) {
  const inner = `${l.img ? `<img src="${esc(l.img)}" alt="">` : ""}<span>${esc(l.text)}${l.sub ? `<small>${esc(l.sub)}</small>` : ""}</span>${l.tag ? `<em>${esc(l.tag)}</em>` : ""}`;
  return l.uuid ? `<button type="button" class="bxf-tt__line" data-tt="open" data-uuid="${esc(l.uuid)}" style="--r: ${l.color || "var(--bxf-line-strong)"}">${inner}</button>` : `<div class="bxf-tt__line is-stat">${inner}</div>`;
}

/** The node card as HTML (pure; L = localize). */
export function cardHtml(c, id, pinned, L) {
  if (c.hidden) return `<h3>${esc(c.name)}</h3><p class="bxf-tt__sub">${esc(c.sub)}</p>${c.needs.map((n) => `<div class="bxf-tt__need ${n.ok ? "is-ok" : "is-no"}">${n.ok ? "✓" : "✕"} ${esc(n.text)}</div>`).join("")}`;
  const ranks = c.ranks.length ? `<div class="bxf-tt__ranks">${c.ranks.map((r) => `<i class="${r.on ? "is-on" : ""}"></i>`).join("")}</div>` : "";
  const now = c.now.length ? `<div class="bxf-tt__sec"><span class="bxf-tt__cap">${L("BUXA.TreeSheet.Now")}</span>${c.now.map(line).join("")}</div>` : "";
  const next = c.next ? `<div class="bxf-tt__sec"><span class="bxf-tt__cap">${L(c.now.length ? "BUXA.TreeSheet.NextRank" : "BUXA.TreeSheet.Gives")}</span>${c.next.lines.map(line).join("") || `<div class="bxf-tt__line is-stat"><span>${L("BUXA.TreeSheet.Nothing")}</span></div>`}</div>` : "";
  const needs = c.needs.length ? `<div class="bxf-tt__sec">${c.needs.map((n) => `<div class="bxf-tt__need ${n.ok ? "is-ok" : "is-no"}">${n.ok ? "✓" : "✕"} ${esc(n.text)}</div>`).join("")}</div>` : "";
  const lore = c.lore ? `<div class="bxf-tt__lore bxf-rich">${richHtml(c.lore)}</div>` : "";
  const pathLine = c.path ? `<p class="bxf-tt__path"><i class="fa-solid fa-route" inert></i> ${esc(c.path)}</p>` : "";
  const partyLine = c.party?.names.length ? `<p class="bxf-tt__votes"><i class="fa-solid fa-users" inert></i> ${esc(L("BUXA.TreeSheet.SuggestedBy"))} ${esc(c.party.names.join(", "))}</p>` : "";
  const suggestBtn = c.party?.can ? `<button type="button" class="bxf-btn bxf-btn--quiet" data-tt="suggest" data-node="${esc(id)}">${L(c.party.mine ? "BUXA.TreeSheet.Unsuggest" : "BUXA.TreeSheet.Suggest")}</button>` : "";
  const planBtn = c.canPlan ? `<button type="button" class="bxf-btn" data-tt="plan" data-node="${esc(id)}">${L(c.planned ? "BUXA.TreeSheet.Unplan" : "BUXA.TreeSheet.Plan")}</button>` : "";
  // Owner 2026-12-12: what learning it costs, on its own line ("Gives · 1 Spores" read as getting a Spore).
  const cost = c.next ? `<p class="bxf-tt__cost">${c.next.free ? esc(c.next.costText) : `${L("BUXA.TreeSheet.Costs")} <b>${esc(c.next.costText)}</b>`}</p>` : "";
  const why = !c.canLearn && c.why ? `<p class="bxf-tt__why">${esc(c.why)}</p>` : "";
  const buttons = `<div class="bxf-tt__btns">${c.canLearn ? `<button type="button" class="bxf-btn bxf-btn--primary" data-tt="learn" data-node="${esc(id)}">${L(c.now.length ? "BUXA.TreeSheet.LearnNext" : "BUXA.TreeSheet.Learn")}</button>` : ""}${c.canRefund ? `<button type="button" class="bxf-btn" data-tt="refund" data-node="${esc(id)}">${L("BUXA.TreeSheet.Refund")}</button>` : ""}${planBtn}${suggestBtn}</div>`;
  const closeBtn = pinned ? `<button type="button" class="bxf-tt__x" data-tt="close" aria-label="${L("BUXA.Common.Close")}"><i class="fa-solid fa-xmark" inert></i></button>` : "";
  return `<header class="bxf-tt__head">${c.img ? `<img src="${esc(c.img)}" alt="">` : ""}<div><h3>${esc(c.name)}</h3><p class="bxf-tt__sub">${esc(c.sub)}</p></div>${closeBtn}</header>${ranks}${now}${next}${needs}${lore}${c.maxed ? `<p class="bxf-tt__max">${L("BUXA.TreeSheet.Maxed")}</p>` : ""}${pathLine}${partyLine}${cost}${why}${buttons}`;
}
