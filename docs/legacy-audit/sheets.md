# Legacy audit: Player & NPC sheets (buxaframework 0.17.35)

Legacy root: `buxaframework legacy/`. Paths below are relative to it. Behavior only; no code copied. Low trust.
Coverage: targeted read of registration, ui-state, click safety, NPC core and apps, attribute overrides, templates, test list. Skimmed only: player-sheet.js lines 260-631, second half of player-settings.js. Not read: npc-drop-editor.js, inventory-controls.js, scene-progression-fx.js.

## Purpose
- A dnd5e-based player sheet (`BuxaPlayerSheet`, ActorSheetV2 + Handlebars) with 3 pages (Basic / Stats / Inventory), configurable progression (level, attribute points, proficiency points, rebirth), resource bars, multi-dice attribute rolls, equipment and an inventory board.
- A subclass `BuxaNpcSheet` with two per-actor modes: Quick (compact) and Visual (same as player). Adds GM-only combat-value overrides, GM-only progression edits, and an NPC Drop (loot) section.
- Per-actor satellite windows: Player Settings (resource HUD, access), Actor Config (link players), NPC Settings (mode, drop capacity, HP resource), NPC Cheat Editor.

## Behaviors
Registration (apps/actor-sheet-registration.js, main.js init):
- Target types = config.actorTypes filtered by CONFIG.Actor.dataModels. Fallback: `character`, else the only type if exactly one, else none.
- Player sheet registers for target types minus npc, always adding `character` if it exists. If no targets at all it registers untyped (catch-all). Not registered when NPC is the only type. makeDefault comes from config (default false).
- NPC sheet registers only if `npc` exists: makeDefault true, types ["npc"], regardless of config.actorTypes.
- registerSheet must be called with DocumentSheetConfig as receiver (V14 private static state). Bare call crashed init; fixed 0.13.95; regression test npc-registration-and-creation-v01395 reproduces the private-field failure. Item sheets in main.js are registered with direct (bound) calls; Item sheet is default, Effect sheet optional.
- New-Actor dialog offers Player / NPC Visual / NPC Quick presets that set type, `flags.core.sheetClass` and `npc.sheetMode` at creation (apps/actor-creation-presets.js). Invalid preset ids throw. Other system types listed separately.

Pages and tab persistence (player-sheet.js, core/ui-state.js):
- Active tab in {basic, stats, inventory}; aliases drop->inventory, otherStats->stats.
- Correct panel is chosen in _prepareContext (isBasicTab etc.) so the first HTML is right; not hidden after render.
- Tab click/Enter/Space switches visibility client-side, then persists activeTab (fire-and-forget; failure only warns).
- Restore runs once per sheet instance: position, scrollTop, portraitMode, activeTab. Position applied on first render via setPosition.
- Scroll offset is kept in memory per instance and re-applied each render. It is persisted only by saveActorUiState call sites (level-up and one other path), not on every scroll.
- NPC Quick coerces stats -> basic in prepare, tab apply and restore.

Portrait (portrait-controls.js): owner right-click opens image picker; toggle switches fullbody/token (swaps src, label or SVG icon, tooltip) and persists portraitMode. Empty source = no change.

NPC modes (core/npc-sheet.js): flag `npc.sheetMode`; anything not "visual" reads as quick (default Quick); non-NPC always visual. Only GM+owner can write. Mode change re-renders sheet and settings window.
- Quick: STATS tab hidden; stats/proficiencies card shown on Basic; attributes as compact tiles (roll die button, name, MOD, VALUE, locked); no FX animations; level/points/modifier forced visible even if config disables them; null modifier shows "+0". Changelog says local and socket scene celebrations are suppressed for Quick NPCs (code not read).
- Visual: identical layout and controls to player.

GM overrides (core/npc-sheet.js consumed by core/attributes.js):
- Per attribute, keys value/modifier/dice. Read side: out-of-range or non-integer silently ignored (computed value used). An override short-circuits the whole computation (item effects, rebirth caps) in getAttributeValue/Modifier/Dice, so display, breakdowns, dependent calcs and the roll menu all use it. attribute-roll.js reads dice (clamped 1..100) and modifier from those getters, so overrides change real rolls: normal = N dice take best, advantage = N+1 take best, disadvantage = N take worst, each 1d20 + modifier.
- Write side: GM+owner only; each key must be safe integer within bounds (value 0..999999, modifier -99999..99999, dice 1..100); empty clears (stored as null). Any invalid field rejects the whole save with an error toast.
- Overrides do not touch invested points, resource pools, equipment, inventory.

NPC cheat editor (npc-cheat-editor.js): GM+owner right-click (capture phase, stops propagation) on attribute card, level, attribute points or proficiency points opens a form. Attribute form shows value/modifier/dice with current computed value and saved override. Submit re-renders the sheet and closes.

NPC level rewards (core/npc-level-rewards.js, setNpcProgressionNumber):
- Direct level edit grants delta = (floor(new/every) - floor(old/every)) * grantAmount, for attribute points (needs attributes.points.enabled) and proficiency points (needs proficiencies.enabled and points.enabled); each rule can be disabled. Same-level edit = no-op success.
- Level-down removes unspent reward first; shortfall becomes debt (`npc.levelPointDebt.<key>`), repaid by later gains before points accrue. Stops point farming by toggling level.
- Result > 999999 or non-safe-integer rejects the whole update. One atomic actor.update inside withProgressMutation, with option `buxaframework.npcDirectEdit` so hooks can recognize it.
- Direct edit of a point pool sets the balance and zeros that pool's debt.

Actor state init (core/actor-state.js): for owners on target types: linkedUsers + accessInitialized (GM only), default level and point pools, damageReduction 0, rebirth attribute progress, one-time resource seeding tracked in initializedResources (system-linked resources seed only if current and max are 0), resource labels, runtimeVersion 10. Written with option `buxaframework.runtime`.

Settings windows:
- NPC Settings: Quick/Visual buttons; drop slots 1..200 (slider + number); refuses shrink below current dropTable length; invalid input reverts; HP resource select restricted to configured resources. GM+owner only (controls disabled otherwise).
- Player Settings: per-resource HUD (enabled, style sao/classic/vertical, position top/bottom/left/right, valuePosition inside/above/below/left/right, visibility everyone/owner/selected + viewer list) plus link-players. Non-form div; reads data-hud-field explicitly (native form validation previously blocked Save). Gear on a NPC opens NPC Settings instead; shown when editable and (not NPC or GM).
- Actor Config: GM-only list of all users (GMs included) to link; unique window id per open.
- Public `game.buxaframework.openNpcSettings(actor)` (GM+owner+npc only).

Window resize (window-resize.js): additive grip button using only public setPosition; min 320x260; pointer drag with cancel/blur cleanup; arrow keys step 24px; idempotent; skipped when not resizable or minimized. Test: tests/window-resize.test.mjs.

Click safety (core/sheet-click-safety.js): capture-phase click + contextmenu limiter per sheet instance (survives rerenders; reinstalled if root element changes). Identity from stable data attributes + owner ids + DOM path. Defaults: 4 per control/1300ms, 12 per sheet/850ms, cooldown 950ms that extends while hammering, idle reset 5s, backward clock resets. Exempt: window header controls, disabled controls. Plus a mutation queue: max 5 pending, extra actions dropped with throttled warning. Test: sheet-autoclick-guard-v0178.

## Invariants
- Only GM+owner changes NPC mode, overrides, level/points, drop capacity, HP resource. Enforced in UI and in core save functions, but client-side only; no preUpdate guard.
- Quick NPC never shows or restores the Stats tab.
- NPC sheet is default for npc regardless of the player-sheet default setting.
- Overrides never change stored invested progression; clearing restores computed value.
- NPC rewards cannot be farmed by oscillating level; points never negative; numbers are safe integers <= 999999.
- UI state is keyed world + user + actor uuid; legacy keys (uuid/id) migrate on next write.
- UI-state writes are serialized through one global promise chain; max 750 entries (LRU by updatedAt).
- Buxa runtime updates carry an option flag so own hooks can skip them.

## Edge cases
- No config targets and no character: catch-all player sheet registered untyped; config naming only npc: no player sheet at all.
- Config types missing from dataModels: silently dropped.
- Shrinking drop capacity below table length is refused.
- Override value 0 is valid; "" clears. A typo on read silently falls back to the computed value.
- Dice override max 100, but advantage adds one die (101) and roll menu clamps base only.
- Mutation queue silently drops the 6th concurrent action (returns false).
- Portrait toggle with missing src leaves state unchanged.
- Resize grip is appended to the window root; partial re-render only checks existence.
- Scroll offset persists across tab switches (never reset).
- NPC right-click handler is capture + stopImmediatePropagation, blocking any other context menu on those tiles.
- Unnamed actor title falls back to Portuguese "Novo Player".

## Data shapes
Actor flags under `flags.buxaframework`:
- level int; attributePoints int; proficiencyPoints int; otherStats.damageReduction int.
- attributes.<id>.progress number (rebirth attributes).
- initializedResources string[]; runtimeVersion int (10); accessInitialized bool; linkedUsers string[] (user ids).
- npc.sheetMode "quick"|"visual" (missing = quick).
- npc.attributeOverrides.<attrId>.{value,modifier,dice} int|null.
- npc.levelPointDebt.{attributePoints,proficiencyPoints} int >= 0.
- npc.dropCapacity int 1..200; npc.dropResource resource id; npc.dropTable array (entry shape not audited).
- Resource HUD per resource via core/resource-hud.js (flag path not audited).
- flags.core.sheetClass = `buxaframework.BuxaPlayerSheet` or `buxaframework.BuxaNpcSheet` (creation presets).
Client setting `buxaframework.sheetUiState` (hidden Object): map "<worldId>:<userId>:<actorUuid>" -> { position{left,top,width,height}, scrollTop number, portraitMode "fullbody"|"token", activeTab "basic"|"stats"|"inventory", updatedAt ms }.
Sheet config (world setting): actorTypes[], makeDefault, basicTabLabel, level{enabled,startingLevel}, attributes{entries[], points{enabled,startingPoints,grantAmount,grantEveryLevels}}, proficiencies{enabled, points{...}}, resources[]{id,label,color,startMax}, numberDisplay.mode, rebirthStyles.
Update option flags: `buxaframework.runtime`, `buxaframework.npcDirectEdit`. module.json: socket true, dnd5e min 6.0.0 verified 6.0.5, Foundry 14.

## Known bugs (code, tests, AUDIT/CHANGELOG)
- FIXED 0.13.95: unbound registerSheet crash; NPC state init skipped in character-only actorTypes worlds.
- OPEN (AUDIT-STATUS-0.17.14/15): N091 single global queue for all actor UI-state writes (many sheets dragging/resizing delay saves); N055 context menus add document-level listeners dependent on cleanup; N067 NPC drop editor global Escape listener may leak or conflict with stacked image picker; N068 drop-table mutations fire-and-forget with unclear per-row errors; N028 storage-grant scan over every embedded item per inventory read (heavy NPCs).
- FIXED 0.17.15: N069 unbounded recent-FX descriptors.
- Contradiction: changelog 0.13.94 says direct GM edits do not apply level rewards; current code does for level (0.13.96 quick-level-adjust test targets this).
- My findings from code (unverified in-game):
  - Override replaces the whole computed value, silently dropping item-effect bonuses.
  - Increase/decrease buttons on a Visual NPC still change invested base while display shows the override.
  - Scroll persistence is partial (only some call sites save it).
  - Tab persist failure only logged.
  - saveNpcAttributeOverrides with no fields returns false, shown as "Invalid NPC value".
  - Click limiter can false-positive on heavy legitimate use (12 clicks/850ms sheet-wide).
  - Mixed Portuguese/English strings ("Vantagem", "Novo Player").
  - Context-menu blocking on NPC tiles even if the editor fails to open.
- Test coverage exists for registration, NPC sheet, quick level adjust, click guard, resize, drops; harness has no Foundry runtime, and changelogs repeatedly state live V14 validation is pending.

## UI states
Shell: header tabs (first tab label is configurable basicTabLabel, then STATS, INVENTORY), gear button, resizable window 780x600 default, dark themed classes; NPC icon dragon.
- Basic page: portrait card (fullbody/token toggle, right-click picker), identity, progression card (level, attribute points, level-up button, proficiency points when shown), resources card (bars, source breakdown, track toggles), attributes card. Visual: expandable cards with roll emblem, +/-, lock, collapse, rebirth gate, sources. Quick NPC: compact tiles with dice roll button (plus Stats/proficiency card appended here).
- Stats page (player and Visual NPC): other stats (damage reduction), proficiencies (d20 roll, spend/refund, sources, points total).
- Inventory page: equipment layout with position selection, conditions strip (GM can remove), auto-sort toggle and sort popover (quantity/alphabetic/rarity), inventory board, storage windows. GM on NPC: Drop section (used/capacity, grid, right-click to edit).
- Overlays: attribute roll menu, proficiency roll menu, value breakdown, item tooltip, item context menu, effect HUD, rebirth burst FX, resize grip.
- Satellite windows: Player Settings, NPC Settings, NPC Cheat Editor (attribute value/modifier/dice or one numeric), Actor Config, Image Picker, Attribute Setter.

## What I'd do differently
- Register through a thin wrapper that always binds the receiver; unit test with a private-field fake; no catch-all registration.
- Make NPC mode a presentation prop on one sheet, not `npcQuick` branches throughout the template.
- Apply overrides at a single roll-resolver seam, as either hard-set or additive; show a visible badge and clear control; keep display and progression math separate.
- Enforce GM-only flag writes in a preUpdateActor guard, not only in UI.
- Debounced per-actor UI-state writer that also covers scroll; or lean on Foundry's native tab/position handling and ApplicationV2 tabs/PARTS instead of hand-hidden panels.
- Localize all strings; drop the Portuguese/English mix.
- Keep the click limiter only if wanted; make thresholds configurable and show a cooldown toast.
- Keep reward/debt math as pure functions with property tests.

## Open questions for the owner
1. Should NPC overrides hard-replace computed values (legacy) or add on top of item effects, and should players see a "GM-modified" indicator?
2. Do direct GM level edits grant/revoke point rewards (current code) or never (original changelog)? How is debt shown?
3. Is Quick the default NPC mode, and per-actor flag only or also a world/prototype default?
4. Should non-GM owners of an NPC (companions) get any override tools, and is server-side enforcement required?
5. Is the autoclicker limiter a required v2 feature, and at what thresholds?
6. Which UI state must survive reload (tab, scroll, position, portrait mode), and per client or synced?
7. Should the player sheet default for `character` (legacy: not default)?
8. Is the NPC Drop table/corpse recovery part of the sheets slice in v2 or a separate one?
