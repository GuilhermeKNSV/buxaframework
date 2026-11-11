# ADR 0009 — Effect templates applied as V14 ActiveEffects
Status: proposed
**Decision.** Templates stored on items; applying creates an ActiveEffect with our tick flag. Stat changes use AE changes on dnd5e 6 roll-bonus fields. Ticks run on the active GM from combatTurnChange; per-effect rule: every turn or own turn. Expiry via V14 duration.
**Note 2026-11-11 (M5-6).** The applied effect is an ActiveEffect whose `flags.buxaframework.effect` holds a versioned instance with a snapshot of the template (effects R26). Attribute modifiers are NOT written as ActiveEffect changes: Buxa attribute values are derived by Buxa's own aggregation, so effect modifiers join the item-increase index (effects R10), scaled by stacks. Turn counting and expiry stay with M10; no core duration is set yet.
**Why.** Owner answer 8 and 16; reuses verified core expiry instead of a parallel engine (legacy had a global-tick bug).
