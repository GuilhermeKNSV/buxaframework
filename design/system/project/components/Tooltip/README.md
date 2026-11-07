# Tooltip

Hover information on `surface-2` with a `line-strong` border, `radius-1` and `shadow-window`; max 240px wide.

- **Item tooltip:** name in its rarity color (no rarity word), a `caption` meta line (type · slot · size), a `line` rule, then label/value rows; bonuses in `valid`, penalties in `invalid`.
- **Simple tooltip:** one short line, e.g. a control's name and shortcut.
- Appears after 300ms hover, instantly on keyboard focus; never covers the cursor or the item being dragged; hidden during drag.
