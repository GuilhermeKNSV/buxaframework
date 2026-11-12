# M7 plan — NPC sheets (draft 2026-11-12)

Spec: `docs/spec/sheets.md` R16–R37 (NPC modes, NPC settings, GM overrides, direct level edits, server-side guard).
Out of M7: the NPC drop table and corpse loot (death and loot spec, M10), hotbar (M8).
Vision: the GM runs many NPCs fast (pillar 3: overrides are one right-click, not a form hunt); a Quick NPC is
readable at a glance (pillar 1); players never learn an override exists.

## Scope
- NPC mode per actor: Quick (default) or Visual (= the player sheet). One sheet, two presentations (R16–R20).
- Quick layout: dense Basic page with compact attribute tiles (roll, short name, modifier, value, lock), proficiencies
  and stats on the same page, inventory and equipment reused, no level-up FX (R17, I2).
- NPC settings (GM): Quick/Visual switch (drop settings come with M10) (R21).
- GM overrides per attribute: value, modifier, dice count; blank clears; whole-save validation; GM-only "modified" marker
  with one-click clear; +/- disabled while overridden; overrides feed real rolls (R22–R28).
- Direct level and point edits through the progression ledger, atomic, no free points (R29–R33).
- Pre-update guard: non-GM writes to GM-only fields refused and reported, also for macros (R34, R36, R37).
- Actor creation presets: Player, NPC Visual, NPC Quick (R3).

## Needs the owner (boards first)
- Board 29: the Quick NPC sheet (taste: how dense, what is on the first page).
- Board 30: GM overrides (right-click edit form, the "modified" marker, level edit with its preview).
- Questions: companions (non-GM NPC owners) get override tools? A world default for new NPCs' mode? Marker also on level
  and resources, or only attributes?

## Build order
| Step | What |
|---|---|
| M7-1 | Core: NPC mode, override model + validation, override application in attribute math (property tests: overrides replace, never stack; invested points untouched). |
| M7-2 | Service + guard: override/level/point writes through the gateway and ledger; pre-update guard for GM-only fields. |
| M7-3 | Quick sheet (board 29) and NPC settings; Visual = player sheet. Creation presets. |
| M7-4 | GM override UI (board 30), rolls use overrides, level edit preview. |

## Status (2026-11-12)
Owner: board 29 A, board 30 approved; Q1 GM only, Q2 world setting "New NPCs start as", Q3 marker on overrides only.
Built: core/npc/npc.mjs (mode, override parse/apply, tests), services/npc.mjs, overrides applied in progression.state
(rolls, proficiencies and dnd5e values follow), pre-update guard for npc/linkedUsers flags, NPC sheet registered as the
default for npc, Quick page (npc-quick.hbs), EDITED marker + right-click override form, right-click level edit with a
preview, NPC settings (header), new-NPC default mode.
Not built: creation presets in Foundry's create dialog (R3: the world setting decides the mode instead). The equipped strip on the Quick page is built (worn items of the current equipment tab).
