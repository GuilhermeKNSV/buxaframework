# ADR 0018 — Formulas, custom attributes and custom progression

Owner brief 2026-11-28 "Expanded Combat Calculations & Custom Progression". Status: **accepted** (board 89: A, a Number / Formula choice per field).

## What exists today
- Attributes are always tied to a dnd5e ability (`attribute.ability`); their value (points + bonuses) is projected
  onto `system.abilities`. Modifier = value ÷ `every`.
- Resources: stored base max + item bonuses (`resourceState`); HP/primary/... link to dnd5e paths.
- Dice rows: count × faces + an attribute / proficiency modifier + bonus, rolled with Foundry `Roll` (chat).
- Initiative: one attribute (`otherStats.initiative.attributeId`). DR: a stored base per actor + item bonuses.
- Level can already be switched off (`level.enabled`); attribute points have their own `enabled` and also come from
  GM awards, so "no levels but points" already half-works.
- GM drawer "Characters": award points, level up/down, refill, rests.

## Decision

### 1. One formula engine (core/formula) — used by everything
- Safe parser, never `eval`: numbers, `+ - × ÷ ( )`, also `* /`, and `min max floor ceil round abs`.
- Names are the tags the GM already gives: attributes (`FOR`), resources (`Ki`, `Ki.max`), calculated values
  (`Ki Efetivo`), `Level` / the custom progression name. Stored as ids (`@attr:for`), shown as names, so renaming an
  attribute never breaks a formula.
- Result → a number with the world's number display (truncate / floor / …). Errors in words ("Ki Efetivo uses
  itself"), cycles refused at save.
- Every result can explain itself: "FOR 12 + Ki Efetivo 8 ÷ 2 = 16" (chat, tooltips).

### 2. Calculated values (new list in Progression settings)
The brief's "Ki Efetivo", "Dano do Soco", "Movimentação", "Esquiva" are not attributes or resources: they are named
formulas. One list "Calculated values" (name, tag, formula, show on sheet yes/no) covers all of them, and they can be
used in every other formula.

### 3. Buxa-only attributes
`attribute.ability` may be `"none"`: the attribute lives only in Buxa (points, bonuses, modifier, rebirth all as now),
nothing is written to dnd5e. Usable anywhere an attribute is (dice modifiers, formulas, gives, skills, effects).

### 4. Damage rows: Dice · Range · Fixed
- **Dice** (as now).
- **Range**: min, max + modifier. Rolled as a Foundry roll `1d(max−min+1) + (min−1) + mod` so chat shows a real roll
  and Dice So Nice still works.
- **Fixed**: number + modifier; a "Formula" switch turns it into Extensive Fixed (`FOR + (Ki Efetivo ÷ 2)`).
  Chat shows the steps and the result.

### 5. Formulas for other numbers — per field, not global switches  ⟵ pushback
The brief asks for World Settings switches "Extensive Attributes / Resources / Proficiencies / Initiative / DR".
Recommendation: no global switches. Each number that can be a formula gets one small `Number | Formula` choice right
where it is set (resource max, initiative, DR, proficiency bonus, damage). Simple worlds never see a formula; one
switch per field is clearer than five settings in another window. (If the owner still wants the world switches, they
only hide that choice; cheap to add.)
- Initiative formula: replaces the dnd5e initiative roll's ability part (API to verify: `UNVERIFIED`).
- DR formula: replaces the stored base (item bonuses still add).
- Resource max formula: replaces start max + level gains (item bonuses still add). Current is kept within max.

### 6. Custom progression
`level.mode`: `"levels"` (as now) | `"custom"`. Custom: a name ("Power Level", "Rank"), and `source`:
`"gm"` (GM sets it) or `"formula"` (e.g. `(FOR + RES + Ki + VEL) ÷ 100`). It replaces the Level everywhere Level is
shown. Levels, attribute points and custom progression stay independent (setups A–D of the brief).
With levels off, points come only from GM awards (and the starting amount).

### 7. GM drawer — Characters
For the selected characters: progression value (GM mode), set an attribute's value directly (a GM adjustment kept in
the ledger as its own entry, so points spent stay honest), give attribute / proficiency points, all without opening
sheets.

## Phases
1. Formula engine + formula field (editor) + Calculated values + Buxa-only attributes.
2. Damage rows Range / Fixed / Extensive Fixed + chat.
3. Formulas for resource max, initiative, DR, proficiency.
4. Custom progression.
5. GM drawer Characters.

## Risks
- dnd5e's own sheet and rolls only know its six abilities: Buxa-only attributes are invisible to dnd5e features
  (saves, checks) — that is the point, but say it in the UI.
- Initiative / DR hooks into dnd5e must be verified in local source before phase 3.
