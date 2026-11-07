# Legacy audit: Progression (levels, points, rebirth, resources, other stats, scene FX)

Source: legacy module `scripts/core/{attributes,attribute-progress,leveling,proficiencies,proficiency-config,resources,other-stats,progression-safety,numeric-field,number-display,stored-values,dnd5e,rarity-context}.js`, `scripts/apps/{attribute-*,proficiency-*,scene-progression-*}.js`, `scripts/integrations/other-stats.js`, `tests/*progression*|*rebirth*|*resource*`, AUDIT/CHANGELOG notes. Low trust; behaviors only, no code copied.

## Purpose
Give each actor a points-based progression economy:
- Actor **level** (flag), which grants **attribute points** and **proficiency points** on configurable milestones and can bump/restore **resources** (HP, MP, custom).
- Players **spend** attribute points on configured attributes (each mapped to a dnd5e ability). Each attribute can optionally have **rebirth tiers** (cap per cycle, extra dice per tier, modifier caps, rarity-coloured visuals).
- Proficiencies are a second, simpler point sink, optionally linked to an attribute.
- "Other stats": damage reduction (flat) and initiative (via an attribute modifier).
- On level-up and rebirth, a celebratory scene FX plays over the matching token(s).

## Behaviors

### Level (`leveling.js`)
- Level is a flag. Missing, blank, whitespace, null or boolean values fall back to `level.startingLevel`, not 0. Floor is 0.
- Level-up is `+1` only. GM can always do it. Players can if `level.levelUpPermission === "owner"` and they own the actor.
- There is **no level-down** in the player flow. Only the NPC cheat editor can set an arbitrary level (see Known bugs).
- One level-up is one atomic actor update containing:
  - the new level;
  - attribute points `+grantAmount` if `newLevel % grantEveryLevels === 0`;
  - proficiency points, same rule, only if proficiencies and their points are enabled;
  - per-resource effects: max `+maxGain` every `maxEveryLevels`, then optional restore (`flat`, `percent` of the new max rounded up, or `full`) every `restoreEveryLevels`.
- Milestone math is `level % N === 0`, so it is level-based and not "levels gained since X". Start level 1 with every=1 grants from level 2 onward. Starting points are separate (`startingPoints`).
- Resource max growth edits the **base** max. A restore only raises current, clamped to the new max.
- After the write, a hook (`LEVEL_UP`) fires with `{oldLevel, newLevel, pointsGained, proficiencyPointsGained, resourceChanges}`.

### Attribute points (`attributes.js`)
- Pool = flag `attributePoints`, with fallback `startingPoints`, floor 0. The fallback means an unset pool equals the starting points (a fresh actor "has" them without a write).
- `+`/`-` button (`changeAttribute`): only integer deltas with |delta| <= 100000 and nonzero. For plain (non-rebirth) attributes the click path moves the value by `sign(delta)`, so the public API's multi-point delta is only honoured on rebirth attributes. This conflicts with changelog N005 "addressed"; the code path still collapses to 1.
- "Add points" popup (`addAttributePoints`): deposits a positive integer on top of the current invested amount. It is additive, not replace. Requires `directValueEntry`. The setter dialog rejects empty, non-integer and <=0 input.
- Direct set (`setAttributeDirect`): for plain attributes, sets the **displayed** value. The displayed value is converted to a base value by removing item bonuses (rounded), then the delta is charged or refunded. For rebirth attributes, it sets the invested progress inside the current cycle (clamped to 0..cap).
- Increase costs 1 point per value point. Decrease refunds 1 per point (`refundOnDecrease`), but only for GM, or for owners when `playersCanDecrease`.
- Cost is checked before write. Insufficient pool means a warning and no change.
- Decrease below zero is allowed only with `allowBelowZero` (plain attributes). The negative number is stored in `flags.attributes.<id>.value` while the dnd5e ability is clamped to 0.
- Every mutation goes through a **per-actor, per-object lock** (`withProgressMutation`). A second concurrent call returns false. Hooks fire after the write and are wrapped in try/catch.

### Attribute value model
- Plain attribute: the dnd5e ability value is the source of truth for the invested base. The displayed value is base plus item effects (flat/percent aggregate) through `item-effects`. A GM/NPC manual override can replace value, modifier or dice.
- Rebirth attribute: a **cumulative progress** number (`progress`) is the source of truth.
  - `cap = rebirth.maxPoints` (min 1).
  - `claimed` is a separate integer flag (rebirths bought).
  - Displayed cycle value = effective progress minus active rebirths times cap, clamped to 0..cap.
  - Effective progress = base progress with item bonuses applied. **Active** rebirths are `min(claimed, floor(effective/cap))`, so item-boosted tiers are provisional. Losing the item shows inactive rebirths (dice/modifier cap drop) but invested progress is untouched.
  - `readyToRebirth` is true when effective progress >= (claimed+1)*cap.
  - The dnd5e ability mirrors the base cycle value, clamped to >= 0 and rounded.
- Modifier: floor(value / everyPoints), only if modifier is enabled (or item-granted). With `lockModifier` it is capped at `baseModifierCap + rebirths * modifierCapPerRebirth`. Item modifier effects apply afterwards.
- Dice: 1 + floor(rebirths / gainDieEveryRebirths), with item effects, floor 1. Rolls are d20 x dice-count + modifier. Advantage adds one more die and keeps the best. Disadvantage adds none and keeps the worst. Dice count is capped at 100.
- Visual: with rebirth tier N, use `rebirthStyles[N-1]` (global colour and decoration list, last style reused beyond the list, decoration `R<N>`). Tier 0 uses the neutral first style colour.

### Rebirth (`rebirthAttribute`)
- Requires `readyToRebirth`. Confirmation dialog optional (`ask`). It only increments `claimed`. Progress is retained; the visible cycle rolls over.
- Pressing `+` while ready triggers the rebirth path (with confirm) only if step is exactly 1. A bulk step > 1 is refused without spending.
- Spending is blocked when ready (claim first). Target progress is clamped to `(claimed+1)*cap`.
- With a percentage item bonus, the single point that first reaches the visible cap is allowed. New spending is limited so that bonus plus base does not overshoot the cap.
- Decrease floor: `min(currentProgress, claimed*cap)`. Claimed cycles can never be refunded. Negative progress is not allowed for rebirth attributes even when allowBelowZero is on.
- Fires the `ATTRIBUTE_REBIRTH` hook with `{before, after, claimedBefore, claimedAfter, dice}`.
- UI sequence (`attribute-rebirth-transition`): confirm, charge animation (880 ms, 0 under reduced-motion), commit, break animation, reveal. A busy flag on the button prevents double activation. Visual classes are removed if the commit fails.

### Proficiencies (`proficiencies.js`)
- Pool flag `proficiencyPoints`, fallback `startingPoints`. Value per proficiency is in `flags.proficiencies.<id>.value`.
- Modes: `"modifier"` (modifier = value) and `"attribute"` (modifier = trunc(value / modifierEveryPoints) with sign, plus the linked attribute's modifier). `features.modifier === false` zeroes the base modifier in attribute mode.
- Spend or refund count only the **non-negative** part of the value. Going from -2 to 0 costs nothing. Going to negative is free.
- Refund and decrease are permitted only for GM or when `playersCanDecrease`.
- Item effects apply to both value and modifier.
- Entry config has `enabled`, `label`, `icon{enabled,path}`, `attributeId`, `modifierEveryPoints`, and `features{dice,reroll,number,modifier}`.
- Proficiency rolls live in `proficiency-roll.js` (menu, with/without dice and reroll). I only skimmed these.

### Resources (`resources.js`, `dnd5e.js`)
- Each configured resource has `link`: `hp`, `primary`, `secondary`, `tertiary` (dnd5e system paths, label synced to `system.resources.<slot>.label`) or a Buxa flag (`flags.resources.<id>.{value,max}`) when not linkable.
- State fallback is `startMax` when nothing is stored.
- **Effective** max = base max with item bonus (`resource:<id>:max`). Effective current is clamped to 0..max and number-display-rounded.
- Editing the max is converted back to a base max (inverse of the item bonus). `syncCurrentOnMax` pulls current to the new max on max edits.
- No-op edits skip the write. An over-cap stored current still gets clamped.
- `reconcileResourceItemIncreaseBounds` clamps current when items that boosted max are removed.
- GM-only world sync pushes resource labels onto all target actors.

### Other stats (`other-stats.js`, integration)
- Damage reduction: flag `otherStats.damageReduction` (non-negative integer). It is item-effect adjustable. It is **flat per hit**, applied in a `preUpdateActor` hook when the configured resource's current value drops. Loss = max(0, drop - DR). It is bypassable via an update option. It never applies to increases. It only applies to the one configured resource (default `hp`).
- Initiative: modifier = linked attribute's modifier plus item effect. It is injected into dnd5e initiative rolls through `dnd5e.preConfigureInitiative`, either as a fixed bonus or an `@buxa.initiative` part.

### Number display (`number-display.js`)
- Modes `truncate` (default), `ceil`, `floor`, `full`. Float noise is cleaned (8 decimals). Non-full modes give integer inputs (step 1), and `full` gives step "any". It is used throughout for effective values.

### Scene FX
- Observer on actor updates that carry the module's runtime update option. It derives events: `level` (flag level > 0) and `rebirth` (flag attributes.<id>.rebirths > 0 for rebirth-enabled attributes).
- Dedup key: scene + actor + token + kind + attribute + subtitle + value, with a time-windowed `recentlyPlayed` map. A socket channel broadcasts to other clients (also deduped).
- Level FX: golden, 2100 ms, shows the level number; rarity context is the **highest-rarity equipped item** colour. Rebirth FX: 2400 ms, tier label `R<N>`, colour from the rebirth style, rarity matched by id or nearest colour.
- NPC "quick" actors are excluded. Targets are the actor's tokens on the active scene (unlinked actors match by exact token id). Hidden tokens or hidden actors are skipped. The effect is SVG/CSS (PIXI abandoned as unreliable on V14), with a Foundry scrolling-text fallback. Subsequent level-ups update the live badge without replaying the entrance.

### Rebirth rarity tiers
- `rebirthStyles[]` = `{color, decoration, rarityId?}`, a global list. The attribute can also carry `appearance.rarityId`. Rarity resolves to an item-rarity entry by id, else nearest colour in RGB space. The authored colour is preserved even when the rarity is matched by proximity.
- Default styles: roughly 20+ coloured tiers with roman numerals (grey, green, blue, purple, gold, ...). Older default palettes are auto-migrated; custom palettes are untouched.

## Invariants (as intended by the code and tests)
1. Pool never negative. A spend never exceeds the pool. The cost check precedes the write.
2. One actor update per mutation, so points and values change atomically. Hooks are observers only and cannot fail a saved write.
3. Per-actor mutation lock. Concurrent actions are dropped, not queued.
4. Invested progress is **permanent and independent of item bonuses**. Items only change the displayed or effective value. Rebirth readiness is computed from the effective value, but claimed tiers rest on invested progress.
5. Claimed rebirth cycles are never refundable. Rebirth progress is never negative.
6. dnd5e ability values written are always integers >= 0.
7. A refund requires GM or `playersCanDecrease`. Level-up is granted by level-modulo, so points track level.
8. Blank, boolean or non-finite persisted values fall back to defaults and are never coerced to 0. The string "false" is false.
9. A no-op never writes or fires hooks.

## Edge cases
- Percentage item bonuses make the effective value jump past the cap by integer investment. The legacy code special-cases "the single point that first reaches the cap".
- Direct entry on a boosted plain attribute: display 100 with +20 from gear means base 80. If a bonus is <= -100% the inverse is ambiguous, and the item layer rejects the write (N026).
- Items that grant tiers: effective progress may mark a tier "active" that is not invested. Removing the item deactivates the dice and modifier cap but keeps `claimed`. Claimed with inactive tiers produces an `inactiveRebirths` count.
- `readyToRebirth` can be true from an item bonus alone, yet the rebirth requires `claimed+1` times cap of effective progress. 0.13.62 notes say rebirths need **invested** points. The code now uses effective progress, so these disagree (see Known bugs).
- Legacy actors with no `progress` flag are reconstructed from `claimed*cap + abilityValue`. Negative legacy cycle values (R1 with -10) become total 90.
- Level flag `0` is valid. Level from a string flag is parsed and rounded.
- Proficiency negative values are free and unrefunded.
- The level-up hook plus NPC level edits: the NPC cheat editor awards milestone points for each level crossed in a single update (tests: level 1 to 7 with every-2 and every-3 grants).
- Linked unlinked-token actors: FX matching uses the token id so duplicates do not double-fire.
- Hotbar attribute shortcuts and token HUD resources also mutate these values (see the other slices).
- The setter popup returns null on close. Cancel is non-destructive.

## Data shapes
Actor flags (`flags.buxaframework.*`):
- `level`: int.
- `attributePoints`, `proficiencyPoints`: int pools (unset means the config `startingPoints`).
- `attributes.<id>.value`: nullable number. Used only for a negative legacy or allowBelowZero cycle value, and nulled whenever progress is written.
- `attributes.<id>.progress`: cumulative invested number (rebirth attributes).
- `attributes.<id>.rebirths`: claimed count.
- `proficiencies.<id>.value`: int.
- `otherStats.damageReduction`: int >= 0.
- `resources.<id>.{value,max}`: when not system-linked.
- `attributeUi` (legacy, migrated) and the client-local per-actor ui-state `attributeUi.<id>.{locked,collapsed,order}`.
- NPC override fields via `npc-sheet` (`value|modifier|dice` per attribute).

System writes: `system.abilities.<ability>.value`, `system.attributes.hp.{value,max}`, `system.resources.{primary,secondary,tertiary}.{value,max,label}`.

World config (sheet config, version 18) keys:
- `level{enabled,label,startingLevel,levelUpPermission:"gm"|"owner"}`.
- `rebirthStyles[{color,decoration,rarityId?}]`.
- `attributes{allowCollapse, points{enabled,label,startingPoints,grantAmount,grantEveryLevels,playersCanDecrease,directValueEntry,allowBelowZero}, entries[{id,label,ability,icon,appearance{color,decoration,rarityId?},modifier{enabled,everyPoints}, rebirth{enabled,maxPoints,gainDieEveryRebirths,lockModifier,baseModifierCap,modifierCapPerRebirth}}]}`.
- `proficiencies{enabled,label,mode:"modifier"|"attribute",points{...same plus label}, entries[{id,enabled,label,icon,attributeId,modifierEveryPoints,features{dice,reroll,number,modifier}}]}`.
- `resources[{id,label,color,startMax,syncCurrentOnMax,link,locked,icon, levelUp{maxGain,maxEveryLevels,restoreMode:"none|flat|percent|full",restoreAmount,restoreEveryLevels}}]`.
- `otherStats{damageReduction{enabled,resourceId}, initiative{enabled,attributeId}}`.
- `numberDisplay{mode}`.
- Item-effect target keys: `attribute:<id>:{value,modifier,dice}`, `proficiency:<id>:{value,modifier}`, `resource:<id>:max`, `stat:damageReduction:value`, `stat:initiative:value`.
- Hooks: `ATTRIBUTE_UPDATED`, `ATTRIBUTE_REBIRTH`, `PROFICIENCY_UPDATED`, `LEVEL_UP`, `RESOURCE_UPDATED`, `OTHER_STATS_UPDATED`. Update option `buxaframework.runtime` marks progression writes and gates the FX.

## Known bugs / weaknesses (from code, tests, notes)
1. **Level has no inverse.** Points are granted by level-up, but nothing removes them on level-down. The NPC cheat editor can set a lower level and keeps the points (the test only asserts the grant side). Level-down then level-up re-grants the milestone points: an infinite-points exploit (GM or NPC-editor only).
2. **Points granted at milestones are not tracked as "grants".** The pool is a bare integer. Spent vs. unspent cannot be reconciled: a GM edit to the pool, or a config change to `grantAmount`, silently diverges from the invested total. There is no audit-able ledger.
3. **Config changes retroactively matter.** Changing `grantEveryLevels` or `grantAmount` affects only future levels. Existing actors are never recomputed. `startingPoints` is a read-time fallback, so raising it later gives a free bonus to every actor whose pool was never written, and lowering it takes points away.
4. **Refund is symmetrical to spend, ignoring cost history.** Combined with `playersCanDecrease`, the player can freely respec. That is intended, but a point spent at a rebirth boundary is lost.
5. **Plain (non-rebirth) attribute `changeAttribute` ignores multi-point delta** (`Math.sign`), contradicting the AUDIT N005 "addressed" claim. Rebirth path honours it.
6. **Plain attribute direct-entry on a boosted value rounds the inverse** and can charge or refund off by one for percent bonuses. A zero-multiplier bonus is rejected.
7. **Rebirth readiness mixes effective and invested progress.** The 0.13.62 changelog says rebirth needs invested points, but `readyToRebirth` uses the item-boosted effective progress. Later code comments say readiness "must agree with the visible number". Item bonuses can therefore make a rebirth claimable with fewer than cap invested points, making the tier permanent (`claimed` persists) while the bonus is temporary. This is the "bonus becomes permanent" class: claimed tiers survive item removal, yet inactive-tier handling only partly mitigates it, because `claimed` stays high and progress later reaching the lower cap re-activates tiers.
8. **Plain-attribute base stored in the dnd5e ability.** Any external edit of the sheet's ability changes the invested base without touching the pool, which is a phantom grant or refund path. The `value` flag sidecar exists only for negatives.
9. **Negative values with allowBelowZero**: the plain-attribute pool is refunded for going below 0 and the negative magnitude is charged back to climb. This lets players mint points by going negative and is limited only by GM-only decrease. Proficiencies avoid this by ignoring the negative part, but attributes do not (possible exploit when `allowBelowZero` plus `playersCanDecrease` are on).
10. **Lock is per actor object and returns false when busy**, so a rapid second click is silently dropped. Multi-client races (two GMs or tabs, different object instances) are not covered. The risk was reviewed in the audits but is not solved.
11. **Pool and invested value are written in one update, but the pool value is read before the lock gap**, and level-up reads the pool from the actor object. A stale local copy can overwrite a concurrent remote change (no optimistic concurrency).
12. **Resources in percent restore use ceil, and `maxGain` plus restore ordering** (max first, then restore) is undocumented to users.
13. **Damage reduction applies to any decrease of the linked resource**, including GM edits and non-damage corrections (for example typing a lower HP in the sheet), unless the bypass option is passed. It also applies to healing reversals, and it works per update and not per damage instance (multi-hit in one update is reduced once).
14. **Rarity colour is matched by nearest RGB**, which is fragile. Rarity ids on styles are only set via migration or config.
15. **Scene FX coverage gap (N098):** no live test for camera pan/zoom, hidden-token removal, or back-to-back pulses. Dedup relies on a time window and string keys.
16. Level FX theme uses equipped item rarity, so "level up" colour changes with gear. It is surprising and undocumented.
17. Rolls are hard-coded to a d20 with a custom message markup and Portuguese labels ("Vantagem"/"Desvantagem") mixed with English UI strings.
18. Hooks fire for the final result only, with no pre-hook to veto or modify a spend.

## UI states
- Attribute card: normal, collapsed (client-local), locked (blocks collapse), `+`/`-` disabled by pool or permission, "ready to rebirth" (full bar, `+` turns into a rebirth button), rebirth charging, breaking and revealing animation, tier-coloured border/tint/aura, tier label `R<N>`.
- Attribute value click opens the "Add points" popup (an empty field, positive ints only).
- Roll menu: normal / advantage / disadvantage on the emblem.
- Proficiency list: rows with value/modifier, `+`/`-`, roll menu, and optional icon.
- Points banners (attribute and proficiency pools) with a custom label.
- Resource bars (HP and others) with an editable current and max, plus a token HUD bar.
- Level-up button (visible by permission), with a toast summarising points gained.
- Scene FX: level badge (gold, number) and rebirth sigil (rarity coloured, `R<N>`), with reduced-motion handled for the charge.
- NPC cheat editor: direct set of level, attribute points, proficiency points.

## What I'd do differently
1. Model points as an **auditable ledger**: `earned` (by source: starting, level grants, GM awards, rebirth) and `spent` (per attribute and proficiency allocation). Derive `available = earned - spent` so phantom refunds and permanent bonus points are structurally impossible, and a respec is a recompute.
2. Store the invested allocation in module data and **derive** the dnd5e ability from it. Never read invested state back from the system field. Treat the dnd5e write as a pure one-way projection that tolerates external edits (re-project on update).
3. Define level changes as a function: `grants(level)` from the config. Level-down simply lowers earned (blocked if spent exceeds earned, or it forces a respec prompt). That removes the level down/up exploit.
4. Make rebirth purely a function of invested progress. Item bonuses only affect the displayed value and rolls, never eligibility or `claimed`. If item-assisted tiers are wanted, compute them and never persist them.
5. Disallow negative investment for attributes in the same way proficiencies do (spend only counts the non-negative part), or give negatives a fixed cost. Do not mint points.
6. Support additive input everywhere as an explicit "spend N" operation with a pre-validated total cost. Reject, never silently truncate, multi-step deltas.
7. Use an actor-flag version stamp for optimistic concurrency, or do server-side GM-socket arbitration for multi-client races, instead of an in-memory WeakSet.
8. Pre-hooks (cancelable) plus post-hooks. Document the hook payloads as a public API.
9. Config changes: store a `schemaVersion` and a documented policy (retroactive or not) for `grantAmount`/`startingPoints`. Never use read-time fallback for the starting points. Write them on actor creation or first open.
10. Damage reduction: apply on actual damage flows (dnd5e damage hooks) and not on raw HP updates. Make it per damage type or per hit, and respect the bypass for GM edits by default.
11. Rarity tiers: store `rarityId` per tier explicitly. Drop RGB nearest-colour guessing.
12. FX as a pure presentational layer keyed by a stable event id carried in a message or flag, not by deduplicating on a time window. Add a reduced-motion setting everywhere.
13. Localize all strings. Make the roll formula a d20 default that is configurable, using dnd5e's roll APIs where possible.
14. Unit-test the economy as a property: for any sequence of operations, `earned - spent == available >= 0`.

## Open questions for the owner
1. **Level-down:** should it exist? If yes, do the points granted by that level come back (forced respec) or is it forbidden when points are already spent?
2. **Rebirth eligibility:** should item/bonus-boosted progress ever allow a permanent rebirth claim, or must it be invested points only (as the 0.13.62 note says)? What should happen to a claimed tier when the item is removed?
3. **Negative attributes (`allowBelowZero`):** is a negative value a real feature (a penalty stat)? Does it refund points, and should players be able to do it?
4. **Respec policy:** can players refund freely (`playersCanDecrease`), only GMs, or only at a cost? Are claimed rebirths ever refundable by the GM?
5. **Config changes:** when the GM changes `grantAmount`, `grantEveryLevels` or `startingPoints`, should existing actors be recomputed?
6. Does the point cost scale (for example higher tiers cost more), or is it always 1 per point? Is the cost the same for proficiencies?
7. Should damage reduction apply to all HP loss, or only to damage-roll results? What about per-type or percent DR?
8. Rebirth cap per attribute: fixed `maxPoints` or growing per tier? How many tiers exist and what are the intended rarity names?
9. What is the intended source of truth for ability scores: the dnd5e sheet, the Buxa invested allocation, or both (and what wins on a manual edit)?
10. Should level-up FX colour follow equipped-item rarity, or a fixed gold? Should FX show to all players or only the owner?
11. Are NPC "quick" actors meant to receive the same economy (cheat editor milestones)?
12. Multi-GM and multi-client concurrency: how strongly must the economy be protected?
