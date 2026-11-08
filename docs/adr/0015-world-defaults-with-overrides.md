# ADR 0015 — World defaults with per-item and per-line overrides

Status: accepted by owner request 2026-11-08 ("move some settings into world settings"). Supersedes the "on the item, not world settings" wording in items.md R60/R61.

## Context
M2 put every item display choice on the item (items.md R60/R61) with hardcoded defaults. A GM who wants, say, masked locked values or kg everywhere must change every item. Legacy kept many of these as world config. CLAUDE.md rule 10 asks for a sensible default AND a way to change it.

## Decision
Three layers, resolved per value: **per-line override → per-item override → world default → built-in default.** An unset override means "use the level above". The item config shows "World default (X)" as the first choice of each option, so the GM sees what it resolves to.

Moved to **world default + override** (world setting "Item display defaults", one versioned object):
- Item: rarity word in subtitle, flavor quote, weight line, actor level on requirement, sheet tint strength, main dice line (first / none), roll-mode note (full / tag / hide), frame item images (was world-only), dice ranges (was world + per-line already: unchanged pattern).
- Line: locked value (show / mask), hidden style (placeholder / invisible), placeholder text, condition text (auto / hide / custom).
- New item defaults: rarity, description mode (items.md R65), stack size.

Moved to **world only** (per-item makes no sense):
- Weight unit (lb / kg).

Moved to **client** (each GM's own preference):
- GM tags on sheets (show / hide).

Stays per item only: everything that describes the item itself (rules, dice, increases, uses, rarity, art transforms).

## Consequences
- Existing items keep their look: M2 data stored explicit values only where the GM changed them, so missing fields fall to the world default whose initial value equals today's built-in default.
- Changing a world default restyles every item that has no override; the settings screen says how many items override it.
- Implemented in M2d with the other item gaps; needs a Claude Design pass for the world settings screen and the "World default (X)" choice.
