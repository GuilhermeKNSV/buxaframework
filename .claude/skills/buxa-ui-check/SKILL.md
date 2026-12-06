---
name: buxa-ui-check
description: Mandatory check before reporting ANY Buxa UI work (templates, CSS, sheets, windows, components) as done. Renders the real template with Foundry's own CSS loaded, runs the layout lint at two widths, and compares screenshots to the approved Claude Design. Use whenever a .hbs or .css file under templates/ or styles/ changed.
---

# Buxa UI check

The owner judges UI by how it looks **in Foundry**. Plain browser previews hid real bugs
(Foundry's default `button` height, `transition: 0.5s`, hover/focus styles; selects stretching;
zero-width boxes). This check exists so those never reach the owner again.

## Rules
1. **Never report UI as done** before this check passes. Say "browser preview with Foundry CSS,
   not Foundry itself" — only the owner can confirm Foundry.
2. Every preview loads Foundry's CSS through `tools/ui-harness.mjs` (`foundryHead`, `foundryWindow`,
   `BODY_CLASSES`). Never write a preview that loads only `styles/buxa.css`.
3. Check at **two widths**: the window's default size and a narrow one (~760px wide).
4. Run the layout lint (`lintLayout`) on every tab/group. Fix every problem; a false alarm gets
   fixed in the lint, not ignored.
5. **Look at the screenshots** yourself (Read the PNGs) and compare with the approved design board
   in `design/`. The lint cannot see wrong colors, empty swatches, wrong highlights or ugly
   spacing: check those by eye, one group at a time.
6. Inside `.bxf .window-content`, never rely on Foundry's defaults for `button`, `select`, `input`,
   `label`: `styles/base.css` resets them; components set exactly what they need (display,
   alignment, size, states).
7. Flex/grid children that hold text get `min-width: 0`; rows that can get narrow wrap
   (`flex-wrap`) or use a container query on the panel; never a fixed multi-column grid
   that cannot shrink.
8. Empty decorative boxes (swatches, bars) need an explicit size: in a column flex with
   `align-items: center` they collapse to zero width.

## Commands
- Item configuration: `node tools/preview-config.mjs` (exit 1 on layout problems)
- Item sheets (12 tiers): `node tools/preview-items.mjs`
- Gives picker and Icons page (board 65): `node tools/preview-gives.mjs`
- GM Shortcut (board 67): `node tools/preview-gm-shortcut.mjs`
- Stack badges on tokens (board 68): `node tools/preview-token-stacks.mjs` (stack editor and cards: `node tools/preview-effects.mjs`)
- KILL, corpse window, drop table and rule dialog: `node tools/preview-kill.mjs`
- Combat pane (sidebar, running and preparing, placing bar): `node tools/preview-combat-pane.mjs`
- Combat carousel (board 38 A, GM and player views): `node tools/preview-carousel.mjs`
- Document and batch editor (board 40 A): `node tools/preview-doc-editor.mjs`
- Sidebar buttons editor (board 41 A): `node tools/preview-sidebar-buttons.mjs`
- Movement ruler label (board 42): `node tools/preview-movement.mjs`
- Looks window, sheet portrait button, token right-click strip (board 43): `node tools/preview-looks.mjs`
- My settings window and its on-screen button (board 46): `node tools/preview-my-settings.mjs`
- Loot drag onto a token, brackets and chip (board 47): `node tools/preview-loot-drag.mjs`
- Item display defaults window: `node tools/preview-item-display.mjs`
- Item tooltip and right-click menu: `node tools/preview-tooltip.mjs` (timing, placement, content)
- Image Library: `node tools/preview-image-library.mjs` (pick, search, empty, upload, folder mode)
- Equipment panel (Inventory tab): `node tools/preview-equipment.mjs` (full, empty, recovery)
- Equipment layout designer: `node tools/preview-equipment-designer.mjs` (slot selected, tab settings + copy mode + error)
- Player sheet (Basic, Stats): `node tools/preview-player.mjs` (exit 1 on layout problems)
- Player Sheet settings (9 sections): `node tools/preview-settings.mjs`
- Scene effects (level-up, rebirth frames): `node tools/preview-fx.mjs`
- Drag-to-reorder (drives a real drag): `node tools/preview-sort.mjs` (exit 1 if the order is wrong)
- Inventory tab (Complex + Simple, driven drag with rotate): `node tools/preview-inventory.mjs`
- Loot beams (Foundry's PIXI): `node tools/preview-beams.mjs`
- Link players dialogs: `node tools/preview-link.mjs`
- Notices (floating pickups, chips, errors): `node tools/preview-notices.mjs`
- Ground item carried over an inventory: `node tools/preview-carry.mjs` (after preview-inventory)
- Inventory drag stress test (fast drags, re-grab mid-drop, turning): `node tools/stress-drag.mjs` (exit 1 on failure). Run after any change to `item-drag.mjs`.
- Effects list + effect editor: `node tools/preview-effects.mjs`
- Ground item name banners (12 rarities, three zoom levels): `node tools/preview-loot-banner.mjs`
- Items, Actors, Scenes directories and folder panels: `node tools/preview-directory.mjs`
- Buxa settings window: `node tools/preview-settings-window.mjs`
- New item / New effect window: `node tools/preview-new-document.mjs`
- Party Sheet Skill trees tab (board 64 section 5: GM cards, assign picker, player view, tree opened, empty): `node tools/preview-party-trees.mjs`
- Zones panel teleport card and the link picker (board 115 B): `node tools/preview-teleport-links.mjs`
- Then: `npm test` and `npm run check`

## New UI surface?
Add a `tools/preview-<surface>.mjs` built on `tools/ui-harness.mjs` with realistic sample data
(long names, empty states, error states), run it at both widths, and add it to the list above.
