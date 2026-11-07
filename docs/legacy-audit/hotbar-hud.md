# Legacy audit: Custom hotbar and token resource HUD

Legacy root: `buxaframework legacy/`. Low trust. Findings are behavior only. Paths are relative to that root.
Files read: `scripts/apps/hotbar*.js`, `scripts/core/hotbar-state.js`, `scripts/core/resource-hud*.js`, `scripts/integrations/token-resource-hud.js`, the hotbar-relevant parts of `scripts/core/item-use-runtime.js`, `styles/163-hotbar.css` (skimmed), `styles/143-token-resource-hud.css` (not read), AUDIT/CHANGELOG notes. The `tests/hotbar-*`, `resource-hud-*` and `token-resource-hud-*` files were not read (see Open questions). There is no hotbar template file; the DOM is built imperatively.

## Purpose
- A per-client, actor-scoped shortcut bar. It hides Foundry's `#hotbar` and replaces it with a Buxa hotbar. The bar has two resource orbs, tabbed pages of item shortcuts and an attribute-roll drawer. GMs link it to a token.
- Shortcuts are references (Item ids) only. They never copy, move, equip or delete Items.
- A separate feature draws per-resource bars as PIXI children of each Token. Settings are stored per Actor, per resource. The bars scale against canvas zoom.

## Behaviors
**Hotbar shell** (`apps/hotbar.js`, `apps/hotbar-view.js`)
- State has `enabled=false` by default. When off, a small wand toggle button sits left of the native hotbar (re-anchored on window resize; CSS fallback position if the native hotbar is absent).
- When on, `body.buxa-hotbar-active` hides `#hotbar` and the Buxa section is mounted on `body`. The back arrow in the rail turns it off again.
- Render is rAF-coalesced and rebuilds the whole DOM each time. It is triggered by the setting `onChange` and by hooks canvasReady, updateActor, createItem, updateItem, deleteItem, deleteActor.
- A render is skipped entirely while a slot drag is active.
- Layout: orb | center | orb. Center holds a top rail (back, lock, gear), the collapsible attribute drawer, the slot board, a tab strip and, for GMs only, a SELECT crosshair button.
- With no resolved actor, an overlay says to select a token (GM) or assign a character (player).
- Accent color is user-chosen. The container takes rarity theming from the actor's highest equipped rarity.

**Actor resolution** (`apps/hotbar-actor.js`)
- Players: `user.character` if owned. Otherwise, if the user owns exactly one character or npc actor, use it. Otherwise null.
- GMs: the saved activeTokenId, but only if the saved scene id equals the current scene and the token actor is owned. Then the saved activeActorId. Then `user.character`. Otherwise null.
- The GM picker (`apps/hotbar-token-selection.js`) is a one-shot mode. It hit-tests PIXI token bounds from the canvas pointer and ignores control/selection state.
  - Left click on a token selects it and stores actor id, token id and scene id.
  - A click on empty space stays in the mode. Escape or canvas teardown cancels it.
  - Only owned, visible, non-destroyed tokens are hit.
- Toggling the hotbar off cancels the picker.

**Slots**
- Slot count is rows times columns. Rows 1-4, columns 4-14 (max 56).
- A slot holds an item id string or null.
- Rendered cases:
  - Existing item: art, quantity badge if above 1, remaining uses if limits are enabled, greyed if exhausted, rarity border.
  - Dangling id: broken-link icon. Right-click clears it (unless locked).
  - Empty slot on a single-row bar: a digit label 1..9,0 for the first 10 slots only.
- Click on an item runs `activateHotbarItem` (`apps/hotbar-item-actions.js`):
  1. If the item has a revealed dice rule with `chatRoll`, roll it.
  2. Else if it has resource effects or limits enabled, run `useItemWithoutDice` (posts an "ITEM USED" chat card).
  3. Else open the item sheet.
- Click is suppressed for 300ms after a drag ends. A per-`actor:item` in-flight set blocks double activation and survives re-renders. It drives the `is-activating` pulse (400ms).
- Right-click on an item opens the shared inventory context menu in hotbar mode. Drop/equip/unequip are hidden; "Remove shortcut" is present unless locked.
- Drag within the bar moves or swaps. It works across tabs because the drag payload carries the source tab. Cross-actor sources are rejected.
- Drops accepted: the internal slot MIME type, an inventory item-id MIME type, or Foundry `text/plain` JSON whose uuid starts with `<actor.uuid>.Item.` (never world items).
- The inventory pointer-drop controller calls `assignInventoryHotbarDrop`, which hit-tests the slot under the pointer.
- "Add to hotbar" from a context menu puts the item in the first free slot of the ACTIVE tab (or reuses its existing slot index). It force-enables the hotbar.
  - It warns when the tab is full or the bar is locked.
  - A non-GM can only add for their linked actor.
  - A GM adding while no actor is linked silently sets activeActorId.
- Lock blocks assign, remove, drag and context-menu removal. Item use and layout editing stay allowed.

**Tabs**
- 1 to 12 tabs. Defaults "1", "2", "3". Names at most 24 characters. Ids are `tab-N` with the smallest free N.
- A tab switch plays a 155ms slide-out via WAAPI, then writes `activeTab`, then the new render plays a slide-in (direction by index). The switch is gated by a `tabSwitching` flag, so rapid clicks are dropped, not queued. Reduced motion skips the exit animation.
- Tab add/remove/rename only happens in the config dialog.

**Config dialog** (`apps/hotbar-config-dialog.js`)
- A custom overlay (not an Application), singleton per document, closed by Escape.
- Fields: rows, columns, accent color, tab names, add and delete tab, per-orb resource select and "show value".
- Deleting a populated tab asks for confirmation ("Items themselves are not deleted").
- Save sends the draft plus a baseline (state when the dialog opened) to `mergeHotbarConfiguration`. Only appearance, orbs and the tab set are merged into the LIVE state.
  - Tabs created elsewhere while the dialog was open are kept.
  - Tabs the dialog knew about and removed stay removed.
  - Bindings of removed tabs are deleted.

**Orbs**
- Two orbs. Each shows a liquid fill (height transition 620ms), waves and bubbles, a rarity-crest rim and an optional numeric value.
- The label is engraved on an SVG text path along the lower rim, uppercased and truncated to 22 characters.
- Resource choice: the configured id. If blank, orb 0 defaults to the first configured resource and orb 1 to the second.
- Fill percent is current/max clamped to 0-100 (0 if max is not above 0). Tooltip reads `label: cur / max`. Fallback colors are red and violet. With no actor the orb is empty.

**Attribute drawer** (`apps/hotbar-attributes.js`)
- Collapsed by default. Open state lives only in controller memory (resets on reload).
- The toggle is a chevron attached to the top rail. The drawer node stays mounted while closed, is `inert` and aria-hidden when closed, and animates via CSS transitions. The toggle mutates the DOM in place and does not re-render.
- One tile per configured attribute: abbreviation (initials of multi-word labels up to 4 characters, else first 3 letters), signed modifier and `Nd20`. Color follows the rebirth tier. Tile is disabled if the actor is not owned.
- Left click rolls normal. Right click opens a small Advantage/Disadvantage menu clamped to the viewport, closed by outside pointer or Escape.
- Columns are balanced: `ceil(n / ceil(n / 8))`, so at most 8 per row.

**Serialized writes** (`apps/hotbar.js`)
- All mutations go through `saveHotbarState`. It normalizes, sets `pendingState` (reads see it immediately; UI repaints optimistically), and queues.
- Only one `game.settings.set` is in flight. Everything queued behind it collapses to the latest snapshot, and all waiters resolve with that latest state.
- The setting scope is client, so there are no cross-user races. Races are intra-client only.

## Invariants
- Item documents are never mutated by hotbar operations. References only.
- Bindings are keyed by actor uuid (fallback id), then tab id, then a slot array. Slot references are never cross-actor.
- Every read goes through the normalizer. It repairs tabs (dedupe, cap 12, minimum 1), clamps rows and columns, and ignores blank, boolean or non-numeric rows/columns (an old bug shrank 10 slots to 4). It validates activeTab and hex colors, caps slot arrays at 56 entries and id length, and drops bindings for tabs that no longer exist.
- Bindings are stored for up to 56 slots even when the visible grid is smaller. Shrinking rows or columns hides slots but keeps data.
- A pending write is never read as stale: `getHotbarState` returns `pendingState ?? setting`.
- An item can appear on several tabs or slots. "Add" is a no-op if it is already on any tab. "Remove" clears all locations.
- Slot-to-slot moves require the source slot to still contain the dragged id (stale-drag guard) and swap with the target.
- Players can only edit their own linked actor's shortcuts. GMs can edit any owned actor.
- Prototype pollution is guarded: records are null-prototype objects and lookups use hasOwn.

## Edge cases
- Dangling item ids render as a "missing" slot and can be cleared by right-click. They are never auto-pruned.
- GM token linked on scene A, then GM changes to scene B: the token id no longer matches the scene, so resolution falls through to activeActorId (the actor, not the token). The hotbar usually survives.
- A dropped uuid from a different actor, a world item or a compendium item is silently ignored.
- Item moved into a container or storage: the id stays on the actor, so the shortcut stays. There is no equipped or accessible check.
- Dragging while a render is requested: the render is skipped, and dragend triggers one. 300ms click suppression after dragend.
- Reduced motion disables orb waves and bubbles, activation pulse, drawer transition, tab slide and entry animation.
- A malformed item rule must not break rendering: `itemUseState` is wrapped in try/catch in the view.
- Binding scan cap is 10,000 actors; actor ids over 150 characters are discarded.
- Tab ids are sanitized to `[A-Za-z0-9_-]`, 64 characters. Tab names are not sanitized but are set via textContent, so they are safe.

## Data shapes
**Client setting** `<MODULE_ID>.hotbarConfiguration` (scope client, `config:false`, type Object):
```
{ enabled, locked, rows 1-4, columns 4-14, color '#rrggbb',
  activeTab, activeActorId, activeTokenId, activeSceneId,
  tabs: [{id, name<=24}]           (1-12),
  orbs: [{resourceId, showNumber}, {...}]  (always 2),
  bindings: { [actorUuidOrId]: { [tabId]: (itemId|null)[] <=56 } } }
```
`activeActorId` is a bare id while bindings use the uuid. Mixed id conventions.

**Actor flag** `flags.<MODULE_ID>.resourceHud.<resourceId>` (per Actor, per resource; id regex `^[a-zA-Z0-9_-]{1,128}$`):
```
{ enabled=false, style: sao|classic|vertical ('ring' is read as classic),
  position: top|bottom|left|right (default top; vertical default right),
  visibility: owner|everyone|selected (default everyone), viewers: userId[] (<=500),
  showValue=true, showMax=true, showLabel=false,
  valuePosition: inside|above|below|left|right,
  scale 0.5-2.5 (1), thickness 4-28 (11), opacity 0.2-1 (.96),
  offsetX/offsetY -250..250 (0), color '#rrggbb' (fallback resource color, then #58bdec) }
```
**Item flag** `flags.<MODULE_ID>.itemUsage` is read for uses and exhausted state. Item rules (dice, limits, resourceEffects) come from `getItemRules`.
**Drag payloads:** the custom hotbar MIME `{actorId, tabId, index, itemId}`, an item-id MIME, and Foundry `{type:'Item', uuid}` JSON in text/plain.

## Token resource HUD behavior
- It is a PIXI Container child of the Token (Foundry handles position, visibility and animation). Non-interactive, `zIndex` 9999, no ticker.
- It rebuilds only when a signature (token size plus resource values and settings) changes. Hooks: drawToken, refreshToken (size change only), updateActor, updateToken, canvasReady. Torn down on destroyToken and canvasTearDown.
- Zoom: only the container scale changes, on canvas zoom change (pan-only events ignored). The pivot is the token center to avoid drift.
  - Factor = `zoom^-0.58`, clamped 0.55-2.35, and further capped by a pixel budget of min(380px, 31% of viewport width) divided by (estimated bar width times zoom). Zoom itself is clamped to 0.05-8.
- Layout planner (`core/resource-hud-layout.js`): groups entries by `vertical:<side>` or `horizontal:<position>` and stacks them with an offset.
  - Advance per entry: thickness*scale+20 for vertical, max(25, thickness*scale+17) for horizontal.
  - Vertical `top` and `left` map to the left side; the others map to the right.
  - Horizontal bar width is `clamp(token.w * (sao 1.5 | classic 1.15), 90, 330) * scale`. Vertical bar height is `clamp(token.h*.85, 45, 220) * scale`.
- Visibility per entry: GM always sees it; `everyone` is visible to all; `selected` uses the viewer list; `owner` requires owner permission. Hidden tokens inherit Foundry's visibility (no extra objects).
- Appear animation: a 0.22s alpha fade via gsap if present (one-shot).
- Saves: `saveResourceHudBatch` writes all changed resources in one actor update and skips no-ops (except when retiring the old radial style).

## Known bugs
From code and notes. Nothing here was run.
1. **No number-key activation.** Empty slots show digits 1-9,0 as if they were keybinds, but the hotbar files have no key handlers (keydown is only used for Escape). Either an unimplemented feature or a misleading label.
2. **Failed write silently reverts.** On `settings.set` failure, waiters reject but `pendingState` is cleared in `finally` and the UI repaints from the old setting. Optimistic state vanishes; rapid-click intermediate changes are lost with it.
3. **All waiters get the last snapshot.** A coalesced earlier caller's promise resolves with a later state, so a caller cannot tell whether its own change survived.
4. **Stale closure state in slot handlers.** Handlers use `state.activeTab` and `state.locked` captured at render but `this.state` as the base. A write between render and click can assign to the wrong tab or ignore a new lock. The window is small (rAF) but real.
5. **`changeTab` drops rapid clicks** (the `tabSwitching` flag). The 155ms exit animation and the write are both awaited, so tab clicks in that period are ignored.
6. **Config merge is last-writer-wins for rows, columns, color and orbs.** Only tabs are merged. The active tab can flip if a new tab was created elsewhere (the `choseNewTab` branch).
7. **Index reflow on column change.** Slots are stored linearly. Changing columns from 10 to 8 moves items to different visual positions, and shrinking hides the tail. Not documented, not undoable.
8. **Normalization always writes exactly two orbs**, so extra orb data is dropped and missing data defaults to blank.
9. **Mixed ids.** `activeActorId` is an id while bindings use `actor.uuid || actor.id`. Unlinked token actors have synthetic uuids, so their shortcuts are keyed to that token and orphaned when it is deleted.
10. **No pruning of bindings for deleted actors.** They accumulate up to the 10k scan cap. Note N042 (150 actors dropped) is only "partially mitigated".
11. **Attribute rolls are fire-and-forget** (N050). Rejections can escape without a toast. Open at 0.17.15.
12. **Combat shortcuts depend on each client's local hotbar** (N003, open). GM and player see different ability buttons for the same combatant, because the setting is client-scoped.
13. **Native toggle accessibility** (N094) never tested with modals or chat focus.
14. **HUD zoom/position has no integrated browser test** (N107): 0.5-3x, gridless, hidden tokens and high DPI were never checked.
15. `estimateResourceHudWidth` is a heuristic that does not match the drawn geometry exactly (vertical uses thickness*scale+75). The planner offsets are token-local pixels while the container is zoom-scaled, so stacking spacing is approximate.
16. Past fixes worth keeping as regression cases: blank or boolean column values shrinking the grid; malformed prefixes in tabs/bindings truncating good data; config dialog erasing tabs created elsewhere; context-menu authorization gaps; item re-activation during a pending use; one settings write per click.

## UI states and motion
- **Hotbar:** off (toggle visible), entering (240ms fade-up, only when newly mounted), idle, selecting (pulsing border 800ms alternate, "CLICK TOKEN" label), locked (lock icon in accent color), empty-actor overlay, dragging (`is-dragging`; drop target `is-drop-target`), activating (400ms brightness flash in rarity color), exhausted (grayscale), missing (broken-link icon).
- **Tabs:** active tab has an accent underline (scaleX, 250ms). Board slides 155ms out and 240ms in.
- **Orbs:** fill height 620ms, waves 4.6s infinite alternate, bubbles rising, optional number.
- **Drawer:** 380ms slide, chevron rotates 260ms, contents fade with a delay, `inert` when closed. Attribute tile roll flash is about 400ms.
- **Layering:** native toggle z 85, hotbar 90, config overlay 500, attribute menu 501.
- Each animated piece has a `prefers-reduced-motion` override.
- **Token HUD:** one-shot 220ms fade-in (gsap, optional). No permanent animation.

## What I'd do differently
- Replace full-DOM re-render and manual listeners with a component (ApplicationV2 or a small reactive view). Keep keyed slot nodes so drags and animations never fight a rebuild.
- Use a single write pipeline with per-action reducers applied to the latest state in a queue. Return per-action results and roll back the optimistic state on failure with a clear message.
- Resolve slot actions against fresh state at click time, not a render-time closure.
- Migrate once on load with a schema version. Store the grid as a sparse map keyed by tab and slot, so changing columns does not reflow items.
- Decide on number-key bindings and implement them (or remove the digits). Make the bar keyboard accessible (roving focus, aria roles for tabs and slots).
- Key bindings by actor uuid consistently, prune deleted actors, and handle unlinked token actors on purpose.
- Make tab switching latest-wins instead of dropping clicks, and skip the exit animation when interrupted.
- If combat needs shared shortcuts (N003), use one authoritative source. Per-client storage conflicts with that.
- Treat the HUD as a pure function of (token, resources, zoom). `barGeometry`, the planner and the width estimate should share one geometry model.
- Honor reduced motion in the HUD fade as well (gsap ignores it today).
- Move drag payload parsing into one tested module with a strict schema.

## Open questions for the owner
1. Should shortcuts stay per-client (setting), or become per-user/per-actor data so GMs and players see the same bar (this also fixes combat issue N003)? What about syncing across devices?
2. Are number keys 1-0 (and tab-switch keys) meant to work? How should they interact with Foundry's own key bindings and macros?
3. Which resource-HUD behaviors are contractual: the three styles, the per-viewer visibility modes, and the zoom constants (-0.58 exponent, 0.55-2.35 clamp, 31% width budget)? Should the removed "ring" style stay readable?
4. What should happen to shortcuts for unlinked token actors, deleted actors, and items moved into containers or storage (keep, grey out, or auto-clean)?
5. Should resizing the grid preserve visual positions or only linear order? Should hidden slots be recoverable?
6. Keep a toggle to Foundry's native hotbar in v2, or remove it?
7. I did not read `tests/`. Which assertions there encode intended behavior (drawer layering, rarity visuals, and so on) that should be treated as requirements?
