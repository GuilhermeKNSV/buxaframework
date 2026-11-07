# Legacy audit: Inventory & geometry

Source: legacy buxaframework (read-only, low trust). Paths are relative to its `scripts/` unless noted. Behavior only; no code copied. State audited: v0.17.15. Coverage: core geometry, state and stack modules read in key parts; apps (`inventory-controls.js`, drag/ghost helpers) skimmed via grep, so UI statements are lower confidence.

## Purpose
- Per-actor inventory with two modes: **simple** (N numbered slots, one item per slot) and **complex** (Tetris-style grid; items have polyomino footprints, rotatable in quarter turns).
- Also: equipment slots (configurable layout, multi-position slots with cycling), external "storage" compartments granted by items (bags/pouches, each simple or complex), overflow, stackable items (merge/split), sorting, drag/drop with live ghost and footprint preview.
- Layout is NOT stored in Foundry native item positions. One Buxa flag on the Actor holds the whole layout; native Items hold only quantity/equipped and Buxa item flags.

## Behaviors
**State read (`core/inventory.js`, getInventoryState)**
- Every read is a reconcile: tracked IDs filtered to existing Items; each saved placement validated (location valid, fits grid, no collision); invalid ones silently dropped (item falls to overflow).
- Items with no placement (new or legacy) get first-fit auto-placement in complex mode. Exception: if saved version >= 4 and the item had a stored placement that now conflicts (e.g. shape edited), it is NOT relocated; stays in overflow until the user places it.
- If auto-sort is on, the read itself re-sorts (reads can change effective layout).

**Move (moveInventoryItem)**
- Runs in a per-actor promise queue (cap 128 pending, then rejects). State is re-read inside the queue.
- Destination areas: `inventory`, `equipment` (slot + position), `storage` (compartment id + index, optional auto-pick).
- Complex inventory/storage drop: collision-checked on all occupied cells; no displacement. Simple inventory/equipment: the occupant is displaced and swapped to the mover's source if valid there (equip rules, storage fit, shape fit rechecked); else first free inventory cell; else overflow with a warning.
- Rejects: nesting a backpack in itself, hidden equipment slots not unlocked, items failing equip rules (warning), moves that would shrink granted capacity below current occupancy (warning).
- Un-equipping a bag into inventory when its bonus cells vanish: relocate to first free cell or reject.
- A deliberate complex-inventory drop turns **auto-sort off** so the placed result stays authoritative. Storage drops leave the actor's auto-sort alone.
- After persist, native equipped state is synced for changed items.

**Sort**
- Modes: alphabetic (locale, numeric-aware), quantity (desc), rarity (rank by configured order, desc). Ties: name, then id.
- Bag items only (not equipment/storage). Complex: repack first-fit preserving each rotation. Simple: reassign slots 0..n; items beyond slot count lose their placement.
- Complex auto-sort availability gated by config `complex.autoSort`.

**Complex geometry (pure)**
- Shape = cell set inside an 8x8 authoring box, normalized to origin (0,0), sorted, deduped, max 64 input cells.
- Rotation: quarter turns, re-normalized each turn; invalid/boolean/array turn values -> 0.
- Placement index = bounding-box origin (row*columns+col), which need not be an occupied cell. Two shapes may share an origin if cells do not overlap; "one item per origin" is enforced only for equipment and simple inventory.
- A scanner object is built per operation (never cached across edits): fits / occupy / firstFit / cellsFor.
- Pointer to destination: floor((pointer - board origin - grip offset) / cell size), clamped so the footprint stays on board. If blocked, only the 8 neighbor origins are tried (never for 1x1), nearest to grip wins; result flagged `assisted`. Ghost and pointerup use the same resolver and the same occupancy snapshot.
- Grab anchor: the occupied shape cell under the pointer plus a fractional offset inside it (transparent cells of an L-shape do not pick up). Rotation remaps the grab cell so the piece pivots under the cursor.
- Hit-testing: board-level capture bindings forward pointer events to a hit map because shaped items have transparent cells; tiles and items both carry ids.
- Drop on occupied cell of a compatible stack = merge target. Drop on a container item = "put inside": tries all 4 rotations in each compartment; if none fit, result is invalid and the item stays put (never falls through to a normal move).
- Outline decoration draws borders only on exterior cell edges.

**Drag UI (`apps/inventory-controls.js`)**
- Pointer events, not HTML5 DnD (native dragstart prevented). Listeners on the sheet view, capture phase: pointermove, pointerup, keydown. `R` rotates while dragging (complex main grid and complex storage only); `Escape` cancels. Cleanup on finish, cancel and window blur (added 0.17.14).
- Ghost shows shape artwork (image scale/offset/rotation); transitions between compact (simple storage/equipment) and complex styles; classes for merge-hover and rectangular shape; footprint preview marks valid/invalid cells; at pointerup the latest pointer coords are used, not the last animation frame.
- Context menu (pointer or keyboard): use item, roll entries, recharge (cost text), split/unstack, auto-equip.

**Stacks (`core/stack-*.js`, `item-stacks.js`)**
- Stackable iff item rule `multiple.enabled`; max from rule; storage-granting items forced to max 1, never stack.
- Identity order: explicit `stackKey`, then origin uuid / compendium source, then fallback type+name+img. Merge also requires: same type/img, equal Buxa rules ignoring maxStack, equal selected system fields, equal non-Buxa flags, not equipped, no limited-use counters, valid quantity.
- Room = min(maxStack of both) - target quantity. Plan: fill existing partials in order, then new chunks of maxStack (cap 1000 chunks).
- Auto-stack after move/receive: merges into same-area (and same compartment) candidates; plan rechecked after each awaited Foundry hook; rollback deletes created items / restores quantities on failure.
- Split: owner only, rules enabled, qty >= 2, a free inventory cell (overflow/equipment not acceptable), amount 1..min(qty-1, maxStack). New Item (new instanceId, unequipped) created first, original reduced second, copy deleted if the reduction fails.
- Stack-dependent artwork: ordered quantity thresholds select a replacement image or a composited multi-layer image at render time.
- Dropping a dnd5e item onto an actor goes through receive/makeStack with the same merge rules.

## Invariants
- All mutations go through the actor queue and re-read inside it.
- A placement persists only if valid at read time; nothing teleports an existing item on read when a shape changed (v>=4).
- Complex index = bbox origin; collisions on occupied cells.
- Storage-granting items: no stacking, no self-nesting, cannot be removed if capacity would drop below usage.
- Equipped items do not stack; zero-quantity stacks cannot be transfer sources.
- Source stack reduced only after the copy exists; multi-step stack writes have rollback.
- Ghost preview and committed drop share one resolver.
- Native equipped state follows Buxa equipment placement.
- Write confirmation: flag is read back after update and must match, else throw.

## Edge cases
- Complex <-> simple switch: placement fields differ; reconcile pushes invalid ones to overflow; no explicit migration found.
- Simple actor holding a complex pouch needs real shapes for storage fit (earlier bug: single-cell assumption).
- Shape edited after placement: conflicting items go to overflow until placed.
- Overlapping saved shapes must not reserve phantom cells (test).
- Shape cell clamp 0..7; shapes wider than board never place.
- Tight gaps: neighbor-origin assist; 1x1 never assisted.
- Rotation as string/array/boolean from corrupted data coerced to 0 or number.
- Autosort + move: sort can repack so persisted spot differs from previewed (N023).
- Storage compartments past 12 vanish at normalization (N083).
- Unbounded tracked list scanned every read; storage grants rescanned every read (N017, N028).
- Split of an equipped stack gives an unequipped copy.
- Hook observers throwing must not invalidate a confirmed write (tests).
- Multi-GM: queue is per-client only; legacy changelog (0.17.13) admits true cross-client atomicity is not provided.

## Data shapes
- Actor flag `flags.buxaframework.inventory`: `{version:4, autoSort:bool, sortMode:'alphabetic'|'quantity'|'rarity', tracked:[itemId], placements:{[itemId]:Location}, equipmentActive:{[slotId]:position}}`.
- Location: `{area:'inventory', index, rotation?}` | `{area:'equipment', slotId, position}` | `{area:'storage', storageId, index, rotation?}`. Update option flags: `buxaframework.inventory:true`, `buxaframework.stackTransfer:true`.
- Item flag `buxaframework.item`: `shape:{cells:[{x,y}], imageScale 20-300, imageX/Y 0-100, imageRotation 0-359}`; `multiple:{enabled, maxStack, stackKey, stackImages:[{at, mode:'image'|'custom', img, layers:[{img,x,y,size,rotation,opacity}]}]}` (max 32 thresholds, 12 layers each); `limits`; `storage:{slots:{add, external[]}, equipped:{slotIds}}`; rarity; use rules.
- Item flag `buxaframework.itemInstance`: `{version:1, instanceId, originUuid}`.
- Native: `system.quantity`, `system.equipped`.
- Inventory config: `{slots 1-200 (50), mode 'simple'|'complex', complex:{columns 2-20 (10), rows 1-40 (5), autoSort}, weightLimit, equipmentLayout:{columns 4-24 (12), rows 1-24 (7), snapToGrid, tabs:[{id,label,columns,rows}], slots:[{id,type,label,size small|wide|tall|long|large,capacity 1-12,x,y,color,background,hidden,tabId}]}}`. Limit inconsistency: geometry clamps rows to 80, config to 40.
- 17 slot types: weapon, offhand, helmet, chestplate, pants, boots, gloves, belt, mask, cape, ring, necklace, misc, potion, scroll, backpack, gold (8 in default layout).
- Storage compartment: `{storageId, providerId, itemMode:'simple'|'complex', ...}`; compound ids use colon delimiter, parsed on the final one.
- DOM contract: data-complex-board, data-storage-board, data-hit-item-id, data-item-id, data-inventory-index, data-storage-index, data-equipment-slot, data-equipment-position, data-buxa-piece-x/y.

## Known bugs (code, tests, AUDIT/CHANGELOG)
Fixed in legacy (still retest in v2): numeric coercion of array/bool/blank values into grid size and rotation (AUDIT-0.16.7: 167 of 198 geometry cases failed pre-fix); simple actor with complex pouch single-cell bug; stack merges across customized rules or equipped items; zero-quantity sources; unbounded mutation queue; equipment cycling computed outside the queue; malformed equipped positions silently mapped to position 0; shape editor and stack-artwork pointer listeners leaking on window blur; blank numeric stack-editor fields becoming 0; storage ids containing colons.

Open in legacy (AUDIT-STATUS-0.17.14/15):
- N013 auto-placement quadratic for many-item drops into near-full grids.
- N017/N028 unbounded tracked list; storage grants rescanned every read.
- N023 auto-sort after move can differ from previewed placement.
- N036 fallback stack identity can merge items of different provenance.
- N060 shape editor fixed at 8x8; larger imports silently clamped.
- N062 shape editor click-after-drag toggle (pointerup/click ordering, touch).
- N083 compartments beyond 12 dropped.
- N087 unknown rarities inherit Common visuals.
- N091 actor UI-state writes share one global client queue.
- N011/N014/N034 ground-container stale writes and ledger migration (adjacent slice).
- Legacy itself states Node tests do not certify live Foundry or multi-GM behavior; 107-finding audit was mostly risks, not confirmed defects.

Observed in code: simple sort drops items past slot count from placements; rotation normalized in several places with slightly different rules; zero-means-default grid sizing plus separate config clamps.

## UI states
- Board: empty cell, occupied piece (shape art + outline), hover (rarity effect), picked (source dimmed), ghost valid / invalid / assisted / merge-hover / container-hover, overflow tray, inactive cells (activeCells < columns*rows).
- Equipment: slot with N positions and cycle control, hidden slot (unlocked by grants), multi-tab layout.
- Storage compartments: simple tile grid or complex board in a scroll viewport (ghost clipped to viewport).
- Context menu: use, roll entries, recharge, split ("Inventory full" detail when disabled), auto-equip (disabled with reason).
- Unstack popover: amount prompt anchored to item, integer 1..max.
- Shape editor: connected-cell painter in 8x8; rejects disconnected/empty/oversized toggles; image scale/offset/rotation controls.
- Stack editor: threshold list, image vs custom layer composite with pointer-drag layers.
- Notifications: capacity-shrink warning, overflow warning, equip-rule failures.

## What I'd do differently
- Flag as single source of truth with explicit versioned migration; reads pure (no autosort at read, no silent drops); orphans/overflow are first-class state.
- One normalization module for rotation, index and dimensions; one shared limit table.
- Placement and stacking as pure planners returning transactions; a revision counter on the flag for cross-client conflict detection rather than a client-local queue.
- One pointer controller using pointer capture; keep the shared resolver for ghost and drop; build hit map from the footprint, not DOM probing.
- Cache scanner/occupancy per render/batch; cache storage grants by revision.
- Require explicit stack identity (stackKey or origin) to merge; fallback only for display.
- Shape editor sized from config, with import validation.
- Port geometry fuzz cases (rotation coercion, tight gaps, L-shape shared origin, phantom cells) as acceptance tests; avoid recreating the 220-file test and per-version audit-note sprawl.

## Open questions for the owner
1. Is the Actor flag layout (placements by item id, bbox-origin index) a compatibility requirement for existing worlds, or may v2 redefine and migrate it?
2. Should reads ever auto-place or auto-sort (legacy did both), or only on explicit user actions?
3. Required multi-GM guarantee: best-effort with revision conflict detection, or server-authoritative transactions?
4. Are both simple and complex modes needed, including complex pouches inside a simple actor? What happens on mode switch?
5. Confirm limits: grid 20x40 vs 80 rows, shape box 8x8, compartments 12, equipment grid 24, slots 200.
6. Keep "drop on container = put inside" and "drop on compatible stack = merge", with auto-stack after every move?
7. Keep fallback stack identity (type+name+img)? Max stack per item or global?
8. Keep mirroring to native `system.equipped` under dnd5e 6.0.5 equipped/attunement semantics?
9. Are R and Escape the final drag controls; is touch support in scope?
10. Is weight/encumbrance part of this slice (config has weightLimit)?
