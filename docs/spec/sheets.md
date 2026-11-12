# Spec: Sheets (player sheet, NPC sheets, GM overrides)

Status: draft for owner review. Sources: legacy-audit/sheets.md, FEATURE_MATRIX owner answers 11 and 12, handoff-intent, progression.md.

## Goal
A player sheet that is fast, stable and shows the right page on first paint, and NPC sheets in two modes (Quick by default, Visual) that reuse the same inventory, equipment and item systems. The GM can override NPC values and edit levels directly, with every GM-only rule enforced on the server side, not just hidden in the UI.

## Scope
In: player sheet pages, NPC Quick and Visual, creation presets, NPC settings, player settings, actor config (linked players), GM overrides, direct level edits, portrait, remembered sheet state, window resize, sheet registration.
Out: inventory/equipment engines, progression math (progression.md), NPC drop table and loot (death and loot spec), hotbar, item rules.

## Requirements

### Registration and creation
- R1. Sheets register through one registration module that always uses the correct receiver for Foundry's registration call. A startup smoke test registers all sheets against a stub that enforces this.
- R2. Player sheet applies to the `character` type (and other configured types). NPC sheets apply to `npc` and are the default for `npc` regardless of the player-sheet default setting. No catch-all, untyped registration.
- R3. Creating an actor offers three presets: Player, NPC Visual, NPC Quick. Each sets type, sheet and mode at creation. An unknown preset is an error shown to the user.
- R4. Whether the Buxa player sheet is the default for `character` is open.

### Player sheet pages
- R5. Pages: Basic, Stats, Inventory (Equipment is part of Inventory). Basic holds portrait, identity, progression, resources and attributes; Stats holds other stats and proficiencies; Inventory holds equipment layout, conditions/effects strip, sort controls and the inventory board. The first tab's label is configurable.
- R6. The active page is part of the first render: the sheet never opens on one page and flashes to another. A re-render never changes the active page.
- R7. Remembered per user and actor: active page, window position and size, scroll position, portrait mode. It is restored once on open. Scroll is saved on a debounce (not only at special call sites). Failure to save shows a quiet notice, not silence.
- R8. Remembered sheet state is stored per user, versioned, bounded in size, and never delays other sheets' saves (no single global queue).
- R9. Partial renders: switching pages, typing in fields, or changing a value updates only what changed.
- R10. Portrait: owner can pick an image; toggle between full-body and token image; an empty source changes nothing.
- R11. The sheet is resizable with a minimum size, by pointer and keyboard, with no leaked listeners.
- R12. Attribute cards (Visual/player): roll button, name, modifier, value, +/- , lock, collapse, rebirth gate, sources. Value-click opens additive entry (progression.md R18).
- R13. All text is localized; no mixed languages.

### Header fields (added 2026-11-07, legacy Layout Config "Fields")
- R39. The GM defines a list of header fields on the player sheet: label and width (2–12 of a 12-column row), order by drag. The actor name field is always present and cannot be removed. Owners type into the fields; values are stored per actor.
- R40. Adding, renaming, reordering or removing a field never loses other fields' values; a removed field's value is kept (hidden) until the actor is cleaned up by the GM.

### Legacy gap additions (2026-11-08, GAPS §A)
- R41. The name header field's label and width can be edited; only removal is blocked. Defaults: name width 12, new field width 6.
- R42. Attribute rows can be reordered by drag; order, lock and collapse are per user and per actor (UI state, R7). Lock means the row cannot be dragged or collapsed; it never blocks spending.
- R43. Portrait right-click opens a two-image picker: full body (sheet and combat carousel) and token (written to the prototype token and this scene's tokens of the actor).
- R44. Breakdown panels: one open at a time, Escape closes, clicking the name or heading opens it; available for attributes, resources and proficiencies.
- R45. Master "SVG icons" switch (world): off hides every entry icon and the portrait toggle shows BODY / TOKEN text. Picking an icon ticks that entry's icon box automatically; the picker has "None".
- R46. The sheet refuses new changes after 5 pending writes with a "Too many pending changes" notice (R38).
- R47. Linking players sets ownership: linked non-GM users become Owner; other non-GM users and the default become None; linking a GM changes nothing; nobody linked = GM-only. Player Settings has a GM-only Link section with online/offline badges. A summary is shown before ownership changes.

### Player settings, linking
- R14. Player Settings (per actor) configure each resource's HUD: enabled, style, position, value placement, visibility (everyone, owner, selected users). Link-players window is GM-only and lists all users.
- R15. Settings windows use explicit field reading and surface validation errors; one failed field never blocks the others silently.

### NPC modes
- R16. NPC mode (Quick or Visual) is stored per actor. Default is Quick. A missing or unknown value reads as Quick. Non-NPC actors are always Visual-style. Only GM can change mode; mode is a presentation property of one sheet, not two implementations.
- R17. Quick: dense and compact. No Stats page; proficiencies and other stats appear on Basic. Attributes are compact tiles (roll die, abbreviated name, modifier, value, lock). Level, points and modifier are shown regardless of world toggles. Decorative animation and rarity treatment are reduced. No level-up or rebirth FX.
- R18. Visual: same layout and controls as the player sheet.
- R19. Both NPC modes reuse the player's inventory, equipment and item code. GM additionally sees the NPC drop section (details in the death and loot spec).
- R20. Changing mode re-renders the sheet and open settings window and keeps the active page valid (Stats falls back to Basic when switching to Quick).

### NPC settings
- R21. NPC Settings (GM): Quick/Visual switch, drop slot capacity (1 to 200, refused if smaller than current table), drop resource (limited to configured resources). Invalid input reverts and explains.

### GM overrides
- R22. The GM can override, per NPC attribute: value, modifier, dice count. Each override replaces the computed result (owner answer 12): item bonuses, rebirth caps and other computed parts no longer apply to that field.
- R23. Overrides affect real rolls and all derived displays, breakdowns and hotbar tiles. Overrides never change invested points, resource pools, equipment or inventory.
- R24. Valid ranges: value 0 to 999999, modifier -99999 to 99999, dice 1 to 100. A blank field clears that override. Zero is valid. Any invalid field rejects the whole save with a message naming the field; typing an invalid value is never silently ignored on read.
- R25. A field with an active override shows a "modified" marker to the GM only. Players never see the marker or learn an override exists (a player sees only the resulting number). Marker has a one-click clear.
- R26. With an override active, +/- buttons on that attribute are disabled or labelled so they cannot change hidden invested values while the display shows the override.
- R27. Right-click on attribute value, level, attribute points or proficiency points opens the edit form for GM only; it does not block other context menus on elements it does not edit, and it always opens or shows an error.
- R28. Dice override max 100 applies to the final count including advantage, and the roll menu respects it.

### Direct level edits (NPC)
- R29. A GM direct level edit uses the progression ledger: raising the level awards the points for each crossed level; lowering it retracts those awards and refunds spends per progression.md R13-R14 (owner answer 3). Same level is a no-op.
- R30. NPC level edits are one atomic change. Results over 999999 or invalid numbers reject the whole change.
- R31. Direct edit of a point pool is recorded as a GM award or adjustment in the ledger with a note; it does not hide a debt.
- R32. Oscillating the level never produces free points (progression.md I2).
- R33. How retracted points that were already spent are shown (preview of reductions) follows progression.md; for NPCs it may auto-apply the default order when the GM confirms.

### Server-side enforcement
- R34. Rules that are GM-only (mode, overrides, level and point edits, drop settings, linking, reveal, GM award) are enforced in a pre-update guard on the document, not only in the UI. A non-GM client's attempt to write those fields is refused and reported. The guard must also hold for macros and other modules.
- R35. Non-GM owners of an NPC (for example a companion) get no override tools unless the owner decides otherwise (open).
- R36. Buxa's own writes are marked so its own hooks can tell them apart from user edits, and all writes go through the write gateway.
- R37. Secret data (ADR 0003) is never part of the sheet context sent to a non-GM client; overrides and their markers are likewise absent for players.

### Interaction safety
- R38. Rapid clicks never silently drop or duplicate an action. If an action is already running for that control it shows a busy state. Whether a click-rate limiter exists at all is open; if it does, it shows a cooldown notice and thresholds are configurable.

### Legacy gap additions, second pass (2026-11-08, docs/legacy-audit/GAPS-2-2026-11-08.md)
- R48. Click safety (closes R38's open question): up to 4 clicks per control in 1.3 s and 12 per sheet in 0.85 s; then a 950 ms cooldown that extends while clicking continues, with a quiet notice; resets after 5 s idle; header controls exempt. Limits are world settings.
- R49. One resize grip (pointer and arrow keys, minimum 320 × 260) on every resizable Buxa window, not only sheets.
- R50. Actor types left empty means automatic: character (or the only actor type there is); NPC is always included.
- R51. Remembered sheet state is per browser (client), keyed by world, user and actor, capped at 750 actors (oldest dropped) (decision E7, accepted 2026-11-08).
- R52. Player Settings closes after a successful save; on failure it stays open, names the problem and re-enables Save.
- R53. A new actor gets its Buxa state when created (active GM). Renaming an actor renames its tokens. Deleting an actor removes its remembered UI state.
- R54. (Changed 2026-11-12, owner-approved board m5/EffectSheet.) An item of kind Effect always opens the Buxa effect sheet by itself; there is no second Item sheet choice to pick.

## Invariants (become tests)
- I1. First HTML of a sheet already has the correct active page; re-render never changes it.
- I2. Quick NPC never shows or restores the Stats page, and never triggers scene FX.
- I3. A non-GM write to any GM-only field is refused by the document guard for every entry path.
- I4. Override on field X changes resolved value of X and nothing in the ledger or inventory; clearing restores the computed value exactly.
- I5. An override marker is never present in any payload to a non-GM client.
- I6. Missing or invalid NPC mode resolves to Quick.
- I7. NPC level up/down sequences obey progression I1-I3.
- I8. Registration test passes with a receiver-enforcing stub.
- I9. Remembered state size is bounded and stale entries are evicted without affecting others.

## Edge cases
- Actor type configured but missing from data models: reported, not silently dropped.
- Config with only `npc`: no player sheet registered (reported).
- Portrait toggle with missing image: unchanged.
- Override of 0 (valid) vs blank (clear).
- Dice override 100 plus advantage.
- Shrinking drop capacity below table length is refused.
- Switching mode while a settings window is open.
- Unnamed actor title: localized default, not a hardcoded language.
- Sheet opened by a user who loses ownership while open.
- Unlinked token actors with overrides: stored with that token's actor.
- Hammering buttons on a heavy NPC.
- Two GMs editing one NPC override at once (revision conflict is reported).

## Data that must persist
- Per actor: NPC mode (versioned), attribute overrides (value, modifier, dice, blank = none), linked users, drop capacity and drop resource, setup flags, schema version. Level and ledger belong to progression.
- Per user and actor: sheet state (page, position, size, scroll, portrait mode), bounded and versioned.
- World: sheet configuration (target types, default behavior, first-tab label, resources display).

## UI states
- Shell: header tabs, gear button, resizable window, minimized, narrow window.
- Basic page (player/Visual): portrait card with toggle, identity, progression card, resources card, attributes card. Quick: compact tiles, stats card appended.
- Stats page: other stats, proficiencies.
- Inventory page: equipment, conditions strip, sort controls, board, drop section for GM on NPC.
- GM overrides: modified marker (GM only), clear control, edit form (value, modifier, dice, current computed and saved override shown), disabled +/- when overridden, validation error.
- Overlays: roll menu, breakdown, tooltip, context menu, effect HUD, FX.
- Settings windows: Player Settings, NPC Settings, Actor Config (link players), image picker.
- Creation dialog with the three presets.
- Busy, error, read-only (not owner) states; reduced motion.

## Legacy bugs this must not repeat
- Unbound registration call crashing all sheets; NPC state init skipped for some type configs; catch-all registration.
- GM-only rules enforced in the UI and core functions only, with no document-level guard.
- Overrides silently dropped on read when invalid, and silently dropping item bonuses with no marker.
- +/- on an overridden Visual NPC changing hidden invested values.
- Panels hidden after render (page flash); sheet flashing back to Basic while on Inventory.
- Scroll persisted only at some call sites; tab-persist failures only logged; one global queue for all UI-state writes.
- NPC right-click handler blocking other context menus even if the editor failed.
- Level edits keeping points on level-down (and the contradiction on whether GM edits grant points).
- Click limiter false positives and silently dropped actions.
- Mixed Portuguese and English strings.

## Open questions (not settled by owner answers)
1. Is the Buxa player sheet the default for `character`?
2. Should non-GM owners of an NPC (companions) get any override tools?
3. Is a click-rate limiter wanted at all; if so, thresholds?
4. Which sheet state must survive reload and be synced across a user's devices (page, scroll, position, portrait mode)?
5. Can a world or prototype default set new-NPC mode, or is it only per actor (Quick default)?
6. Is the NPC drop table and corpse recovery specified here or only in the death and loot spec (assumed: death and loot spec)?
7. Does a modified marker also show on resource or level overrides, or only on attribute fields?
