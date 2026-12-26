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
import { esc } from "../../core/html.mjs";
import { whyText } from "./tree-html.mjs";
import { createTreeSay } from "./node-say.mjs";
import { createTreePlay } from "./tree-play.mjs";
import { paintMini } from "./canvas-mini.mjs";
import { onEscape } from "../base/escape-stack.mjs";

/**
 * The Skill Trees tab on the character sheet (board 59, owner 2026-11-14). One chip per tree (points to spend), the
 * tree drawn on a canvas (pan, zoom, search, minimap, fit, jump to a start node) and the node card on hover: what the
 * node gives now, its next rank and cost, its needs, its lore; Learn and Refund. Click a node to keep its card open.
 * Double-click learns, Shift + click plans, the arrow keys walk the tree (Enter learns). Around the drawing: tree-play.
 * Shared trees are written by the GM (players ask through the authority relay).
 * deps: { env, trees (services/trees), act(op, { treeId, actorUuid, nodeId }) → result, statLabel(target), openAssign(id), openWindow(actor, treeId) (the tree in its own window),
 *         builds? (services/tree-builds, board 60 C) }
 */
export function createSheetTrees({ env, trees, act, statLabel = (t) => t?.key ?? "", openAssign = () => {}, openWindow = () => {}, builds = null }) {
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

  const currency = (id) => readEconomy(env.game.settings.get(MODULE_ID, "economy")).currencies.find((c) => c.id === id)?.name ?? null;
  const say = createTreeSay({ L, F, info, treeName: (id) => trees.get(id)?.tree.name ?? null, curName: currency });
  const play = createTreePlay({ env, say, info });
  // Escape puts an open node card away before it closes a window.
  let carded = null;
  onEscape(() => {
    const s = carded ? state.get(carded) : null;
    if (!s?.pinned || !carded.rendered) return false;
    unpin(carded);
    return true;
  });

  function stOf(sheet) {
    let s = state.get(sheet);
    if (!s) { s = { treeId: null, views: new Map(), canvas: null, pinned: null, plans: new Map(), learned: new Map(), query: "", can: false, celebrate: null }; state.set(sheet, s); }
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
      none: !mine.length, isGM: env.game.user.isGM, window: sheet.bxfTreeWindow === true,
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
      if (e.target.closest(".bxf-tab[data-bxf-tab], [data-tab]") && !e.target.closest("[data-tt-tree]")) { unpin(sheet); }
      const chip = e.target.closest("[data-tt-tree]");
      if (chip) { stOf(sheet).treeId = chip.dataset.ttTree; stOf(sheet).pinned = null; stOf(sheet).query = ""; hideCard(sheet); sheet.render({ parts: ["trees"] }); return; }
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
        case "window": openWindow(sheet.actor, s.treeId); break;
        case "can": s.can = !s.can; lightUp(sheet, s.can); break;
        case "undo": undo(sheet); break;
        case "share": { const v = trees.view(s.treeId, sheet.actor); if (v) play.share(sheet.actor, v).then(() => notices.info(L("BUXA.TreeSheet.Shared"))); break; }
        case "learn": run(sheet, "learn", tool.dataset.node); break;
        case "plan": togglePlan(sheet, tool.dataset.node); showCard(sheet, tool.dataset.node); break;
        case "suggest": act("suggest", { treeId: s.treeId, actorUuid: sheet.actor.uuid, nodeId: tool.dataset.node }).then((r) => { if (r?.ok === false) notices.warn(why(sheet, r.reason, tool.dataset.node)); else s.pinned = tool.dataset.node; }); break;
        case "learnplan": learnPlan(sheet); break;
        case "clearplan": s.plans.delete(s.treeId); s.canvas?.plan([]); around(sheet); break;
        case "refund": run(sheet, "refund", tool.dataset.node); break;
        case "close": unpin(sheet); break;
        case "open": { const d = env.foundry.utils.fromUuidSync?.(tool.dataset.uuid); d?.sheet?.render(true); break; }
        default: break;
      }
    };
    root.addEventListener("click", onClick);
    sheet.bxfTtClick = onClick;
    root.addEventListener("input", (e) => { if (e.target.matches("[data-tt-search]")) { stOf(sheet).query = e.target.value; lightUp(sheet, true); } });
    root.addEventListener("keydown", (e) => {
      if (e.target.matches("[data-tt-search]") && e.key === "Enter") { e.preventDefault(); lightUp(sheet, true, e.shiftKey ? -1 : 1); }
      if (e.target.matches("[data-tt-stage]")) walk(sheet, e);
    });
  }

  const why = (sheet, reason, id) => whyText(L, reason, trees.view(stOf(sheet).treeId, sheet.actor)?.states[id]?.groupN);
  async function run(sheet, op, nodeId, quiet = false) {
    const s = stOf(sheet);
    // The learn moment plays on the canvas the next render draws (the update re-renders the sheet).
    if (op === "learn") s.celebrate = nodeId;
    const r = await act(op, { treeId: s.treeId, actorUuid: sheet.actor.uuid, nodeId });
    if (r?.ok === false) { s.celebrate = null; if (!quiet) notices.warn(why(sheet, r.reason, nodeId)); return r; }
    s.pinned = quiet ? null : nodeId;
    // A completed group gives its capstone: it bursts too (board 60 B).
    for (const f of r?.free ?? []) s.canvas?.celebrate(f);
    const done = s.learned.get(s.treeId) ?? [];
    s.learned.set(s.treeId, op === "learn" ? [...done, nodeId] : done.filter((_, i) => i !== done.lastIndexOf(nodeId)));
    if (op === "learn") { const plan = (s.plans.get(s.treeId) ?? []).filter((x) => x !== nodeId || !maxed(sheet, x)); s.plans.set(s.treeId, plan); }
    around(sheet);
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
    around(sheet);
  }

  /** Learn the plan in order; stop at the first node that cannot be learned and say why. */
  async function learnPlan(sheet) {
    const s = stOf(sheet);
    const plan = [...(s.plans.get(s.treeId) ?? [])];
    let done = 0;
    for (const id of plan) {
      const r = await run(sheet, "learn", id, true);
      if (r?.ok === false) { notices.warn(F("BUXA.TreeSheet.PlanStopped", { n: done, why: why(sheet, r.reason, id) })); break; }
      done += 1;
      s.plans.set(s.treeId, (s.plans.get(s.treeId) ?? []).filter((x) => x !== id));
    }
    if (done) notices.info(F("BUXA.TreeSheet.PlanDone", { n: done }));
    s.canvas?.plan(s.plans.get(s.treeId) ?? []);
    around(sheet);
  }

  /** What the tree gives and the line under it (the plan, Undo). */
  function around(sheet) {
    const s = stOf(sheet);
    const v = s.treeId ? trees.view(s.treeId, sheet.actor) : null;
    if (!v) return;
    const plan = (s.plans.get(s.treeId) ?? []).filter((id) => v.tree.nodes[id]);
    const put = (part, html) => { const el = sheet.element.querySelector(`[data-tt-${part}]`); if (el) el.innerHTML = html; };
    put("side", play.sideHtml(v, plan));
    put("foot", play.footHtml(v, plan, lastLearned(s, v)));
    put("can", String(play.canCount(v)));
  }

  /** The node learned last while this was open, when taking it back is allowed and costs nothing. */
  function lastLearned(s, v) {
    const id = (s.learned.get(s.treeId) ?? []).findLast((x) => (v.prog.ranks[x] ?? 0) > 0);
    return id && v.tree.refundCost.kind === "none" && v.mayRefund && canRefund(v.tree, v.prog, id).ok ? id : null;
  }
  function undo(sheet) {
    const s = stOf(sheet);
    const v = trees.view(s.treeId, sheet.actor);
    const id = v ? lastLearned(s, v) : null;
    if (id) run(sheet, "refund", id, true);
  }

  /** Light up what the search or "Can learn" asks for. jump: go there (turn: the next one, or -1 the one before). */
  function lightUp(sheet, jump = false, turn = 0) {
    const s = stOf(sheet);
    const v = s.treeId ? trees.view(s.treeId, sheet.actor) : null;
    if (!v) return;
    const b = sheet.element.querySelector('[data-tt="can"]');
    b?.classList.toggle("is-on", s.can);
    b?.setAttribute("aria-pressed", String(s.can));
    const ids = play.lit(v, s);
    s.canvas?.highlight(ids);
    sheet.element.querySelector("[data-tt-search]")?.classList.toggle("is-none", Boolean(s.query.trim()) && !ids.length);
    if (!jump || !ids.length || !s.query.trim()) return;
    s.hit = turn ? ((s.hit ?? 0) + turn + ids.length) % ids.length : 0;
    s.canvas?.focus(ids[s.hit]);
  }

  /** The keyboard on the drawing: arrows go to the next node that way, Enter learns it, P plans it. */
  function walk(sheet, e) {
    const s = stOf(sheet);
    const v = trees.view(s.treeId, sheet.actor);
    if (!v || !s.canvas || e.ctrlKey || e.metaKey || e.altKey) return;
    const plans = e.key.toLowerCase() === "p";
    if (!play.isArrow(e.key) && !(s.pinned && (e.key === "Enter" || plans))) return;
    e.preventDefault();
    e.stopPropagation(); // not Foundry's: arrows move the token
    if (plans) { togglePlan(sheet, s.pinned); showCard(sheet, s.pinned); return; }
    if (e.key === "Enter") { s.keysAt = Date.now(); run(sheet, "learn", s.pinned); return; }
    const id = play.step(v, s.pinned, e.key);
    if (!id) return;
    const n = v.tree.nodes[id];
    const box = s.canvas.el.getBoundingClientRect();
    let [x, y] = s.canvas.screenOf(n.x, n.y);
    if (x < 40 || y < 60 || x > box.width - 40 || y > box.height - 40) { s.canvas.setView({ ...s.canvas.view, x: n.x, y: n.y }); [x, y] = s.canvas.screenOf(n.x, n.y); }
    s.pinned = id;
    s.canvas.select([id]);
    showCard(sheet, id, box.left + x, box.top + y);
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
      reduced, bounded: true, say,
      onHover: (id, x, y) => {
        const p = id && !(v.prog.ranks[id] > 0) ? pathTo(trees.view(s.treeId, sheet.actor)?.tree ?? v.tree, trees.view(s.treeId, sheet.actor)?.prog ?? v.prog, id) : null;
        c.preview(p && p.ids.length > 1 ? p.ids : []);
        if (s.pinned) return;
        if (id) showCard(sheet, id, x, y); else hideCard(sheet);
      },
      onClick: (id, x, y, e) => {
        if (id && e?.shiftKey) { togglePlan(sheet, id); return; }
        if (!id) { unpin(sheet); return; }
        s.pinned = id;
        c.select([id]);
        showCard(sheet, id, x, y);
      },
      onDouble: (_e, id) => { if (id && trees.view(s.treeId, sheet.actor)?.states[id]?.canLearn) run(sheet, "learn", id); },
      onView: (view) => { s.views.set(s.treeId, view); mini(sheet); },
      // Shared trees (board 60 D): who learned each node, and the party's suggestions.
      decorate: v.tree.progress === "shared" ? (ctx, g) => party.decorate(ctx, g, trees.view(s.treeId, sheet.actor) ?? v, () => s.canvas?.redraw()) : null
    });
    s.canvas = c;
    c.set({ tree: v.tree, states: v.states, look: v.tree.look });
    const saved = s.views.get(s.treeId);
    if (saved) c.setView(saved); else c.fit();
    c.plan(s.plans.get(s.treeId) ?? []);
    if (s.pinned) c.select([s.pinned]);
    const find = sheet.element.querySelector("[data-tt-search]");
    if (find && find.value !== s.query) find.value = s.query;
    lightUp(sheet);
    around(sheet);
    if (s.celebrate) { c.celebrate(s.celebrate); s.celebrate = null; }
    mini(sheet);
    if (s.pinned) showCard(sheet, s.pinned);
    // Learned with the keyboard: the redraw keeps the arrows on the drawing.
    if (Date.now() - (s.keysAt ?? 0) < 1500) host.focus({ preventScroll: true });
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
    const card = nodeCard(node, st, v.tree, { localize: L, format: F, info, statLabel, currencyName: (id) => currency(id) ?? id, treeName: (tid) => trees.get(tid)?.tree.name, canRefund: refundOk, nodeName, groupName, attrName });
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
    if (s.pinned) carded = sheet;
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

  function unpin(sheet) { const s = stOf(sheet); s.pinned = null; s.canvas?.select([]); hideCard(sheet); }
  function hideCard(sheet) {
    const box = state.get(sheet)?.float?.firstElementChild;
    if (box) box.hidden = true;
  }

  /** The minimap: every node as a dot, the view as a frame; press or drag on it to go there. */
  function mini(sheet) {
    const s = stOf(sheet);
    const v = s.treeId ? trees.view(s.treeId, sheet.actor) : null;
    if (!v || !s.canvas) return;
    const color = (n) => { const st = v.states[n.id]?.state; return st === "learned" || st === "maxed" ? n.color || v.tree.color : st === "can" ? "#8b95a8" : "#2c3652"; };
    const nodes = Object.values(v.tree.nodes).filter((n) => v.states[n.id]?.state !== "hidden" || v.states[n.id]?.show).map((n) => ({ x: n.x, y: n.y, color: color(n) }));
    paintMini(sheet.element.querySelector("[data-tt-mini]"), { nodes, canvas: s.canvas, host: sheet.element.querySelector("[data-tt-stage]") });
  }

  /** Shared trees live on a Journal entry: redraw the sheets of its characters when it changes. */
  env.Hooks.on("updateJournalEntry", (doc) => {
    if (doc.getFlag?.(MODULE_ID, "tree") === undefined) return;
    for (const app of env.foundry.applications.instances.values()) {
      const actor = app.bxfTreeWindow ? app.actor : app.document;
      if (actor?.documentName === "Actor" && app.rendered && trees.get(doc.id)?.tree.assigned.includes(actor.id)) app.render({ parts: ["trees"] });
    }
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

  return { context, wire, afterRender, close, select, treeOf: (sheet) => stOf(sheet).treeId };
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
