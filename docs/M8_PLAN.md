# M8 plan — Hotbar and token HUD (draft 2026-11-12)

Spec: `docs/spec/hotbar-hud.md` R1–R52, I1–I12. Data model: User flag `hotbar` (DATA_MODEL), per-actor bindings.
Vision: the hotbar is where play happens (pillar 1: it must feel like a game UI, orbs and rarity, not a toolbar);
setting it up is drag-and-drop and one small dialog (pillar 2); it never changes items (pillar 3 stays manual).

## Scope
- Hotbar shell: off by default with a toggle beside Foundry's hotbar; orb · centre · orb; top rail (lock, settings);
  tabs; slot board keyed by tab/row/column (never a linear index) (R1–R6, R15, R38, R45, R46).
- Slots reference items of the resolved actor; click = the same use as the sheet; right-click = item menu with
  Remove shortcut; drag within / from the inventory; other actors' and world items refused with a message (R8–R14, R36, R41–R44).
- Actor resolution and the GM Select flow (R3, R4, R7, R47, R48).
- Orbs: two resources as liquid fills with a rarity crest rim and a curved label (R17, R40).
- Attribute drawer: tiles per attribute, click rolls, right-click advantage/disadvantage, NPC overrides respected (R18, R19, R49).
- Config dialog: rows, columns, accent, tabs, orbs (R16, R39), saving only what changed (I12).
- One serialized write queue with pending marks and per-action rollback (R20–R22, I3, I4).
- Token HUD settings: styles SAO / classic / vertical, side, visibility, numbers, scale, thickness, opacity, offsets (R28–R35, R50, R51).

## Needs the owner (boards first)
- Board 31: the hotbar (taste: how it looks at rest, with the drawer open, selecting).
- Board 32: hotbar settings and token HUD settings.
- Questions: number keys 1–0 for shortcuts? Limits (tabs, rows, columns)? Shortcuts of deleted actors: keep, grey, clean?
  Metal/crest colour from the highest equipped rarity (R37; removed from the sheet on 2026-11-09)?

## Build order
| Step | What |
|---|---|
| M8-1 | Core: hotbar data (versioned), slot keys, resize without loss, action queue model; property tests I1–I6. |
| M8-2 | Service: per-user storage, actor resolution, Select flow, serialized writes with rollback. |
| M8-3 | Hotbar UI (board 31): shell, slots, drag/drop, use, menu, tabs, orbs, drawer. |
| M8-4 | Settings (board 32): hotbar dialog; token HUD styles and settings. |

## Status (2026-11-12)
Owner: board 31 A, board 32 approved; Q1 number keys (rebindable), Q2 limits 12 tabs / 1-4 rows / 4-14 cols / 16 chars,
Q3 a deleted actor's shortcuts go with it, Q4 gold stays.
Built: core/hotbar (data, actions, tests incl. resize property), services/hotbar (per-user store, ordered writes, tests),
ui/hotbar (bar, orbs, tabs, drawer rolls with advantage menu, GM Select, drag inside the bar, sheet and Foundry drops,
Add to hotbar / Remove shortcut in the item menu, number keys 1-0), hotbar settings window, token bars with styles
(core/hud/bars, tests) and a Token bars window (sheet header control).
Checked: unit tests; hotbar browser preview (5 states, both widths). Not preview-checked: the hotbar and token-bars
settings windows (plain Foundry dialogs). Not built: a Token HUD button for token bars (open it from the sheet header),
keyboard roving focus in the slots (R23), combat views (R24, M10).
