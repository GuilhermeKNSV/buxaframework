import { notices } from "../base/notices.mjs";
import { refuse } from "../base/feedback.mjs";
import { readPlacements } from "../../core/inventory/board.mjs";
import { cellsFree, footprint, normalizeShape } from "../../core/inventory/geometry.mjs";
import { slotFree } from "../../core/inventory/board.mjs";
import { readBags, canHold } from "../../core/storage/storage.mjs";
import { buildBagsContext } from "./bags-context.mjs";

/**
 * Bags on the Inventory tab (M6; board 24 A). Keeps inventory-tab.mjs small: the view, the drop verdict and the
 * drop for compartments, the "Open bag" menu entry, folding. deps: { inventory, equipment, env, plainDefault() }
 */
export function createInventoryBags({ inventory, equipment, env, plainDefault = () => false }) {
  let windows = null;
  const L = (k) => env.game.i18n.localize(k);
  // A missing translation comes back as its key: fall back to the reason itself.
  const tr = (k, fallback) => (env.game.i18n.has?.(k) ? L(k) : fallback);
  const F = (k, d) => env.game.i18n.format(k, d);
  const bagsOf = (actor) => readBags(readPlacements(inventory.flagOf(actor)).bags);
  const opened = (sheet) => (sheet.bxfOpenBags ??= new Set());
  const folded = (sheet) => (sheet.bxfFoldedBags ??= new Set());

  function context(actor, sheet) {
    const worn = equipment ? equipment.state(actor).worn : new Set();
    const bags = bagsOf(actor);
    return buildBagsContext(inventory.bagsOf(actor), {
      shown: (id) => worn.has(id) || (sheet ? opened(sheet).has(id) : false), folded: sheet ? folded(sheet) : new Set(),
      bagParent: (id) => bags[id]?.bag ?? null, editable: actor.isOwner, localize: L, format: F, plainDefault: plainDefault(),
      popped: (id) => Boolean(windows) && !sheet?.bxfBagWin && windows.isOpen(actor, id), canPop: Boolean(windows) && actor.isOwner,
      locked: (id) => inventory.bagLock?.shut(actor, id) === true
    });
  }

  /** The verdict for a drop on a compartment (same rules as the grid, R23). */
  function check(actor, id, target) {
    const item = inventory.itemsOf(actor).find((i) => i.id === id);
    if (!item) return { ok: false, reason: "missing" };
    if (inventory.bagLock?.shut(actor, target.bag)) return { ok: false, reason: "bag-locked" };
    if (!canHold(bagsOf(actor), target.bag, id)) return { ok: false, reason: "bag-cycle" };
    const board = inventory.bagBoards(actor, target.bag).find((b) => b.comp.id === target.comp);
    if (!board) return { ok: false, reason: "missing" };
    if (board.mode === "complex") return cellsFree(board, footprint(normalizeShape(item.shape), target), id);
    if (!(target.slot >= 0 && target.slot < board.slots)) return { ok: false, reason: "outside" };
    const placed = board.placed.some((p) => p.id === id);
    return placed || slotFree(board, target.slot, id) ? { ok: true } : { ok: false, reason: "occupied" };
  }

  /** Drop into a compartment (target.bag) or onto a bag tile (intoBag). A worn item is taken off first. */
  async function drop(sheet, { id, target, intoBag, mergeInto }) {
    const actor = sheet.actor;
    if (equipment?.state(actor).worn.has(id)) { notices.warn(L("BUXA.Bag.Why.worn")); return false; }
    const res = intoBag
      ? await inventory.moveToBag(actor, id, mergeInto)
      : await inventory.moveToBag(actor, id, target.bag, target.comp, target.slot !== undefined ? { slot: target.slot } : { x: target.x, y: target.y, rot: target.rot });
    if (!res.ok) notices.warn(tr(`BUXA.Bag.Why.${res.reason}`, res.reason));
    return res.ok;
  }

  /** Where a bagged item sits now (so the drag knows a drop back in place does nothing). */
  function modelOf(actor, id) {
    for (const { boards } of inventory.bagsOf(actor)) {
      for (const b of boards) {
        const p = b.placed.find((x) => x.id === id);
        if (p) return { shape: normalizeShape(p.shape), rot: p.rot ?? 0, x: p.x, y: p.y, slot: p.slot, stackKey: p.stackKey ?? null, art: p.art ?? null, bag: b.comp && bagsOf(actor)[id]?.bag, comp: b.comp.id };
      }
    }
    return null;
  }

  /** "Open bag" / "Close bag" for a bag that is not worn (R21: for this session only). */
  function menuEntry(sheet, id, model) {
    if (!model?.storage || equipment?.state(sheet.actor).worn.has(id)) return null;
    const open = opened(sheet).has(id);
    return { key: open ? "bag-close" : "bag-open", label: L(open ? "BUXA.Bag.Close" : "BUXA.Bag.Open"), detail: L("BUXA.Bag.OpenDetail") };
  }
  function onMenu(sheet, key, id) {
    if (key === "bag-open") opened(sheet).add(id);
    else if (key === "bag-close") { opened(sheet).delete(id); inventory.bagLock?.close(sheet.actor, id); }
    else return false;
    sheet.render({ parts: [sheet.bxfInvPart ?? "inventory"] });
    return true;
  }

  /** Unlock a carried bag with its key. Refused: the lock shakes and the reason says which key. */
  async function unlock(sheet, btn) {
    if (btn.disabled) return;
    btn.disabled = true;
    const res = await inventory.bagLock.open(sheet.actor, btn.dataset.bagUnlock);
    if (res.ok) { sheet.render({ parts: [sheet.bxfInvPart ?? "inventory"] }); return; }
    btn.disabled = false;
    const [code, key] = String(res.reason ?? "").split("|");
    notices.warn(env.game.i18n.has?.(`BUXA.Open.Why.${code}`) ? F(`BUXA.Open.Why.${code}`, { key: key ?? "" }) : tr(`BUXA.Bag.Why.${code}`, code));
    refuse(btn.closest(".bxf-bag__locked"));
  }

  function wire(sheet) {
    sheet.bxfScope.listen(sheet.element, "click", (e) => {
      const pop = e.target.closest?.("[data-bag-pop]");
      if (pop && windows) {
        const r = pop.closest(".bxf-bag")?.getBoundingClientRect();
        windows.openActor(sheet.actor, pop.dataset.bagPop, r ? { left: Math.round(r.right + 16), top: Math.round(r.top) } : null);
        return;
      }
      const un = e.target.closest?.("[data-bag-unlock]");
      if (un) { unlock(sheet, un); return; }
      const dock = e.target.closest?.("[data-bag-dock]");
      if (dock && windows) { windows.dock(sheet.actor, dock.dataset.bagDock); return; }
      const b = e.target.closest?.("[data-bag-fold]");
      if (!b) return;
      const set = folded(sheet);
      if (set.has(b.dataset.bagFold)) set.delete(b.dataset.bagFold); else set.add(b.dataset.bagFold);
      sheet.render({ parts: [sheet.bxfInvPart ?? "inventory"] });
    });
  }

  return { context, check, drop, modelOf, menuEntry, onMenu, wire, setWindows: (w) => { windows = w; } };
}
