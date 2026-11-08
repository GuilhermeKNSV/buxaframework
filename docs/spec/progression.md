# Spec: Progression (levels, points, rebirth, resources, FX)

Status: draft for owner review. Sources: legacy-audit/progression.md, FEATURE_MATRIX owner answers 3 and 4 (2026-11-07), handoff-intent.

## Goal
A points economy that cannot mint or lose points by accident. Level grants points; players spend them on attributes and proficiencies; attributes can be reborn in tiers. Every balance is derived from a recorded ledger, so any sequence of operations keeps the books balanced.

## Scope
In: level, ledger of awards and spends, attribute and proficiency points, additive point entry, caps, rebirth and rebirth tiers, item-bonus-assisted rebirth, resources growth on level-up, other stats (damage reduction, initiative), number display, level-up and rebirth scene FX.
Out: item increase aggregation (items.md), NPC override editor and NPC direct level edits UI (sheets.md; they use this ledger), hotbar attribute tray.

## Requirements

### Ledger model
- R1. Each actor has a ledger: a list of dated entries, each either an award (source: starting points, level grant, GM award, other) or a spend (target attribute or proficiency, amount). Available points = awards minus spends, derived, never stored as a bare number.
- R2. Invested points per attribute and proficiency are derived from spend entries. The dnd5e ability value is a one-way projection of invested points; an outside edit to it is re-projected and never changes the ledger.
- R3. Available points are never negative. A spend that would exceed available points is refused with a message before anything is written.
- R4. Starting points are recorded as an award when the actor is first set up (never a read-time fallback), so changing the world's starting points later changes nothing for existing actors.
- R5. Changing grant amount or grant interval in settings affects only levels gained afterwards; existing actors are not recomputed unless the GM runs an explicit, previewed "recalculate" action (open: whether that action exists).
- R6. All ledger writes go through the write gateway with revision checking: a stale write is rejected and retried against fresh state, never overwrites newer data. Concurrent actions on one actor are serialized, not dropped.
- R7. Hooks for point changes are observers after a successful write, plus cancelable pre-checks for spends.

### Levels
- R8. Level is a stored whole number (0 or above). Missing or invalid means the configured starting level.
- R9. Level-up is +1. The GM can always level up; players only if the setting allows owners.
- R10. A level grants points when the new level is a multiple of the configured interval: attribute points, and proficiency points when proficiencies and their points are enabled. Each grant is a ledger award tagged with its level.
- R11. Level-up may also raise resource maximums every N levels and restore current value (none, flat, percent of new max, or full) every M levels. Order is stated in the UI: max first, then restore.
- R12. A level-up is one atomic change: level, awards and resource changes all happen or none do.
- R13. Level-down is allowed (owner answer 3). It retracts that level's granted awards AND refunds spends so books stay balanced: attributes and proficiencies drop back by exactly the spent points needed to cover the retracted awards.
- R14. Which spends are reduced on level-down: the player or GM chooses in a preview (default: most recently spent first). The preview shows each attribute's before and after value. Nothing changes until confirmed.
- R15. Level-down followed by level-up gives the same points as never having gone down (grants are a function of level; no re-grant exploit, no loss).
- R16. A retracted rebirth dependency is handled by R28.

### Spending, entry and caps
- R17. Increasing an attribute costs 1 point per value point (cost scaling is open). Decreasing refunds 1 per point, allowed for GM, or for owners when "players can decrease" is on.
- R18. Point entry is additive: typing 10 then 10 again adds 20. The input starts blank. Zero, blank, negative, non-integer and non-numeric input are rejected with a message, never coerced.
- R19. Multi-point changes are honored for every attribute kind (plain and rebirth) and validated as one total cost; if it does not fit, the whole change is refused.
- R20. Each attribute has a cap. Spending can never push invested points past the cap, and a displayed value boosted by items never lets a spend overshoot the cap.
- R21. Direct entry of a displayed value on a bonus-boosted attribute converts to invested points exactly; if no exact conversion exists, it is refused with an explanation.
- R22. Negative attribute values do not mint points. Whether a negative value is a real feature is open; until answered, invested points never go below zero.
- R23. Proficiencies follow the same ledger. Their spend and refund count only the non-negative portion.

### Rebirth and tiers
- R24. An attribute can have rebirth tiers. Each tier has a point cap per cycle; completing a cycle allows a rebirth (confirmed by the user). A rebirth increments the claimed count and rolls the visible cycle over; invested progress is kept.
- R25. Each rebirth tier adds rolled dice and raises the modifier cap per configured rules; tier visuals use one of the 12 fixed rarities stored per tier (no color matching).
- R26. Eligibility uses invested points plus item bonuses (owner answer 4): a bonus-assisted rebirth is allowed.
- R27. A bonus-assisted rebirth is recorded in the ledger as dependent on borrowed points, with the item or bonus source named.
- R28. When the bonus is removed (item unequipped, dropped, effect expired) and invested points alone no longer support the claimed rebirth, that rebirth is revoked: claimed count drops, tier dice and modifier cap drop, and the player is told. Invested points are untouched.
- R29. If the bonus returns, the revoked rebirth is not restored automatically; the player rebirths again (needs eligibility).
- R30. A rebirth fully backed by invested points is permanent; it is never refunded by a decrease below a claimed cycle. GM refund of claimed rebirths is open.
- R31. Borrowed points are never converted into spendable or permanent points under any sequence of actions.
- R32. Rebirth cannot be clicked twice; double activation is ignored while one is processing.

### Resources, other stats, display
- R33. Resources have base max and current; effective max includes item bonuses; effective current is clamped to 0 through max. When an item that boosted max is removed, current is clamped down visibly.
- R34. Damage reduction (flat per hit) applies to damage, not to GM corrections or typed values. Where it hooks (dnd5e damage flow) is a Phase 2 decision. Initiative bonus comes from a linked attribute modifier plus bonuses.
- R35. Number display mode (truncate, ceil, floor, full) applies to every displayed effective value.
- R36. Rolls use d20 times the dice count with advantage and disadvantage rules, through dnd5e roll APIs where possible; all strings are localized.
- R37. Value breakdown shows invested, rebirth, and item sources (items.md R34).

### Level-up and rebirth FX
- R38. Level-up FX is gold and does not change color with equipped gear. Rebirth FX is tinted by the tier's rarity.
- R39. FX shows as an overlay above the token. The circle fades and scales in centered on the token and never flies in from elsewhere.
- R40. Repeated level-ups reuse one animation: the number updates live, the timer extends, the entrance does not replay; circle rotation may continue.
- R41. Text rules: no "POWER ASCENDED". Rebirth shows "REBIRTH" and the attribute name only, no "R7"-style line.
- R42. FX plays on all clients, keyed by a stable event id (not a time-window dedupe), handles rapid events and teardown without leaks, and respects reduced motion.
- R43. Quick NPCs never trigger or show scene FX. Hidden tokens and hidden actors show none.

### Player Sheet settings (GM; added 2026-11-07 from legacy Layout Config, missed in the first audit)
All world settings, versioned, edited in one Player Sheet settings window (dashboard style, live preview). Header fields: sheets.md R39.
- R44. General: first tab name, number display mode, Buxa sheet as default (reload notice), which actor types use it.
- R45. Resources: add, rename, reorder, remove. Each: colour, icon (optional SVG), starting max, link (HP, dnd5e primary/secondary/tertiary, or Buxa-only), "changing max refills current". HP's link is fixed and it cannot be removed.
- R46. Resource level-up growth per resource: max +N every K levels; restore none / flat / percent / full every K levels (order: max first, then restore; shown in the UI).
- R47. Level: on/off, label, starting level, who may level up (GM only, or GM and owners).
- R48. Attribute points: on/off, label, starting points, gain N every K levels, players may refund, direct value entry, negative values (only if open question 2 is answered yes).
- R49. Attributes: add, rename, reorder, remove (removal keeps ledger data, per edge case). Each: linked dnd5e ability, optional SVG icon, accent colour, short decoration text (max 10 chars), modifier on/off and "+1 every N points". World switch: attribute rows can be collapsed or always open.
- R50. Other stats: damage reduction on/off and which resource it protects; initiative on/off and which attribute feeds it.
- R51. Proficiencies: on/off, section label, mode (proficiency only / attribute-style); points with the same options as R48. Each entry: enabled, name, linked attribute, optional SVG icon, "+1 modifier every N", and switches for d20 roll, roll modes, number, modifier.
- R52. Rebirth rules per attribute: on/off, points per cycle, +1 die every N rebirths, base modifier cap, cap gain per rebirth, lock modifier by rebirth.
- R53. Rebirth tier styles: an ordered list; each tier picks one of the 12 fixed rarities (R25) plus a short decoration text; the last tier's style repeats beyond the list. Live preview of each tier badge.
- R54. Every change to these settings follows owner answer 17 (recalculate every actor; shortfalls refund spends) and shows the GM a summary of affected actors before saving.
- R55. Save / Reset to defaults / Cancel; invalid fields are named and nothing is saved until fixed.

### Legacy gap additions (2026-11-08, GAPS §A)
- R56. HP (dnd5e HP) and MP (dnd5e Primary) are fixed resources and cannot be removed. Each dnd5e link (primary, secondary, tertiary) can be used by one resource only; the picker greys out taken links.
- R57. Resource names are written into the dnd5e resource labels on every target actor when settings are saved or reset, and at actor setup.
- R58. Starting max on first setup: a dnd5e-linked resource is seeded only if its current and max are both 0; a Buxa-only resource only if never stored. Seeding is recorded, never repeated.
- R59. Owners type current and max on the sheet. A typed max is converted to the base value net of item bonuses; "changing max refills current" applies; same value writes nothing; input step follows number display mode.
- R60. Each resource on the sheet has a "track on token" toggle that turns its token HUD on or off (hotbar-hud.md R28).
- R61. Defaults: HP and MP; new attribute decoration "◆"; Roman-numeral tier tags; 20 default tiers (max 100); the last tier cannot be deleted.
- R62. Settings window updates related controls live: renames refresh DR, initiative and proficiency pickers and rebirth headers; reordering attributes reorders rebirth rules; proficiency mode shows or hides per-entry switches.
- R63. Unsaved-changes marker. Reset asks to confirm and says what it resets (this window only; module-wide reset is foundation-config). Save refreshes every open Buxa sheet.
- R64. A proficiency's linked attribute can be "None".
- R65. While an attribute is at its rebirth cap, further spending is refused until the rebirth is claimed (the + button becomes the rebirth button). The rebirth gate shows "current → next" tier.
- R66. Roll menu opens by click, right-click, Enter/Space, ContextMenu key or Shift+F10. Each option shows its formula ("N × 1d20 + M · keep best/worst"). Proficiency advantage rolls 2d20. The chat card lists every d20 and marks the kept one, and follows Foundry roll mode (items.md R76).
- R67. Proficiency row shows its linked attribute's name; its modifier is the linked attribute's modifier plus its own.
- R68. The owner edits base damage reduction on the Stats page (item bonuses are removed before saving). Initiative bonus feeds the real dnd5e initiative roll (not display-only as in legacy).
- R69. Scene FX also plays on a GM direct level edit; plays on the current scene only; falls back to canvas floating text if the effect cannot draw; the GM can preview level-up and rebirth FX locally (nothing spent, nothing broadcast).
- R70. Change pulses on the sheet: "+N", "MAX +N", "LEVEL N" floating labels coloured for gain, loss and spend on level, points, resources, attributes and proficiencies. Reduced-motion aware; none for Quick NPCs; can be turned off.

### Legacy gap additions, second pass (2026-11-08, docs/legacy-audit/GAPS-2-2026-11-08.md)
- R71. New attribute defaults: +1 modifier every 5 points; rebirth 20 points per cycle, +1 die every rebirth, base modifier cap 2, +1 cap per rebirth; linked ability Strength.
- R72. Resource defaults: HP #b84d5b, MP #4f7fdb, new resources #8c65c6; starting max 0; level-up growth +0 every 1 level, restore none.
- R73. Proficiency points default ON; attribute points default OFF.
- R74. Level and rebirth FX play on every token of the actor on the scene; an unlinked token actor's FX plays only on its own token.
- R75. A Quick NPC level edit grants points only when the world's point grants are on (the numbers are still shown).

## Invariants (become tests)
- I1. For any sequence of operations: awards - spends = available >= 0.
- I2. Level L, then down, then back to L yields the same ledger totals as direct L.
- I3. Level-down never leaves invested points above total awards.
- I4. No sequence of item add/remove, bonus changes, and rebirths produces invested points or permanent rebirths not backed by invested points, once bonuses are gone.
- I5. A bonus-dependent rebirth is revoked exactly when its support disappears, and only then.
- I6. Additive entry of a then b changes invested by a+b, or changes nothing.
- I7. Invested points are never read back from the dnd5e ability field.
- I8. (Superseded by owner answer 17.) Changing world grant settings recalculates every actor; no actor ends with a negative balance.
- I9. Reported cost equals charged cost; failed spends write nothing.
- I10. FX never plays for Quick NPCs; at most one FX instance per token per kind.

## Edge cases
- Level-down when spends exceed retracted awards by a lot: preview forces reductions to cover it; cannot proceed without confirming.
- Level 0 is valid. Level edited to the same value: no-op.
- Level jump of many levels at once (GM edit): all crossed grants awarded or retracted in one operation.
- Percentage bonus makes displayed value jump past cap: cap uses invested plus bonus per R20, single-point overshoot is refused.
- Two bonuses removed at once; rebirth with several dependent sources.
- Actor with no ledger (new, or from unsupported data): treated as empty and set up, never guessed.
- Disabling proficiencies or points in settings with existing data: data kept, hidden.
- Concurrent GM and player spends on one actor.
- Attribute removed from configuration while actors have invested points: points stay in ledger and are refundable (refund target missing is flagged).
- Linked ability edited externally in the dnd5e sheet.

## Data that must persist
- Per actor: ledger entries (awards and spends with source, level tag, target), level, claimed rebirth count per attribute and which rebirths depend on borrowed points, resource base values, revision marker, schema version.
- World settings: level rules, point rules, attribute and proficiency definitions (cap, modifier rules, rebirth tiers and rarity per tier), resource growth rules, other-stat links, number display mode; each versioned.
- Not persisted: effective values, available points, borrowed tiers' effects (derived).

## UI states
- Attribute card: normal, collapsed, locked, buttons disabled (pool or permission), additive entry popup (blank start), ready to rebirth, rebirth charging/breaking/revealing, rebirth revoked notice, tier-colored by rarity.
- Points banners, level-up button (by permission) with summary, level-down preview dialog (before/after per attribute), error toasts for refused spends.
- Resource bars with clamp-down notice, proficiency rows, roll menu (normal, advantage, disadvantage).
- FX: level badge, rebirth sigil, repeated level-up, reduced motion, hidden token, Quick NPC (none).

## Legacy bugs this must not repeat
- No level inverse; level-down then up re-granted points.
- Points as a bare number; GM edits and config changes silently diverged from invested totals.
- Starting points as a read-time fallback giving free or lost points when config changed.
- Bonus-boosted progress making permanent rebirths that outlived the item.
- Plain attribute multi-point delta collapsing to one; off-by-one on direct entry with percent bonuses.
- Invested base read from the dnd5e ability, allowing outside edits to mint or refund points.
- Negative attribute values minting points.
- Lock that drops the second click and fails across clients; stale read overwriting remote changes.
- Damage reduction applying to GM edits and healing reversals.
- Level-up FX color following gear; FX dedupe by time window; rebirth rarity guessed by nearest RGB.
- Mixed-language roll labels.

## Open questions (not settled by owner answers)
1. Does point cost scale by tier or attribute, or always 1 per point (same for proficiencies)?
2. Are negative attribute values a real feature (penalty stats)? If yes, how are they paid for?
3. Respec: players freely, GM only, or at a cost?
4. Can the GM refund claimed (fully backed) rebirths?
5. Is a settings change recalculated for existing actors by an explicit GM action, or never?
6. Rebirth cap per attribute: fixed per cycle or growing per tier; how many tiers and which rarity per tier?
7. Does damage reduction apply to all damage, per damage type, or percent?
8. On level-down, default order of which spends are reduced (default proposed: latest first).
9. Do Quick NPCs earn level rewards through the same ledger (see sheets.md)?
10. Should FX show to all players or only to the owner?
