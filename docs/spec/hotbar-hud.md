# Spec: Custom hotbar and token resource HUD

Status: draft for owner approval. Sources: legacy-audit/hotbar-hud.md, FEATURE_MATRIX owner answer 6, handoff-intent, brief 5.1, 6 and 7. Behavior only; no legacy code reused.

## Goal
An optional replacement for the native hotbar: item shortcuts in tabs, two resource orbs, an attribute-roll drawer, and a GM token-select flow. Shortcuts are references to items and never change items. A separate feature draws resource bars on tokens. Everything is stored per user and per actor so every device and every viewer of the same combatant sees the same bar.

## Scope
In: hotbar shell, native toggle, tabs, slots, drag and drop, item activation, lock, config dialog, orbs, attribute drawer, GM select flow, motion, token resource HUD, persistence and write pipeline.
Out: item use rules and roll logic (reused from the item-use pipeline), inventory and context menu internals, combat tracker, resource definitions.

## Requirements
R1. The hotbar is off by default. When off, a compact toggle sits beside the native hotbar. When on, the native hotbar is fully hidden and the toggle restores it. The toggle remains reachable with a modal open or chat focused (to be tested).
R2. Layout: orb, center, orb. The center holds a top rail (back, lock, settings), the collapsible attribute drawer, the slot board, the tab strip, and for GMs a Select button.
R3. With no resolved actor, an overlay tells a GM to select a token and a player to ask for a character.
R4. Actor resolution for players: their assigned character, else their only owned character or NPC actor, else none. For GMs: the actor chosen by the select flow (kept across scenes, see R7), else their assigned character, else none.
R5. Storage scope (owner answer 6): hotbar data is stored on the User, one record per user, holding appearance settings and, per actor, the bindings. Shortcuts are keyed by actor identity consistently (one identity convention). Bindings follow the user across devices. A GM sees and edits the bindings of the actor they are controlling.
R6. Slots are keyed by tab, row and column, never by a linear index. Changing the number of rows or columns never moves an item; shrinking hides slots but keeps their data, and growing shows them again.
R7. GM select flow: pressing Select enters a one-shot mode where a left click on an owned, visible token chooses it. Clicking empty space stays in the mode. Escape, toggling off or canvas teardown cancels it. The mode shows a visible pulsing state and "click token" prompt. The remembered choice survives a scene change by falling back to the actor, not forgetting it.
R8. A slot holds either empty or a reference to an item of that actor. Shortcuts are never copies; using, moving, equipping or deleting inventory items is never caused by hotbar operations.
R9. Slot rendering: existing item (art, quantity badge above 1, remaining uses, exhausted state, rarity border), missing item (clear broken-link state, clearable by the user, never auto-removed), empty. Digit labels appear only if number-key activation exists (see Open questions).
R10. Clicking an item runs the same activation the sheet uses: roll if it has a revealed dice rule, else apply its use effects and post the use card, else open the item. Activation is guarded against double use while one is pending and during the short window after a drag.
R11. Right-click on an item shows the shared item context menu with drop, equip and unequip hidden and "Remove shortcut" present unless locked.
R12. Drag within the bar moves or swaps, across tabs too. Drops accepted: internal slot drag, inventory item drag, and a Foundry item drag belonging to that same actor. Items of other actors, world items and compendium items are rejected with a visible message, not silently ignored.
R13. "Add to hotbar" from a context menu puts the item in the first free slot of the active tab, enables the hotbar if off, and reports a full tab or a locked bar. A non-GM can add only for their own actor. A GM adding with no actor chosen is told so instead of one being picked silently.
R14. Lock blocks assign, remove, drag and context-menu removal. Item use and layout editing stay allowed.
R15. Tabs: 1 to a documented maximum, defaults named 1, 2, 3, names limited in length. Tab add, remove and rename happen in the config dialog. Switching is latest-wins: the last click always ends up active and an interrupted slide animation is skipped. A tab slides sideways (direction by index), respecting reduced motion.
R16. Config dialog: rows, columns, accent color, tab names, add and delete tab, per-orb resource and show-value. Deleting a tab with shortcuts asks for confirmation and states that items are not deleted. Saving applies only the changed fields to the latest stored data, so changes made elsewhere while the dialog was open are not overwritten.
R17. Orbs: two, each showing a resource as a liquid fill with waves and bubbles, a rarity-crest rim, and an optional number. The label follows the lower rim along the circle (never a rectangular tag), uppercased and truncated for length. Fill is current over maximum clamped to 0-100 percent, empty if maximum is not positive. Tooltip shows label, current and maximum. With no actor the orb is empty. Numbers update without replaying entrance animations. An unset orb defaults to the first and second configured resource.
R18. Attribute drawer: collapsed by default, state only in session. A compact tile per configured attribute: abbreviated name, signed modifier, dice, colored by that attribute's rebirth rarity. A small gold arrow attached to the tray top (not rarity-tinted) toggles it. The tray rises from behind the hotbar and returns behind it, occluded by the slots and backplate until clear. The closed drawer is not focusable and is hidden from assistive tech. Tiles are balanced into rows.
R19. Tile left-click rolls normally; right-click opens a small advantage or disadvantage menu kept inside the viewport and closed by outside click or Escape. Rolls use exactly the sheet's roll logic, including NPC overrides. A failed roll shows a visible message. Tiles are disabled for actors the user does not own.
R20. Write pipeline: every change is an action applied in order, to the latest stored data, through one serialized queue. The UI shows the change immediately as pending and marks it visibly. Each action gets its own result. If a write fails, the UI shows a clear error, rolls back only that action and keeps later pending ones, and the user can retry. A pending change is never read as stale and never silently lost.
R21. Slot actions resolve against fresh data at click or drop time, never against data captured at render.
R22. The UI rerenders by updating changed parts; slots and the drag in progress are never rebuilt under the pointer. A drag in progress is never interrupted by a render.
R23. Keyboard: the bar is operable by keyboard with proper roles for tabs and slots, and roving focus.
R24. Combat views that show an actor's shortcuts read the same stored per-actor data, so GM and players see the same ones.
R25. Bindings for deleted actors are removed or flagged on a defined schedule (see Open questions); a shortcut to an item moved into a bag remains valid.
R26. Reduced motion disables waves, bubbles, activation pulse, drawer transition, tab slide and entry animation, and the HUD fade.
R27. Layering is fixed and documented: the native toggle, hotbar, config overlay and attribute menu stack in that order and never cover chat or modals unexpectedly.
R28. Token resource HUD: bars are drawn as children of the token so Foundry controls position, visibility and animation. Non-interactive. Settings are per actor and per resource: enabled (default off), style, side, visibility (owner, everyone, selected viewers), show value, show max, show label, value position, scale, thickness, opacity, offsets, color. Existing styles are listed under Open questions.
R29. The HUD rebuilds only when token size, resource values or its settings change. It is torn down cleanly with the token or canvas.
R30. HUD zoom compensation keeps bars readable from far zoom-out to zoom-in with a pixel budget; the exact constants are re-derived and verified with a browser test across zoom levels, gridless scenes, hidden tokens and high-density screens.
R31. HUD visibility: GMs always see it; hidden tokens inherit Foundry visibility. Layout of several bars on one token is computed by one geometry model shared with drawing.
R32. HUD settings save in one batched update and skip unchanged values.
R33. The HUD fade respects reduced motion.

### Legacy gap additions (2026-11-08, GAPS §A, §E)
R34. Token HUD styles are a firm feature: SAO (angular), classic, vertical. Vertical allows only left or right placement (switching to vertical moves it to the right).
R35. Token HUD options and ranges per resource: scale 0.5-2.5 (default 1), thickness 4-28 (11), opacity 0.2-1 (0.96), x/y offsets ±250, number position inside / above / below / left / right, visibility everyone / owner / selected users (the user list shows only for "selected"). Each section shows a LIVE / OFF badge.
R36. "Remove shortcut" appears in the inventory context menu instead of "Add to hotbar" when the item is bound, and clears it from every tab.
R37. Hotbar metalwork and orb crests follow the actor's highest equipped rarity: D8 (items.md R82). Owner removed this for the sheet on 2026-11-09: confirm with the owner before building it for the hotbar (M8).

### Legacy gap additions, second pass (2026-11-08, docs/legacy-audit/GAPS-2-2026-11-08.md)
R38. Defaults: 3 tabs, 1 row × 10 slots, accent #bc965b. A new tab becomes active and is named by its position; a blank name shows the number; the last tab cannot be deleted.
R39. Hotbar settings dialog: modal; outside click or Escape closes without saving; one at a time; Apply disabled while saving and re-enabled on error; deleting a tab states how many shortcuts it removes.
R40. Orbs may be set to None (decision E1, accepted 2026-11-08); an orb with no resource shows a tooltip pointing to the settings; label up to 22 characters.
R41. Add to hotbar does nothing when the item is already bound (no duplicates) and searches the active tab first, then other tabs.
R42. A missing-item slot clears with one right-click and says so in its tooltip; an empty slot is titled "Shortcut N".
R43. Hovering a slot shows the full item tooltip (items.md tooltip rules; decision E2).
R44. Feedback: rarity flash on use, dragged slot dimmed, drop target outlined, exhausted items greyed, a short click block after a drag; all reduced-motion aware.
R45. The Buxa/native toggle sits beside the native hotbar, follows window resize, and has a fixed fallback when the native bar is absent.
R46. Narrow screens: orbs shrink and the slot board scrolls sideways; the attribute drawer caps its columns.
R47. GM Select: the button names the linked actor; pressing it again cancels; it needs an open scene; the topmost owned visible token wins; it never changes token control or selection.
R48. Actor resolution: remembered token on this scene (its token actor, so unlinked tokens work), then remembered actor, then the assigned character. Auto-link counts character and NPC actors only.
R49. Attribute tray: abbreviation from initials of a multi-word name (up to 4) or the first 3 letters; up to 8 tiles per row; empty state; tile tooltip with dice, modifier and click actions; flash in the attribute colour on roll; tiles without rebirth stay neutral.
R50. Token HUD defaults: style SAO, top (vertical: right), value and max shown, label off, colour from the resource. Default visibility: everyone for player characters, owner and GM for NPCs (decision E3, accepted 2026-11-08). The label never falls back to the character name.
R51. Token HUD layout: horizontal bars on any side, vertical bars fill bottom-up; several bars on one side stack outward; zoom scales around the token centre; panning never rebuilds; one short fade per change. Only owners and the GM change tracking.
R52. Combat Tracker Dock portraits update live when the full-body image changes and stop at once when the addon is switched off.

## Invariants (become tests)
I1. Hotbar operations never create, change or delete an item document (property test over action sequences).
I2. Shrinking then restoring rows or columns returns every shortcut to its original tab, row and column.
I3. Any sequence of rapid actions ends in the state equal to applying them in order, with no lost action.
I4. A failed write leaves the displayed state equal to the stored state plus still-pending actions, with a visible error.
I5. Latest tab click always wins.
I6. Rows, columns and tab limits reject blank, boolean and non-numeric input rather than coercing.
I7. No shortcut ever points to another actor's item.
I8. A render never occurs during an active drag; the drag finishes cleanly.
I9. The same data yields the same bar for a GM and a player of that actor.
I10. A malformed item rule never breaks rendering of the bar.
I11. HUD output is a pure function of token, resources, settings and zoom.
I12. The config dialog save never reverts tabs or fields it did not change.

## Edge cases
- Missing item: shown as missing; clearable; never pruned automatically.
- GM changes scene: remembered actor still resolves.
- Unlinked token actor: their shortcuts need a defined key and an owner-approved lifetime (open question).
- Drop onto the bar of an actor not owned by the user is rejected.
- Number of tabs reaches maximum: Add is disabled with a reason.
- Active tab removed by another session: fall back to a neighbor with a visible note.
- Item moved into a bag, unequipped or exhausted: shortcut stays; exhausted state shows.
- Second device open: edits reach it through the stored data; pending local state stays visible.
- HUD on tokens with extreme sizes or at extreme zoom stays within the pixel budget.

## Data that must persist (conceptual)
- Per user, versioned: hotbar on or off, lock, grid rows and columns, accent color, tab list with names, active tab, two orb choices with show-number, remembered GM-selected actor and token and scene.
- Per user and per actor: for each tab, a sparse set of shortcuts keyed by row and column, each referencing an item identity.
- Per actor and per resource: token HUD settings.
- Not persisted: drawer open state, select mode, pending writes, drag state.

## UI states (for Claude Design)
Hotbar: off with toggle, entering, idle, selecting (pulsing border, prompt), locked, no-actor overlay, dragging with drop target, activating (rarity flash), exhausted, missing, pending change marker, write-failed error with retry, full tab. Tabs: active underline, sliding. Orbs: empty, partial, full, no value, long label, no actor, reduced motion. Drawer: closed, open, tile states, advantage menu, disabled tile. Config dialog: draft, delete-tab confirmation, saving, error. Token HUD: each style and side, multiple bars on one token, zoomed out, zoomed in, hidden, reduced motion.

## Legacy bugs this must not repeat
- Digit labels shown as if they were keybinds with no key handling.
- A failed write silently reverting the bar and discarding intermediate edits; all waiters receiving the last snapshot.
- Stale render-time state used by slot handlers (wrong tab or ignored lock).
- Rapid tab clicks dropped.
- Config dialog overwriting rows, columns, color and orbs set elsewhere.
- Linear slot index reflowing items when columns changed.
- Always exactly two orbs with extra data discarded.
- Mixed actor id conventions; shortcuts orphaned with deleted token actors; unpruned bindings.
- Fire-and-forget attribute rolls that fail silently.
- Combat shortcuts differing between GM and player because storage was per client.
- Whole-DOM rebuilds fighting drags and animations.
- Native toggle accessibility untested; HUD zoom and position never browser-tested; HUD width estimate not matching drawn geometry; HUD fade ignoring reduced motion.
- Rejected drops ignored without telling the user.

## Open questions (not settled by owner answers)
Q1. Should number keys 1 to 0 (and tab-switch keys) activate shortcuts? How should they coexist with Foundry key bindings and macros? Until answered, digits are not shown.
Q2. Which HUD behaviors are contractual: the three styles, the three visibility modes, the zoom constants? Should the retired ring style remain readable?
Q3. Lifetime of shortcuts for unlinked token actors and deleted actors: keep, grey out, or auto-clean after a stated delay?
Q4. Maximums: tabs (legacy 12), rows (1-4), columns (4-14), tab name length.
Q5. Should the hotbar offer an optional "hide missing items" or recovery view for hidden slots after shrinking?
Q6. Should a GM-selected token and scene be stored per user (assumed) or per scene?
Q7. Is one shared record per user within User-document size limits for many actors? To verify in Phase 2.
