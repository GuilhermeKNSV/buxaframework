# Spec: Items (rules, configuration, sheet)

Status: draft for owner review. Sources: legacy-audit/items.md, FEATURE_MATRIX owner answers (2026-11-07), ADR 0001/0002/0003, handoff-intent.

## Goal
Any Foundry item can become a "Buxa item": a GM-authored rules record (rarity, description, dice, stat increases, resource effects, limited uses and recharge, stacking, equip and storage grants) shown on a rarity-themed sheet and used from it with safe, exactly-once resource handling.

## Scope
In: item rules model, 12 fixed rarities, dice, resource effects, uses and recharge, increases, discovery with real secrecy, stacking rules, equip/storage grants (rule data only), item sheet, item configuration UI, tooltip, value breakdown.
Out: inventory/equipment/storage geometry and placement (own specs), effect templates (effects.md), loot beam and nameplate, hotbar. Custom/editable rarities (rejected, ADR 0002). Legacy data import (ADR 0001).

## Requirements

### Rules record
- R1. An item's Buxa rules are one versioned record. Missing or unknown version reads as "no rules" (inert defaults), never a guess (ADR 0001).
- R2. Rules are validated and normalized when written. Reads do not rewrite data and do not re-normalize on every render.
- R3. Invalid input is rejected with a visible error naming the field. Nothing is silently truncated, clamped without notice, or replaced by another target. Over-capacity lists block save and say which list.
- R4. Embedded actor items are independent copies of their source: later edits to the world or compendium item do not change them. Whether a manual "resync from source" exists is open.
- R5. A cosmetic type label (GM text, short) is separate from the Foundry item type. Weight total = unit weight x quantity, when weight is enabled.
- R6. Level requirement: if enabled, equip is blocked with a stated reason until the actor's level meets it. Unknown actor level counts as unmet.

### Rarities (see "Rarity set" below)
- R7. Rarity is one of exactly 12 fixed ids. The item stores the id only.
- R8. An unknown stored id displays as the lowest tier and is reported to the GM (a visible notice, not a silent fallback).
- R9. Ranking comes from one ordered list in code. Any "highest rarity" or sort-by-rarity uses it.
- R10. Rarity colors and effects are concrete values before first paint of any item surface (sheet, tooltip, inventory border, drag ghost, pickup).

### Dice
- R11. A dice entry is either fixed (count and faces) or attribute-derived (count from an attribute, own faces), never both active at once. Switching keeps the other side's values.
- R12. Optional modifier: none, an attribute modifier, or a proficiency modifier. Optional flat bonus. Roll mode: normal, advantage, disadvantage.
- R13. Fixed dice and attribute dice are never double counted in one entry.
- R14. Resolved dice count is capped at 100; exceeding it is an error at config time.
- R15. When shown, the range matches the real roll range (minimum = dice count + bonus). Showing it is an option: world setting "Show dice ranges" (default on) with a per-dice override (default / show / hide). The legacy "0..faces" convention is not kept.
- R16. A world (ownerless) item previews dice with a clear placeholder for unresolved attribute values.
- R17. Only entries flagged "post to chat" post a chat card. Ownership is checked before resolving.

### Resource effects, uses, recharge
- R18. A resource effect names a configured resource, action (fill or drain), timing (before or after the roll) and amount (flat, percent of max, or dice).
- R19. Use is one pipeline: permission check, preflight, apply "before" effects, roll, apply "after" effects, spend a use, run exhaust action, publish chat card. It runs once per click even with several clients open, and re-reads state before every write.
- R20. Preflight blocks the use with a named reason when: the actor does not own the item, uses are exhausted, a referenced resource/attribute/proficiency no longer exists, or a drain would exceed the resource.
- R21. If a step fails after earlier writes, only the values this action wrote are restored, and only if still unchanged by someone else. A conflict produces an explicit message, never a silent overwrite.
- R22. A failed chat publish after a successful use only warns; it never reverses the use.
- R23. Uses: optional max uses (1 to 999999). Remaining = max minus used, never below zero. Used count lives on the actor's copy only.
- R24. On exhaust the GM picks one action: disable, destroy (consume one from a stack), or transform into another world item of the same Foundry type. Destroy or transform is blocked while the item still holds stored contents.
- R25. Lowering max uses below used counts the item as exhausted, not as a debt.
- R26. Recharge methods, each optional: button (optionally paying a resource), consuming a matching material item, or combat (every N of the owner's own turns). Recharge adds charges up to max and fails when already full. Payment and charge restoration succeed or fail together.
- R27. Combat recharge grants nothing on rewind or replay and never double-awards after reconnect (scheduling belongs to the combat service; Phase 2).
- R28. Resource amounts that are rounded (percent, dice) use one stated rounding rule, and the amount reported equals the amount applied, including when clamped by the resource's limits.

### Increases (stat bonuses)
- R29. An increase targets one of: resource max/value, attribute value/modifier/dice, proficiency value/modifier, or a named stat (damage reduction, initiative). Targets are picked from lists, never typed; a target that stops existing is flagged on the item and ignored, not redirected.
- R30. Mode is flat or percent (percent not below -100). Activation is "equipped" (only while in an active equipment slot) or "passive" (while owned with quantity above zero, wherever it sits; see open question on storage).
- R31. Per target: sum all flats and all percents separately; effective value = max(0, 1 + percent/100) x (base + flat), then limits, then number-display rounding.
- R32. Editing a displayed value back into a base value refuses (with explanation) when the multiplier is zero or the result is ambiguous. It never overwrites permanent data.
- R33. Only revealed increases count. Increases never become permanent invested points (progression.md).
- R34. The value breakdown lists invested points, rebirths, and one row per contributing item (image, name, signed amount, unit, gain or loss tone, rarity color).

### Discovery and secrecy (ADR 0003)
- R35. Entries (increases, dice, description parts) have a state: Revealed, Locked, Hidden, GM-only.
- R36. Hidden and GM-only content must never be present in any data a non-GM client receives: not in the item record, sheet context, tooltips, chat, drag data, or copies of the item. Hiding in the UI alone is a failure.
- R37. Hidden shows a placeholder ("???", no label, icon or value). GM-only is absent for players. Locked shows its real label and value in a locked style (value masking is open).
- R38. Reveal is a GM action served by the authority channel. It needs an active GM; without one the item shows its non-secret state and reveal is unavailable with a stated reason.
- R39. Revealing may change the item's rarity (a reveal rule names a target rarity), may rename or restyle the entry, and may merge it into another revealed increase with the same target, mode and activation. Merging sums values and removes the merged row.
- R40. A merge whose target later becomes hidden or deleted is ignored and flagged to the GM.
- R41. Copies of an item (drag, duplicate, loot, transform) keep a reference to the secret data, never the data itself. A copy that loses its reference shows no secrets.
- R42. The storage mechanism for secrets is a Phase 2 decision (ADR 0003).

### Stacking
- R43. Stackable items have an explicit stack key (not name or image) and a max stack. Two items merge only if keys match, both quantities are valid, the result fits the max, neither is equipped, and they are different documents.
- R44. Items that grant storage never merge. Split and unstack are available.
- R45. Stack artwork (alternate image by quantity) is optional.
- R46. Partial usage on a stack: destroy consumes one and resets usage (accepted unless owner changes it).

### Equip and storage grants (rule data only)
- R47. Equip rules: enabled flag, "any slot" or an allowed slot-type list.
- R48. Grants an item can carry while equipped or owned: equipment slot unlocks, main-inventory capacity, bonus cells, storage compartments. Limits and geometry belong to the equipment and storage specs.

### Sheet and configuration UI
- R49. Item sheet is a read-only themed card: name, image, rarity, type label, requirement chip, slot, weight, quantity, dice and increase lines, description, decorations, use section. GM sees a Configure action.
- R50. Item configuration is GM-only with 4 groups: Overview (identity, description, properties), Function (dice, resources, increases, limits and recharge, stacking, equipment, storage), Visuals (image, size and shape, stack artwork, decorations, rarity preview), Access (discovery, ground rules, looting disabled). Final layout comes from the approved Claude Design.
- R51. The form is bound to the data model, not scraped from the DOM. Switching groups keeps unsaved input. Typing never rebuilds selectors. A focused field is committed before navigation or close.
- R52. Save is explicit, reports errors per field, and shows a saved confirmation.
- R53. Hover tooltip uses the same presentation data as the sheet and clamps to the viewport.
- R54. The sheet never offers actions that do not apply (no Use for world items, no Recharge when full).

## Rarity set (ADR 0002)
Fixed, in legacy list order (lowest to highest), with legacy colors as the starting palette. Final look per tier comes from Claude Design; each tier gets its own bespoke beam, sheet and inventory border.
1 Junk #59616d · 2 Common #9098a6 · 3 Uncommon #55c86a · 4 Rare #4d98f0 · 5 Epic #9a68e8 · 6 Legendary #f2ca43 · 7 Mythical #ffca43 · 8 Relic #f060b8 · 9 Masterwork #df4e56 · 10 Secret #08090c · 11 Divine #78ddff · 12 Special #ff202c.
Legacy tier numbers (0 to 4, beam intensity) are not carried over; intensity is a design property of each tier. Secret is near-black: its readable accent must be lifted to stay visible on navy. Special and Masterwork are saturated reds, a plausible source of the red flash.

### Legacy gap additions (2026-11-08, from docs/legacy-audit/GAPS-2026-11-07.md §B, §E)
These reopen parts of M2 (already built). "D#" = owner decision pending in GAPS "Decisions".
- R62. Item kind: Item, Magic or Effect. Set in the config and in the create form; converting between kinds keeps rarity and all compatible rules. Magic is an Item with a "Magic" badge on cards and the sheet; Effect turns the item into an effect template (effects.md R33).
- R63. The config window says whether you are editing the world template or one actor's copy. The GM may edit a copy's own rules; the copy then stops following the template for those rules.
- R64. The type label has its own show/hide toggle and a placeholder when empty.
- R65. Description modes: Off, Standard (one text) or Modular (pieces). Switching keeps both texts. Each piece has public text, optional text after reveal that replaces it, a discovery state, and a join rule with the previous piece (space, directly, new line).
- R66. Each increase and dice line has: show on item, display label, colour style (neutral, item rarity, a chosen rarity, custom colour), optional icon (SVG picker). On reveal a line can switch label, icon and colour style (or keep them).
- R67. Each dice entry has a roll name (default "Damage") used on menus and chat cards.
- R68. Decorations: divider, symbols (glyph repeated 1-12 times), free text, spacer; placed before dice, between dice and increases, or before the description; colour style as R66.
- R69. Discovery panel in the config: lists every increase, dice entry and description piece with one-click Reveal, Lock, Hidden, GM-only. Save behaviour: D10 (decided 2026-11-08: instant, with undo toast).
- R70. Pickers show "Missing source (id)" for deleted targets, show the id when names repeat, and page with "Show more (N remaining)".
- R71. GM can edit "uses already spent" on an owned copy and has "Reset uses to 0".
- R72. Each recharge method sets how many uses it restores. A button recharge costs a flat amount or a percent of the resource's max.
- R73. Material recharge: drag a matching owned item onto the target item; one material is consumed. The material is matched by its world-item origin and chosen in a picker with a clear button. Checked before stacking and collision (inventory.md R31).
- R74. Transform on exhaust: D2 (decided 2026-11-08: rewrite the same item, keeping id, slot and contents, recording the new origin and resetting usage).
- R75. Use without dice: when an item has resource effects or limits but no roll, a "Use item" action posts a chat card with the +/- amounts, timing, charges left and outcome.
- R76. All Buxa chat cards follow the user's Foundry roll mode (public, private GM, blind, self).
- R77. Sheet use section: charges "N / max" with a "per copy" note, the on-exhaust outcome, one line per recharge method, a "When used" list, and a "No charges remaining" state.
- R78. Stack key is generated automatically, never typed; copies share it. Stacking also requires the full match in inventory.md R13.
- R79. Stack artwork rules by quantity threshold (each threshold unique): a replacement image, or a composite of up to 12 copies with x, y, size, rotation and opacity per layer, edited with handles; Apply / Cancel / Escape.
- R80. Visuals group adds: board image (scene size, rotation, opacity), equip size editor, and a live scene preview with draggable and resizable beam and nameplate (offset and scale saved per item, reset available).
- R81. Rarity look switches that survive as world settings (fixed rarities): D9 (decided 2026-11-08: animated effects on/off, name colour on/off, background style glint / full, background opacity and brightness, beam opacity per rarity).
- R82. Places themed by the actor's highest-rarity equipped item: D8 (decided 2026-11-08: sheet accents and hotbar crests; level-up stays gold, progression R38).
- R83. New item arrival pop on its inventory tile (short, reduced-motion aware).
- R84. Monochrome icons on a flat dark square get that background removed on Buxa surfaces (switchable per item, items R57).
- R85. Breakdown rows also show resource base max, derived modifier, base dice, linked proficiency attribute, and a PASSIVE tag or custom label on item rows.
- R86. Buxa Item Sheet is the default for every Item type; native item windows get a GM button to open the Buxa config.

- R87. World defaults with overrides (ADR 0015): each display option resolves line → item → world default → built-in default. The config's first choice for every option is "World default (X)". Weight unit is world-only; GM tags is a client preference.
- R88. World "Item display defaults" settings screen: every option of R60/R61, new-item defaults (rarity, description mode, stack size), and a count of items that override each option.

### Legacy gap additions, second pass (2026-11-08, docs/legacy-audit/GAPS-2-2026-11-08.md)
- R89. Locked and Hidden rows never show their chosen rarity colour or theme; only Revealed rows do (secrecy).
- R90. Dice that are not Revealed cannot be rolled from any path (sheet, menu, hotbar, macro API).
- R91. The type label never falls back to the dnd5e type (e.g. "Weapon"); max 48 characters; a disabled label is not searchable.
- R92. Dice text is normalised: "NdF + B", tidy sign and spacing, no "+0"; a missing source shows "?dF"; an unresolved modifier is appended by name; range shows as "[min–max]".
- R93. Picker search ignores accents and also matches ids; long lists keep options beyond the first page.
- R94. New-item defaults: not equippable, no storage tooltip, max stack 99, no level requirement, new lines in neutral colour style. Limits: max stack 1-999,999; level requirement 1-9,999; dice count 0-100; faces 2-1,000 (default d20).
- R95. Dice ranges: world default ON is a deliberate change from legacy (default off); each line can still hide or show (R15).
- R96. Item tooltip timing: 1 s hover delay, short hide grace, the pointer may move into it, keyboard focus opens it; it hides on pointerdown, right-click, scroll and during a drag; it never shows for an item whose sheet is open.
- R97. Item tooltip placement: right of the target, flips left when the right has less room, top-aligned, never taller than the viewport (scrolls inside), focusable.
- R98. Item tooltip content order: name ×N; Rarity · Type; Level N (red when unmet) and total weight; charges with exhaust and recharge lines; When used; dice; increases (PASSIVE tag); decorations; description with lock marks. Empty state text when nothing is configured. Recharge, exhaust and use-timing lines use fixed wording (timing shown only when a visible roll exists).
- R99. Item context menu: one open per sheet, kept inside the viewport, closes on outside pointerdown, Escape or scroll; each entry has a short detail line; destructive entries use the danger style; "No actions" when empty. Disabled entries say why (no charges, inventory full, resource unavailable, hotbar locked).
- R100. Every context-menu action reports its result in a notification (charges restored, dropped on the board, no room to unequip, no drop spot near the character, open a scene first).

## Invariants (become tests)
- I1. Reading never writes. Reading unknown-version rules yields inert defaults.
- I2. No input path truncates or substitutes silently; every rejection names a field.
- I3. For any item, no Hidden or GM-only value appears in any payload delivered to a non-GM client (sheet context, tooltip, chat, drag data, item copies).
- I4. A use never runs twice from one click, across any number of clients; resources change by exactly the amount reported.
- I5. Remaining uses are never negative.
- I6. Effective stat = max(0, 1 + sum(percent)/100) x (base + sum(flat)), independent of item order.
- I7. Increases never write to invested progression data.
- I8. Two stacks merge only when stack keys match.
- I9. Rarity comparison is a total order over the 12 ids.
- I10. The first rendered frame of every rarity surface already has its final color.

## Edge cases
- Unknown rarity id: lowest tier plus GM notice.
- Referenced resource/attribute/proficiency deleted: use blocked, item flagged in config.
- Transform target deleted or wrong type: use blocked with message pointing to the Limits setting.
- Stack of N with destroy: one consumed. Transform on a stack requires unstack first.
- Reveal while no GM online: unavailable with reason.
- Max uses lowered below used; max stack lowered below current quantity (existing stacks kept, no new merges).
- Increase at -100% or worse: effective value zero; direct editing refused.
- Zero is a valid stored number; blank, boolean and non-finite are rejected, not coerced.
- Item on the hotbar while its rules are invalid.

## Data that must persist
- Per item: rules record with schema version; rarity id; per-entry discovery state; references to secret data (not the data).
- Per actor copy: instance identity and source reference, used count, stack key and quantity.
- GM-only: secret entry data keyed by item reference (mechanism per ADR 0003).
- World: nothing for rarities (hardcoded). Number-display mode and configured resources/attributes are read from world settings (other specs).

## UI states
- Sheet: normal, GM (configure shown), empty, locked or hidden rows, requirement met/unmet/unknown, exhausted, use in progress, world item vs owned item, stacked, minimized.
- Config: per group, add/remove rows, picker open with search, image picker, per-field validation errors, capacity error, saved toast, unsaved-changes guard.
- Tooltip: hidden, shown, pending hide, clamped.
- All 12 rarity variants on sheet, tooltip and chip; narrow window; reduced motion; first-frame state.

## Legacy bugs this must not repeat
- Hidden and GM-only data sitting in a flag readable by owners.
- Silent drop of rarities beyond 50 and silent truncation of oversize lists on every read.
- Invalid increase target silently becoming a real damage-reduction bonus.
- Inconsistent rarity ranking (list index vs id table); unknown rarities getting the wrong tier and visuals.
- Client-local use locks allowing double spend between check and write.
- Stack identity falling back to name plus image plus type.
- Numeric input lost when switching tabs before blur; selector rebuild on every keystroke.
- Displayed dice minimum differing from the real minimum.
- Re-normalizing the whole item config on every rarity lookup.
- Reported resource amount differing from the clamped applied amount.

## Open questions (not settled by owner answers)
1. Keep per-copy frozen rules with a "resync from source" action, or reference the source with overrides?
2. Should Locked mask the value, or show it (legacy)? Locked is not secret.
3. Do passive increases apply while the item is in a pouch or on the scene?
4. Is the legacy list order the intended rarity ranking?
5. Combat recharge: confirm it counts the owner's own turns, and what happens to items in storage.
6. Percent-after-flat order and the -100% floor: confirm.
7. Partial usage on stacks: destroy resets usage; acceptable?

## Owner feedback on M2 design, round 1 (2026-11-07)
- Visual direction: inspired by Diablo 4 item tooltips and stash (inspiration only, no copying of art or ornaments).
- R55. The rarity themes the WHOLE item sheet: ground tint, frame, title, dividers, art glow. Legendary and higher add sheet-wide animated effects (one bespoke effect per tier); reduced motion freezes them.
- R56. Item writing reads like a game item: big title in rarity color, "<Rarity> <Type>" subtitle, a primary stat line, bullet stat lines with bold values, ★ lines for unique effects, italic flavor quote, requirements in the footer.
- R57. Module configuration has "Frame item images" (world setting, default OFF): off shows transparent PNG art with only a glow behind it; on draws a framed square.
- R58. Inventory tiles are filled with a DIM rarity gradient and a thin edge (toned down per owner: the grid must stay calm). Each tier keeps only a small quiet hint of its identity on the tile (faint comet, pearl edge, diamond studs, rivets, silver void, top light line, thin red circling line); the full effects live on the item sheet. Only on-screen tiles animate.
- Idea to confirm: compare-with-equipped deltas (+green / −red) on hover tooltips.
- R59. Each of the 12 tiers has its own effect identity; no effect layer (glint, sweep, sparkle, pulse) is reused across tiers. Identities: junk scratches, common plain, uncommon bottom growth glow, rare corner brackets, epic double frame, legendary frame comet, mythical mother-of-pearl flowing frame + faint twinkling constellation, relic sheet-centered rune circle + diamond corners, masterwork rivets + embers, secret smoke + flicker, divine rays fanning from above the sheet, special red energy flowing both ways around a double frame + heartbeat title glow. Sheet effects are anchored to the sheet, never the image; rarity color is a clean vertical gradient (no radial blobs, no glow box behind the art — the art gets a drop-shadow glow only).
- R60. Per-ITEM display options (world default + per-item override since ADR 0015), all optional with today's look as default, set in the item configuration (M2b): rarity word in subtitle, flavor quote, weight in footer, weight unit (lb/kg), actor level on an unmet requirement, rarity tint strength (subtle/normal/strong), main dice line (first/none/a chosen entry), roll-mode note (full sentence/short tag/hidden), GM tags on lines.
- R61. Per-LINE options for bonuses and ★ effects: locked value shown or masked ("?") for players; hidden style placeholder or invisible; custom placeholder wording; condition text automatic, hidden, or custom.
