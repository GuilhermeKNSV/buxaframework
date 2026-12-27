import { rotateCell, rotateShape, footprint, sizeOf, cellEdges, shapeClip } from "../../core/inventory/geometry.mjs";
import { artTransform } from "../../core/items/looks.mjs";

/**
 * Inventory item drag (spec inventory R5-R8, R24-R25, R35-R37; owner: physics feel).
 * Pointer events, never native drag. The ghost is a lifted copy that trails the pointer on a spring and
 * tilts with its horizontal speed; R turns it around the grabbed point.
 *
 * Where it lands: the item's own position (pointer minus the grab offset, turned), snapped to the nearest
 * cell — what you see is where it goes, even when you move fast or turn it, and never "the cell the pointer
 * happens to be in". The footprint shown is exactly that target.
 *
 * Every drag is its own object `d`; animations of a finished drag can never touch a newer one. While a drop
 * is animating, pointer moves no longer change the footprint, and pressing an item again cuts the old
 * animation short so the new drag starts at once from the item as it is now on the sheet.
 * Turning: the "rotate" keybinding (R by default, Configure Controls) or Shift + wheel.
 * Reduced motion: no tilt, instant follow, short moves.
 *
 * o: { modelOf(id) → { shape, rot, x, y, slot, stackKey }, check(id, target) → { ok, reason }, onDrop({ id, target | mergeInto, material? }),
 *      materialFor?(id, otherId) → boolean (the dragged item recharges the other one),
 *      onDropOutside({ id, clientX, clientY, target }) → Promise<boolean>, onOutside?({ id, clientX, clientY, target }), onOutsideEnd?(),
 *      onOpen(id), onMenu(id, el), explain(reason), onDouble?(id) (double-click; default onOpen),
 *      slotAt?(id, under) → { key, slot: { el, id, pos }, verdict } | null (equipment slots, M5),
 *      canDrag(), scope,
 *      blocked?(id) → truthy when someone else is moving it (board 82: the drag does not start; onBlocked(id, who)),
 *      onStart?(id) → Promise<boolean> (false: the GM gave it to someone else first, the item goes back), onEnd?(id) }
 */
/** The drag in progress on this client, if any: the "rotate" keybinding (main.mjs) turns it. */
let rotateCurrent = null;

/**
 * Turn the item being dragged by 90° (inventory R50: a Foundry keybinding, R by default, changeable).
 * Returns true when a drag consumed the key, so Foundry's own R (ruler) is left alone otherwise.
 */
export function rotateActiveDrag(dir = 1) {
  return rotateCurrent ? rotateCurrent(dir) : false;
}

const TUCK_MS = 1000;

export function makeItemDrag(root, o) {
  const doc = root.ownerDocument ?? document;
  const reduced = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  let press = null;
  let drag = null;

  // The main grid comes first in the sheet; bag compartments (M6) are grids too, each with data-bag / data-comp.
  const gridOf = () => root.querySelector("[data-bxf-grid]");
  const cellSize = (grid = gridOf()) => Number(grid?.dataset.cell) || 48;
  /** The grid a drag is over now (a compartment or the main grid). */
  const gridAt = (d) => d?.grid ?? gridOf();
  const itemEl = (id) => root.querySelector(`.bxf-inv__item[data-item-id="${id}"]`);
  const alive = (d) => drag === d;
  /**
   * A grid in another window this drag may land in (M6, board 26: a bag window, the same character's pop-out):
   * the owner decides with o.foreignOk(grid). It then works like a grid of this window (preview, snap, fly-in).
   */
  // Places inside this window that still count as "outside" (owner 2026-11-14: an NPC's drop table sits on the same
  // page as its inventory; dropping an item there copies it into the table).
  const OUT_INSIDE = "[data-bxf-drops]";
  const inRoot = (el) => Boolean(el && root.contains(el) && !el.closest?.(OUT_INSIDE));
  const foreignGrid = (under) => {
    if (!under || inRoot(under) || under.closest?.(OUT_INSIDE) || !o.foreignOk) return null;
    const g = under.closest?.("[data-bxf-grid]");
    return g && o.foreignOk(g) ? g : null;
  };

  function begin(e) {
    // The sheet may have redrawn since the press: always use the element that is on the sheet now.
    const el = press.el.isConnected ? press.el : itemEl(press.id);
    if (!el) { press = null; return; }
    const id = press.id;
    const box = el.getBoundingClientRect();
    if (!box.width || !box.height) { press = null; return; }
    const m = o.modelOf(id);
    const c = cellSize();
    const rot = m.rot ?? 0;
    const shape = m.shape ?? [[0, 0]];
    // Lifted from an equipment slot or the "needs a place" tray: the ghost is the item's inventory tile, at its
    // grid size (owner 2026-11-09: it kept the slot's size), grabbed at the same relative point.
    const offGrid = !el.closest("[data-bxf-grid]");
    const tile = offGrid ? tileGhost(el, m, shape, c) : null;
    const rect = tile ? { left: press.startX - (press.startX - box.left) * (tile.w / box.width), top: press.startY - (press.startY - box.top) * (tile.h / box.height), width: tile.w, height: tile.h } : box;
    const offX = Math.max(0, Math.min(rect.width - 1, press.startX - rect.left));
    const offY = Math.max(0, Math.min(rect.height - 1, press.startY - rect.top));
    const local = [Math.floor(offX / c), Math.floor(offY / c)];
    const turned = rotateShape(shape, rot);
    const hit = turned.find(([x, y]) => x === local[0] && y === local[1]) ?? turned[0];
    let grabBase = shape[0];
    for (const cell of shape) {
      const t = rotateCell(shape, cell, rot);
      if (t[0] === hit[0] && t[1] === hit[1]) { grabBase = cell; break; }
    }
    const ghost = doc.createElement("div");
    ghost.className = "bxf bxf-inv-ghost";
    ghost.style.setProperty("--c", getComputedStyle(el).getPropertyValue("--c"));
    ghost.style.setProperty("--cell", `${c}px`);
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;
    ghost.style.transformOrigin = `${offX}px ${offY}px`;
    ghost.innerHTML = tile ? tile.html : el.innerHTML;
    if (tile ? tile.shaped : el.classList.contains("is-shaped")) ghost.classList.add("is-shaped");
    doc.body.append(ghost);
    el.classList.add("is-lifted");
    root.classList.add("bxf-dragging");
    press = null;
    const d = {
      id, el, ghost, model: m, shape, rot, turns: 0, vis: 0, grabBase, offX, offY, w: rect.width, h: rect.height,
      home: { x: rect.left, y: rect.top }, pos: { x: rect.left, y: rect.top },
      ptr: { x: e.clientX, y: e.clientY }, last: { x: e.clientX, y: e.clientY }, angle: 0, scale: 1,
      verdict: null, mergeEl: null, hoverKey: null, raf: 0, dropping: false, anims: new Set()
    };
    drag = d;
    tick(d);
    hover(d, true);
    // Board 82: claim it for this player; if someone else got it first, it goes back with their name.
    const claim = o.onStart?.(id);
    if (claim?.then) claim.then((ok) => { if (ok === false && drag === d && !d.dropping) { d.claimLost = true; goHome(d, true); } }).catch(() => {});
  }

  /** Inventory-tile markup for an item lifted from outside the grid (its shape, picture and art at grid size). */
  function tileGhost(el, m, shape, c) {
    const complex = gridOf()?.dataset.mode === "complex";
    const cells = complex ? shape : [[0, 0]];
    const { w, h } = sizeOf(cells);
    const rect = cells.length === w * h;
    const src = el.querySelector("img")?.getAttribute("src") ?? "";
    const edges = cellEdges(cells);
    const bg = rect ? "" : cells.map(([x, y], i) => `<i class="bxf-inv__cellbg" style="left:${x * c}px;top:${y * c}px;width:${c}px;height:${c}px;border-width:${edges[i]}"></i>`).join("");
    const img = `<img src="${src.replace(/"/g, "&quot;")}" alt="" draggable="false" style="width:${w * c - 10}px;height:${h * c - 10}px;transform:${complex ? artTransform(m.art) : "none"}">`;
    return { w: w * c, h: h * c, shaped: !rect, html: `<span class="bxf-inv__clip" style="clip-path:${rect ? "none" : shapeClip(cells, c)}">${bg}<bxf-material mode="tile" r="${getComputedStyle(el).getPropertyValue("--c").trim()}" w="${w * c}" h="${h * c}" cells="${rect ? "" : cells.map((x) => x.join()).join(";")}"></bxf-material>${img}</span>` };
  }

  const transformOf = (d, x = d.pos.x, y = d.pos.y, angle = d.angle, turn = d.vis, scale = d.scale) =>
    `translate(${x}px, ${y}px) rotate(${angle + turn}deg) scale(${scale})`;

  /** Spring follow, speed tilt and lift, every frame while dragging. Keeps the item on the sheet faint if the sheet redraws. */
  function tick(d) {
    if (!alive(d) || d.dropping) return;
    const still = reduced();
    const follow = still ? 1 : 0.35;
    const vx = d.ptr.x - d.last.x;
    d.last = { ...d.ptr };
    if (d.snap) {
      // Magnet: centred on the slot, upright, scaled to fit inside it (scale works around the grab point).
      const r = d.snap;
      const s = Math.min(2.5, r.width / d.w, r.height / d.h) * 0.9;
      const tx = r.left + (r.width - d.w * s) / 2 - d.offX * (1 - s);
      const ty = r.top + (r.height - d.h * s) / 2 - d.offY * (1 - s);
      const k = still ? 1 : 0.28;
      d.pos.x += (tx - d.pos.x) * k;
      d.pos.y += (ty - d.pos.y) * k;
      d.angle += (0 - d.angle) * k;
      d.vis += (0 - d.vis) * k;
      d.scale += (s - d.scale) * k;
    } else {
      d.pos.x += (d.ptr.x - d.offX - d.pos.x) * follow;
      d.pos.y += (d.ptr.y - d.offY - d.pos.y) * follow;
      d.angle += ((still ? 0 : Math.max(-20, Math.min(20, vx * 1.6))) - d.angle) * 0.18;
      d.vis += (d.turns - d.vis) * (still ? 1 : 0.3);
      d.scale += ((still ? 1 : 1.07) - d.scale) * 0.3;
    }
    d.ghost.style.transform = transformOf(d);
    if (!d.el.isConnected) {
      const now = itemEl(d.id);
      if (now) { d.el = now; now.classList.add("is-lifted"); }
    }
    d.raf = requestAnimationFrame(() => tick(d));
  }

  /** Corner of the turned ghost box relative to its unturned top-left (turned around the grab point). */
  function turnedMin(d) {
    const t = (((d.turns % 360) + 360) % 360) * (Math.PI / 180);
    const cos = Math.round(Math.cos(t));
    const sin = Math.round(Math.sin(t));
    const pts = [[0, 0], [d.w, 0], [0, d.h], [d.w, d.h]].map(([x, y]) => {
      const dx = x - d.offX;
      const dy = y - d.offY;
      return [d.offX + dx * cos - dy * sin, d.offY + dx * sin + dy * cos];
    });
    return { x: Math.min(...pts.map((p) => p[0])), y: Math.min(...pts.map((p) => p[1])) };
  }

  /** What a drop right now would do: merge into a stack, or the snapped target cell and its verdict. */
  function evaluate(d) {
    const under = doc.elementFromPoint(d.ptr.x, d.ptr.y);
    const foreign = foreignGrid(under);
    const grid = foreign || (inRoot(under) && under.closest?.("[data-bxf-grid]")) || gridOf();
    d.grid = grid;
    if (!under) return { key: "out" };
    // Equipment slots (M5) come first, in this window or another window of the same character (pop-out inventory).
    const slotEv = o.slotAt?.(d.id, under);
    if (slotEv) return slotEv;
    if (!inRoot(under) && !foreign) return { key: "out" };
    if (!grid) return { key: "out" };
    const other = foreign ? null : under.closest?.(".bxf-inv__item:not(.is-lifted)");
    // Material recharge (items R73) is checked before stacking: dropping the material on the item it recharges.
    if (other && other.dataset.itemId !== d.id && o.materialFor?.(d.id, other.dataset.itemId)) {
      return { key: `material:${other.dataset.itemId}`, verdict: { ok: true, mergeInto: other.dataset.itemId, material: true } };
    }
    // Dropped on a bag (M6, R24): it goes into the first compartment it fits.
    if (other && other.dataset.bag === "1" && other.dataset.itemId !== d.id) {
      return { key: `bag:${other.dataset.itemId}`, verdict: o.checkBag ? o.checkBag(d.id, other.dataset.itemId) : { ok: true, mergeInto: other.dataset.itemId, intoBag: true } };
    }
    if (other && d.model.stackKey && other.dataset.stack === d.model.stackKey && other.dataset.itemId !== d.id) {
      return { key: `merge:${other.dataset.itemId}`, verdict: { ok: true, mergeInto: other.dataset.itemId } };
    }
    const g = grid.getBoundingClientRect();
    if (d.ptr.x < g.left || d.ptr.y < g.top || d.ptr.x >= g.right || d.ptr.y >= g.bottom) return { key: "off-grid" };
    const c = cellSize(grid);
    const min = turnedMin(d);
    const tx = Math.round((d.ptr.x - d.offX + min.x - g.left) / c);
    const ty = Math.round((d.ptr.y - d.offY + min.y - g.top) / c);
    const where = grid.dataset.bag ? { bag: grid.dataset.bag, comp: grid.dataset.comp } : {};
    if (foreign) where.foreign = grid.closest(".application")?.id ?? "";
    const key = `${where.foreign ?? ""}:${where.bag ?? "main"}:${where.comp ?? ""}:${tx},${ty},${d.rot}`;
    if (grid.dataset.mode === "complex") {
      const target = { x: tx, y: ty, rot: d.rot, ...where };
      return { key, target, cells: footprint(d.shape, target), verdict: o.check(d.id, target) };
    }
    const cols = Math.max(1, Math.round(grid.clientWidth / c));
    const rows = Math.max(1, Math.round(grid.clientHeight / c));
    const inside = tx >= 0 && ty >= 0 && tx < cols && ty < rows;
    const target = { slot: ty * cols + tx, ...where };
    return { key, target, cells: [[tx, ty]], verdict: inside ? o.check(d.id, target) : { ok: false, reason: "outside" } };
  }

  function clearFoot() {
    // The preview may be in another window's grid (bag windows): clear it everywhere.
    for (const foot of doc.querySelectorAll("[data-bxf-foot]")) { foot.hidden = true; foot.replaceChildren(); }
  }

  function clearHover(d) {
    clearFoot();
    root.querySelectorAll(".bxf-inv__item.is-merge").forEach((x) => x.classList.remove("is-merge"));
    // Slot marks may sit in another window of the same character (pop-out inventory): clear them everywhere.
    doc.querySelectorAll(".bxf-eq__slot.is-ok, .bxf-eq__slot.is-bad").forEach((x) => x.classList.remove("is-ok", "is-bad"));
    doc.querySelectorAll(".bxf-eq__tip").forEach((x) => x.remove());
    d.mergeEl = null;
    d.ghost.classList.remove("is-faded", "is-bad");
  }

  /** Show what a drop would do. Only while the drag is live (never during a drop animation). */
  function hover(d, force = false) {
    if (!alive(d) || d.dropping) return;
    const ev = evaluate(d);
    if (!force && ev.key === d.hoverKey) return;
    d.hoverKey = ev.key;
    clearHover(d);
    d.verdict = ev.verdict ? { ...ev.verdict, target: ev.target, slot: ev.slot } : null;
    // Over a slot the item glides into it and shrinks to fit (owner 2026-11-09); elsewhere it follows the pointer.
    d.snap = ev.slot && ev.verdict?.ok ? ev.slot.el.getBoundingClientRect() : null;
    if (!ev.verdict) return;
    if (ev.slot) {
      // Back over its own slot: no colour (the drop just puts it back). A red slot says why.
      if (ev.verdict.same) return;
      ev.slot.el.classList.add(ev.verdict.ok ? "is-ok" : "is-bad");
      if (!ev.verdict.ok) {
        d.ghost.classList.add("is-bad");
        const tip = doc.createElement("b");
        tip.className = "bxf-eq__tip";
        tip.textContent = o.explain(ev.verdict.reason);
        ev.slot.el.append(tip);
        keepInWindow(tip);
      }
      return;
    }
    if (ev.verdict.mergeInto) {
      const other = itemEl(ev.verdict.mergeInto);
      other?.classList.add("is-merge");
      d.mergeEl = other;
      d.ghost.classList.add("is-faded");
      return;
    }
    const foot = gridAt(d)?.querySelector("[data-bxf-foot]");
    if (!foot) return;
    const c = cellSize(gridAt(d));
    foot.hidden = false;
    foot.className = `bxf-inv__foot ${ev.verdict.ok ? "is-ok" : "is-bad"}`;
    for (const [x, y] of ev.cells) {
      const i = doc.createElement("i");
      i.style.left = `${x * c}px`;
      i.style.top = `${y * c}px`;
      foot.append(i);
    }
    if (!ev.verdict.ok) {
      d.ghost.classList.add("is-bad");
      const [tx, ty] = ev.cells[0];
      const tip = doc.createElement("b");
      tip.textContent = o.explain(ev.verdict.reason);
      tip.style.left = `${Math.max(0, tx) * c}px`;
      tip.style.top = `${Math.max(0, ty) * c - 24}px`;
      foot.append(tip);
      keepInWindow(tip);
    }
  }

  /** The reason beside a refused place slides sideways so its window never cuts it. */
  function keepInWindow(tip) {
    const w = tip.closest(".window-content")?.getBoundingClientRect(), r = tip.getBoundingClientRect();
    const by = !w ? 0 : r.left < w.left + 6 ? w.left + 6 - r.left : Math.min(0, w.right - 6 - r.right);
    if (by) tip.style.marginLeft = `${by}px`;
  }

  /** Animate the ghost; cancelled if the drag is cut short. */
  async function fly(d, x, y, { turn = d.turns, scale = 1, opacity = 1, ms = 200 } = {}) {
    cancelAnimationFrame(d.raf);
    const a = d.ghost.animate([{ transform: transformOf(d), opacity: 1 }, { transform: transformOf(d, x, y, 0, turn, scale), opacity }],
      { duration: reduced() ? 60 : ms, easing: "cubic-bezier(.2,.9,.25,1)", fill: "forwards" });
    d.anims.add(a);
    await a.finished.catch(() => {});
    d.anims.delete(a);
    d.pos = { x, y };
    d.angle = 0;
    d.vis = turn;
    d.scale = scale;
  }

  async function settle(d) {
    if (reduced() || !d.ghost.isConnected) return;
    const at = (s) => transformOf(d, d.pos.x, d.pos.y, 0, d.vis, 1).replace(/scale\([^)]*\)/, `scale(${s})`);
    const a = d.ghost.animate([{ transform: at("1") }, { transform: at("1.06, 0.9") }, { transform: at("0.97, 1.04") }, { transform: at("1") }],
      { duration: 240, easing: "ease-out", fill: "forwards" });
    d.anims.add(a);
    await a.finished.catch(() => {});
    d.anims.delete(a);
  }

  /** After a successful write, keep the ghost until the sheet shows the item in its new place. */
  async function waitForRedraw(d, oldEl) {
    for (let i = 0; i < 45 && alive(d) && oldEl.isConnected; i++) await new Promise((r) => requestAnimationFrame(r));
  }

  /** End this drag (only this one) and tidy everything it touched. */
  /** The window steps aside (styles: .bxf-tucked) while the item is held over the map; untuck brings it back. */
  function tuck(d) {
    d.mapTimer = 0;
    if (!alive(d) || d.dropping) return;
    const win = root.closest?.(".application") ?? root;
    win.classList.add("bxf-tucked");
    d.tucked = win;
  }
  function untuck(d) {
    clearTimeout(d.mapTimer);
    d.mapTimer = 0;
    const win = d.tucked;
    d.tucked = null;
    if (!win) return;
    win.classList.remove("bxf-tucked");
    win.classList.add("bxf-untucked");
    setTimeout(() => win.classList.remove("bxf-untucked"), 220);
  }

  function finish(d) {
    untuck(d);
    if (!d.ended) { d.ended = true; if (!d.claimLost) o.onEnd?.(d.id); }
    if (d.outside) { d.outside = false; o.onOutsideEnd?.(); }
    cancelAnimationFrame(d.raf);
    for (const a of d.anims) a.cancel();
    d.ghost.remove();
    if (!alive(d)) return;
    drag = null;
    clearFoot();
    root.querySelectorAll(".bxf-inv__item.is-merge, .bxf-inv__item.is-lifted").forEach((x) => x.classList.remove("is-merge", "is-lifted"));
    root.classList.remove("bxf-dragging");
  }

  /** Off the sheet (over the map, another window) the ghost is just the item's picture, like an item on the map. */
  function loose(d, on) {
    if (d.ghost.classList.contains("is-loose") === on) return;
    d.ghost.classList.toggle("is-loose", on);
    const clip = d.ghost.querySelector(".bxf-inv__clip");
    if (clip) { if (on) { d.clip = clip.style.clipPath; clip.style.clipPath = "none"; } else clip.style.clipPath = d.clip ?? ""; }
  }

  async function goHome(d, shake) {
    loose(d, false);
    // A newer drag already started: just drop this ghost, never touch the newer drag's footprint.
    if (!alive(d)) { finish(d); return; }
    d.dropping = true;
    clearHover(d);
    const now = itemEl(d.id);
    const r = now?.getBoundingClientRect();
    const home = r?.width ? { x: r.left, y: r.top } : d.home;
    if (shake && !reduced()) {
      const a = d.ghost.animate([{ translate: "0 0" }, { translate: "-9px 0" }, { translate: "9px 0" }, { translate: "-5px 0" }, { translate: "0 0" }], { duration: 220 });
      d.anims.add(a);
      await a.finished.catch(() => {});
    }
    if (alive(d)) await fly(d, home.x, home.y, { turn: 0 });
    finish(d);
  }

  async function drop(d, e) {
    if (d.dropping) return;
    d.ptr = { x: e.clientX, y: e.clientY };
    hover(d, true);
    d.dropping = true;
    const v = d.verdict;
    const under = doc.elementFromPoint(e.clientX, e.clientY);
    const oldEl = d.el;
    // What is under the pointer is read first: the window comes back only now (it may cover the drop point).
    untuck(d);
    if (v?.ok && v.mergeInto) {
      const r = (d.mergeEl ?? itemEl(v.mergeInto))?.getBoundingClientRect();
      clearHover(d);
      const write = o.onDrop({ id: d.id, mergeInto: v.mergeInto, material: v.material === true, intoBag: v.intoBag === true });
      if (r) await fly(d, r.left + r.width / 2 - d.offX, r.top + r.height / 2 - d.offY, { scale: 0.35, opacity: 0 });
      if (await write) await waitForRedraw(d, oldEl);
      finish(d);
      return;
    }
    if (v?.slot && v.same) return goHome(d, false);
    if (v?.ok && v.slot) {
      // Into an equipment slot: fly to the slot's centre, shrinking to fit, then a small squash on the slot.
      const r = v.slot.el.getBoundingClientRect();
      clearHover(d);
      const write = o.onDrop({ id: d.id, slot: v.slot.id, pos: v.slot.pos });
      const s = Math.min(2.5, r.width / d.w, r.height / d.h) * 0.9;
      // The ghost scales around its grab point: shift so the scaled box sits centred in the slot (same as the hover snap).
      await fly(d, r.left + (r.width - d.w * s) / 2 - d.offX * (1 - s), r.top + (r.height - d.h * s) / 2 - d.offY * (1 - s), { turn: 0, scale: s, ms: 180 });
      if (await write) {
        await waitForRedraw(d, oldEl);
        // Seat (owner 2026-11-09): the ghost fades as the real picture pops in with a flash and a rarity ring.
        const host = v.slot.el.closest(".application") ?? root;
        const slot = host.querySelector(`[data-eq-slot="${v.slot.id}"]`);
        if (slot && !reduced()) { slot.classList.remove("is-equipped"); void slot.offsetWidth; slot.classList.add("is-equipped"); (doc.defaultView ?? globalThis).setTimeout(() => slot.classList.remove("is-equipped"), 700); }
        if (!reduced()) await d.ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: "forwards" }).finished.catch(() => {});
        finish(d);
        return;
      }
      return goHome(d, true);
    }
    if (v?.ok && v.target) {
      const grid = gridAt(d);
      const g = grid.getBoundingClientRect();
      const c = cellSize(grid);
      const min = turnedMin(d);
      const t = v.target;
      const cell = t.slot !== undefined ? [t.slot % Math.max(1, Math.round(grid.clientWidth / c)), Math.floor(t.slot / Math.max(1, Math.round(grid.clientWidth / c)))] : [t.x, t.y];
      const x = g.left + cell[0] * c - min.x;
      const y = g.top + cell[1] * c - min.y;
      clearHover(d);
      const m = d.model;
      const sameArea = !t.foreign && (t.bag ?? null) === (m.bag ?? null) && (t.comp ?? null) === (m.comp ?? null);
      const same = sameArea && (t.slot !== undefined ? t.slot === m.slot : t.x === m.x && t.y === m.y && t.rot === (m.rot ?? 0));
      // The write starts now, while the ghost flies and settles, so the item is already there when it lands.
      const write = same ? Promise.resolve(false) : o.onDrop({ id: d.id, target: t });
      await fly(d, x, y, { ms: 160 });
      const [ok] = await Promise.all([write, settle(d)]);
      if (!ok && !same) return goHome(d, true);
      if (ok) await waitForRedraw(d, oldEl);
      finish(d);
      return;
    }
    if (inRoot(under)) return goHome(d, true);
    clearHover(d);
    // Owner 2026-12-05: a player dropped on the map and the drag never ended for them (ghost and range ring stuck, the
    // follow loop running every frame). Released: stop following and hide the ring now; a failed drop goes home.
    cancelAnimationFrame(d.raf);
    if (d.outside) { d.outside = false; o.onOutsideEnd?.(); }
    let ok = false;
    try { ok = await o.onDropOutside({ id: d.id, clientX: e.clientX, clientY: e.clientY, target: under }); } catch (err) { console.warn("Buxa | drop outside the sheet", err); }
    if (!ok) return goHome(d, false);
    await fly(d, d.pos.x, d.pos.y + 22, { scale: 0.85, opacity: 0, ms: 240 });
    finish(d);
  }

  const { scope } = o;
  scope.listen(root, "pointerdown", (e) => {
    if (e.button !== 0 || o.canDrag?.() === false) return;
    const el = e.target.closest?.(".bxf-inv__item");
    if (!el || !root.contains(el) || el.closest(".bxf-pop") || e.target.closest("input, button")) return;
    // No focus on press: focusing a half-visible tile makes the browser scroll the sheet to it (owner 2026-11-09).
    e.preventDefault();
    // Grabbing again while the last drop is still animating: end that animation now.
    if (drag?.dropping) finish(drag);
    if (drag) return;
    const who = o.blocked?.(el.dataset.itemId);
    if (who) { o.onBlocked?.(el.dataset.itemId, who); return; }
    press = { el, id: el.dataset.itemId, startX: e.clientX, startY: e.clientY };
  });
  scope.listen(doc, "pointermove", (e) => {
    if (press && !drag) {
      if (Math.hypot(e.clientX - press.startX, e.clientY - press.startY) < 5) return;
      begin(e);
      return;
    }
    if (drag && !drag.dropping) {
      e.preventDefault();
      drag.ptr = { x: e.clientX, y: e.clientY };
      hover(drag);
      // Outside the sheet (e.g. over the map): let the owner show things there, like the drop-range ring.
      const under = doc.elementFromPoint(e.clientX, e.clientY);
      const out = Boolean(under && !inRoot(under) && !foreignGrid(under));
      // Off the sheet it is a bare picture, unless it is over an equipment slot (then it fits into the slot).
      loose(drag, out && !drag.snap);
      // Owner 2026-12-13: held over the map for a second, the window steps aside so the map is free to drop on.
      const overMap = out && under.id === "board";
      if (overMap && !drag.mapTimer && !drag.tucked) { const d = drag; d.mapTimer = setTimeout(() => tuck(d), TUCK_MS); }
      if (!overMap && drag.mapTimer) { clearTimeout(drag.mapTimer); drag.mapTimer = 0; }
      if (out) { drag.outside = true; o.onOutside?.({ id: drag.id, clientX: e.clientX, clientY: e.clientY, target: under }); }
      else if (drag.outside) { drag.outside = false; o.onOutsideEnd?.(); }
    }
  });
  scope.listen(doc, "pointerup", (e) => {
    press = null;
    if (drag && !drag.dropping && e.button === 0) { const d = drag; drop(d, e).catch((err) => { console.warn("Buxa | item drop", err); finish(d); }); }
  });
  // The browser took the pointer away (alt-tab, touch cancel): put the item back.
  scope.listen(doc, "pointercancel", () => { press = null; if (drag && !drag.dropping) goHome(drag, false); });
  scope.listen(globalThis, "blur", () => { press = null; if (drag && !drag.dropping) goHome(drag, false); });
  /** Turn the live drag by 90° (dir 1 clockwise, -1 back). Complex inventories only. */
  function rotate(dir) {
    const d = drag;
    if (!d || d.dropping || gridAt(d)?.dataset.mode !== "complex") return false;
    d.rot = (d.rot + (dir < 0 ? 270 : 90)) % 360;
    d.turns += dir < 0 ? -90 : 90;
    hover(d, true);
    return true;
  }
  const claim = () => { rotateCurrent = rotate; };
  scope.listen(root, "pointerdown", claim, true);
  scope.add?.(() => { if (rotateCurrent === rotate) rotateCurrent = null; });
  scope.listen(doc, "keydown", (e) => {
    const d = drag;
    if (!d || d.dropping) return;
    if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); goHome(d, false); }
  }, true);
  // Alternative rotate (R50): Shift + mouse wheel while dragging, one turn per notch.
  let lastWheel = 0;
  scope.listen(doc, "wheel", (e) => {
    if (!drag || drag.dropping || !e.shiftKey) return;
    e.preventDefault();
    const now = performance.now();
    if (now - lastWheel < 140) return;
    lastWheel = now;
    rotate((e.deltaY || e.deltaX) < 0 ? -1 : 1);
  }, { passive: false });
  scope.listen(root, "dblclick", (e) => {
    const el = e.target.closest?.(".bxf-inv__item");
    if (el && root.contains(el)) (o.onDouble ?? o.onOpen)(el.dataset.itemId);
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
