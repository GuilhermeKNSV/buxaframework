# Slot

One cell of an inventory, equipment or hotbar grid: 44px square on `surface-2`, cells `space-1` apart, a 1px `line` edge.

- **States:** hover (`surface-3`), legal drop (2px solid `valid`), illegal drop (2px **dashed** `invalid`, so it never relies on hue), locked/disabled (hatched, not droppable).
- **Item:** the rarity color is set as the element's `--r` value **before** the element is shown, including the drag ghost. It draws the outline and a soft glow **behind** the artwork; nothing covers the art.
- Rarities `secret` uses `rarity-secret-edge` for its outline. `masterwork` and `special` additionally carry their ornament (designed in M2) so they never read as an illegal drop.
- Quantity sits bottom-right in `stat-number` at 11px with a dark text shadow.
- A multi-cell item is one element with one continuous image and one outline following its true shape; never one image per cell.
- Final per-rarity effects (animation, ornaments) are designed in M2; this card fixes the base.
