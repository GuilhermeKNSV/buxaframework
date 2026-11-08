# Spec: Effects (reusable effect templates)

Status: draft for owner review. Sources: legacy-audit/combat-death-effects.md (effects part), FEATURE_MATRIX owner answer 8, items spec.

## Goal
A GM authors reusable effect templates and attaches them to items. Using the item applies the effect to a target actor. An effect can act every turn for N turns (heal 2d4 per turn; 1d4 fire for 2 turns), modify stats while active (+1 Agility modifier), or both. Effects expire correctly, in or out of combat.

## Scope
In: effect template model, attaching templates to items, applying, ticking, stat modifiers, duration, stacking and refresh, permissions, expiry, effect HUD and sheet, config UI, discovery visibility.
Out: combat encounter staging, NPC death and loot, combat tracker dock, item use pipeline internals (items.md), inventory. Passive item increases (items.md) are a separate thing: they come from owning or equipping an item, not from an applied effect.

## Requirements

### Templates
- R1. An effect template is a reusable, versioned record: name, image, description, rarity (one of the 12 fixed), behavior, duration, stacking rule, triggers, resource effects, dice rolls, stat modifiers, visibility. Missing or unknown version reads as absent (ADR 0001).
- R2. A template is authored once and can be attached to any number of items. Editing a template is explicit about whether it changes effects already running (open; see questions).
- R3. An item can carry zero or more attached templates. An attachment chooses when it applies: on use, on equip, or both is open (see questions); "on use" is required.
- R4. Template validation follows items.md R3: invalid input is rejected with the field named, never silently truncated or substituted. Capacity limits are shown to the GM.

### Behavior types
- R5. Timed: runs for a duration, then ends. Passive/permanent: runs until removed.
- R6. Per-turn trigger: at a chosen moment of the affected actor's turn (start or end), fire its payload. Payload items: resource change (fill or drain by flat, percent of max, or dice) and standalone dice roll posted to chat.
- R7. Examples that must be expressible with no code: heal 2d4 at turn start for N turns; 1d4 fire damage at turn end for 2 turns.
- R8. On-apply and on-remove triggers exist with the same payload types.
- R9. Stat modifier: flat or percent change to an attribute value/modifier/dice, proficiency, resource max, or named stat, active only while the effect lasts. Example: +1 Agility modifier.
- R10. A stat modifier follows the same aggregation rules as item increases (items.md R30-R31) and never becomes permanent invested progress (progression.md).
- R11. Damage-type labels on payloads (for example fire) are informational unless Phase 2 decides to tie them to dnd5e damage handling (open).

### Duration and timing
- R12. Duration counts the affected actor's own turns (a turn counts when it ends or starts per the template; one fixed rule), never global turn changes. An actor with an N-turn effect in a 10-combatant fight keeps it for N of its own turns.
- R13. Triggers fire only on the affected actor's own turn, not on every actor's turn.
- R14. Each applied effect stores an absolute expiry and that stored expiry is the one used to decide when it ends.
- R15. Out of combat, timed effects still expire. Mechanism (world time, a manual GM "advance", or both) is a Phase 2 decision; the requirement is that no timed effect can stay forever because no combat ran.
- R16. Rewinding a turn, replaying events, reconnects, or two GMs online never tick an effect twice for the same turn and never skip one.
- R17. A round or turn jump (GM skipping ahead) ticks each crossed turn of the affected actor once, or reports clearly that turns were skipped; it never silently loses ticks. Which of the two is open.
- R18. If combat ends while an effect is running, it keeps its remaining duration and continues next combat or by the out-of-combat rule.

### Applying and stacking
- R19. Using an item with an attached template applies it to the chosen target(s) through the single authority path, as one operation with the item use: if applying fails, the use is not charged (or is restored), and no half-applied effect remains.
- R20. Who may apply: the item's owner when using the item; the GM always. A player cannot apply arbitrary effects to others except through an item they own. Targeting rules (self, other token, area) are open.
- R21. Stacking rule per template: refresh (restart duration, keep stack count), stack (add one stack up to a limit, stat modifiers and per-turn amounts scale with stack count), or replace (remove old, fire its on-remove trigger, apply new).
- R22. Stack count has a defined maximum; exceeding it is refused or capped visibly.
- R23. Effects have an instance identity separate from the template. Removing an effect instance does not touch the template or the item.
- R24. Manual removal: GM can remove any instance; whether the target's owner can remove a harmful effect is open.
- R25. Removing an effect fires its on-remove trigger once and reverses its stat modifiers immediately.
- R26. Deleting an item or template: running effects continue with a stored snapshot of what they need, and are flagged; they are not silently dropped.
- R27. An actor can hold a bounded number of effects; reaching the limit is reported, not silently ignored.

### Display and discovery
- R28. Effect HUD shows active effects beside an open Buxa actor sheet: art, stack badge, remaining time ("N turns remaining", "Expires this turn", "Permanent"), rarity styling. GM sees a remove control.
- R29. Effects use the same discovery states as items (Revealed, Locked, Hidden, GM-only). Hidden and GM-only effect details must never reach non-GM clients (ADR 0003): a player sees nothing, or a placeholder, per state.
- R30. Applied, ticked and expired effects post a concise chat or toast notice to relevant users, including the amount actually applied.
- R31. Effect sheet is a read-only styled card (duration text, triggers, modifiers). Effect configuration is a GM-only window grouped like item config, hiding timed-only options when the effect is passive, with a live plain-language summary of what the effect will do.

### Implementation constraint (Phase 2)
- R32. Whether effects are built on dnd5e ActiveEffects, on a Buxa-only store, or a hybrid (ActiveEffects for stat modifiers, Buxa layer for triggers) is a Phase 2 decision. Owner answer 8 allows ActiveEffects underneath. All requirements above hold either way. Phase 2 must verify against dnd5e 6.0.5 and V14 source before choosing.

### Legacy gap additions (2026-11-08, GAPS §B)
- R33. An effect template is an item of kind Effect (items.md R62). Converting an item to Effect and back keeps rarity.
- R34. Passive effects as conditions: an owner or the GM drops an Effect item on an actor sheet; it becomes a condition chip, not an inventory item. Dropping the same one again stacks it. Deleting the condition removes its ActiveEffect. The GM removes chips from the sheet. Conditions never appear in the inventory.
- R35. Each effect has a tick label (e.g. "Burning damage") shown when a tick fires and on the effect sheet.
- R36. An effect's description uses the Standard/Modular builder and its dice and increase rows have per-entry discovery and display options, same as items (items.md R65-R66).
- R37. Duration modes: Timed, Passive, Permanent. Timed-only fields (stack, duration) are hidden for Passive and Permanent.
- R38. Effect HUD: clicking a card opens the effect sheet; remaining-time bar; compact mode; left or right placement; hidden while the sheet is minimised.
- R39. Public hooks: effect applied, removed (reason: replaced, manual, expired) and ticked; a documented `game.buxaframework.effects` API.

### Legacy gap additions, second pass (2026-11-08, docs/legacy-audit/GAPS-2-2026-11-08.md)
- R40. Effect HUD side and compact mode are chosen automatically from free room (right when ≥196 px or more room; compact under 148 px), aligned under the sheet header, following move and resize, hidden when the sheet is too short. The user may pin a side (decision E7, accepted 2026-11-08).
- R41. Effect HUD cards slide in and out (instant under reduced motion), carry their rarity aura, and update name, art and rarity in place.
- R42. GM removal from the HUD disables the button while running and shows an error on failure.
- R43. Effect sheet: an ACTIVE block when viewed on the affected actor (remaining time, warning colour when expiring, ×N stacks), behaviour summary (type, duration, stack rule, tick label), trigger chips, Effect badge, GM gear, empty state.
- R44. New-effect defaults: timed, 1 turn (1-100,000), stacking refresh, max stacks 9,999, all triggers off, revealed; tick label up to 80 characters.

## Invariants (become tests)
- I1. For any sequence of turn advances, rewinds, replays and reconnects, an effect with duration N on actor A ticks exactly once per A's own turn and ends after exactly N of them.
- I2. An actor's effect never ticks on another actor's turn.
- I3. A timed effect applied out of combat always has a defined way to expire; no state leaves it permanent.
- I4. Applying and removing an effect leaves stats exactly as before (modifiers fully reversed).
- I5. Failed apply leaves no instance and no charged use.
- I6. Stack count never exceeds its maximum; stacking scales modifiers and per-turn amounts exactly by stack count.
- I7. Hidden and GM-only effect data is absent from every non-GM payload.
- I8. Reported tick amount equals applied amount.
- I9. Effect modifiers never write to invested progression.

## Edge cases
- Target dies or reaches 0 HP mid-effect: ongoing effects continue unless the template says otherwise (open); a defeated actor does not tick on turns it no longer has (decision needed for removal vs pause).
- Target token deleted or actor deleted: instances removed with the actor; no orphan ticks.
- Combatant joins or leaves the turn order: ticks follow the actor's own turns only.
- Initiative reordered mid-round: no double or lost tick.
- Heal at turn start on a target already at max: applied amount 0 is reported as 0.
- Two effects change the same stat: modifiers aggregate by the shared rule.
- Refresh while a tick is processing: one result, no double tick.
- Template changed or deleted while instances run (R2, R26).
- Offline GM: applying needs an active GM (single authority); players see why it is unavailable.
- Effect applied to an unlinked token actor: instance lives with that token actor only.

## Data that must persist
- Template library: versioned template records (world-level, reusable), and attachments from items to templates.
- Per active effect instance: link to template or snapshot, source item, target actor, who applied it, applied time, absolute expiry, stack count, progress, last-ticked marker, discovery state.
- GM-only data for secret effect details (mechanism per ADR 0003).

## UI states
- Effect HUD: empty, entering, normal, compact (narrow), expiring highlight, hidden when sheet minimized; GM remove control; hidden/locked effects as player sees them.
- Effect card: timed, permanent, stacked, hidden placeholder, expired.
- Effect configuration: timed vs passive layout, trigger list, payload editor (resource, dice), modifier editor, summary panel, validation errors, saved state.
- Item config: "Attached effects" section with add, remove, per-attachment timing.
- Target picker on use (if targeting is chosen); no-GM-online state; failed-apply state.
- All 12 rarity variants; narrow window; reduced motion.

## Legacy bugs this must not repeat
- Ticks and triggers firing for every actor on every turn, making "N turns" mean N global turn changes.
- Stored expiry unused; expiry decided by a progress counter that only advances during combat, so out-of-combat effects never ended.
- Effect flag written before the on-apply payload ran, leaving half-applied effects when the payload failed.
- Silent drop of entries beyond list limits; resource effects clamped without telling the reported amount.
- Separate instance store duplicating Foundry's own effect storage.
- Hidden effect data readable by clients.
- Tick correctness depending on derived-turn timing quirks (needed a microtask re-read).

## Open questions (not settled by owner answers)
1. Out-of-combat expiry: world time, manual GM advance, or both?
2. Does a duration turn count at the actor's turn start or end? (One fixed rule is required.)
3. Targeting on use: self only, one target, several, area? Who may target whom?
4. When an item is edited or a template changed, do running effects update or keep their snapshot?
5. Apply on use only, or also on equip/hold (passive effect while equipped)?
6. Can a target's owner remove an effect from themselves?
7. Behavior at 0 HP or defeated: keep, pause, or remove effects?
8. Skipped turns (GM jumps rounds): tick each crossed turn, or report and skip?
9. Should damage types on payloads integrate with dnd5e resistances and damage handling?
