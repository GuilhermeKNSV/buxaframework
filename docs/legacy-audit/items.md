# Legacy audit: Items (item data/config, item sheet, rarity, value sources)

Source: `buxaframework legacy/` (read-only, low trust). Paths are relative to `scripts/` unless noted. Behavior only; no code reproduced.
Scope note: audited core normalizers, runtime (use/recharge/effects/snapshots), presentation, sheet/config app structure, rarity, value sources, plus AUDIT-STATUS-0.17.15. Item storage, stacks, shape, board-image and directory files belong to other slices and are touched only where they intersect.

## Purpose
Turn any Foundry Item into a "Buxa item": a GM-authored rules document (rarity, description, dice, stat increases, resource effects, limited uses and recharge, equip/stack/weight/level rules, tooltip decorations). It renders as a rarity-themed player-facing sheet and tooltip, feeds stat aggregation (attributes, resources, proficiencies), and can be "used" from the sheet with resource costs and charge tracking.

## Behaviors

### Rules document
- One flag, `flags.<module>.item`, holds the rules (version 6). Every read re-normalizes (`core/item-config.js`), so the normalizer is the real schema; stored data is permissive. Missing fields are inert defaults.
- Sections: disableLooting, boardImage, equipArtwork, description, levelRequirement, equip, weight, multiple (stackable), typeLabel, increases[], dice[], resourceEffects[], limits, decorations[], shape, storage, rarityId.
- Item kind flag (`itemKind`): normal vs "effect". Effect kind uses a different config/sheet class and rules (other slice). Config save can convert kind; converting to effect copies rarityId into the effect flag.
- Type label is purely cosmetic, GM-authored (<=48 chars, default enabled). Foundry's `type` is never a fallback.
- Weight: unit weight when enabled; total = unit x dnd5e `system.quantity`.
- Level requirement: actor level (from config) vs required; unmet blocks equip with a reason; unknown actor level counts as unmet.
- Equip: item must be equip-enabled; either "any slot" or the slot type must be in allowedTypes.

### Rarity
- World config list `config.items.rarities` (max 50) plus `background{opacity 0-100, brightness 25-250}`. 12 default rarities (junk, common, uncommon, rare, epic, legendary, mythical, relic, masterwork, secret, divine, special) with colors and flag combos.
- Per rarity: id (stable slug, unique via -2/-3 suffix), label (<=32), color (#rrggbb), nameColor/animated/ornament/spectrum/glint booleans, beamOpacity 0-100, backgroundMode glint|full.
- Item rarity = rules.rarityId if present in config, else "common", else first entry. A deleted rarity silently reverts to common at read time (stored value untouched, so re-adding the id restores it).
- Presentation = CSS class list + CSS variable string (color, readable accent, name color). `readableAccent` lifts dark colors toward light so very dark rarities (SECRET) stay legible; raw color kept for borders.
- Rarity tier 0-4 (`core/rarity-tier.js`): base from a hard-coded id table (junk/common 0; uncommon/rare 1; epic/special/secret 2; legendary/relic/masterwork 3; divine 4; unknown ids 1) plus +1 per enabled effect flag, capped at 4. String booleans ("true","on") tolerated. Drives loot beams and nameplates.
- Visual themes (`core/rarity-visuals.js`): hard-coded per-id profiles; unknown ids use the common profile.
- Actor rarity context: highest rarity among equipped (active-slot) items, fallback common. Rank for unknown custom rarities comes from list position (inconsistent with tier logic).
- Rebirth rarity context maps an attribute rebirth color to the nearest rarity by RGB distance.

### Discovery / reveal states
- Increases, dice entries and description parts each have `visibility`: revealed | locked | hidden | dmOnly.
  - dmOnly: omitted from player presentation.
  - hidden: shown as "???", no label, no icon, formula not evaluated.
  - locked: real label/value shown but with locked styling (text is NOT masked).
  - revealed: full styling; description uses `revealedText` when set.
- Increases/dice carry a `reveal` block (merge target, rarity to adopt, label/icon/style/color override applied on reveal).
- Revealing a previously non-revealed entry that has a valid reveal.rarityId switches the item's rarityId. Same result from the config Control tab and from saving the form (detected by diffing against previous rules).
- Merge: a revealed increase can merge into another revealed increase only if target, mode and activation match and the target does not itself merge. Values sum; the merged-in row disappears; its style override can apply to the target.

### Increases (stat bonuses)
- Target string `kind:id:field`, kind in resource|attribute|proficiency|stat, field in max|value|modifier|dice. Invalid input silently becomes `stat:damageReduction:value`.
- mode flat|percent (percent min -100); activation `equipped` (only in an active equipment slot) or `passive` (whenever owned with qty > 0, regardless of grid placement).
- Aggregation per target: sum flats, sum percents separately. Effective = max(0, 1 + percent/100) x (base + flat), then clamp, then round or number-display mode.
- Inverse (editing an effective value): base = effective / factor - flat; throws when factor is ~0 (-100% or worse) so permanent stats are not overwritten.
- Sources: all actor items with qty > 0 (effect-kind skipped), plus active effect items from `flags.<module>.activeEffects` (instance stackCount multiplies value, capped 9999, scan limit 256). Inactive effect templates never grant.
- Per-render batch cache indexes entries by target; nested batches restore the previous one; cache valid only for the same config object identity.
- Equipped detection reads `flags.<module>.inventory` placements (area=equipment) and `equipmentActive[slotId]`; qty must be > 0.
- Value breakdown (`core/value-sources.js`, `apps/value-breakdown.js`): rows for invested points, rebirths, modifier, dice, plus one row per contributing item increase (item image, name, signed value with VALUE/MOD/DICE/MAX unit, gain/loss tone, rarity color). Only revealed increases appear because only they aggregate.

### Dice
- Entry: label, fixed count/faces OR attribute-derived dice (count from the actor's attribute, own faces; mutually exclusive, fixed values retained so toggling is reversible), modifier (none|attribute|proficiency by id), flat, rollMode normal|advantage|disadvantage (2N dice keep-highest/lowest N), showRange, chatRoll, tooltip{enabled,style,rarityId,color,label,icon}.
- Resolved dice count capped at 100. Formula = dice term + bonus (modifier + flat); zero dice yields the bare number.
- Display formula "NdX + B" always shows the bonus. Owner-less (world) items show a label for the unresolved modifier and a `?dX` placeholder when the attribute source is missing.
- Range text "min - max" with min = bonus and max = dice*faces + bonus: an intentional "0..faces" convention, while real Foundry rolls are 1..faces (displayed minimum is lower than reality).
- Roll posts a Buxa chat card (only entries with chatRoll). Ownership checked before resolving.

### Using an item (resource effects + limits)
- `resourceEffects[]` (max 32): resourceId, action fill|drain, timing before|after the roll, amountType flat|percent-of-max|dice, plus dice parameters (fixed or attribute dice, modifier, flat, rollMode).
- `limits`: enabled, maxUses (1..999999, default 4), onExhaust disable|destroy|transform, transformItemId (world Item, same Foundry type), `recharge{button,item,combat}`.
- Usage lives per embedded Actor item in `flags.<module>.itemUsage.used`; templates carry config only. Remaining = maxUses - used, floored at 0.
- Pipeline (`core/item-use-runtime.js`): lock (per item object and per-actor resource-use guard) -> preflight (actor owns it and it is embedded in that actor; not exhausted; final-use destroy/transform blocked while a container still holds nested items; transform needs qty 1 and a valid same-type world target; every referenced resource/attribute/proficiency must exist) -> plan "before" effects (drain fails if short) -> commit, verifying resources unchanged since planning -> performRoll callback (`false` aborts) -> plan/commit "after" phase -> verify counter unchanged, increment used -> if remaining 0 run exhaust action -> publish chat card (failure only warns; no rollback).
- Exhaust: destroy consumes one from a stack (reset usage) or deletes the item; transform mutates the SAME embedded item in place into the template (name, img, system, rules, origin), keeping id, placement and storage; disable just locks.
- Rollback: restore only resources this action wrote, and only if still at the value we wrote (conflict -> error telling user to check HP/MP); restore the counter only if still at our expected value. Post-save hook throws are tolerated by re-reading state.
- No-dice use posts a simple "ITEM USED" chat card.

### Recharge (`core/item-recharge.js`)
- Methods: button (optional resource payment: flat or percent-of-max, ceil), item (consume one unit of a matching material item, matched by origin UUID or core sourceId equal to templateId), combat (every N turns; only data here, scheduling elsewhere).
- Restores `charges` uses, capped at maxUses (if GM lowered maxUses below spent, used is clamped first). Fails when already full.
- Order: write charges first, then pay resource/consume material; if payment fails restore charges unless payment actually landed. Per-item and per-actor locks.
- Template picker accepts drops of world Items only.

### Snapshot / instance model (`core/item-runtime.js`)
- Embedded actor items are independent instances: on creation the source's rules are cloned, normalized and stored on the embedded item with `itemInstance{version, instanceId, originUuid}`. Later edits to the world/compendium source never propagate.
- `hydrateActorItemSnapshots` repairs legacy embedded items lacking rules by fetching the origin via UUID; never overwrites existing rules; skips `isCondition` items.
- Save (`saveItemRules`): GM only; validates capacity of both stored and incoming rules (rejects instead of truncating: dice>40, decorations>40, increases>60, resourceEffects>32, storage compartments>12); stackable items without key get a random stackKey; optionally writes `itemUsage.used` for embedded items; refreshes instance data.
- Stack merge needs valid positive quantities, same stack type, room under maxStack, different documents, not equipped, other-module flags equal. Merge is transactional with rollback and tolerates post-hook throws; non-owned (external) stacks merge only if the whole quantity fits.

### UI
- `BuxaItemSheet` (ApplicationV2, 480x520, resizable, one Handlebars part): read-only themed card with name/image/rarity chip, type label, requirement chip (met/unmet color only when actor level is known), slot label, weight, quantity and stack artwork, storage tooltip, dice and increase lines, description parts, decorations (divider/symbols/text/spacer in beforeDice, between, beforeDescription), item-use section. GM gets a configure action (effect kind opens the effect config/sheet instead).
- Sheet has click-safety (suppresses accidental clicks) and a custom resize grip hidden while minimized.
- `BuxaItemConfig` (GM only): tabbed groups, dynamic rows cloned from `<template>` elements (increases, dice, decorations, description parts), searchable choice-picker widget, recharge template picker, image picker, artwork/board/shape/storage/stack sub-editors, scene FX preview. Submit scrapes the DOM into a plain object, saves via `saveItemRules`, converts kind, reconciles actor inventory, toasts.
- Hover tooltip (`apps/item-tooltip.js`): DOM tooltip from the same presentation object; delayed hide; viewport clamp; closes with its sheet.
- Rarity config app (`apps/rarity-config.js`): add/remove/reorder rows, color pickers, flag toggles, background opacity/brightness.

## Invariants
- Stored data is never trusted: reads go through normalizers; unknown enums fall back to safe defaults; ids unique per list with numeric suffixes; strings length-capped.
- Rarity ids are stable slugs; label edits never change ids; lookups by id with common fallback.
- Hidden/dmOnly content must not reach player presentation objects (hidden formula not even evaluated).
- Only revealed increases aggregate; activation equipped vs passive; qty must be > 0.
- Use/recharge/stack are single-flight per item and per actor and never overwrite concurrent changes; rollback only if state is still what this operation wrote.
- Charges live on embedded instances only.
- Saving must not silently discard data (capacity validation).
- Zero is a valid stored number; blank/boolean/non-finite are rejected, not coerced to default or zero.
- Resolved dice cap 100; maxUses and charges cap 999999.

## Edge cases
- Rarity deleted while referenced: display falls back to common; stored id kept.
- Unicode-only rarity label: slug falls back to previous id or "rarity" (an earlier random-id fallback broke references).
- Duplicate rarity labels get -2/-3 ids; a 51st rarity is silently dropped (N077).
- Invalid increase target silently becomes damage-reduction value (a typo grants a real bonus).
- maxUses lowered below used: item treated as exhausted, not indebted; recharge clamps first.
- Transform target deleted or wrong Foundry type: use blocked with an error naming Limits -> Transform.
- Final-use destroy/transform blocked while container has contents.
- Stack of N with destroy: consumes one, resets usage; transform requires unstack first.
- Referenced resource/attribute/proficiency deleted: use blocked with message.
- Chat publish failure after success: warn only; user told not to retry (relies on the user).
- Owner-less (world) item previews dice without actor modifier values.
- Unknown actor level means requirement unmet.
- Numeric field not blurred before tab switch may lose last typed value (N054).
- Locked values are visible, and full rules (incl. hidden/dmOnly) sit in a flag readable by owners.
- Merged-into entry later hidden/deleted: merge ignored on next render.
- Imported string booleans handled in some paths (`savedBoolean`, `rarityFlagEnabled`) but others use strict `=== true`.

## Data shapes (flag/setting keys)
- `flags.<mod>.item`: rules v6. Sub-shapes:
  - increase `{id, target "kind:id:field", mode flat|percent, activation equipped|passive, visibility, reveal{mergeInto,rarityId,label,icon,style keep|neutral|item|rarity|custom,color,tooltipRarityId}, value, tooltip{enabled,style item|neutral|rarity|custom,rarityId,color,label,icon}}` (max 60)
  - dice `{id,label,count 0-100,faces 2-1000,attributeDice{enabled,attributeId,faces},modifier{source none|attribute|proficiency,id},flat,rollMode,visibility,reveal,showRange,chatRoll,tooltip}` (max 40)
  - description `{enabled,mode standard|modular,text<=10000,parts[<=70]{id,text,revealedText,visibility,join space|none|line}}`
  - resourceEffect `{id,resourceId,action,timing,amountType,amount,count,faces,attributeDice,modifier,flat,rollMode}` (max 32)
  - limits `{enabled,maxUses,onExhaust,transformItemId,recharge{button{enabled,charges,resourceId,cost,costType},item{enabled,charges,templateId},combat{enabled,charges,everyTurns}}}`
  - equip `{enabled,any,allowedTypes[<=100]}`; levelRequirement `{enabled,level 0-9999}`; weight `{enabled,value}`; multiple `{enabled,stackKey<=120,maxStack 1-999999,stackImages}`; typeLabel `{enabled,label<=48}`; decorations (max 40) `{id,type divider|symbols|text|spacer,placement,text,count,style,rarityId,color}`.
- `flags.<mod>.itemUsage` `{used}` (embedded only); `flags.<mod>.itemInstance` `{version,instanceId,originUuid}`; `flags.<mod>.itemKind` normal|effect; `flags.<mod>.isCondition` bool.
- Actor flags read here (owned by other slices): `inventory{placements{itemId:{area,slotId,position,storageId}},equipmentActive{slotId:index}}`, `activeEffects[{effectItemId,stackCount}]`.
- Sheet config `config.items`: `{background{opacity,brightness}, rarities[<=50]{id,label,color,nameColor,animated,ornament,spectrum,glint,beamOpacity,backgroundMode}}`. Other config read: resources, attributes.entries, proficiencies (entries, mode), rebirthStyles.
- Update-option markers separating our writes from user edits: `<mod>.itemUse`, `.recharge`, `.itemConfig`, `.itemSnapshot`, `.inventory`, `.runtime`.
- Quantity via dnd5e `system.quantity`.

## Known bugs / risks (code, tests, AUDIT-STATUS-0.17.15)
- N054 open: editor saves on change; unblurred numeric input lost when switching tabs.
- N077 open: more than 50 rarities silently dropped on normalization.
- N078/N079/N083/N084 partial: oversize is now rejected at save, but legacy oversize documents are still truncated on every read and cannot be re-saved.
- N085/N086/N087 open: inconsistent rarity ranking (list index vs id table); unknown custom rarities get base tier 1 (below Legendary even with all flags) and common crest/visuals.
- N036 open: items without stable origin/stackKey share a fallback stack identity (name+img+type); cross-provenance merges possible.
- N031: item-use lock is keyed on the in-memory object and is client-local; multi-client double-spend of charges/resources remains possible between check and write.
- N003/N004: combat item shortcuts depend on per-client hotbar config.
- Dice range min = bonus while real roll min = count + bonus.
- Invalid increase target silently replaced; out-of-range numbers clamped silently.
- Locked state does not mask value; hidden content is still client-readable in the flag.
- `getItemRarity` re-normalizes all of `config.items` on each call (repeated per item per render).
- Mixed rounding in percent/dice resource amounts (floor of roll then ceil of percent).
- Test suite shows repeated hotfix churn: rarity hover/flash/drag/instant (v01388-v01393), inventory integrity (v01385), item resource limits/safety (v01366-v01367), recharge (v01372), use presentation (v01368-v01371).

## UI states
- Sheet: normal; GM (config button); empty (no configured details); locked/hidden rows ("???", grey, lock glyph); requirement met/unmet/unknown; exhausted (use disabled, no charges); in-use busy; world item vs owned item (no use/recharge, partial dice preview); stacked (quantity badge, stack artwork); minimized (grip hidden).
- Config: per-group tabs; rows add/remove; picker open/closed with search; image picker; drafts for board image, equip artwork, stack images, shape; capacity-exceeded error on save; kind conversion; saved toast.
- Tooltip: hidden, shown, pending hide; clamped at viewport edges.
- Rarity config: rows add/remove/reorder; background sliders.
- Value breakdown panel: closed/open with trigger focus handling.

## What I'd do differently
- Model rules as a versioned Foundry DataModel/schema with migrations; bind the form to the schema instead of scraping DOM; never truncate on read, surface oversize/legacy data for repair.
- Separate template config from per-instance state (usage, instance id); version the snapshot and offer "resync from source" if snapshots are kept.
- Enforce secrecy on the data side: keep hidden/dmOnly content in a GM-only structure or strip it by permission; decide whether locked masks values.
- Make use/recharge/stack GM-authoritative or single atomic document updates so charges and resource costs cannot double-spend across clients.
- Rarity: explicit `tier`/order for custom rarities, one ranking function, data-driven visual profiles, no hard-coded id tables; cache the normalized config per config revision.
- Prefer dnd5e 6.0.5 native mechanics (uses/recovery, equipped state, quantity/weight, activities/active effects) where they fit; keep custom only what is truly Buxa (custom resources, reveal states, rarity).
- Reject invalid enums/targets in the editor with visible validation instead of silent substitution; explicit save with flush on navigation.
- Test aggregation order, reveal merging and use rollback as behavior specs, not per-hotfix files.

## Open questions for the owner
1. Keep frozen per-instance snapshots of rules on embedded items, or reference source with overrides? Is "resync from template" needed?
2. Is hidden/dmOnly a real secrecy requirement or cosmetic? Locked currently shows values.
3. Keep percent-after-flat aggregation order and the -100% floor behavior?
4. Should stat increases become dnd5e Active Effects/system modifiers, or stay a custom aggregator? Is the attributes/resources/proficiencies model independent of dnd5e?
5. Keep the displayed 0..faces dice range convention?
6. Are the 12 default rarities, id-based tiers and 50 cap a contract; should custom rarities get an explicit tier?
7. Stacks with partial usage are not representable (destroy consumes one and resets usage). Acceptable?
8. Combat recharge (every N turns): who schedules, and what about combat end or items in storage?
9. Must legacy worlds migrate (flag names, v6 rules, snapshots)? Which data must import?
10. Are effect-kind items part of this rewrite or a separate subsystem sharing increases and rarity?
11. Should passive bonuses apply while an item sits in storage/bags, and what do players see for non-owned world items?
