# Spec: Combat, encounters, NPC death and loot

Status: draft for owner review. Sources: legacy audit `combat-death-effects.md` (combat and death parts only), FEATURE_MATRIX owner answers 9, 12, 13, 14, ADR 0001-0003. Custom effects are a separate spec; this spec only defines the lifecycle events effects will subscribe to. No legacy code is reused.

## Goal
The GM runs encounters on Foundry's native Combat using real tokens already on the scene, with a Buxa picker and tracker pane. NPC death can be triggered manually or automatically, rolls a drop table once, and delivers loot exactly once.

## Scope
In: encounter creation and picker on native Combat; combat pane; combat lifecycle event stream; combat-based item recharge; Combat Tracker Dock integration (optional); manual GM KILL and optional auto-kill at 0 HP; corpse and ground drops; drop table editor and odds; NPC level-range point rewards and drop-resource setting.
Out: custom effects behavior and timing; ground item mechanics after publish (scene-items spec); progression ledger internals (progression spec, used here for NPC level rewards).

## Requirements
R1. Combat state lives only on native Combat, Combatant and Token documents plus versioned module data. There is no parallel turn tracker and no hidden-token roster (owner answer 9).
R2. The encounter picker lets the GM add actors by drag from the Actors directory, by a searchable actor list (paged), or by selecting tokens on the scene. Adding creates native Combatants for real tokens that already exist on the scene.
R3. A player-character actor appears at most once per combat. NPC actors may appear several times, each with its own unlinked token.
R4. Placing new NPC tokens (when the GM wants Buxa to place them): ghost preview, click commits, Escape cancels; placement avoids overlapping tokens and scene bounds, supports oversized tokens, and aborts with a message if not all fit. Placement is transactional: if any step fails, tokens created by that operation are removed.
R5. A Combatant binds to its token by stored token id; created tokens are identified by an identity tag, never by array order. Linked-actor tokens are never adopted as NPC entries.
R6. Starting combat is allowed from any scene the GM is on only if the combat belongs to the viewed scene, otherwise the pane explains why and offers to switch scene. (If the owner wants cross-scene starts, see Q3.)
R7. The pane shows combat list, setup state, started state (initiative, round and turn, Roll NPC Init, Prev, Next, End), reorder by drag with initiative values that never collide, expandable rows with attribute tray, resource badges and the actor's shortcut items, and a defeated drawer with revive.
R8. Defeated combatants use Foundry's native defeated state; initiative and history stay intact. Revive clears the state and requires HP above zero. There is one record of who was defeated and when, written once; a retry never overwrites the first record.
R9. Expanded-row shortcut buttons come from the actor's own shortcut data, so GM and players see the same buttons for the same combatant.
R10. A single combat service owns authority election (shared with the foundation authority service) and exposes one lifecycle stream: combat created/activated/started/ended/deleted; round and turn started/ended with reason (advance, rewind, start, end, deleted); combatant joined/left/updated/defeated/revived; initiative reordered; scene changed. Large round jumps are one transition with a skipped count. Encounter pane, recharge, death sweep and effects are all subscribers.
R11. The lifecycle stream is derived from document state after Foundry finishes updating it; events fire once per real change even though derived turn data lags. Duplicate hooks never produce duplicate events.
R12. Combat item recharge: when the rules of an item enable it ("every N turns, M charges"), the authority GM restores charges as turns pass. The unit of a turn follows Q1. A high-water mark per combat and a progress cursor per item ensure rewinds, replays, reconnects and duplicate hooks never grant charges twice. Changes to combatant count or turn order reset the baseline without awarding. Updates are serialized per combat; a failure is logged and retried on the next update.
R13. Combat Tracker Dock integration is optional: when the addon setting is on and the third-party module is active, combatant portraits show the actor's full-body image. It uses the dock's own mechanism or a CSS variable, not DOM observation of third-party internals if avoidable. If the module is missing or changes, it disables itself with a logged note and nothing else breaks.
R14. Manual KILL: for a GM, an NPC token at or below zero on the configured drop resource shows an explicit KILL control (token HUD button or context action; not reliant on hover pixel math). States: KILL, RETRY (killed but ground items not yet published), LOOT (finished).
R15. Optional auto-kill at 0 HP: a world setting, off by default (owner answer 13). When on, reaching 0 on the drop resource triggers the same kill flow once, by the authority GM only. It never double-triggers with a manual KILL.
R16. Kill flow order: (1) roll every drop-table entry and save the result before anything else; (2) mark combatants defeated; (3) publish ground drops; (4) update token appearance. A retry reuses the saved roll and each step is idempotent.
R17. Roll rules per entry: chance 0 to 100; on a hit, quantity chosen from min to max using equal or custom weights; an invalid random value counts as no drop; zero total weight drops nothing.
R18. Ground drops become scene items through the scene-items authority, arranged around the token inside scene bounds, with stable deterministic ids so republishing skips existing ones. Corpse inventory drops get unique receipt ids.
R19. A ground-only kill must leave a visible, lootable corpse marker; it must not hide the token entirely (resolution of a legacy complaint; override only if owner says otherwise, Q4).
R20. Looting a corpse: opens a window of item buttons. A player's request goes to the active GM through the single authority channel (owner answer 14: no GM, no corpse looting). Recipient must be the requester's linked character, with ownership and a visible token within the loot range of the corpse. A GM may loot to their own character.
R21. Corpse delivery is exactly once: the created item is stamped with a receipt; a retry finds the stamped item and finishes cleanup instead of creating a second one. Ambiguous states fail closed with a "GM reconciliation required" message and an entry in the same review list as scene-item requests.
R22. The corpse window refreshes when anyone changes the corpse; a player sees only what remains.
R23. Drop table editor (GM and owner of the NPC): the table is a list of independent item snapshots, never the real inventory items. Add by drop from any inventory, equipment, storage or native source; insertion honors the target cell; capacity per actor or global default (default 12, range 1 to 200).
R24. Per-entry rule dialog: chance, min and max quantity (kept ordered), destination (corpse or ground), optional custom quantity weights with presets (Equal, Lower, Higher, Minimum) and a live percent readout. Disabling weights keeps them but runtime ignores them. All-zero weights cannot be saved and an error says why.
R25. Edits to one NPC's drop table are serialized per actor; a failed save keeps the editor open and shows the error against the right entry.
R26. NPC level rewards: setting an NPC level directly awards or retracts points for crossed levels through the progression ledger; spent points follow owner answer 3 of progression (level down retracts and refunds, no free points on down-then-up). Drop resource and slot count are per-NPC overrides that fall back to world settings, then to HP; an unknown or deleted resource falls back the same way.
R27. All data read from stored combat, token or actor data is validated; numbers are clamped and strings capped, and invalid entries are reported, never silently dropped.
R28. Pane, kill control and dock hooks register with the lifecycle manager and are removed on scene change, combat deletion and app close.

### Legacy gap additions (2026-11-08, GAPS §D, §E)
R29. Automatic defeat: any combatant (players too) at 0 HP (dnd5e HP or the linked HP resource) is marked defeated at combat start and on every relevant update, moves to the Dead drawer, and the drawer opens. Separate from auto-kill (loot), which stays NPC-only and off by default.
R30. NPC tokens placed during setup are created hidden and unlinked; combatants copy their token's hidden state. Start is disabled until every NPC is placed ("Place NPCs (N)" button, "Not placed" badge on rows). Deleting an encounter also removes the tokens it spawned, and the confirmation says so.
R31. Encounter rows: "NPC / Player · HP x/y · CR or Level"; double-click opens the sheet. Encounter list shows In progress / Preparing; new ones are named "Combat N" and activated when selected.
R32. Expanded GM row toggles "All items (N)" / "Shortcuts"; with no shortcuts it shows the first 20 items; clicking an item uses it. Actor picker: "Open sheet", "+ Add" and drag; pages of 150 with "Show more (x / total)".
R33. Public combat lifecycle hook and API (snapshot and history) for macros and other modules.
R34. The corpse window opens by double-clicking the dead NPC's token (players too, when allowed).
R35. Drop rule dialog: "Remove from drop", right-click an entry to edit, slider plus number for chance and quantities, max quantity 100.
R36. NPC Settings save on change (no Save button), with slider plus exact number for slot capacity.

### Legacy gap additions, second pass (2026-11-08, docs/legacy-audit/GAPS-2-2026-11-08.md)
R37. Unknown or empty HP never counts as 0 for automatic defeat or kill.
R38. A turn means the active combatant changed. Reorders, re-sorts, a removal and replacement at the same index, or a scene or active-combat change are not turns.
R39. KILL control: hovering an NPC token as GM shows a floating Kill button above it that stays briefly after the pointer leaves, follows the token and hides on canvas teardown.
R40. Widening a drop rule's quantity range keeps existing odds and gives new quantities a usable default weight.

## Invariants (become tests)
I1. Rewinding, replaying, reordering, changing roster size or receiving duplicate hooks never grants recharge twice.
I2. The kill roll is persisted before any side effect; re-running the flow never re-rolls.
I3. For any retry sequence a corpse item is delivered at most once and at least once if the GM confirms success.
I4. A player actor is in at most one slot per combat; an NPC token belongs to at most one entry.
I5. Defeated-record first write wins.
I6. Auto-kill off means no automatic kill ever occurs.
I7. Only the authority GM writes combat gameplay data and loot; other clients only request or observe.
I8. A failed placement leaves no new tokens behind.
I9. Zero-chance entries never drop; hundred-percent entries with valid weights always drop within range.
I10. Level reward award then retract returns the ledger to its prior balance.

## Edge cases
Hook throws after documents persisted; Foundry returns created tokens in a different order; two GMs; GM disconnects mid-kill or mid-loot (player told to check inventory, nothing replayed); duplicate drop-table entries; corpses with duplicate ids (pickup refused); off-grid, oversized or crowded placements; more than 200 NPCs; combat scene differs from viewed scene; corrupted stored data; NPC with no drop resource configured; revive when the token was deleted; kill triggered while the combat is not started; the target token is deleted between roll and publish; actor at 0 HP before the setting is turned on.

## Data that must persist (conceptual)
Per combat: versioned encounter metadata, defeated records, lifecycle history (bounded), recharge cursors. Per token: kill state, saved loot roll, published flag. Per NPC actor: drop table (entries with chance, quantities, weights, destination), capacity, drop resource override, level. Per item: combat recharge rule and progress; corpse receipt stamp. World: auto-kill setting, default slot count, default drop resource, dock integration switch, loot range.

## UI states (for Claude Design)
Combat pane: no combats, setup (empty hint, rows, "not on scene" badge), started, defeated drawer open/closed/empty, row collapsed/expanded, placement ghost mode with Escape, actor picker open/closed with paging, busy locks, delete confirmation. Kill control: absent, KILL, RETRY, LOOT, working. Corpse window: items with name and quantity, per-item pending, empty, error, close on Escape or backdrop. Drop editor: table grid, rule dialog with weights hidden until enabled, saving, errors. Dock portrait swap on/off. Narrow window variants, reduced motion.

## Legacy bugs this must not repeat
Roster and defeated flags on separate write queues; shortcut buttons differing per client; silent dropping of invalid roster rows; elected-GM logic copied in six files; hover-only kill with pixel math that crashed on destroyed tokens; ground-only kills hiding the token with no corpse; recharge depending on derived-turn timing without re-observation; escape-key listener of the drop editor leaking behind a stacked picker; drop-table handlers fire-and-forget with no error attribution; combat starts blocked from other scenes with no explanation; everything verified only with mocks, never live.

## Open questions (not settled by owner answers)
Q1. Recharge and lifecycle unit: the owner's own turn, any turn, or rounds?
Q2. Corpse visibility: shown to all players or GM-gated until looted? Loot range stays 10 ft?
Q3. May a GM start a combat for a scene they are not viewing?
Q4. Is "ground-only drop hides the token" intended, or should the corpse stay visible (spec assumes visible)?
Q5. Is the Combat Tracker Dock integration still wanted, and is a CSS-variable approach acceptable?
