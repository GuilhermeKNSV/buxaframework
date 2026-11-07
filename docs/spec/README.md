# Specs index (Phase 1, 2026-11-07)

Written from the legacy audits + owner answers (`../legacy-audit/FEATURE_MATRIX.md`). Requirements are numbered `R1…` per file and become tests/acceptance criteria. None verified in Foundry yet.

| Spec | Covers | Milestone |
|---|---|---|
| [foundation-config.md](foundation-config.md) | settings + versioning, write gateway, authority, lifecycle, logger, i18n, tokens, config UI, Addons, perf budgets | M0–M1, M10 |
| [items.md](items.md) | item rules, 12 hardcoded rarities, real secrecy, item sheet/config | M2 |
| [effects.md](effects.md) | reusable effect templates on items (per-turn, stat mods) | M2/M5 |
| [progression.md](progression.md) | ledger, level down refunds, conditional rebirth | M3 |
| [sheets.md](sheets.md) | player sheet, NPC Quick/Visual, GM overrides | M3, M7 |
| [inventory.md](inventory.md) | simple/complex boards, geometry, stacking | M4 |
| [equipment-storage.md](equipment-storage.md) | slots, loadouts, pouches, compartments | M5–M6 |
| [hotbar-hud.md](hotbar-hud.md) | hotbar on User per actor, token resource HUD | M8 |
| [scene-items.md](scene-items.md) | ground loot on Scene, authority, nameplate, beam | M9 |
| [combat-death.md](combat-death.md) | encounters on native Combat, KILL, drops | after M9 |
| [directories-tools.md](directories-tools.md) | full custom directories + sidebar, tools | M10 |

## Already settled (don't re-ask)
Languages = English first (Phase 0). Rarities fixed. Secrecy real. Contents = real items. Hotbar on User. Loot on Scene. Native Combat. Full custom directories.

## Open questions
Each spec ends with its own list (~60 in total). **Most are milestone-level details** and get asked at that milestone's design step.
Settled in round 2 (FEATURE_MATRIX answers 15–18): frozen copies, per-effect turn option, recalculate on config change, keep multi-loadouts + Combat Tracker Dock.
Technical checks for Phase 2 (not owner questions): Scene and User document size limits; ActiveEffects as the effect base; cross-client write guarantees.
