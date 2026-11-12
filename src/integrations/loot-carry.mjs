import { normalizeShape, rotateShape, sizeOf, footprint, cellsFree, cellEdges, shapeClip } from "../core/inventory/geometry.mjs";
import { slotFree } from "../core/inventory/board.mjs";
import { artTransform, layerStyle } from "../core/items/looks.mjs";

/**
 * A ground item carried off the map, over Foundry's windows (owner feedback 2026-11-08):
 * - over a character's inventory grid it is the inventory tile itself (rarity box, its shape), tilting with
 *   its speed, and the grid shows the cells it will take: green when free, dashed gold when it will go to the
 *   nearest free spot instead;
 * - anywhere else (the rest of a sheet, the Items sidebar) it is just its icon.
 * On a successful pickup it flies into the new tile on the sheet and sets down with a small squash.
 *
 * makeCarry({ env, inventory, reduced, plainDefault }) → carry(rec) → { update(ptr, under, angle), target(), flyIntoTile(sheetEl, itemId),
 *   vanish(), remove() }
 */
export function makeCarry({ env, inventory, reduced, plainDefault = () => false }) {
  const doc = env.document;

  return function carry(rec) {
    const shape = normalizeShape(rec.shape);
    let el = null;
    let mode = null; // "icon" | "tile"
    let size = { w: 0, h: 0 };
    let pos = null;
    let grid = null;
    let spot = null; // { app, el, prefer }

    function build(nextMode, c, complex) {
      el?.remove();
      el = doc.createElement("div");
      mode = nextMode;
      if (mode === "icon") {
        const s = Math.max(40, Math.min(72, rec.size * env.canvas.stage.scale.x * 0.8));
        size = { w: s, h: s };
        el.className = "bxf bxf-loot-carry is-icon";
        el.innerHTML = `<img src="" alt="" draggable="false">`;
      } else {
        const cells = complex ? rotateShape(shape, 0) : [[0, 0]];
        const { w, h } = sizeOf(cells);
        const rect = cells.length === w * h;
        size = { w: w * c, h: h * c };
        el.className = `bxf bxf-inv-ghost bxf-loot-carry${rect ? "" : " is-shaped"}`;
        el.style.setProperty("--c", `var(--bxf-rarity-${rec.rarity})`);
        const edges = cellEdges(cells);
        // Drawn exactly like the inventory tile: stack art for this quantity (image or pile), the item's art
        // size/turn/offset, plain icon.
        const plain = (rec.plain ?? plainDefault()) ? "bxf-plain-icon" : "";
        const art = rec.stack?.layers
          ? `<span class="bxf-inv__pile" style="width:${size.w - 10}px;height:${size.h - 10}px">${rec.stack.layers.map((l) => `<img alt="" draggable="false" class="${plain}" style="${layerStyle(l)}">`).join("")}</span>`
          : `<img alt="" draggable="false" class="${plain}" style="width:${size.w - 10}px;height:${size.h - 10}px;transform:${artTransform(rec.art)}">`;
        el.innerHTML = `<span class="bxf-inv__clip" style="clip-path: ${rect ? "none" : shapeClip(cells, c)}">${rect ? "" : cells.map(([x, y], i) => `<i class="bxf-inv__cellbg" style="left:${x * c}px;top:${y * c}px;width:${c}px;height:${c}px;border-width:${edges[i]}"></i>`).join("")}${art}</span>`;
      }
      const src = rec.stack?.img || rec.img;
      for (const img of el.querySelectorAll("img")) img.src = src;
      el.style.width = `${size.w}px`;
      el.style.height = `${size.h}px`;
      doc.body.append(el);
    }

    function clearFoot(g = grid) {
      const foot = g?.querySelector("[data-bxf-foot]");
      if (foot) { foot.hidden = true; foot.replaceChildren(); }
    }

    /** Footprint on the sheet's grid at the snapped spot; remembers where the pickup should aim. */
    function showFoot(app, g, ptr, c, complex) {
      const r = g.getBoundingClientRect();
      const x = Math.round((ptr.x - size.w / 2 - r.left) / c);
      const y = Math.round((ptr.y - size.h / 2 - r.top) / c);
      // A bag compartment (M6) is a grid too: checked against that compartment.
      const inBag = g.dataset.bag ? { bag: g.dataset.bag, comp: g.dataset.comp } : null;
      const board = inBag ? inventory.bagBoards(app.actor, inBag.bag).find((b) => b.comp.id === inBag.comp) ?? inventory.board(app.actor) : inventory.board(app.actor);
      const cells = complex ? footprint(shape, { x, y, rot: 0 }) : [[x, y]];
      const free = complex ? cellsFree(board, cells, null).ok : x >= 0 && y >= 0 && x < board.cols && slotFree(board, y * board.cols + x, null);
      const foot = g.querySelector("[data-bxf-foot]");
      if (foot) {
        foot.replaceChildren();
        foot.hidden = false;
        foot.className = `bxf-inv__foot ${free ? "is-ok" : "is-near"}`;
        for (const [cx, cy] of cells) {
          const i = doc.createElement("i");
          i.style.left = `${cx * c}px`;
          i.style.top = `${cy * c}px`;
          foot.append(i);
        }
      }
      spot = { app, el: g.closest(".bxf-player-sheet"), prefer: inBag ? null : { x: Math.max(0, x), y: Math.max(0, y) }, into: inBag ? { ...inBag, target: complex ? { x, y, rot: 0 } : { slot: y * board.cols + x } } : null };
    }

    /** Called every frame while off the map. */
    /**
     * The owned sheet whose inventory grid is under the pointer, found by position (topmost window first), not by
     * the element under the pointer: a name tag, notice or other overlay floating above the sheet must not turn the
     * carried tile back into a bare picture (owner report 2026-11-09).
     */
    function sheetAt(ptr, under) {
      const inside = (r) => r && ptr.x >= r.left && ptr.y >= r.top && ptr.x < r.right && ptr.y < r.bottom;
      const direct = under?.closest?.(".bxf-player-sheet");
      const candidates = direct ? [direct] : [...doc.querySelectorAll(".bxf-player-sheet")]
        .filter((s) => s.offsetParent !== null && inside(s.getBoundingClientRect()))
        .sort((a, b) => (Number(getComputedStyle(b).zIndex) || 0) - (Number(getComputedStyle(a).zIndex) || 0));
      for (const sheetEl of candidates) {
        const app = env.foundry.applications.instances.get(sheetEl.id);
        if (!app?.actor?.isOwner) continue;
        const g = [...sheetEl.querySelectorAll("[data-bxf-grid]")].find((x) => x.offsetParent !== null && inside(x.getBoundingClientRect())) ?? null;
        if (g && g.offsetParent !== null && inside(g.getBoundingClientRect())) return { sheetEl, app, g };
        return { sheetEl, app, g: null };
      }
      return { sheetEl: null, app: null, g: null };
    }

    let slotOn = null;
    function markSlot(s) {
      if (slotOn === s) return;
      slotOn?.classList.remove("is-ok");
      slotOn = s;
      s?.classList.add("is-ok");
    }

    /** Over an equipment slot of your character: the tile fits into the slot (it will be worn there). */
    function overSlot(ptr, under) {
      const slotEl = under?.closest?.("[data-eq-slot]");
      const app = slotEl && env.foundry.applications.instances.get(slotEl.closest(".application")?.id);
      if (!app?.actor?.isOwner) return false;
      if (mode !== "tile" || el.dataset.c !== "48" || el.dataset.complex !== "true") {
        build("tile", 48, true);
        el.dataset.c = "48";
        el.dataset.complex = "true";
        pos = { x: ptr.x - size.w / 2, y: ptr.y - size.h / 2 };
      }
      if (grid) clearFoot(grid);
      grid = null;
      markSlot(slotEl);
      const r = slotEl.getBoundingClientRect();
      const s = Math.min(r.width / size.w, r.height / size.h) * 0.9;
      const follow = reduced() ? 1 : 0.32;
      pos.x += (r.left + r.width / 2 - size.w / 2 - pos.x) * follow;
      pos.y += (r.top + r.height / 2 - size.h / 2 - pos.y) * follow;
      el.style.opacity = "1";
      el.style.transformOrigin = "50% 50%";
      el.style.transform = `translate(${pos.x}px, ${pos.y}px) scale(${s})`;
      spot = { app, el: app.element, prefer: null, slot: slotEl.dataset.eqSlot, pos: Number(slotEl.dataset.eqPos) || 0, slotEl };
      return true;
    }

    function update(ptr, under, angle) {
      if (overSlot(ptr, under)) return;
      markSlot(null);
      if (el) el.style.transformOrigin = "";
      const { sheetEl, app, g } = sheetAt(ptr, under);
      const overGrid = Boolean(g);
      const c = overGrid ? Number(g.dataset.cell) || 48 : 0;
      const complex = overGrid && g.dataset.mode === "complex";
      const want = overGrid ? `tile:${c}:${complex}` : "icon";
      if (`${mode === "tile" ? `tile:${el.dataset.c}:${el.dataset.complex}` : mode}` !== want) {
        const center = pos ? { x: pos.x + size.w / 2, y: pos.y + size.h / 2 } : ptr;
        build(overGrid ? "tile" : "icon", c, complex);
        if (overGrid) { el.dataset.c = String(c); el.dataset.complex = String(complex); }
        pos = { x: center.x - size.w / 2, y: center.y - size.h / 2 };
      }
      if (grid && (grid !== g || !overGrid)) clearFoot(grid);
      grid = overGrid ? g : null;
      spot = app?.actor ? { app, el: sheetEl, prefer: null } : null;
      if (overGrid) showFoot(app, g, ptr, c, complex);
      const follow = reduced() ? 1 : 0.32;
      pos.x += (ptr.x - size.w / 2 - pos.x) * follow;
      pos.y += (ptr.y - size.h / 2 - pos.y) * follow;
      const lift = mode === "tile" ? " scale(1.06)" : "";
      el.style.opacity = "1";
      el.style.transform = `translate(${pos.x}px, ${pos.y}px) rotate(${reduced() ? 0 : angle}deg)${lift}`;
    }

    /** Back on the map: hide (the map sprite takes over) and clear any footprint. */
    function hide() {
      markSlot(null);
      if (el) el.style.opacity = "0";
      clearFoot();
      grid = null;
      spot = null;
    }

    async function animateTo(transform, opacity = 1, ms = 200) {
      if (!el) return;
      await el.animate([{ transform: el.style.transform, opacity: Number(el.style.opacity || 1) }, { transform, opacity }],
        { duration: reduced() ? 60 : ms, easing: "cubic-bezier(.2,.9,.25,1)", fill: "forwards" }).finished.catch(() => {});
    }

    /** Fly into the new tile once the sheet shows it (the tile stays hidden until the carried copy arrives). */
    async function flyIntoTile(sheetEl, itemId) {
      clearFoot();
      let tile = null;
      for (let i = 0; i < 45 && !tile; i++) {
        tile = sheetEl?.querySelector(`.bxf-inv__grid [data-item-id="${itemId}"]`);
        if (!tile) await new Promise((r) => requestAnimationFrame(r));
      }
      if (!tile) return vanish();
      const r = tile.getBoundingClientRect();
      tile.style.visibility = "hidden";
      // Land on the tile's centre turned like the tile and scaled the same on both axes, so the picture never
      // stretches (the new tile may be turned 90° when that was the only way it fitted).
      const rot = Number(tile.dataset.rot) || 0;
      const side = rot % 180 !== 0;
      const s = Math.min(r.width / (side ? size.h : size.w), r.height / (side ? size.w : size.h));
      const x = r.left + r.width / 2 - size.w / 2;
      const y = r.top + r.height / 2 - size.h / 2;
      if (el) {
        el.style.transformOrigin = "50% 50%";
      }
      await animateTo(`translate(${x}px, ${y}px) rotate(${rot}deg) scale(${s})`);
      if (!reduced() && el) {
        const at = (a, b) => `translate(${x}px, ${y}px) rotate(${rot}deg) scale(${s * a}, ${s * b})`;
        await el.animate([{ transform: at(1, 1) }, { transform: at(1.05, 0.92) }, { transform: at(0.98, 1.03) }, { transform: at(1, 1) }],
          { duration: 220, easing: "ease-out", fill: "forwards" }).finished.catch(() => {});
      }
      tile.style.visibility = "";
      remove();
    }

    async function vanish() {
      clearFoot();
      if (pos) await animateTo(`translate(${pos.x}px, ${pos.y + 16}px) scale(0.6)`, 0, 220);
      remove();
    }

    /** Worn: the fitted tile fades as the slot shows the item. */
    async function settleInSlot() {
      markSlot(null);
      if (el) await animateTo(el.style.transform, 0, 160);
      remove();
    }

    function remove() {
      markSlot(null);
      clearFoot();
      el?.remove();
      el = null;
    }

    return { update, hide, target: () => spot, flyIntoTile, settleInSlot, vanish, remove, shown: () => Boolean(el) && el.style.opacity !== "0" };
  };
}
