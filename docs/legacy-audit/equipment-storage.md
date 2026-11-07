# Legacy audit: Equipment & external storage

Source: `buxaframework legacy/` (read-only, low trust). Paths are relative to `scripts/` unless noted. MODULE_ID was `buxaframework`. Only skimmed (structure and key calls): `inventory.js` (partial), `apps/equipment-layout.js`, `apps/item-storage-editor.js`, `equipment-drop-motion.js`, drag preview.

## Purpose
- The actor sheet shows an equipment paper-doll (slots placed on a configurable grid, with tabs) and a main inventory grid (Simple = N slots, Complex = shaped items on a columns x rows grid).
- Items can be equipped into slots. Equipping drives the native dnd5e `system.equipped` flag, can grant bonus inventory cells, and can unlock hidden equipment slots.
- Items can own external storage ("pouches", "bags", "compartments"): small grids, optionally masked into arbitrary shapes, holding other items, nestable.
- A filled backpack must be movable (unequip, drop to scene, pick up, loot, give) with contents and exact cell positions intact.

## Behaviors
Equipment layout (`core/inventory-config.js`, `apps/equipment-layout.js`)
- GM-designed layout is world config `inventory.equipmentLayout`: columns, rows, snapToGrid, tabs[], slots[]. Default 12x7 with 8 slots (weapon and offhand capacity 2; helmet, chestplate, gloves, belt, pants, boots).
- 17 slot types: weapon, offhand, helmet, chestplate, pants, boots, gloves, belt, mask, cape, ring, necklace, misc, potion, scroll, backpack, gold. Each has a default size and capacity. Mask is just a slot type here.
- 5 slot footprints: small 1x1, wide 2x1, tall 1x2, long 1x3, large 2x2.
- Slot fields: type, label (max 40), size, capacity (1-12), x/y (clamped so the footprint stays inside its tab), color (#rrggbb), background (string max 500), hidden, tabId.
- `capacity` = number of loadouts. One position per slot is "active" (`equipmentActive[slotId]`). Items in non-active positions are stored but not effectively equipped.
- Cycling a slot (+1/-1, wraps) changes the active loadout. The next position is computed inside the actor mutation queue.
- Duplicate slot ids get a `-2`, `-3` suffix. A legacy `equipment` count map is migrated into slots.
- Designer: drag/snap slots, add/duplicate slots, add tabs (capped, with feedback), per-slot color and background. Selected slot lives only in the editor instance.

Equipping (`core/item-runtime.js`, `core/inventory.js`)
- Equippable only if item rules `equip.enabled`. Slot compatibility is `equip.any` (default true) or `equip.allowedTypes` containing the slot type. A level requirement also gates equipping.
- A move into `{area:'equipment', slotId, position}` validates capacity, hidden/unlock state and `canEquipItem`.
- Moving onto an occupied position swaps. The displaced item goes to the mover's source if valid and equippable there, else to the first free inventory cell, else it falls out of placements (overflow) with a warning.
- Effective equipped = area equipment AND position equals the slot's active position. Changes sync `system.equipped` on the dnd5e item (`core/dnd5e.js`) in the same transaction; a failed sync rolls back the flag write. Then `reconcileResourceItemIncreaseBounds` runs.
- Auto-equip (`core/equipment-auto-equip.js`): picks an empty compatible position, never displaces. Order: backpack-type slot first for storage items, then the item's allowedTypes order, then the rest. Prefers the active loadout. An alternate loadout is activated only after a successful placement (second write).
- Context menu: DROP always; UNEQUIP added for equipped items.

Equipped grants (`core/item-storage.js` `buildStorageGrants`)
- Only the item in the active position of a valid slot grants. It gives `slots.add` (bonus inventory cells, max 300 per item) and `equipped.slotIds` (equipment slots to unlock).
- A hidden slot is usable only if unlocked by an active equipped item. A saved placement into a locked hidden slot is dropped on read; a move into one is refused.
- Bonus cells: Simple adds to `slots` (cap 1000). Complex adds rows (`ceil(bonus/columns)`, cap 80) and tracks `activeCells`.
- Removing or swapping a capacity-granting item is refused if other items would end up beyond the smaller grid ("Move items out of bonus backpack cells...").
- An unequipped backpack that lands in the main inventory is relocated to a free cell in the shrunken grid, or the move is rejected.

Pouches / compartments (`core/item-storage.js`)
- Item rules `storage`: `slots.external[]` (max 12), `slots.add`, `equipped.slotIds`, `tooltip`.
- Compartment: id, label (max 48), `mode` (simple|complex = the outline), `itemMode` (simple|complex|inherit = how items occupy it), columns/rows (1-12), `cells[]` (mask indices, complex only, max 144), rarityStyle, color, border, background.
- Item occupancy is independent of outline. `inherit` (legacy) resolves to the actor inventory mode at read time.
  - Simple itemMode: every item takes exactly one cell regardless of shape.
  - Complex itemMode: the item's real shape plus rotation 0-3 must fit entirely inside mask cells.
- Placement = saved origin index (bounding-box origin, need not be an occupied cell) plus rotation. Fit tests check every occupied cell: in bounds, in mask, no overlap.
- An item cannot go into its own compartment or any descendant (cycle-safe ancestry walk).
- Compartments belong to the item even when unequipped. Only equipped (active) roots plus their nested bags show always-open on the sheet (`visibleEquippedCompartments`). Hiding is never deletion or repacking.
- Session-only open state (`core/storage-open-state.js`): a user can manually open an unequipped bag; this also reveals nested bags and is never persisted. `canClose` only if manually opened and not active.
- Displayed shape is compacted to the mask's bounding box (`storageVisibleBounds`); saved indices and columns are never reindexed.
- Mask editor (`core/storage-footprint-editor.js`): toggle a cell keeping a connected non-empty shape; resize with remapping. An empty complex mask silently becomes `[0]`.
- Drop resolution: header/background drop (`auto:true`) finds the first free masked cell; for complex itemMode it also tries the other 3 rotations. Pointer drop cell = hovered cell minus grab offset (complex only). Clipped or scrolled-out cells reject drops. A failed drop on the board tries later compartments.
- Items saved outside a revised mask, or overlapping, do not occupy; they appear in a recovery strip. Invalid placements are never teleported on read (only new or legacy items get a first fit).
- Tooltip (`core/storage-tooltip.js`): optional panel with title, description, style (item|neutral|rarity|custom), accent, total capacity, per-compartment rows, bonus and unlock rows, up to 8 custom rows. Display only.

Backpack transfers (`core/backpack-transfers.js`)
- Capture: when a backpack leaves an actor, all descendants are walked recursively and snapshotted to `flags.buxaframework.backpackContents` on the backpack's own item data, as `{sourceId, providerId('root'|sourceId), compartmentId, index, rotation, data}`.
  - Any invalid, circular or stale placement aborts the whole transfer ("needs repair"); nothing is silently dropped.
  - A backpack with contents refuses splitting or stacking.
- `portableStorageMode` (simple|complex) is snapshotted at drop time so "inherit" compartments keep their packing on a ground container (no actor mode there).
- Restore (`restoreBackpackContents`): validates metadata (max 250 entries, compartmentId regex, rotation 0-3, no cycles). Reserves fresh ids, creates children breadth-first by depth with `keepId`, clears `system.equipped`, assigns a new `itemInstance.instanceId`.
  - Order: validate on a projected actor, persist placement flags FIRST (V14 forbids a post-create actor update), create the root if needed, create children in waves, verify placements.
  - On failure: delete created children by instanceId and restore the original flags. If rollback fails, throw an "ask the GM" error.
- `repairBackpackPlacements` repositions invalid children inside their own chest at pickup and warns with a count. With no legal cell, pickup rolls back (never Overflow).
- Ground containers use the same geometry as actor storage (parity tests).

Artwork
- Per-item, per-slot-size transform `rules.equipArtwork[small|wide|tall|long|large]` = {x, y, zoom, rotation}. Display only. The editor offers drag/resize/rotate (Shift snaps 15 degrees).
- The equip-drop flight animation is a snapshot overlay that never blocks writes and honors reduced motion.

## Invariants
- Storage id = `<itemId>:<compartmentId>`; compartment ids contain no colon, so the parent is parsed at the LAST colon (`storageProviderId`). `backpack-transfers.js` still splits on the FIRST colon: latent inconsistency.
- Placement `area` is inventory | equipment | storage. Storage = `{area, storageId, index, rotation 0-3}`; equipment = `{area, slotId, position}`.
- Read-time normalization never relocates a stored item (it may quarantine it).
- Contents travel only as a value payload plus exact indices. A storage cell is never reinterpreted as a main grid cell.
- A backpack is never split from its children. Failure leaves the source untouched.
- Only the active loadout of equipped items grants bonus cells and unlocks. Compartment data persists while unequipped.
- A bag cannot hold itself or a descendant.
- All inventory writes are serialized per actor (`withInventoryMutation`). Equipped-state sync is rolled back on failure.
- Complex grid: saved index is the bounding-box origin; exclusive-origin checks apply only to equipment and the Simple grid.
- Equipped items cannot be stacked.

## Edge cases
- More than 12 compartments are truncated on normalize; a resave from the editor would destroy the extras (N083, partial mitigation).
- Compartment id collision gets a numeric suffix, but packed `storageId`s reference the OLD id (N105, open).
- Resizing a mask can orphan cells (they go to the recovery strip).
- Malformed `position` used to map to slot 0 (now quarantined). Bad legacy rotation is ignored when computing occupancy.
- An item deleted from the actor leaves stale placements: filtered on read, but they could falsely trap an empty backpack on drop (test covers it).
- A rotated Complex swap used the wrong rotation (fixed 0.13.59/60).
- Slot capacity shrunk after saving makes the placement invalid (dropped on read). A hidden slot whose unlocker is unequipped quarantines its item.
- A slot position outside a smaller tab is clamped.
- Complex actor + Simple pouch (a 3-cell item takes 1 slot) and the reverse both work. Changing the global mode does not alter explicit pouches.
- Foundry V14 adds `parent` and `pack` to operation options; they must be stripped before reuse or actor-in-actor errors occur.
- Drag over a clipped compartment: only visible cells accept drops; masked-out cells reject.

## Data shapes
Actor flag `flags.buxaframework.inventory` (version 4):
- `autoSort` (bool), `sortMode` (quantity|alphabetic|rarity), `tracked[]` (item ids), `placements{itemId: location}`, `equipmentActive{slotId: int}`.
- location = `{area:'inventory', index, rotation?}` | `{area:'equipment', slotId, position}` | `{area:'storage', storageId, index, rotation}`.

Item flag `flags.buxaframework.item` (rules, version 6):
- `equip{enabled, any, allowedTypes[]}`, `equipArtwork{size:{x,y,zoom .25-4,rotation +/-360}}` (x/y +/-180), `levelRequirement`, `weight`, `shape`, `disableLooting`.
- `storage{tooltip{enabled,title,description,style,rarityId,color,showCapacity,showCompartments,showBonuses,rows[{id,label,value}]}, equipped{slotIds[]}, slots{add, external[{id,label,mode,itemMode,columns,rows,cells[],rarityStyle,color,border,background}]}}`.
- Other item flags: `itemInstance{version:1, instanceId}`, `backpackContents[]` (transient payload), `portableStorageMode`.

World config `inventory`: mode (simple|complex), slots (1-200, default 50), complex{columns 2-20, rows 1-40, autoSort}, weight{enabled, capacity}, equipmentLayout{columns, rows, snapToGrid, tabs[{id,label,columns,rows}], slots[{id,type,label,size,capacity,x,y,color,background,hidden,tabId}]}.

Derived (not persisted): grants = {unlocked:Set, additional, compartments[{...spec, storageId, providerId, sourceName, img, active, resolved itemMode}]}. Session-only: storage open set keyed by actor uuid.

## Known bugs (code, tests, notes)
- Open per AUDIT-STATUS-0.17.15: N028 grants rescan all embedded items on every inventory read; N013 many-item ground drop does quadratic scans; N093 slot selection not persisted across re-render; N105 id-suffix collision breaks packed references; N106 empty mask gets cell 0.
- Partially mitigated: N083 more than 12 compartments truncated.
- Fixed in legacy but likely to recur in a rewrite: stale or corrupt placements stranding contents; V14 actor-in-actor on a post-create flag update; unsafe rollback of equipped sync; rotated swap displacing a valid item; capacity shrink leaving items beyond the grid; designer extra-tab overflow; malformed position mapped to slot 0; colon parsing of storage ids.
- `backpack-transfers.js` first-colon split vs the last-colon helper.
- Admitted live-Foundry risks: canvas pointer capture, shaped-storage hitboxes, disconnects, concurrent GM writes. Node mocks did not cover them.
- No journal: a crash between the flag write and child create/delete can leave orphans or stale placements.
- Auto-equip with loadout activation is two writes, not atomic.
- "Equipped effects" in this slice are only `system.equipped` sync, bonus cells and slot unlocks. I found no ActiveEffect handling here; it may live in item-increase-config or resources, which are outside this slice.

## UI states
- Equipment tab: slot with item / empty / hidden-locked (not rendered) / capacity>1 with cycle control and active marker / invalid-drop hover / drag ghost / drop flight / read-only for non-owners. Artwork transform per slot size.
- Pouch board: open (equipped or manual) / closed / nested-visible / clipped; masked cells inert; header auto-drop target; recovery strip for unplaced contents; rarity/color/border/background styling; close affordance for manually opened bags.
- Item sheet editor: compartment rows (columns, rows, outline mode, mask editor, itemMode, color), bonus slots, unlock-slot checkboxes, tooltip editor, equip-size art editor (5 previews, remembers the active size).
- Warnings: bonus-cell removal blocked, overflow notice, backpack recovery count, "needs repair", rollback failure ("ask the GM").

## What I'd do differently
- Make ownership structural: a container placement with separate `parentItemId` and `compartmentId` fields, no composite string and no colon parsing.
- Put the contents payload in one pure, schema-validated, versioned module. Make transfer a journaled two-phase operation so a crash can be reconciled.
- Separate placement validity (pure geometry shared by actor and ground), grants (derived, cached by equipment revision) and presentation (open state, tooltip).
- Cache grants and shapes per actor revision instead of rescanning items on every read.
- Keep read-time normalization non-destructive. Quarantine invalid placements visibly with an explicit repair action.
- Remove the silent 12-compartment truncation (fail loudly or lift it). Use stable compartment ids and never rename on collision.
- Drive `system.equipped` and bonuses from one declarative equipped-effects model.
- Make an empty mask a validation error, not an implicit cell 0.

## Open questions for the owner
1. Is the `backpackContents` value payload on the item the intended v2 transport, or should contents stay as real actor items with a parent reference?
2. Should "equipped effects" include dnd5e ActiveEffects, or only `system.equipped`, bonus cells and slot unlocks? Where did legacy do the rest?
3. Keep multi-loadout slots (capacity as swap sets with an active position), or one item per slot?
4. Keep per-compartment itemMode (occupancy independent of outline) and the legacy `inherit`?
5. Are the caps (12 compartments, 8 tooltip rows, 250 packed items, 300 bonus cells) product rules or accidents?
6. Is the full ground-chest flow (drop a filled backpack to the scene, others loot it) required, or is actor-to-actor transfer enough?
7. Should bonus-cell grants exist in v2? They force the "refuse unequip" rule.
8. Nested bags: unlimited depth? Do they open when the parent is equipped?
9. Can the GM unlock hidden slots directly, or only via an equipped item?
10. Is a migration from legacy flags needed, or is v2 a clean break?
