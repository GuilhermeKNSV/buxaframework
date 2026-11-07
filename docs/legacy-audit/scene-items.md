# Legacy audit: Scene / physical / ground items

Source: `buxaframework legacy/scripts/` (core/physical-*, ground-*, apps/gm-*, integrations/physical-*). Legacy is low-trust; this is behavior only. Paths are relative to `scripts/`.

## Purpose
Let inventory items (from actors or world templates) exist as artwork sprites on a scene ("ground items"). Players with a linked character can pick up, move, and open ground items, and drop items onto the scene or into ground containers. Canvas items show a rarity beam, a nameplate, and an optional Sequencer effect. A GM-only panel manages rules and deletion (trash). All state changes go through one elected GM client acting as authority, because players cannot write world settings.

## Behaviors
1. **Drop** (actor or world template to scene): payload carries scene, source, item, quantity, point. The GM validates quantity (integer, 1..available), that the whole artwork fits inside the scene rect, and the player drop range if enabled. It writes the scene record, then reduces or deletes the source item; if the source mutation fails it rolls the scene write back. A filled backpack drops whole only. (integrations/physical-item-transfers.js, dropToScene)
2. **Loot** (scene to actor): refused if the record is gone, looting is globally off, the item has `disableLooting` (containers must be opened instead), or range/link checks fail. Creates the actor item (with inventory placement and rollback), then removes the scene record.
3. **Move**: GM moves freely. A player needs `playerMoveEnabled`, a linked token within `moveDistance`, and a destination within `maxMoveDistance` of the original spot. Artwork must stay inside the scene.
4. **Edit artwork** (GM only, in-scene editor): x/y/size/rotation written into the record's `boardImage` flag; must stay inside the scene.
5. **Cross-surface transfer** (`transfer`): actor, scene, world to actor, world, or scene; stacking, requested inventory slot, `Item.create` for world destination (marked `physicalTransfer:true`). Non-GM use of a world item needs OBSERVER; creating world items needs `ITEM_CREATE`.
6. **Ground containers** (`container` action: store, import, withdraw, reposition, chest to chest): a scene record whose item has external storage compartments acts as a chest. Contents are packed inside the record's data (entries with providerId, compartmentId, index, rotation). Grid shapes in complex mode, 1x1 in simple mode. A chest cannot contain itself; a filled container moves whole.
7. **Trash** (GM only): `trash` deletes 1..200 unique scene record ids; fails with "Selection changed" if any id is missing. The panel also trashes world Items (multi-select), directory items, and actor items dragged to the zone. (integrations/physical-item-trash.js, apps/gm-trashcan.js)
8. **Quick drop**: deterministic point near the actor's token (right, left, down, up, diagonals, then center); a GM with no token uses camera or scene center. Each candidate must pass the scene-rect fit and drop-range check. (core/physical-quick-drop.js)
9. **Visibility**: items live in the PIXI interface layer (above the fog mask), so Buxa tests sight itself: a 5x5 inset grid of sample points must ALL be visible, else the item is hidden. (core/physical-item-visibility.js)
10. **GM item view**: with `gmItemView` on, GMs see everything. Off: a controlled token takes precedence, else the GM's linked tokens.
11. **Canvas drop targets**: hit-test ground containers first (smaller), then actor tokens, in scene space. (integrations/canvas-item-drop-target.js)
12. **Sequencer FX**: optional. Plays only if the sheet config enables the addon, the sequencer module is active, `Sequence` exists, and the configured path is valid (relative, no scheme, no leading slash, no `..`, media extension). One effect at item center, 160 ms fade-in, 240 ms fade-out. Failures are swallowed with a warning. (integrations/scene-item-sequencer.js)
13. **Loot beam / nameplate**: rarity tier 0..4 sets beam size (120..350 px) and ember count; opacity from `rarity.beamOpacity`; theme `beamProfile` picks one of about 12 normalized line traces; motion is a deterministic function of time and seed. Beam and label offset/scale are per item (`sceneFx`). `visualMode` is beam or shadow. `alwaysShowLoot` shows names and effects always, otherwise on hover/click. Ground FX size is clamped so tiny items stay legible. (core/rarity-beam-geometry.js, scene-item-visual-layout.js, apps/loot-beam.js)
14. **Pickup flash**: any Item created on an Actor adds a CSS pop class to its inventory art for about 1.1 s (retried at 140/420 ms). Cosmetic. (apps/rarity-pickup-flash.js)
15. **World export recovery**: when a scene write throws during a ground-to-world export, check whether the source chest still holds the item. If not, keep the created world copy; if yes, delete the copy; if both exist, error asking for GM reconciliation. (integrations/physical-world-export-recovery.js)
16. **Migration**: GM-run dry-run/apply moves the legacy aggregate into per-scene partitions; skips initialized scenes, aborts on duplicate ids, keeps the old aggregate as backup. (core/physical-scene-migration.js)

## Invariants
- Only the elected authority GM mutates scene records or actor items for physical transfers.
- Persistence never overwrites unreadable data: before every write `assertPhysicalSceneRecordsWritable` throws on non-array, malformed, or duplicate records. Rendering filters bad records, writes never persist only the filtered subset.
- Storage reads fail closed. After registration an unreadable or corrupt store throws and disables transfers; it is never treated as empty.
- Write, then confirm by re-read and compare; on mismatch throw BEFORE the inventory side is modified.
- Order: write destination first, then delete or reduce source, rollback destination on failure. Ambiguous failures say "GM must reconcile, do not retry".
- Interaction requires an explicitly linked character (`actor.flags.buxaframework.linkedUsers` includes the user id). GM implicit ownership is never a link.
- Distance is token-center to item-center in scene units via `grid.distance / grid.size`. NaN or empty coordinates yield Infinity, which fails the gate.
- Drop point is the artwork CENTER; stored records use TOP-LEFT. Whole artwork must be inside `scene.dimensions.sceneRect` (padding matters, not 0,0..width,height).
- Coordinates accept numbers or numeric strings only (not null, empty string, booleans, arrays).
- Record ids unique per scene; quantity a safe integer; quantity 0 is a valid saved stack but not transferable.
- Transfer request id is word chars and dashes, max 96, bound to one user and one payload fingerprint; replay with a different payload or user is rejected.
- Containers never hold themselves or form cycles; nested ancestry is validated.

## Edge cases
- No GM online: players get "An active GM is required"; client requests time out.
- Two GMs: authority is computed locally as the active GM; if the authority disconnects mid-transfer the pending ledger entry is not replayed.
- Stale ground stack: loot/transfer compares current quantity to the claimed amount ("Ground stack was changed during transfer").
- Item deleted by another client, or quantity changed between click and execution.
- Chest overlapping a token: chest wins the drop hit-test.
- Items in cells removed by the storage editor or overlapping others stay "unplaced" but recoverable and do not block free cells.
- Tight scene edges: quick drop's last candidate is the center; drop range 0 is allowed.
- Player with no linked character, linked character off scene, hidden token, token with sight disabled, scene tokenVision off, GM canvas not on that scene (sight auth fails closed).
- Fog edge: transparent bounding area must not reveal an item (hence 25 samples).
- Ledger full (over about 240 KB), result over 24 KB, ledger version mismatch: transfers blocked or marked needs-review.
- Ledger save fails after the operation succeeded: pending entry retained, never redone.
- World-setting write throws after the server persisted: see export recovery.
- Sequencer missing, invalid path, or canvas not ready: silent no-op.
- Backpack with items: whole-only; partial backpack deletion leaves "both locations need reconciliation".

## Data shapes (keys and fields)
World settings (scope world, not shown in config, module id `buxaframework`):
- `physicalItemSettings`: `lootEnabled`(true), `lootDistance`(10 ft), `playerMoveEnabled`(false), `moveDistance`(10), `maxMoveDistance`(15), `playerDropRangeEnabled`(false), `dropDistance`(10), `showDropRangeOutline`(true), `visualMode`('beam'|'shadow'), `alwaysShowLoot`(false), `gmItemView`(true). Numerics clamped 0..10000 (panel sliders 0..200). onChange fires hook `buxaPhysicalVisualSettingsChanged`.
- `physicalSceneV2_<sceneId>` (registered on demand per scene; id matches `[A-Za-z0-9_-]{1,96}`): `{version:2, initialized:bool, records:[Record]}`. onChange fires `buxaPhysicalSceneItemsChanged(sceneId)`.
- `physicalSceneItems` (legacy aggregate): `{[sceneId]: Record[]}`, read-only migration/recovery source. Older still: Scene flag `buxaframework.physicalItems` (array).
- `physicalTransferLedger`: `{version:1, records:{[requestId]:{userId, fingerprint('sha256:...' or legacy raw JSON), action, sceneId, started, status('pending'|'done'|'rejected'|'needs-review'|'reconciled'), result?, error?, finished?, note?}}}`. Pruned to 384 finished entries and 240,000 bytes; payload fingerprint input max 24,000 chars.
- Sheet config `addons.sequencer.{enabled, effectFile}` (outside this slice).

Record (scene item): `{id, x, y (top-left, scene px, rounded), size (20..800, default 76), rotation (deg), opacity (0.05..1), quantity, data: Item.toObject() minus _id/_stats}`.
- `data.system.quantity` set to dropped quantity; `system.equipped` forced false.
- `data.flags.buxaframework.itemInstance`: `{instanceId, originUuid, version:1}`.
- `data.flags.buxaframework.item.boardImage`: `{size, rotation 0..360, opacity, sceneFx:{beam:{x,y,scale}, label:{x,y,scale}}}` (x,y -500..500; scale 0.3..4).
- `...item.disableLooting` (bool); `...item.storage.slots.external[]` (compartments: id, columns, rows, mode/itemMode simple|complex|inherit, cells[]); `...portableStorageMode`; packed-contents bundle (sourceId, providerId 'root' or parent id, compartmentId, index, rotation, data).

Actor flags: `buxaframework.linkedUsers` (user id array), `accessInitialized`. `setLinkedUsers` rewrites actor ownership (default NONE, linked players OWNER).

Socket: channel `module.buxaframework`; messages `{ns:'physical', kind:'request'|'result'|'status'|'status-result', id, from, to, payload | ok,data,error | report}`. Actions: drop, loot, move, edit, transfer, container, trash.

Hooks emitted: `buxaPhysicalSceneItemsChanged`, `buxaPhysicalVisualSettingsChanged`. Listened: canvasReady, canvasTearDown, sightRefresh, visibilityRefresh, controlToken, create/update/deleteToken, updateActor, updateScene, `buxaSheetConfigUpdated`.

## Authority model
- Requester emits a payload on the module socket. The GM uses Foundry's authenticated sender id (callback arg 2), never `message.from`; sender must be a real user.
- Only the authority GM processes requests, on a single promise chain: max 128 queued ("queue busy"), clients max 48 in flight. If the requester is the authority GM, it runs locally (socket does not echo to sender).
- Each request runs in `withPhysicalTransaction`: write a `pending` ledger entry (confirmed by re-read), run the operation, mark `done` with the stored result. Failure leaves `needs-review`. Replay of a `done` id returns the stored result; replay of pending or needs-review is refused. A GM can acknowledge (`reconciled`) after manual verification; it never retries.
- Replies are accepted only from the active GM with `to` equal to the local user. Client timeout 15 s, then a `status` query, then 8 s, then fail with "check the ledger, do not retry blindly".
- Per-action authorization on the GM: source actor OWNER or GM; linked-character gate for range actions; requester's own linked character only; GM-only for edit, trash, and world-template placement.
- Sight authorization (core/physical-item-sight-auth.js): for a requesting player the GM's canvas tokens of that player's linked actors are tested with `vision.testPoint` on 25 samples. If the GM canvas is not on that scene or has no vision, deny. Skipped when tokenVision is off.
- Scene data is deliberately NOT on Scene documents or embedded documents; everything is a world setting (players cannot update it, avoids permission churn).

## Known bugs / risks
- AUDIT N011 (open): a stale scene record read before a prior transfer may overwrite newer contents; no revision/CAS on records. Serialized GM queue mitigates only a single authority.
- AUDIT multi-GM / crash consistency (open): no cross-client revision checks, no journal replay, partial embedded-document failures need manual reconciliation.
- N013/N014/N048/N049/N075 (open): quadratic placement scans, whole nested bundle rewritten on any reposition, per-render recompute, serialized cache keys per pointer move, repeated branch scans.
- N034 (open): legacy ledger fingerprint migration runs on the hot write path and can block a transfer.
- N085/N086 (open): unknown or custom rarities get Uncommon-like tier and weaker FX; custom rarity score depends on array order.
- N101 (open): board-image data normalized in two places (item config preview vs physical artwork); no round-trip test.
- Each partition holds all nested chest contents in one setting; Foundry setting size is a real ceiling and every transfer rewrites it.
- Ledger capped near 240 KB; stuck `pending` entries are cleared only by manual GM acknowledge and count toward the cap.
- `physicalActiveGM` is computed per client; two GMs disagreeing during connect can briefly yield two authorities. No lock.
- Sight auth needs a GM client with the scene open; otherwise players are denied all loot (usability trap).
- Historical fixes seen in tests: NaN distance granted access; Number(null)=0 accepted as coordinate; empty `[]` store resurrected legacy items; GM implicit ownership treated as link; unreadable storage treated as empty; PIXI context-loss recovery; fog leak via transparent edge; center vs top-left drop; scene padding offset.
- Sequencer path validation allows only relative asset paths (module paths ok, absolute and CDN URLs not).
- Test filenames carry version numbers (v013xx etc.), showing patch-on-patch history; most regressions were boundary and consistency bugs.
- Rollback and cleanup code is repeated about 15 times in one 680-line module; high risk of divergence.

## UI states
- **Canvas sprite**: loaded art or fallback bag icon; GM selection border during trash selection; hidden (fogged) vs visible; label and beam hidden unless `alwaysShowLoot` or hovered/revealed; shadow vs beam mode; right click opens loot menu (open, pick up, move, edit for GM); drag to move; click elsewhere dismisses.
- **Drop interactions**: ghost preview at pointer; red invalid footprint; drop-range outline (if enabled); target highlights for tokens and containers; transfer ghost animation between surfaces.
- **Ground container window**: compartment grids, shaped items, rotation key, unplaced/recoverable list, keyboard support, cropped-viewport handling.
- **GM panel** ("GM Controls", tabs LOOTING and TRASH): switches (GM item view, enable looting, always show loot, limit drop distance, show outline, players may move), four range sliders (0..200 ft), Save button; trash zone, Select toggle with count and Delete selected for scene items, and a second selection flow for the world Item directory.
- **Artwork editor / item config preview**: move, rotate, corner-resize, opacity slider, size number, beam/label offset preview.
- **Errors** surface as thrown messages in notifications (range, link, sight, "ask the GM to reconcile").

## What I'd do differently
1. Keep GM authority plus a ledger, but revision every record (compare-and-swap with a monotonic rev) and avoid rewriting a whole chest blob for one move.
2. One pure sight function (viewer, record, sources) used for both display and GM authorization, not two copies of the 25-sample logic.
3. Elect the authority deterministically (V14 active-GM API or a shared lock record); fail loudly on disagreement.
4. Reconsider storage: per-scene partitions are good, but decide whether a Scene flag written by the GM or a module-owned document beats world settings for size and hooks.
5. Treat the ledger as an operation log with a GM review UI (list, verify, reconcile) and age-based pruning instead of a size-capped setting.
6. Centralize numeric/coordinate validation and board-image normalization in one schema module with round-trip tests.
7. Rarity FX read one rarity descriptor with a defined default for unknown rarities; beam renderer data-driven and not redrawn per tick.
8. Make Sequencer a subscriber to events (`placed`, `looted`, `moved`) instead of coupling it into canvas code.
9. Split transfers by action and by side effect, with a generic stage/commit/compensate helper instead of copy-pasted rollbacks.

## Open questions for the owner
1. Is a single elected GM acceptable (no loot with no GM online), or should v2 allow some self-authorized player actions?
2. Where should scene items live in v2 (world settings, Scene flags, custom document), and do large nested chests matter for size limits?
3. Must v2 read and migrate the legacy formats (`physicalSceneItems`, `physicalSceneV2_*`, Scene flag) or is a clean break with export/import fine?
4. Keep fog/sight gating and server-side sight auth (GM must have the scene open)?
5. Keep the idempotent ledger with manual reconcile, or replace it with revisioned writes and automatic compensation?
6. Should GM trash be permanent, or soft-delete with undo and audit? May players trash their own drops?
7. What is the intended rarity model for custom rarities, and is Sequencer optional or a supported feature with bundled assets?
8. Keep player move rules (move/maxMove range)? Support multiple linked characters per player (legacy uses nearest linked token)?
