# Spec: Inventory and geometry

Status: draft for owner approval. Sources: legacy-audit/inventory.md, FEATURE_MATRIX owner answers (2026-11-07), handoff-intent, brief 5.2 and 7. Behavior only; no legacy code reused.

## Goal
Every actor has a main inventory in one of two modes: Simple (numbered slots, one item or stack per slot) or Complex (a grid where items occupy shaped footprints and can be rotated). Placement, stacking, sorting and splitting are predictable, never lose or duplicate an item, and never change anything unless the user performed an explicit action.

## Scope
In: simple and complex main inventory; item shapes and shape editor; rotation; anchor pickup; drag ghost, hover and legality; stacking and splitting; sort and auto-pack; overflow tray; inventory context menu entries; NPCs using the same code.
Out (own specs): equipment slots, pouches and bonus cells (equipment-storage), hotbar, scene and ground items, item rules editor, rarity visuals beyond the inventory border hook.

## Requirements
R1. An actor's main inventory is in exactly one mode, Simple or Complex, set by world configuration. Mode, grid size and slot count come from one limits table (values: see Open questions).
R2. Simple mode: each item or stack takes exactly one slot regardless of shape. Dragging and right-click behave the same as in Complex mode, including inside simple pouches.
R3. Complex mode: an item occupies its shape cells. A shape is a connected, non-empty set of cells. A placement is a position plus a rotation of 0, 90, 180 or 270 degrees.
R4. Rotation is by quarter turns only. Any invalid rotation value is rejected at the write boundary, never coerced.
R5. Pressing the rotate key while carrying a piece rotates it around the cell being held, so the piece pivots under the pointer. Rotation works wherever the target is Complex.
R6. Pickup anchor: the user grabs the occupied cell under the pointer plus the offset inside that cell. Transparent cells of a non-rectangular shape do not pick the item up and do not block hover on what lies beneath.
R7. One geometry function decides, from pointer position, grab anchor, rotation and occupancy, the destination cells and whether the drop is legal. The ghost, footprint highlight, hover state, legality verdict and saved placement all use this single result. There is no second calculation.
R8. The drop uses the pointer position at release, not the last painted frame, and the same occupancy snapshot the ghost showed.
R9. A drop that overlaps another item is illegal. In Complex mode nothing is displaced. No silent neighbor-search nudging; if a nudge exists it is a visible, labeled behavior (see Open questions).
R10. Simple mode: dropping onto an occupied slot swaps the two items only if the displaced item is valid in the mover's source location; otherwise the drop is refused with a message. The displaced item never silently falls into overflow.
R11. Dropping onto a compatible stack merges. Dropping onto a container item puts the item inside, trying all four rotations in each compartment; if none fits the result is illegal and the item stays where it was (it never falls through to a normal move).
R12. Stackable only when the item rule enables stacking. Two items merge only if they carry the same explicit stack identity. No fallback to name, image or type. Items with no identity never merge. Storage-granting items never stack.
R13. Merge also requires equal item rules (apart from the maximum), equal selected system fields, not equipped, no per-item limited-use counters, and valid quantity. Zero-quantity stacks are never a source.
R14. Stack plans fill existing partial stacks first, then create new stacks of maximum size. A plan is computed purely, then applied as one transaction that rolls back fully on any failure.
R15. Split: owner only, quantity at least 2, a free main-inventory position exists, amount from 1 to quantity minus 1 and not above the maximum. The new stack is created first and the original reduced second; a failure removes the new stack. The new stack is a new instance with the same stack identity and is unequipped.
R16. Stack-dependent artwork is chosen from quantity thresholds at render time only.
R17. Sort modes: alphabetic (locale, numeric-aware), quantity, rarity (by the one fixed rarity order, ADR 0002). Ties break by name, then stable id. Sort applies to main-inventory items only, never equipment or pouch contents.
R18. Sort and auto-pack run only when the user triggers them. Placing an item by hand never silently turns anything on or off. If a "keep sorted" option exists it is a visible toggle, and manual placement while it is on is refused or explicitly turns it off with a message.
R19. Reading inventory state is pure. A read never places, moves, sorts, drops, repairs or writes. Items with no valid placement (new, received, or invalidated) appear in a visible overflow tray as first-class state until the user places them or runs auto-pack.
R20. Items arriving through an explicit action (drop on actor, pickup, loot, give) may be auto-placed first-fit inside that action's transaction; if nothing fits they go to overflow with a visible notice.
R21. An item whose saved placement no longer fits (shape edited, grid shrunk) keeps its saved data and shows in overflow with a reason. Nothing moves it automatically; an explicit repair or auto-pack does.
R22. Shape editor: connected-cell painter with no fixed 8x8 limit. Box size comes from one grid-limit constant. Disconnected, empty or oversized results are rejected with a visible message. Imports larger than the limit are rejected, not clamped.
R23. The shape editor also sets artwork scale, offset and rotation inside the footprint. Defaults survive transfers between inventory, pouch and scene.
R24. Picking up and dragging an item must never produce a red flash or any rarity color flash (owner answer 2). The pickup frame, the ghost's first frame and the dropped frame show the item's correct rarity colors from first paint.
R25. Drag uses pointer capture, not native browser drag. Rotate key and Escape (cancel) work during a drag. Listeners are removed on finish, cancel, blur and window loss.
R26. All inventory writes for one actor are revisioned. A write names the revision it was planned against; a stale write is rejected and re-planned from fresh data. A write counts as confirmed only after the stored result is verified.
R27. Every multi-document change (move plus equipped sync, merge, split, receive) is one transaction: planned purely, applied through the write gateway, rolled back completely on failure.
R28. Context menu entries: use, roll entries, recharge (with cost text), split, auto-equip. A disabled entry always shows its reason.
R29. NPCs use the same inventory implementation, with no NPC-specific copy.
R30. Every limit (grid size, slot count, shape box, maximum stack, thresholds) is validated on write and reported when exceeded; none is silently truncated.

### Legacy gap additions (2026-11-08, GAPS §C, §E)
R31. Drops onto a matching item recharge it (items.md R73) before stacking or collision are checked.
R32. Board header shows "used / slots" (Complex counts occupied cells) and, when weight is on, "total / capacity" turning red when over. World settings: weight on/off and default carry capacity (answers open question 5 as "setting, default off").
R33. Every item surface (board, slot, pouch, overflow) shows a "×N" badge above 1 and an "Out of uses" padlock on exhausted items.
R34. Inventory shows every actor item except conditions (effects.md R34).
R35. A drag starts only after the pointer moves 5 px, so a click stays a click. Double-click opens the item sheet. The context menu also opens with the ContextMenu key and Shift+F10.
R36. The ghost changes form by target: compact square over equipment slots, one cell over a Simple pouch, full shape elsewhere. It snaps to the committed cell on the board and follows the cursor elsewhere. It hides while a scene or chest ghost is shown. Rotation animates in 180 ms (instant under reduced motion).
R37. Hover states: merge target turns green and the ghost hides; a container shows "has room" or "full" with the reason.
R38. After every move or receive, the stack joins partial stacks of the same item in that area; anything above max stack becomes new stacks. One undoable operation.
R39. Drop targets from an inventory drag, in priority order: hotbar, trashcan (GM), NPC drop zone (GM), open chest window, Items directory, sheet, scene.
R40. Items arriving from the directory, scene or a chest land in the free cell nearest the drop point, keeping rotation and the grabbed cell; a live footprint preview shows on the sheet while dragging in. First-fit (R20) is the fallback.
R41. Context menu adds: Open (containers, without equipping), Unequip, Equip (disabled with "No free compatible slot"), Drop full stack to the board, Add to hotbar / Remove shortcut, Recharge with its cost (disabled when full).
R42. Sorting: a GM world switch decides whether players may use auto-pack in Complex mode. AUTO / MANUAL label; the sort popover shows only in AUTO (answers open question 4).
R43. Split popover: non-modal, starts at half, −/+ buttons, closes on outside click, scroll, resize or Escape, stays in the viewport; a disabled split shows why.
R44. Shape editor: paints only cells next to the shape; right-click removes a cell unless that splits the shape; reset; live "W × H · N cells". Artwork: 8 resize handles, rotate handle (Shift snaps 15°), arrow-key nudge (Shift ×5), scale 20-300 %.
R45. Breakdown rows have "View in inventory": switch to the page and equipment tab, open the pouch, scroll to the item and flash it.
R46. Complex pieces draw an exterior outline with corner ornaments.

### Legacy gap additions, second pass (2026-11-08, docs/legacy-audit/GAPS-2-2026-11-08.md)
R47. Defaults: Simple mode, 50 slots (1-200); Complex 10 × 5 (2-20 × 1-40); weight capacity 100 (0-1,000,000); item weight 0.
R48. Auto-placement keeps the item's current rotation and rotates only when nothing else fits.
R49. Refusals tell "too big for this container" apart from "container full".
R50. Rotate (R), alternative rotate (Shift+wheel) and the GM artwork editor (E) are registered Foundry keybindings the user can change.
R51. Actor-to-actor drag between sheets moves the item: the source is removed only after the receiver has it, partial stacks are filled, failure restores both.
R52. Dragging an inventory item onto the Items directory creates a world Item, then shrinks or deletes the actor's copy; failure removes the new world Item.

## Invariants (become tests)
I1. Reading inventory is idempotent and mutation-free: two reads give identical results and zero writes.
I2. For any pointer, anchor, rotation and occupancy, ghost cells equal committed cells (property test).
I3. No two items overlap in any saved state; no occupied cell lies outside the grid.
I4. Four quarter turns return the original shape; rotation preserves cell count.
I5. A placement persists only if legal when written; a later shape change never moves an item.
I6. Total quantity is conserved across merge, split and move sequences; no item is created or lost except by an explicit create or delete.
I7. Different or missing stack identity never merges.
I8. Storage-granting items are never stacked and never contain themselves.
I9. Failure at any step of a transaction leaves the actor exactly as before (fuzz with injected failures).
I10. Sorting twice gives the same order and never loses items beyond the slot count; the excess goes to overflow.
I11. Rotation, grid size and index inputs of the wrong type (blank, boolean, array, string) are rejected, never coerced.
I12. A drag changes nothing until release; Escape or blur restores the exact prior state.
I13. The first frame of pickup, drag and drop uses final rarity colors (screenshot test).
I14. Stale-revision writes are rejected, not merged.

## Edge cases
- Switching Simple to Complex or back: no automatic repacking; items that do not map go to overflow and the user is told. Pouch compartments keep their own mode.
- A Simple actor holding a Complex pouch must use the real item shapes inside that pouch.
- Shapes wider than the board never place; the item stays in overflow with a reason.
- Tight gaps: only exact legal placements succeed.
- Two shapes may share a bounding-box origin if their cells do not overlap; "one item per origin" applies only to Simple slots and equipment.
- Inactive cells reject drops.
- Dropping many items into a near-full grid stays responsive (occupancy computed once per action).
- Split of an equipped stack yields an unequipped copy; equipped items do not stack.
- Observer hooks throwing after a confirmed write must not invalidate it.
- Two users editing the same actor: the second writer gets a stale-revision rejection and a visible retry.
- Window loses focus mid-drag: cancel cleanly.
- Touch input: see Open questions.

## Data that must persist (conceptual)
- Per actor, one versioned inventory record: for each owned item its main-grid or Simple-slot placement (position, rotation), sort preference, "keep sorted" setting if kept, and a revision counter.
- Per item: shape, artwork transform, stack settings (explicit stack identity, maximum, thresholds), per-instance identity. Quantity and equipped state stay on the native item.
- World configuration: inventory mode, grid size, slot count, limits.
- Not persisted: open windows, hover, selection, drag state.

## UI states (for Claude Design)
Board: empty cell, occupied piece with exterior-edge outline and rarity border, hover, picked (source dimmed), ghost valid, ghost invalid, merge hover, container hover, overflow tray with reason chips, inactive cells, narrow window, reduced motion. Simple slot grid: empty, occupied, swap target, refused. Context menu with disabled reasons. Split popover. Shape editor: painter, rejection message, art transform controls, large-grid scroll. Stack editor: threshold list, image or layered composite. Notices: capacity, overflow, stale-write retry, rollback failure.

## Legacy bugs this must not repeat
- Reads that auto-placed, auto-sorted and silently dropped invalid placements.
- A deliberate drop silently switching auto-sort off.
- Sort result differing from the previewed placement; simple sort dropping items past the slot count.
- Neighbor-origin assist moving a drop unannounced.
- Rotation and grid values coerced from arrays, booleans and blanks (the largest legacy geometry failure); rotation normalized in several places with different rules.
- Fallback stack identity merging items of different provenance.
- Shape editor fixed at 8x8 with silent clamping; click-after-drag toggle on touch; listeners leaking on window blur.
- Row limit disagreeing between geometry (80) and configuration (40).
- A client-local queue presented as multi-user safety.
- Red flash on pickup and drag.
- Contents vanishing past a truncation limit.

## Open questions (not settled by owner answers)
Q1. Multi-user guarantee: revision conflict detection with retry (proposed default) or all inventory writes serialized through the GM authority?
Q2. Limit values: grid columns and rows, slot count, shape box size (one constant, larger than 8; owner to pick), maximum stack. Legacy: 2-20 columns, 1-40 rows, 1-200 slots, 8x8 shapes.
Q3. Is neighbor-nudge assist wanted at all? Proposed default: no.
Q4. Is "keep sorted" wanted as an optional toggle, or only a manual Sort button?
Q5. Is weight and encumbrance in scope? Legacy had a weight limit setting.
Q6. Is touch support in scope? Are rotate key and Escape the final drag controls?
Q7. Should native dnd5e equipped state keep mirroring equipment placement (assumed yes; verify against dnd5e 6.0.5 attunement in Phase 2)?
Q8. On a mode switch, should there be an explicit "repack everything" action?
