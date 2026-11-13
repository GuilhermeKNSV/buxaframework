# Milestone plan (Phase 2 draft)

Every UI milestone starts with a Claude Design pass + owner approval. Each ends with: tests green, `npm run check` green, owner in-Foundry checklist, commit + tag, STOP. Size = rough cost (S ≈ 1 session, M ≈ 2–3, L ≈ 4+).

| # | Milestone | Acceptance (summary) | Size |
|---|---|---|---|
| M0 | Bootstrap: manifest V14, junction into Data/modules, hot reload, lint/format, vitest, arch-check, i18n + token skeletons, empty sheets registered, self-test macro | Loads in `v2` world with 0 console errors; registration smoke test passes; owner confirms | S |
| M1 | Foundation: settings registry, write gateway, rev checks, authority socket, transactions + journal, lifecycle, event bus, logger/safe mode, AppV2 base (parts, tab restore), component kit v1, **secrecy spike** | Gateway tests (no-op skip, serialization, stale rev, rollback); leak test; secrecy spike result with a player login; owner sees base window styled | M |
| M2 | Items: rules, dice/increase math, uses/recharge, discovery + secrecy, 12 rarities with bespoke visuals, effect template definitions, item sheet + config UI | Math tests incl. no double counting; tab switch keeps inputs; first-paint rarity test | L |
| M3 | Actor & progression: ledger, attributes/proficiencies/resources, conditional rebirth, level-up/rebirth FX, player sheet shell | Property tests: no free points across level / config / bonus sequences; additive input | M |
| M4 | Inventory engine + boards: geometry, simple/complex, pointer controller, ghost, rotate, stacking, sort | Fuzz/property tests; ghost == saved; drag perf budget; no red flash on pickup | L |
| M5 | Equipment: slots, layouts, multi-loadouts, unlocks, bonus cells, equipped effects, **effect templates (definition + editor; moved from M2 by owner 2026-11-07)** | Equip round trips never lose items | M |
| M6 | External storage: pouches, masks, per-compartment mode, shape restore, cycle guard, dnd5e container alignment | 4 mode combos × rotation × overflow × stacking | M |
| M7 | NPC sheets: Quick/Visual, settings, GM overrides via roll fields, level rewards | Overrides change real rolls; GM-only guarded | M |
| M8 | Hotbar + token HUD | Rapid-click race tests; reduced motion; missing refs handled | M |
| M9 | Scene items & FX: loot on Scene, GM transfers, nameplate, beam, editor, trashcan, Sequencer adapter | Zoom/pan anchoring; authority tests; no leaks on scene change; works without Sequencer | L |
| M10 | Combat, death & effect runtime: encounters on native Combat, KILL, drops, per-turn ticks, combat recharge, Combat Tracker Dock | Exactly-once loot; tick-rule tests; no GM → refused | M |
| M11 | Directories & tools (full custom replacement), module config + Addons panel | No lost/misfiled documents; safe-mode fallback to native | L |
| M12 | Release: a11y/perf pass, docs, release ZIP, install guide | Clean install in a fresh world | S |

## Status
- M0, M1 closed. **M2 closed 2026-11-07** (owner): item rules, item sheet with 12 tier identities, configuration (dashboard + live preview), display options, charges/use/recharge/transform. Moved: effect templates → M5; secret store → as soon as the secrecy spike runs (ADR 0010).
- **M3 closed 2026-11-08** (owner, tag m3-character, 2.0.0-m3c): progression ledger, player sheet, Player Sheet settings, scene FX, token bars v1, damage reduction and initiative in dnd5e, two-image portrait, GM give points, startup check. Next: M2d (item gaps from the legacy audit, items R62-R100, effects R33-R44, ADR 0015 world defaults), then M4.
- **M2d and M4 closed 2026-11-09** (owner, tags m2d-item-gaps, m4-inventory): item gaps R62–R100 + world display defaults (ADR 0015); inventory engine and boards, ground loot on the map (beams, drag, pickup, carry, drop ring), custom notices. Image Library built, still to check. Open bug: prototype token settings do not save (needs the console error). **Next: M5** equipment + effect templates.
- **Order change (owner 2026-11-12):** M11 split. M11a (Items/Actors/Scenes directories, Effects inside the Items directory, Buxa settings window, safe mode) comes right after M5; M6 storage follows. M11b (sidebar button editor, document/batch editor, presets, actor ghost, source navigation) stays at the end. Plan: docs/M11A_PLAN.md.
- **M5 closed 2026-11-12** (owner), tag m5-equipment-effects.
- **M6 closed 2026-11-12** (owner), tag m6-storage: bags with painted compartments, bag windows, opening rules and keys, Broken, every drag pair (docs/DRAG_MATRIX.md). Next: M7 NPC sheets.
- **M7 closed 2026-11-12** (owner), tag m7-npc: NPC sheets (Quick/Visual), GM overrides, level edit, guard. Next: M8 hotbar + token HUD.
- **M8 and M9 closed 2026-11-13** (owner), tags m8-hotbar, m9-scene: hotbar (Forged), token bars, one right-click menu, GM drawer, map tools, Sequencer effects. Next: M10 combat, death, effect runtime.
- **M10, M11a, M11b closed 2026-11-14 by Claude on the owner's delegation** ("approve everything yourself"), tags m10-combat, m11-directories-tools; owner tests in Foundry next. M12: release ZIP, install link and final docs skipped by the owner; a11y / performance pass done by Claude.
