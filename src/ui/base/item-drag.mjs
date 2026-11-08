import { rotateCell, rotateShape, footprint } from "../../core/inventory/geometry.mjs";

/**
 * Inventory item drag (spec inventory R5-R8, R24-R25, R35-R37; owner: physics feel).
 * Pointer events, never native drag. The ghost is a lifted copy that trails the pointer on a spring and
 * tilts with its horizontal speed; R turns it around the grabbed cell; on drop it flies so the grabbed
 * cell lands on its target and settles with a small squash; Escape or an illegal drop flies it home.
 * Reduced motion: no tilt, instant follow, short moves.
 *
 * o: { modelOf(id) → { shape, rot, stackKey }, check(id, target) → { ok, reason }, onDrop({ id, target | mergeInto }),
 *      onDropOutside({ id, clientX, clientY, target }) → Promise<boolean>, onOpen(id), onMenu(id, el), explain(reason),
 *      canDrag(), scope }
 */
export function makeItemDrag(root, o) {
  const doc = root.ownerDocument ?? document;
  const reduced = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  let press = null;
  let drag = null;

  const gridOf = () => root.querySelector("[data-bxf-grid]");
  const cellSize = () => Number(gridOf()?.dataset.cell) || 52;
  const colsOf = (grid) => Math.round(grid.clientWidth / cellSize());

  function pointerCell(grid, x, y) {
    const r = grid.getBoundingClientRect();
    if (x < r.left || y < r.top || x >= r.right || y >= r.bottom) return null;
    const c = cellSize();
    return [Math.floor((x - r.left) / c), Math.floor((y - r.top) / c)];
  }

  function begin(e) {
    const { el, id } = press;
    const rect = el.getBoundingClientRect();
    const m = o.modelOf(id);
    const c = cellSize();
    const rot = m.rot ?? 0;
    const shape = m.shape ?? [[0, 0]];
    const local = [Math.floor((press.startX - rect.left) / c), Math.floor((press.startY - rect.top) / c)];
    const turned = rotateShape(shape, rot);
    const hit = turned.find(([x, y]) => x === local[0] && y === local[1]) ?? turned[0];
    let grabBase = shape[0];
    for (const cell of shape) {
      const t = rotateCell(shape, cell, rot);
      if (t[0] === hit[0] && t[1] === hit[1]) { grabBase = cell; break; }
    }
    const offX = press.startX - rect.left;
    const offY = press.startY - rect.top;
    const ghost = doc.createElement("div");
    ghost.className = "bxf bxf-inv-ghost";
    ghost.style.setProperty("--c", getComputedStyle(el).getPropertyValue("--c"));
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;
    ghost.style.transformOrigin = `${offX}px ${offY}px`;
    ghost.innerHTML = el.innerHTML;
    doc.body.append(ghost);
    el.classList.add("is-lifted");
    root.classList.add("bxf-dragging");
    drag = {
      id, el, ghost, model: m, shape, startRot: rot, rot, turns: 0, vis: 0, grabBase, offX, offY, w: rect.width, h: rect.height,
      home: { x: rect.left, y: rect.top }, pos: { x: rect.left, y: rect.top },
      ptr: { x: e.clientX, y: e.clientY }, last: { x: e.clientX, y: e.clientY }, angle: 0, scale: 1, verdict: null, mergeEl: null, raf: 0
    };
    tick();
  }

  const transformOf = (d, x = d.pos.x, y = d.pos.y, angle = d.angle, turn = d.vis, scale = d.scale) =>
    `translate(${x}px, ${y}px) rotate(${angle + turn}deg) scale(${scale})`;

  /** Spring follow, speed tilt and lift, every frame while dragging. */
  function tick() {
    const d = drag;
    if (!d) return;
    const still = reduced();
    const follow = still ? 1 : 0.3;
    d.pos.x += (d.ptr.x - d.offX - d.pos.x) * follow;
    d.pos.y += (d.ptr.y - d.offY - d.pos.y) * follow;
    const vx = d.ptr.x - d.last.x;
    d.last = { ...d.ptr };
    d.angle += ((still ? 0 : Math.max(-20, Math.min(20, vx * 1.6))) - d.angle) * 0.18;
    d.vis += (d.turns - d.vis) * (still ? 1 : 0.25);
    d.scale += ((still ? 1 : 1.07) - d.scale) * 0.3;
    d.ghost.style.transform = transformOf(d);
    d.raf = requestAnimationFrame(tick);
  }

  function clearHover() {
    const foot = gridOf()?.querySelector("[data-bxf-foot]");
    if (foot) { foot.hidden = true; foot.replaceChildren(); }
    if (!drag) return;
    drag.mergeEl?.classList.remove("is-merge");
    drag.mergeEl = null;
    drag.ghost.classList.remove("is-faded", "is-bad");
  }

  function hover(e, force = false) {
    const d = drag;
    d.ptr = { x: e.clientX, y: e.clientY };
    const grid = gridOf();
    const under = doc.elementFromPoint(e.clientX, e.clientY);
    const inside = Boolean(grid && under && root.contains(under));
    const other = inside ? under.closest?.(".bxf-inv__item:not(.is-lifted)") : null;
    const cellNow = inside ? pointerCell(grid, e.clientX, e.clientY) : null;
    // Recompute only when something that matters changed (every pointer move made dragging stutter).
    const key = inside ? `${other?.dataset.itemId ?? ""}|${cellNow?.join(",") ?? ""}|${d.rot}` : "out";
    if (!force && key === d.hoverKey) return;
    d.hoverKey = key;
    clearHover();
    d.verdict = null;
    if (!inside) return;
    if (other && d.model.stackKey && other.dataset.stack === d.model.stackKey) {
      other.classList.add("is-merge");
      d.mergeEl = other;
      d.ghost.classList.add("is-faded");
      d.verdict = { ok: true, mergeInto: other.dataset.itemId };
      return;
    }
    const cell = cellNow;
    if (!cell) return;
    const complex = grid.dataset.mode === "complex";
    const grab = complex ? rotateCell(d.shape, d.grabBase, d.rot) : [0, 0];
    const target = complex ? { x: cell[0] - grab[0], y: cell[1] - grab[1], rot: d.rot } : { slot: cell[1] * colsOf(grid) + cell[0] };
    const verdict = o.check(d.id, target);
    d.verdict = { ...verdict, target, cell };
    const cells = complex ? footprint(d.shape, target) : [cell];
    const foot = grid.querySelector("[data-bxf-foot]");
    const c = cellSize();
    foot.hidden = false;
    foot.className = `bxf-inv__foot ${verdict.ok ? "is-ok" : "is-bad"}`;
    for (const [x, y] of cells) {
      const i = doc.createElement("i");
      i.style.left = `${x * c}px`;
      i.style.top = `${y * c}px`;
      foot.append(i);
    }
    if (!verdict.ok) {
      d.ghost.classList.add("is-bad");
      const tip = doc.createElement("b");
      tip.textContent = o.explain(verdict.reason);
      tip.style.left = `${cell[0] * c}px`;
      tip.style.top = `${cell[1] * c - 24}px`;
      foot.append(tip);
    }
  }

  /** Where the ghost's unturned top-left must go so its turned box covers the target footprint exactly. */
  function landing(d, v) {
    const g = gridOf().getBoundingClientRect();
    const c = cellSize();
    if (!v.target || v.target.slot !== undefined) return { x: g.left + v.cell[0] * c, y: g.top + v.cell[1] * c };
    const t = (((d.turns % 360) + 360) % 360) * (Math.PI / 180);
    const cos = Math.round(Math.cos(t));
    const sin = Math.round(Math.sin(t));
    const pts = [[0, 0], [d.w, 0], [0, d.h], [d.w, d.h]].map(([x, y]) => {
      const dx = x - d.offX;
      const dy = y - d.offY;
      return [d.offX + dx * cos - dy * sin, d.offY + dx * sin + dy * cos];
    });
    return { x: g.left + v.target.x * c - Math.min(...pts.map((p) => p[0])), y: g.top + v.target.y * c - Math.min(...pts.map((p) => p[1])) };
  }

  /** After a successful write, keep the ghost until the sheet has redrawn the item in its new place (no flash at the old spot). */
  async function waitForRedraw(d) {
    for (let i = 0; i < 45 && d.el.isConnected; i++) await new Promise((r) => requestAnimationFrame(r));
  }

  async function fly(x, y, { turn = drag.turns, scale = 1, opacity = 1, ms = 220 } = {}) {
    const d = drag;
    cancelAnimationFrame(d.raf);
    await d.ghost.animate([{ transform: transformOf(d), opacity: 1 }, { transform: transformOf(d, x, y, 0, turn, scale), opacity }],
      { duration: reduced() ? 60 : ms, easing: "cubic-bezier(.2,.9,.25,1)", fill: "forwards" }).finished.catch(() => {});
    d.pos = { x, y };
    d.angle = 0;
    d.vis = turn;
    d.scale = scale;
  }

  async function settle() {
    const d = drag;
    if (reduced()) return;
    const at = (s) => transformOf(d, d.pos.x, d.pos.y, 0, d.vis, 1).replace(/scale\([^)]*\)/, `scale(${s})`);
    await d.ghost.animate([{ transform: at("1") }, { transform: at("1.06, 0.9") }, { transform: at("0.97, 1.04") }, { transform: at("1") }],
      { duration: 280, easing: "ease-out", fill: "forwards" }).finished.catch(() => {});
  }

  function finish() {
    const d = drag;
    if (!d) return;
    drag = null;
    cancelAnimationFrame(d.raf);
    d.ghost.remove();
    d.el.classList.remove("is-lifted");
    root.classList.remove("bxf-dragging");
  }

  async function goHome(shake) {
    drag.dropping = true;
    clearHover();
    if (shake && !reduced()) {
      await drag.ghost.animate([{ translate: "0 0" }, { translate: "-9px 0" }, { translate: "9px 0" }, { translate: "-5px 0" }, { translate: "0 0" }], { duration: 240 }).finished.catch(() => {});
    }
    await fly(drag.home.x, drag.home.y, { turn: 0 });
    finish();
  }

  async function drop(e) {
    const d = drag;
    if (d.dropping) return;
    d.dropping = true;
    hover(e, true);
    const v = d.verdict;
    const under = doc.elementFromPoint(e.clientX, e.clientY);
    if (v?.ok && v.mergeInto) {
      const r = d.mergeEl.getBoundingClientRect();
      clearHover();
      const write = o.onDrop({ id: d.id, mergeInto: v.mergeInto });
      await fly(r.left + r.width / 2 - d.offX, r.top + r.height / 2 - d.offY, { scale: 0.35, opacity: 0 });
      if (await write) await waitForRedraw(d);
      finish();
      return;
    }
    if (v?.ok) {
      const { x, y } = landing(d, v);
      clearHover();
      // The write starts now, while the ghost flies and settles, so the item is already there when it lands.
      const m = d.model;
      const same = v.target.slot !== undefined ? v.target.slot === m.slot : v.target.x === m.x && v.target.y === m.y && v.target.rot === (m.rot ?? 0);
      const write = same ? Promise.resolve(false) : o.onDrop({ id: d.id, target: v.target });
      await fly(x, y, { ms: 180 });
      const [ok] = await Promise.all([write, settle()]);
      if (ok) await waitForRedraw(d);
      else if (!same) return goHome(true);
      finish();
      return;
    }
    if (under && root.contains(under)) return goHome(true);
    clearHover();
    const ok = await o.onDropOutside({ id: d.id, clientX: e.clientX, clientY: e.clientY, target: under });
    if (!ok) return goHome(false);
    await fly(d.pos.x, d.pos.y + 22, { scale: 0.85, opacity: 0, ms: 260 });
    finish();
  }

  const { scope } = o;
  scope.listen(root, "pointerdown", (e) => {
    if (e.button !== 0 || drag || o.canDrag?.() === false) return;
    const el = e.target.closest?.(".bxf-inv__item");
    if (!el || !root.contains(el)) return;
    press = { el, id: el.dataset.itemId, startX: e.clientX, startY: e.clientY };
  });
  scope.listen(doc, "pointermove", (e) => {
    if (press && !drag) {
      if (Math.hypot(e.clientX - press.startX, e.clientY - press.startY) < 5) return;
      begin(e);
    }
    if (drag) { e.preventDefault(); hover(e); }
  });
  scope.listen(doc, "pointerup", (e) => {
    press = null;
    if (drag) drop(e);
  });
  scope.listen(doc, "keydown", (e) => {
    if (!drag || drag.dropping) return;
    if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); goHome(false); }
    else if ((e.key === "r" || e.key === "R") && gridOf()?.dataset.mode === "complex") {
      e.preventDefault();
      e.stopPropagation();
      drag.rot = (drag.rot + 90) % 360;
      drag.turns += 90;
      hover({ clientX: drag.ptr.x, clientY: drag.ptr.y }, true);
    }
  }, true);
  scope.listen(root, "dblclick", (e) => {
    const el = e.target.closest?.(".bxf-inv__item");
    if (el && root.contains(el)) o.onOpen(el.dataset.itemId);
  });
  scope.listen(root, "contextmenu", (e) => {
    const el = e.target.closest?.(".bxf-inv__item");
    if (!el || !root.contains(el)) return;
    e.preventDefault();
    o.onMenu(el.dataset.itemId, el);
  });
  scope.listen(root, "keydown", (e) => {
    const el = e.target.closest?.(".bxf-inv__item");
    if (!el) return;
    if (e.key === "Enter") o.onOpen(el.dataset.itemId);
    if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) { e.preventDefault(); o.onMenu(el.dataset.itemId, el); }
  });
  scope.listen(root, "dragstart", (e) => { if (e.target.closest?.(".bxf-inv__item")) e.preventDefault(); });
}
