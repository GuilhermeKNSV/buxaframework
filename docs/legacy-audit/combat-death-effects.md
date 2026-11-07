# Legacy audit: Combat, NPC death and loot, custom Effects

Source: legacy `scripts/{core,apps,integrations}` (combat-*, npc-*, effect-*), tests, AUDIT-STATUS-0.17.14/15, CHANGELOG-0.17.x.
Trust: low. Behavior only; no code reproduced. Paths are relative to the legacy root.

## Purpose
Three loosely related GM-facing systems on top of Foundry V14 native documents:
1. **Encounter manager**: a custom GM pane injected into the Combat sidebar. It stages a roster on a native `Combat`, places NPC tokens, starts combat, and archives dead combatants (`apps/combat-encounters.js`, `core/combat-encounter-*.js`, `core/combat-npc-staging.js`).
2. **NPC death and loot**: a GM-only hover KILL control on zero-HP NPC tokens. It rolls a per-NPC drop table, publishes ground items, and keeps the rest as corpse inventory that linked players loot via a GM-relayed socket (`integrations/npc-death.js`, `core/npc-dropping.js`, `core/npc-drop-odds.js`, `apps/npc-drop-editor.js`).
3. **Custom Effects**: Items with kind `effect` that become timed or passive "instances" on an actor. They tick on combat turns, change resources and roll dice, and show in a floating HUD beside the actor sheet (`core/effect-*.js`, `integrations/effect-integration.js`, `apps/effect-*.js`).

Supporting: a hidden combat lifecycle event bus (`integrations/combat-lifecycle.js`, `core/combat-lifecycle-model.js`), combat-based Item recharge (`integrations/combat-item-recharge.js`), and a Combat Tracker Dock portrait swap (`integrations/combat-tracker-dock.js`).

## Behaviors

### Encounter manager (GM only; mounts on `renderCombatTracker`/`renderCombatTrackerV2`/`renderSidebar`)
- Create: `Combat.create` on the viewed scene, named "Combat N", active; seeds `encounterDead=[]`. Tabs list all combats. Opening a combat makes it active. Delete asks confirmation, ends if started, deletes, and removes the unplaced-stage NPC tokens tagged to it.
- Setup state: roster rows come from the flag, not from Combatants. Add actors by drag from the directory, by a sidecar actor picker (search, 150-per-page "show more", row draggable, open-sheet and add buttons), or by a drop zone. Remove row via x.
- Roster rules: a player actor appears at most once per combat; NPC actors may repeat as separate entries, each needing its own unlinked token.
- Placement: "PLACE NPCs (n)" enters a ghost-preview mode. Cursor over the board shows ghost tiles; click commits; Escape cancels. Tokens are created hidden, unlinked, tagged with the roster entry id. Placement spirals outward from the click, avoids existing tokens by footprint and scene bounds, supports oversized tokens, caps at 2000 NPCs and 128-cell footprints, and aborts if not all fit.
- Placement is transactional: tokens are created, roster is saved with their ids, and on any failure the newly created tokens are removed and the roster ids cleared. If the roster already committed before a late hook error, tokens are kept.
- Token binding: an entry binds to a token by stored tokenId first, then by the encounter-entry tag. Reservations prevent two entries sharing a token. Untagged legacy tokens are never adopted. Linked-actor tokens never bind.
- Start: only when the combat's scene is the viewed scene; roster non-empty; every NPC placed; every actor exists. It creates Combatants for roster entries not already present (hidden if the token is hidden), calls native start, then sweeps for already-dead combatants.
- Started state: rows come from `combat.turns`; shows initiative, "ROUND r - TURN t", buttons ROLL NPC INIT (NPC combatants only), PREV, NEXT, END COMBAT. Rows are draggable to reorder initiative (a midpoint value, falling back to a full renumber when ties or near-equal values leave no gap).
- Row interaction: click expands (230 ms debounce against double-click), double-click opens the actor sheet. Expanded detail shows the hotbar attribute tray, all configured resource badges, and the actor's hotbar shortcut items (first 20 items if no shortcuts; "ALL ITEMS (n)" toggle).
- Dead drawer ("DEAD n"): archived defeated combatants with a revive button. Revive requires started combat, an existing actor, and HP above zero; it recreates the Combatant (token reference only if the token still exists) and removes the record.
- Death sweep: the elected GM, on actor/token/combatant/combat updates, finds combatants whose actor is at 0 HP (system HP or the HP-linked Buxa resource) and archives them: record is written to the flag first, then Combatants deleted. A retry never overwrites the first snapshot.
- Repaints are coalesced via `requestAnimationFrame`.

### Combat lifecycle bus (read-only observer)
- Snapshot of each Combat (started, round, turn, order, combatants, roster, dead) diffed on create/update/delete and Combatant create/update/delete (observed twice, the second time in a microtask, because derived `turns` lag).
- Emits typed events: combat created/activated/started/ended/deleted, round and turn started/ended with reason (advance, rewind, combat-start, combat-ended, deleted), turn reindexed (numeric turn moved but same combatant, no turn passed), turn reassigned, combatant joined/left/updated/archived/unarchived, roster changed, initiative order changed, scene changed. Large round jumps are one transition with a skipped-round count.
- Delivers to subscribers by event type or `*`, plus a Foundry hook `buxaCombatLifecycle`. Re-entrant dispatch is queued to keep ordering.
- Primary GM persists a bounded history (192 events, versioned, with monotonic sequence) in a combat flag. Clients never write gameplay.

### Combat Item recharge
- On `updateCombat` with round/turn change, the primary GM awards "combat recharge" to every Item (for each actor in the turn order) whose rules enable it: every N turns, M charges, reducing `used` of the Item's usage.
- Uses a per-combat cursor with high-water mark so rewinds and replays grant nothing; a per-Item cursor/progress so reconnects and duplicate hooks never double-award; resets the baseline without awarding when the combatant count or the turn-order signature changes.
- Updates are serialized per combat. Failures log and retry on the next update.

### NPC death and loot
- Hover over a token of an NPC actor as GM shows a floating control near the token top. Modes: KILL (NPC at or below zero on the configured drop resource and no corpse yet), RETRY (killed but ground items not yet published), LOOT (done).
- Kill: rolls every drop-table entry, saves the roll to the token's `npcLoot` flag BEFORE doing anything else (a retry reuses the roll), removes the token's combatants from every combat via the death archive (forced), publishes ground items, then hides the token if the NPC has only ground drops.
- Roll semantics per entry: drop chance 0-100; if hit, pick quantity from the min..max range with equal or custom weights; a broken RNG value is treated as "no drop" rather than a guaranteed drop. Zero total weight drops nothing.
- Ground drops become scene "physical items" laid out in a golden-angle spiral around the token center, inside scene bounds, with stable ids `npc-<token>-<entry>[-n]`; already-existing ids are skipped (idempotent publish).
- Corpse inventory drops get unique receipt ids (duplicates suffixed `--n`).
- Looting: double-click a killed token on canvas (or the LOOT button) opens an HTML corpse window of item buttons. A player's click is sent over the module socket to the active GM; GM replies with a result; 12 s timeout; at most 48 pending requests.
- Recipient must be a character actor the user is linked to (module `linkedUsers` flag) and, for non-GMs, an owner-permission holder with a visible token within 10 ft of the corpse. GM may loot to their own character.
- Delivery is receipt-based: the created Item is stamped with a receipt (`scene:token:entry`). A retry finds an existing stamped Item and finishes the corpse-flag removal instead of creating a second copy. Failures roll back the new Item; ambiguous states throw "GM reconciliation required".
- The corpse window re-reads the token flag when any client updates the token.

### Drop editor and sheet (NPC actors, GM and owner only)
- The drop table is a list of independent Item snapshots (never moved out of the real inventory). Items are added by pointer-drop onto a "Simple Drop" grid from any inventory/equipment/storage source or by native drops; insertion index honors the cell hit; capacity is a per-actor or global slot count (default 12, range 1-200).
- Per-entry rule dialog: chance slider/number (0-100), min and max quantity (1-100, kept ordered), destination (corpse inventory or ground), optional "custom quantity weights" with Equal/Lower/Higher/Minimum presets, per-quantity sliders and live percent readout. Save writes the whole table through a per-actor serialized queue; Remove deletes the entry.
- Weights disabled but retained: custom odds survive toggling off; runtime ignores them while off. Saving with all-zero weights is refused.
- NPC drop settings window and NPC sheet (only skimmed): slot count, drop resource, level adjustment with level-range point rewards (constant-time milestone calc; unspent points removed on level-down, spent ones become debt).

### Effects
- Template: an Item with flag kind `effect` plus `effect` rules: rarity, behavior (timed/passive), duration (N turns or permanent), stack behavior (refresh/stack/replace), visibility (revealed/hidden/dmOnly), triggers (apply, remove, turn start, turn end), resource effects (fill/drain by flat, percent of max, or dice), standalone dice rolls, "increases" (stat modifiers), description (standard or modular parts), tick label.
- Applying an effect creates an instance on the actor's `activeEffects` flag. GM only, serialized per actor, max 256 instances. Refresh keeps stack count and restarts the clock; stack adds one; replace removes the old and fires its remove trigger.
- Ticking: lifecycle `turn:started`/`turn:ended` (skipped for rewinds) causes the primary GM to tick every actor in the combat that has any active effect. Fires triggered payloads (resource changes, dice rolls, results returned), then at turn start increments progress and expires timed effects when progress reaches the duration, firing the remove trigger.
- A `lastTick` key (`combat|round|turn|phase`) per instance prevents double ticks from replays or two GMs.
- Hooks emitted: `buxaframeworkEffectApplied`, `...Removed` (reason replaced/manual/expired), `...Tick`.
- "Condition" Items (flag `isCondition`) auto-apply on create or flag update when owned by an actor; deleting the Item removes its instance.
- HUD: floating card strip beside an open Buxa actor sheet; placed to the side with more room, compact when narrow, hidden when sheet is minimized or short. Cards show art, stack badge, remaining time ("N turns remaining", "Expires this turn", "Permanent"), depletion meter, rarity styling; GM sees a remove button; non-GM sees only `revealed` effects. Diffed, not rebuilt.
- Effect sheet and config: a read-only styled sheet (duration text, triggers) and a tabbed config window (info, behavior, resource, dice, increase, description) that reuses the Item config form, hides timed-only sections when passive, shows a live lifecycle summary, supports keyboard tab navigation.

### Combat Tracker Dock
When the addon setting is on and the third-party module `combat-tracker-dock` is active, a MutationObserver on the dock swaps each combatant portrait for the actor's full-body image (`actor.img`) and re-applies on actor-image change, config change and fullbody update hook. Turns itself off if disabled or the dock vanishes.

## Invariants
- Combat state lives only on native Combat/Combatant/Token documents plus module flags; no parallel turn tracker.
- All gameplay writes go through one elected GM (activeGM, else lowest GM id). Everyone else only observes or requests via socket.
- Death archive writes the record before deleting the Combatant; the first snapshot wins.
- NPC kill persists the loot roll before any side effect; every later step is idempotent and retried from the saved roll.
- Corpse delivery is exactly-once via receipts; any ambiguity fails closed with a GM-reconciliation message.
- A roster entry id is unique; players are unique per combat; NPC tokens are never shared or linked.
- Rewinds, reorders, roster-size changes and duplicate hooks never grant recharge charges or effect ticks.
- Mutations of one actor's drop table or effect list are serialized in a per-actor promise chain.
- Everything read from flags is untrusted and re-normalized with clamped numbers and capped strings.

## Edge cases (handled by legacy)
- Hook throws after embedded documents persisted (tokens, items): recover or roll back, verifying by identity tags, not array order.
- Foundry returning created tokens in a different order than requested.
- Two GMs online; GM disconnects mid-operation; socket send failure; GM response lost (12 s timeout tells the player to check inventory).
- Duplicate drop-table entries (same item twice); legacy corpses with duplicate ids (pickup refused).
- Off-grid and oversized tokens in placement; scene smaller than footprint; more than 200 NPCs.
- Combat scene differs from the viewed scene (display resolves tokens from the encounter's scene; placing and starting still require the viewed scene).
- Corrupted flags: non-array rosters, missing system fields on item snapshots, invalid quantities, NaN RNG, symbol or array values in numeric fields.
- Actor with an unknown/deleted drop-resource override falls back to the world configured resource, then `hp`.
- Dead combatant revive when its token was deleted.

## Data shapes
Module id `buxaframework`. Flags are `flags.buxaframework.*`.

Combat flags
- `encounterRoster`: array of `{id:string(<=100), actorId:string, npc:boolean, tokenId:string}`; ids unique; player actorId unique.
- `encounterDead`: array of `{id, actorId, tokenId, name(<=200), img(<=500), summary(<=300), at:number}`, sorted by `at`.
- `lifecycleHistory`: `{version:1, sequence:int, events:[{type, combatId, sceneId, timestamp, sequence, round, turn, combatantId, ...}]}` (<=192 events).
- `rechargeCursor`: `{round, turn, combatants:int, orderSignature:string, highRound, highTurn}`.

Token flags
- `encounterEntryId`: roster entry id (placement tag).
- `npcLoot`: `{killed:true, rolledAt:number, inventory:[{id, quantity, destination, data}], ground:[same shape], groundPublished:boolean}`.

Actor flags
- `npc.dropTable`: array (<=200) of `{id:/^[a-z0-9_-]{3,64}$/i, data:<Item source minus _id,_stats,folder>, chance:0-100, min:1-100, max:min-100, weights:string(<=600, "qty:weight,..."), weightsEnabled:bool, destination:'inventory'|'ground'}`.
- `npc.dropCapacity` (int 1-200), `npc.dropResource` (resource id), `level` (NPC level).
- `activeEffects`: array (<=256) of `{instanceId, effectItemId, sourceItemId, behavior, appliedAt:{round,turn}, expiresAt:{round,turn}|null, stackCount, progress, rarityId, lastTick?}`.
- `linkedUsers`: user ids a character is bound to (read for loot recipient).

Item flags
- `itemKind`: item|magic|effect.
- `effect`: `{version:1, rarityId, behavior, description:{enabled,mode,text,parts}, triggers:{onApply,onRemove,onCombatTurnStart,onCombatTurnEnd}, duration:{mode:'turns'|'permanent', value:1-100000}, stackBehavior, tickLabel(<=80), resourceEffects[], increases[], dice[], visibility}`.
- `isCondition`: boolean. `combatRecharge`: `{combatId, round, turn, progress}`. `itemUsage`: `{used:int}`. `corpseLootReceipt`: string.

World settings (inside the single sheet config object)
- `config.npc.dropping`: `{defaultSlots:12 (1-200), resourceId:'hp'}`.
- `config.addons.carouselTracker.enabled` (default true): dock integration switch.
- Item rule `limits.recharge.combat`: `{enabled, everyTurns, charges}` (inside Item rules).

Socket (`module.buxaframework`): `buxaNpcLootRequest {id,userId,sceneId,tokenId,entryId}`; `buxaNpcLootResult {id,userId,ok,result,error}`.
Hooks published: `buxaCombatLifecycle`, `buxaframeworkEffectApplied/Removed/Tick`.

## Known bugs
From code and notes. Status is as of AUDIT-STATUS-0.17.15.
- N001 (open): roster and dead-drawer flags use separate write queues; a concurrent archive and roster edit can interleave, each triggering rerenders of the other.
- N003 (open): expanded-combatant item shortcuts depend on each client's hotbar settings, so GM and player see different buttons for the same combatant.
- N006 (open): roster normalization silently drops entries with duplicate or missing ids on corrupt import.
- N067/N068 (open): drop-editor global Escape listener cleanup unproven while a stacked image picker is open; drop-table mutation handlers are fire-and-forget with unclear error attribution.
- N030 (open): resource effects silently clamp, so the reported amount can differ from the applied one.
- N082/N084: more than 60 increases and more than 32 resource effects were silently dropped; only partially mitigated (save blocked).
- Effect tick scope (my reading, not in notes): ticks and trigger payloads run for every actor with effects on every turn boundary, not only the actor whose turn it is. "Duration N turns" therefore means N global turn changes, which shrinks drastically with many combatants; "turn start/end" triggers fire for everyone.
- Effect expiry (my reading): `expiresAt` is computed and stored but expiry is decided by `progress`; the `isEffectExpired` helper is not used by the tick path. Progress only increments while a combat runs, so effects applied out of combat never expire.
- Effect apply writes the flag before running the onApply payload; a failed payload leaves a half-applied effect.
- Kill control is hover-only and canvas-pixel-math heavy; legacy comments show earlier crashes from reading Pixi bounds on destroyed tokens.
- Ground-only kills hide the token entirely, so there is no visible corpse; hidden corpses are loot-gated only by a GM bypass.
- Recharge and lifecycle depend on `combat.previous` and derived `turns` timing; legacy needed a microtask re-observation to be correct.
- Tests only run in Node with mocks (2,851 passing at 0.17.x); the notes say combat/scene switching, global listeners, multi-client and third-party hooks were never verified live in V14. CHANGELOG 0.17.0 admits the sidebar hook, token creation and multi-client updates needed live checks.
- Starting a combat requires its scene to be the viewed scene, so a GM cannot start a combat from another scene.

## UI states
- Combat pane: no combats (empty text); setup (empty-roster hint; rows; "NOT PLACED" badge; Select Actor, Place NPCs (n), Start); started (rows with initiative, Roll NPC Init, Prev, Next, End); dead drawer collapsed/open/empty; row collapsed/expanded; placement-ghost mode (Escape to cancel); actor picker sidecar open/closed with paging; action locks on create/start/delete/end/place; confirm dialog for delete.
- Kill control: absent, KILL, RETRY, LOOT; disabled while working; follows the token on pan/zoom; hides 550 ms after hover-out unless the pointer is on it.
- Corpse window: modal shade, grid of item buttons with name and quantity, per-item pending/disabled, "Empty", Escape and backdrop close.
- Drop editor: dialog with chance, min/max, destination, weights toggle (content hidden until on, fixed-size scrolling body), saving/busy state, error toasts ("choose at least one possible drop quantity").
- Effect HUD: side-aware placement, compact mode, entering animation, expiring highlight, hidden for minimized sheets.
- Effect config tabs with passive/timed section toggling.
- Dock: pure DOM mutation of third-party UI.

## What I'd do differently
- Build a single combat service that owns elected-GM logic once (legacy copies the election function in at least six files) and exposes encounter, death, recharge and effect-tick as subscribers to one lifecycle stream.
- Use Foundry's native defeated state plus one archive record instead of deleting Combatants; make revive a status toggle. This keeps initiative and history intact.
- Put the roster and the dead archive in one flag with one write queue (fixes N001).
- Define effect timing explicitly: duration measured in the affected actor's own turns (or rounds), triggers fire only on that actor's turn start/end; store an absolute expiry and use it. Offer world-time as an option for out-of-combat.
- Prefer native ActiveEffects for stat modifiers and use a Buxa layer only for the resource/dice triggers; the custom instance array reinvents effect storage and sits beside dnd5e's own.
- Make loot a first-class, versioned data model with one transaction path and one receipt scheme for inventory and ground pickups, instead of a flag blob.
- Replace hover-only KILL with an explicit token HUD button or context action; consider auto-kill-on-zero-HP as an option.
- Keep the placement transaction and tag-by-identity pattern, the roll-before-side-effects rule, and receipt delivery; these were hard-won and well tested.
- Drop the Combat Tracker Dock portrait hack unless the owner still uses that module; if kept, use a CSS variable or the dock's own API instead of a MutationObserver.
- Test in a real V14 harness (Quench or similar) for multi-client behavior.

## Open questions for the owner
1. Effect timing: should "N turns" count the affected actor's own turns, any turn, or rounds? Should triggers fire only on the owner's turn? (Legacy ticks everyone every turn.)
2. Should effects replace dnd5e ActiveEffects, wrap them, or stay a separate Buxa-only system? Who may apply effects (players via item use, or GM only)?
3. NPC death: should KILL stay manual (hover button, GM only), become automatic at 0 HP, or both? Is "ground-only drop hides the token" intended?
4. Loot rules: keep the 10 ft distance, character-link requirement and GM-relayed socket flow? Should the corpse be visible to all players or GM-gated?
5. Is the roster-on-flag staging model (explicit placement, hidden unlinked tokens) still wanted, or should the encounter use native Combat with tokens already on the scene?
6. Is combat Item recharge still in scope, and should its unit be the owner's turn or any turn?
7. Is the Combat Tracker Dock integration (third-party module) still needed?
8. NPC level-range point rewards and the `npc.dropResource` override: keep or cut for v2?
