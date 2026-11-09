# ADR 0016 — Equipment placements share the inventory flag
Status: accepted 2026-11-09 (M5-1)

**Decision.** Equipment positions live in the actor's `inventory` flag next to the grid placements:
`equip { itemId: { slot, pos } }` and `active { slotId: pos }`, under the same revision. The world layout is the
`equipment` setting (versioned). Item rules gain `equip { enabled, any, types }` and `grants { cells, unlocks }`.
Every equipment change is one transaction: the placements write (rev-checked) plus the native `system.equipped`
updates, with compensation if any step fails (ADR 0006).

**Why.** An item must never be on the grid and in a slot at once (equipment I4, I12), and swaps move two items between
the two areas. One flag + one revision makes every move between grid and equipment a single atomic write. The
separate `equipment` actor sub-flag planned in DATA_MODEL would need two writes per swap.

**Consequences.**
- Reading stays pure (I1): `readEquipment` derives equipped items, unlocks (fixed point for chained hidden slots),
  bonus cells and the recovery list; the grid (`readBoard`) leaves worn items out and adds bonus cells (D5: Complex
  adds rows, the unused end of the last row is blocked).
- Native `equipped` is synced only for items that are or were in a slot. Items dnd5e marked equipped before M5 are
  reported by the GM startup check, never changed silently.
- M6 pouches add their own placement area to the same flag.
