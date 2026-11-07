# Buxa Framework

The visual language of Buxa Framework, a Foundry VTT module for dnd5e that adds item grids, equipment, progression, a hotbar and scene loot. Everything Buxa draws sits inside Foundry next to dnd5e's own windows, so it has to look deliberate, dense and readable at small sizes, and never fight the game canvas behind it.

This system is the single source for the module's CSS tokens. The code mirrors `tokens.json` as `--bxf-<token-name>` custom properties in `src/ui/styles/tokens.css`. A token changes in both places in the same commit.

## Content fundamentals

- Short, concrete labels a player recognizes: "Inventory", "Equip", "Loot". No system words like "placement" or "flag".
- Numbers are the content. Point balances, modifiers and dice are set in `stat-number` and never truncated.
- Show only actions that apply right now. A shortcut shows "Remove Shortcut" or "Add to Hotbar", never both, and never Drop or Equip.
- Rarity is shown by color and effect, never by also writing the rarity word next to the name.
- Errors say what happened and what to do: "No GM is online. Looting needs an active GM."

## Visual foundations

- **Ground:** dark navy to near-black (`surface-0` to `surface-3`). Panels are `surface-1`; anything you can hover or drop on is `surface-2`.
- **Square edges.** `radius-0` everywhere. `radius-1` only on text inputs and tooltips, `radius-orb` only on resource orbs.
- **Metal framing, thin.** A 1px `line-strong` border plus `shadow-bevel` makes a frame. No thick borders, no ornamental corners, no wide empty margins.
- **Density.** Spacing steps are small (`space-1` 2px to `space-6` 24px). Cells sit `space-1` apart.
- **One accent.** `accent` gold marks the active tab, balances and the primary action. It is never used as a rarity color.
- **States** use `valid`, `invalid` and `warning`, always together with a shape cue (outline style or icon), so they never rely on hue alone.
- **Effects sit behind the art.** Glows, beams and rarity backgrounds render underneath item artwork and never cover it or block dragging.

## Typography

- `display` (Barlow Condensed) for window titles, section headers, stat numbers and FX banners. Uppercase labels get letter spacing.
- `sans` (Barlow) for body text, labels and item names.
- Digits use tabular figures wherever values line up.

## Rarities

Twelve tiers, fixed in code (ADR 0002), lowest to highest: junk, common, uncommon, rare, epic, legendary, mythical, relic, masterwork, secret, divine, special. Each tier owns a complete, distinct treatment: inventory border, item sheet header, loot beam and pickup effect. Tiers from mythical up animate.

Rules:
- The tier's color is applied to the element **before it is inserted** into the page, including the drag ghost, so the first frame is already correct (the legacy flashed red on pickup).
- The rarity outline follows the item's true shape perimeter, with no seams between cells.
- `masterwork` and `special` are red like `invalid`. They always carry their ornament, so a rare item never looks like an illegal drop.
- `secret` is nearly the ground color and is always drawn with `rarity-secret-edge`.

## Motion

Durations: 120ms for hover, 180ms for panels and tabs, 600ms for one-off FX. Easing is ease-out for entrances and ease-in for exits. Hotbar tabs slide sideways. The attribute tray rises from behind the hotbar and returns behind it. Numbers update in place without replaying entrance animations. With `prefers-reduced-motion`, slides become instant and loops stop at a still frame.

## Iconography

Line icons at 16px and 20px in `metal`, switching to `ink` on hover. Game-icons.net art is used for item artwork only, never as UI icons. No emoji.
