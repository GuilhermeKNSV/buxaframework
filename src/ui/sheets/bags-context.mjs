import { rarityColorVar } from "../../core/rarity.mjs";
import { cellEdges } from "../../core/inventory/geometry.mjs";
import { buildInventoryContext, CELL } from "./inventory-context.mjs";

/**
 * Bags on the Inventory tab (M6; owner pick board 24 A: under the inventory). Pure.
 * bags: inventory.bagsOf(actor) → [{ bag: model, boards: [compartment board] }]
 * o: { shown(bagId) → boolean (equipped or opened for this session), folded: Set, bagParent(id) → bag id | null,
 *      locked(id) → boolean (its key is still needed: only the name and Unlock show), editable, localize, format, plainDefault }
 * A bag shows when it is worn or opened; a bag inside a shown bag shows too (R21).
 */
export function buildBagsContext(bags, o) {
  const { localize: L, format: F } = o;
  const byId = new Map(bags.map((b) => [b.bag.id, b]));
  const visible = (id, depth = 0) => depth < 12 && (o.shown(id) || (o.bagParent(id) && byId.has(o.bagParent(id)) && !o.locked?.(o.bagParent(id)) && visible(o.bagParent(id), depth + 1)));
  return bags.filter((b) => visible(b.bag.id)).map(({ bag, boards }) => {
    const color = rarityColorVar(bag.rarity);
    const locked = o.locked?.(bag.id) === true;
    return {
      id: bag.id, name: bag.name, img: bag.img, color, folded: o.folded.has(bag.id), locked, unlockLabel: locked ? F("BUXA.Open.UnlockWith", { key: bag.keyName }) : "",
      // In its own window (board 26): the sheet shows a "bring back" line instead of the compartments.
      popped: o.popped?.(bag.id) === true, canPop: o.canPop === true,
      count: F(boards.length === 1 ? "BUXA.Bag.OneComp" : "BUXA.Bag.Comps", { n: boards.length }),
      comps: locked ? [] : boards.map((board) => {
        const grid = buildInventoryContext(board, { editable: o.editable, localize: L, format: F, plainDefault: o.plainDefault });
        const complex = board.mode === "complex";
        const comp = board.comp;
        const holes = [...board.blocked].map((k) => k.split(",").map(Number)).map(([x, y]) => ({ left: x * CELL, top: y * CELL }));
        const mask = new Set(comp.mask.map(([x, y]) => `${x},${y}`));
        // The frame follows the painted shape, not its bounding box (owner, after board 24).
        const edges = cellEdges(comp.mask, 2);
        const outline = comp.mask.map(([x, y], i) => ({ left: x * CELL, top: y * CELL, edges: edges[i] }));
        return {
          ...grid, bag: bag.id, comp: comp.id,
          // Board 28: a compartment name shows only when one was typed and the bag has more than one.
          label: boards.length > 1 ? comp.label : "",
          modeText: L(`BUXA.Bag.Mode.${complex ? "complex" : "simple"}`),
          // Simple compartments draw one slot per cell of their shape; holes are drawn as gaps in both modes.
          slotCells: complex ? [] : grid.slotCells.filter((c) => mask.has(`${c.i % board.cols},${Math.floor(c.i / board.cols)}`)),
          holes, outline, gridHeight: board.rows * CELL, gridHeightSimple: board.rows * CELL,
          look: comp.look, frameColor: comp.look?.style === "neutral" ? "var(--bxf-line-strong)" : comp.look?.style === "custom" && comp.look.color ? comp.look.color : color
        };
      })
    };
  });
}
