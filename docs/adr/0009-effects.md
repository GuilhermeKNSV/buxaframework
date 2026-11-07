# ADR 0009 — Effect templates applied as V14 ActiveEffects
Status: proposed
**Decision.** Templates stored on items; applying creates an ActiveEffect with our tick flag. Stat changes use AE changes on dnd5e 6 roll-bonus fields. Ticks run on the active GM from combatTurnChange; per-effect rule: every turn or own turn. Expiry via V14 duration.
**Why.** Owner answer 8 and 16; reuses verified core expiry instead of a parallel engine (legacy had a global-tick bug).
