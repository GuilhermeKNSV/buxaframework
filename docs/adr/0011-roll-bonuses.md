# ADR 0011 — Real-roll bonuses via dnd5e 6 roll-bonus fields
Status: proposed
**Decision.** Item/equipment increases and NPC overrides that must affect rolls are expressed as ActiveEffect changes on system.abilities.*.check.roll.bonus, *.save.roll.bonus, system.skills.*.roll.bonus, system.rolls.*; ability value changes in the initial phase. Conditional bonuses via dnd5e.preRoll* hooks (one of each V1/V2 pair). Never the old bonuses.* keys (removed in 6.2).
**Why.** Verified in dnd5e.mjs; keeps sheet totals and real rolls identical.
