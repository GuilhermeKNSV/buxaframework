# M11a plan — Buxa directories and the Buxa settings window (moved forward by the owner, 2026-11-12)

Owner 2026-11-12: build the custom directories now (before M6 storage); the rest of M11 (sidebar button editor,
document/batch editor, actor creation presets, actor drag ghost, source-item navigation) stays at the end as M11b.
Spec: `docs/spec/directories-tools.md` (R1–R55). Legacy audit: `docs/legacy-audit/directories-tools.md`.
Vision: the sidebar is the first thing a GM touches when building their RPG (pillars 1 and 2).

## Scope (M11a)
- Items, Actors and Scenes directories replacing the native tabs (R1–R12, R32–R37, R45–R46, R55): cards, folders,
  Main folder, tabs, search, sort, drag to move, create forms, context menus, multi-select with bulk delete.
- Effects become a section of the Buxa Items directory (replaces the separate Effects list window and its drag code).
- Safe mode (R30): a world setting and a startup guard bring Foundry's native tabs back; documents untouched.
- One Buxa settings window (owner 2026-11-12, vision pillar 2): every Buxa setting grouped in one place, world and
  per-user, replacing the flat entries in Foundry's settings list (Foundry's list keeps one "Open Buxa settings" button).
- Image library and notifications already exist (M2d / M4); only hooks into the directories here.

## Not in M11a (M11b, end of the roadmap)
Sidebar button editor, dock and flyouts (R24–R27, R40–R43, R53); document and batch editor (R13–R14, R39);
actor creation presets (R21, M7 owns NPC modes); actor drag ghost (R22, R44); reveal source item (R23).

## Decisions taken here (technical, not taste)
- Tabs and Main are real Foundry folders with a Buxa flag (`flags.buxaframework.directory = { role: "main" | "tab", type, schemaVersion }`),
  so Foundry's own tree stays correct when safe mode turns the native tabs back on (spec Q2).
- Main is found by its flag only, never by name (R6). Only documents created through Buxa go to Main (spec Q1 default).
- Structure changes (tabs, Main, folder moves, bulk delete) are GM-only; players browse what Foundry lets them see (spec Q4 default).
- Every move goes through the write gateway, then the R4 verification step; property tests for I1, I3, I4.

## Needs the owner (design boards first, rule 8)
- Board 20: the Items directory (cards, tabs, Effects section) — taste: folders as side panels or inline.
- Board 21: Actors and Scenes directories.
- Board 22: the Buxa settings window.

## Build order
| Step | What |
|---|---|
| M11a-1 | Core: directory model (folders, Main, tabs, drop rules, cycle checks, verification) + property tests. No UI. |
| M11a-2 | Items directory (with Effects), safe mode. |
| M11a-3 | Actors and Scenes directories. |
| M11a-4 | Buxa settings window. |
