# Progress

**Current:** M2 closed (tag m2-items, 120 tests). M3 design in progress (canvas https://claude.ai/artifact/EGXTTVbCkBst1g1JfJawMR, not yet approved).
**2026-11-08:** second legacy audit (`docs/legacy-audit/GAPS-2026-11-07.md`, 55 missing + 127 partial) folded into every spec as "Legacy gap additions" sections. 10 owner decisions D1-D10 pending (NEEDS_FROM_OWNER). Item gaps (items.md R62-R86, effects.md R33-R39) reopen part of M2 → planned as M2d after the M3 design pass.
D1-D10 accepted by owner. Second pass (`GAPS-2-2026-11-08.md`: settings inventory, hotbar/HUDs/tooltips, legacy tests, API/startup/visuals) folded in as "second pass" sections (~90 more requirements); new decisions E1-E7 pending. ADR 0015: item display options get world defaults with per-item/per-line overrides (built in M2d).
Next: owner answers E1-E7 → rework M3 design to the new progression/sheets requirements → approval → build. Pending owner tasks: secrecy spike (unblocks the secret store).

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
