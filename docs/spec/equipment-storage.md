# Spec: Equipment and external storage (pouches)

Status: draft for owner approval. Sources: legacy-audit/equipment-storage.md, FEATURE_MATRIX owner answers (answer 5 and 14 apply), handoff-intent, brief 5.2 and 7. Behavior only; no legacy code reused.

## Goal
Actors wear items in configurable equipment slots, with loadouts, unlockable slots and bonus inventory cells. Items can own pouches (compartments) holding other items, nestable, with shapes, per-compartment modes, and contents that are real items on the actor. A filled bag can be equipped, moved, dropped to the scene and picked up with its contents and exact positions intact, or the operation fails with nothing changed.

## Scope
In: equipment layout designer and tabs; slot types and sizes; equip rules; loadouts; slot unlocks; bonus inventory cells; pouches, masks, modes, nesting; contents transport; equip artwork; storage tooltip.
Out: main inventory grid rules and stacking (inventory spec), scene loot records and looting flow (scene-items spec; this spec defines only what a bag transfer must preserve), item rules editor.

## Requirements
R1. The GM designs one world equipment layout: grid size, tabs, and slots. Each slot has a type, label, footprint size, loadout count, position inside its tab, color, background, hidden flag, and tab.
R2. Slot types are those of the legacy set (weapon, offhand, helmet, chestplate, pants, boots, gloves, belt, mask, cape, ring, necklace, misc, potion, scroll, backpack, gold). Mask is a plain slot type. Footprint sizes: small, wide, tall, long, large.
R3. Slot ids are unique and stable; a duplicated slot gets a new id and never renames an existing one. Slot positions stay inside their tab; a shrunk tab flags out-of-range slots in the designer rather than silently moving them.
R4. An item is equippable only if its rules allow it. A slot accepts an item if the item allows any slot or lists the slot type. A level requirement also gates equipping, with the reason shown.
R5. Loadouts: a slot with capacity N holds up to N items, one per position, and exactly one position is active. Only the active position's item counts as equipped, grants bonuses and unlocks. Cycling changes the active position in one write computed against fresh state.
R6. Moving into an occupied equipment position swaps. The displaced item goes to the mover's source if valid there, else to a free main-inventory position, else the move is refused. It never silently falls into overflow.
R7. Native equipped state follows effective equipment state and is changed in the same transaction as the placement; if either fails both are undone.
R8. Auto-equip picks an empty compatible position and never displaces. Preference order: backpack-type slots for storage items, then the item's allowed types in order, then others; the active loadout is preferred. Placement and loadout activation happen in one transaction.
R9. Hidden slots exist for unlocking. A hidden slot is usable only while an item in an active equipment position unlocks it. Whether the GM can also unlock directly is an open question. An item sitting in a slot that becomes locked is shown in a recovery area with the reason, not moved or deleted.
R10. Bonus inventory cells: an equipped item can add cells to the main inventory (Simple adds slots, Complex adds whole rows). Removing or swapping such an item is refused while other items would lie beyond the smaller grid, with a message naming the blocker.
R11. A bonus-granting bag unequipped into the main inventory is placed only where it is legal in the shrunken grid; otherwise the move is refused.
R12. An item can own several compartments. Each has a stable id, label, columns and rows, an outline mask (rectangular or arbitrary connected shape), a rarity style, and appearance. The number of compartments is limited only by a single documented limit that is validated and reported on write; nothing is truncated on read or save.
R13. Each compartment has its own item mode: Follow Inventory, Simple, or Complex. The selector is conspicuous in the item editor. Follow resolves at use time to the holder's inventory mode; the resolved mode is shown. Simple: every item takes one cell regardless of shape. Complex: the item's real shape and rotation must fit entirely inside mask cells with no overlap.
R14. A mask must be connected and non-empty. An empty mask is a validation error, never an implicit cell. Resizing a mask never deletes contents: items now outside the mask move to a visible recovery strip and are never lost or moved automatically.
R15. Compartment shape is preserved when a bag is removed, moved, stored, dropped or picked up: id, mask, mode and each content's position and rotation are identical afterward.
R16. Contents are real Actor items. Each content item carries a structured parent link naming the owning bag item and compartment as separate fields, plus its position and rotation. No composite strings and no parsing (owner answer 5).
R17. A bag is never split from its contents. Moving a bag between actors or to the scene is one transaction that moves or packs the bag and every descendant, recursively, with positions intact. Any invalid, cyclic or stale entry aborts the whole operation with a "needs repair" message and changes nothing.
R18. Bag contents are not independently movable during a transfer; failure of any step rolls back created and changed documents completely, including on a crash recovery path (see Open questions on journaling).
R19. No cycles: a bag can never be placed into itself, into one of its compartments, or into any descendant. Checked on every move, on load, and on transfer.
R20. Storage-granting items never stack and refuse splitting. A bag with contents refuses stack and split.
R21. Only equipped (active) bags and their nested bags are shown open on the sheet. The user may manually open an unequipped bag; this open state is per session, never saved, reveals nested bags, and can be closed. Hiding a bag never repacks or deletes contents.
R22. Displayed compartment shape is compacted to its mask bounds for display only; stored positions and columns are never renumbered.
R23. Dropping on a compartment: dropping on its header or background auto-places in the first legal position, trying all four rotations for Complex mode; dropping on a cell uses the held-cell anchor and the same single geometry result as the inventory spec. Cells hidden by clipping or outside the mask reject drops. A failed drop on a bag item itself never falls through to a normal move.
R24. A drop over a bag item tries its compartments in order; the first legal fit wins; if none fits the drop is refused with a message.
R25. Contents shortcuts and references (hotbar) survive moves because content items remain on the same actor.
R26. Equip artwork: per-item, per-slot-size transform (position, zoom, rotation), display only, editable with drag, resize, rotate and snap. The equip-drop flight animation never blocks writes and honors reduced motion.
R27. Storage tooltip: optional display-only panel with title, description, style, accent, capacity, per-compartment rows, bonus and unlock rows, and a limited number of custom rows. Any limit is validated and reported.
R28. All equipment and storage writes are revisioned, transactional and verified like inventory writes. Equipment layout edits are GM-only, validated, and saved without silently dropping fields.
R29. NPCs use the same equipment and storage code.
R30. Equipped effects in scope here: native equipped state, bonus cells and slot unlocks. Other equipped effects belong to the items and effects specs.

### Legacy gap additions (2026-11-08, GAPS §C, §E)
R31. Designer: snap-to-grid toggle; off allows free placement in 1/20-cell steps. Each tab has its own columns (4-24) and rows (1-24); rows never shrink below the tallest slot.
R32. Designer tabs: up to 16, names unique (warning otherwise); deleting a tab with slots asks to confirm. The tab strip on the sheet shows only with more than one tab; the active tab is remembered.
R33. Designer slot right-click: Colour, Copy (a placement ghost you click to drop; right-click cancels), Delete. Slot background can be browsed; with SVG icons on, the slot-type icon is the default background and empty slots show a silhouette.
R34. Add-slot buttons per slot type, each with a default size and loadout count; a new world starts with a default 8-slot layout. Cancel / Apply layout; the designer is resizable.
R35. Loadout positions are numbered buttons on the slot with an "occupied" marker.
R36. Artwork in long or tall slots is enlarged automatically along the long axis, keeping aspect ratio, before the manual transform (R26) applies.
R37. Equip-art editor: preview per slot size, readout (zoom %, °, x, y), reset per size, rotate snaps 15° with Shift, zoom 0.25-4.
R38. An equipped item that stops qualifying (e.g. level requirement lost) is moved out of its slot into the inventory (or overflow), with a notice.
R39. Bonus inventory cells: D5 (decided 2026-11-08: partial rows, unused cells of the last row shown disabled).
R40. Compartment look: rarity style (item, neutral, custom colour), border on/off, background on/off, compact header at 2 columns or fewer; header shows the provider's image and name.
R41. Mask editor: reset to the centre cell, resizing keeps the painted mask, blocked removal explains why, live cell count, a hint for each item mode.
R42. Storage provider fields: "+N inventory slots while equipped" (0-300) and a checklist of equipment slots it unlocks.
R43. Storage tooltip: style can be a chosen rarity; separate switches for capacity, compartments and bonuses; up to 8 custom rows; per compartment "N slots · W × H".
R44. A "follow inventory" pouch locks its resolved mode while off the actor (ground or chest), so its packing is not reinterpreted.
R45. A filled bag picked up from the scene can land in a cell, a pouch or an equipment slot (equip checks apply).
R46. A Simple pouch shows item art in one cell without the shape transform; the shape returns when the item is taken out.

### Legacy gap additions, second pass (2026-11-08, docs/legacy-audit/GAPS-2-2026-11-08.md)
R47. Limits and defaults: slot loadout capacity 1-12; slot label up to 40, tab label up to 32 characters; default grid 12 × 7; slot colour #344052; snap on.
R48. Storage limits: up to 12 compartments per item, mask up to 144 cells, compartment label up to 48 characters, tooltip text 64 / 300 characters.
R49. The storage tooltip also shows on the item sheet; "N slots" counts mask cells, not the bounding box.

## Invariants (become tests)
I1. Reading equipment and storage is pure: no relocation, repair or write on read.
I2. A bag's compartment shape, mode and each content's position and rotation are identical before and after any transfer and round trip (property test).
I3. No cycle can be created by any sequence of moves, including nested bags and swaps.
I4. Contents never exist twice and never vanish: item count before equals item count after, for every transfer, including failures.
I5. Failure at any transaction step restores all documents to their prior state (fuzz with injected failures at each step).
I6. Only the active position of a valid slot grants bonus cells or unlocks.
I7. Total grant removal never leaves items beyond the grid.
I8. No compartment is ever dropped, truncated or renamed by normalization or save; ids are stable.
I9. Parent links use separate bag and compartment fields; ids with any characters round-trip.
I10. A Simple pouch fits a multi-cell item in one cell; a Complex pouch never fits an item that overlaps the mask edge.
I11. Equipped state on the native item equals effective equipment state after every transaction.
I12. A displaced item is always accounted for (new valid place or the move is refused).
I13. An empty mask is rejected.

## Edge cases
- Slot loadout capacity shrunk after items were placed: items beyond it go to the recovery area with a reason.
- A hidden slot whose unlocker is unequipped holds an item: shown in recovery, not moved.
- Slot position outside a smaller tab: shown flagged in the designer.
- A bag deleted from an actor: its content items need a defined outcome (open question); never silently orphaned.
- Item deleted from an actor while referenced as a parent: the delete is refused or cascades only after explicit confirmation.
- Rotated swap in Complex compartments uses the correct rotation.
- Complex actor with Simple pouch and Simple actor with Complex pouch both work; a global mode change never changes explicit compartment modes.
- Compartment id collision cannot happen because ids are generated unique and never rewritten.
- Drag over a clipped or scrolled compartment: only visible, in-mask cells accept.
- Nested bags: depth limit is an open question.
- A bag moved to the scene while a user has its compartment open: the open view closes with a notice.
- No active GM: a scene transfer requiring GM authority is refused with a visible message (owner answer 14).

## Data that must persist (conceptual)
- World: equipment layout (tabs, slots, loadout counts, hidden flags), versioned.
- Per actor: effective equipment state (which item sits in which slot position) and the active position per slot, plus the revision.
- Per bag item: compartment definitions (stable ids, size, mask, mode, appearance, rarity style), bonus cells, unlock list, tooltip settings, equip rules, equip artwork.
- Per content item: structured parent link (owning bag item, compartment) plus position and rotation.
- Not persisted: open or closed bag state, selected slot in designer.

## UI states (for Claude Design)
Equipment tab: slot with item, empty, hidden-locked (not rendered), capacity above 1 with cycle control and active marker, invalid-drop hover, drag ghost, drop flight, read-only for non-owners, tab switch. Recovery area. Pouch board: open (equipped), open (manual with close control), closed, nested visible, clipped scroll, masked cells inert, header auto-drop target, recovery strip, rarity styling, resolved-mode badge. Item editor: compartment list with conspicuous mode selector, mask painter, columns and rows, bonus cells, unlock slots, tooltip editor, equip artwork editor with five size previews. Notices: bonus-cell removal blocked, needs repair, no-fit, no active GM, rollback failure.

## Legacy bugs this must not repeat
- Contents transported as a value payload on the bag; any crash between steps left orphans or stale placements.
- Composite storage ids parsed by colon, with first versus last colon inconsistency; id renamed on collision while packed references kept the old id.
- Silent truncation to 12 compartments, destroying extras on resave.
- Empty mask silently becoming one cell.
- Stale or corrupt placements trapping an empty bag or stranding contents.
- A post-create actor update that V14 forbids; operation options (parent, pack) leaking into reused data.
- Malformed slot position mapped to slot 0; rotated swap using the wrong rotation.
- Auto-equip plus loadout activation as two separate writes.
- Capacity shrink leaving items beyond the grid.
- Rescanning all items on every read.
- Selection in the designer lost on re-render.

## Open questions (not settled by owner answers)
Q1. Multi-loadout slots (capacity as swap sets with one active position): keep as in legacy, or one item per slot? Matrix says keep; confirm.
Q2. Limits: compartments per item (decided 2026-11-08: a generous documented limit, no truncation), tooltip custom rows, bag nesting depth, bonus cells per item, slots per layout.
Q3. May the GM unlock hidden slots directly, or only via equipped items?
Q4. When a bag item is deleted, what happens to its contents: refuse, move to main inventory or overflow, or delete after confirmation?
Q5. Should bag transfers use a recorded two-phase journal so a crash can be reconciled, or rely on rollback only? Mechanism to be decided in Phase 2.
Q6. Do nested bags open when their parent is equipped (legacy behavior, assumed yes)?
Q7. Are bonus inventory cells staying in v2? They force the refuse-to-unequip rule; matrix says keep.
Q8. Do equipped effects beyond native equipped state, bonus cells and unlocks belong here? Assumed no (items and effects specs).
