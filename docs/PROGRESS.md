# Progress

**Current:** M4 inventory + loot slice BUILT (2.0.0-m4a, 215 tests), waiting for owner check in Foundry. Was: design approved (canvas https://claude.ai/artifact/KjQA9hW2znpKj7TtHcA9Qb). Done: M4a core (geometry/board/plans), M4b inventory service, M4c inventory tab with physics drag. Next: M4d loot on the scene (authority GM, scene flag, PIXI ground items, right-click nameplates/beams, drop/pickup animations), M4e Items sidebar + sheet-to-sheet moves. M2d after. Previously: M3 CLOSED 2026-11-08 (tag m3-character, 2.0.0-m3c, 181 tests). Next: M2d item gaps (design pass first), then M4. Previously: M3 built, waiting for owner verification in Foundry (NEEDS_FROM_OWNER). M3 design approved 2026-11-08.
M3 done: progression core (ledger, levels, rebirth with borrowed-point revocation, resources) + service (gateway writes, dnd5e projection, recalc on item changes) + player sheet (header fields, resources with typed values and token toggle, attribute rows with drag/lock/collapse, stats page, add points, level-down preview, rebirth confirm, roll menu + chat card, breakdown, change pulses, link players) + Player Sheet settings window (9 sections, impact summary) + scene FX (level-up, rebirth; socket, reduced motion, canvas-text fallback). Previews: tools/preview-player.mjs, tools/preview-settings.mjs.
M3 follow-ups done 2026-11-08: damage reduction on real dnd5e damage, initiative bonus in dnd5e roll, two-image portrait picker, GM give/take points, startup check of all characters. Still later: full token HUD settings (M8), Quick NPC rules (M7), non-dnd5e guard (foundation R56).
**2026-11-08:** second legacy audit (`docs/legacy-audit/GAPS-2026-11-07.md`, 55 missing + 127 partial) folded into every spec as "Legacy gap additions" sections. 10 owner decisions D1-D10 pending (NEEDS_FROM_OWNER). Item gaps (items.md R62-R86, effects.md R33-R39) reopen part of M2 → planned as M2d after the M3 design pass.
D1-D10 accepted by owner. Second pass (`GAPS-2-2026-11-08.md`: settings inventory, hotbar/HUDs/tooltips, legacy tests, API/startup/visuals) folded in as "second pass" sections (~90 more requirements); decisions E1-E7 accepted. ADR 0015: item display options get world defaults with per-item/per-line overrides (built in M2d).
Next: rework M3 design to the new progression/sheets requirements → approval → build. Pending owner tasks: secrecy spike (unblocks the secret store).

## Phase 0 answers (owner, 2026-11-07)
- Test world: a **new world named `v2`** (owner creates it; Claude does not enter the admin password).
- Languages: English first, all strings via i18n keys.
- Users: GM + players online → permissions/authority everywhere.
- Dev tools: approved and installed (vitest 5.1, fast-check 4.10, eslint 10, prettier 3.9, playwright 1.65 + Chromium).
- Legacy folder move: **not approved yet** — don't touch `D:/Foundrydata/Data/modules/buxaframework`.
- Old Figma file: not selected → not used.
- MUST/NICE priorities: not answered → brief default (MUST: foundation, items, inventory, equipment, player sheet, storage).

## Done
- Environment verified (2026-11-07): Windows 10, Node 24.19, npm 12.2, git 2.56.
- Foundry V14 build 369 at `D:/Foundry/...`, data `D:/Foundrydata/Data`, dnd5e 6.0.5, one world (`ssswsahkl7hzkd7q`, title "?!?").
- Installed modules: sequencer 4.3.0, JB2A 0.9.4, autoanimations 7.1.8, socketlib 1.1.4, lib-wrapper 1.13.5.1, combat-tracker-dock 5.0.2, game-icons-net 0.0.45, settings-extender 2.0.0, cursor-hider, hide-ui, legacy buxaframework 0.17.35. No Quench.
- Stale second Foundry data folder exists at `%LOCALAPPDATA%/FoundryVTT/Data` (dnd5e 5.3.3) — **ignore it**; the active dataPath is `D:/Foundrydata`.
- Claude Design available as Artifact types (see `ui-design-workflow.md`).
- Repo `buxa-v2` created (git, branch main). CLAUDE.md, NEEDS_FROM_OWNER, ADR 0001 drafted.

- Phase 1 audits (2026-11-07): 10 legacy slices + handoff intent in `docs/legacy-audit/`, feature matrix drafted. Audits were partial reads (sampled files) — confidence noted in each file.

## Next
- Owner answers FEATURE_MATRIX decisions → turn audits into `docs/spec/*.md` per feature → Phase 2 (architecture, data model, design system).

## Open questions
- See chat / NEEDS_FROM_OWNER.md.
