# Progress

**Current:** M2d + M4 closed by owner 2026-11-09 (tags m2d-item-gaps, m4-inventory). Starting M5 (equipment + effect templates), plan + owner decisions in docs/M5_PLAN.md; helper agents feature-guardian / ui-reviewer in use. Earlier:  M2d approved 2026-11-08 (canvas https://claude.ai/artifact/98NE9sioi3LDiqAEvn7saV). M2d-1 world display defaults BUILT (setting itemDisplay, window, World default choices, migration of the two M2 switches, gmTags client setting). M2d-2 writing BUILT (type label switch, Standard/Modular description, line style with revealed look and icons, decorations, tidy dice text, no dnd5e type fallback). Not done in M2d-2: "a disabled type label is not searchable" (no item search yet). M2d-3 BUILT (Discovery group with instant save + Undo, kind Item/Magic/Effect, copies remember their world item and follow it for rules they did not change, Follow again, GM spent uses, only Revealed dice roll). M2d-4 BUILT (recharge amounts, button cost flat/% of a resource, material recharge by drop, turn and rest recharges now actually run, When used resource changes, use chat card in the user's message mode, transform in place (D2), pickers with missing source / duplicate ids, sheet use section). Not done: picker "Show more" paging (native selects list everything), timed When-used effects (M5). M2d-5 BUILT (item tooltip with timing/placement/content order, menu with greyed reasons and result notices, breakdown extra rows). Tooltip is on inventory tiles; hotbar tooltips come with the hotbar (M8). M2d-6 BUILT (rarity look world switches incl. beam opacity, plain icons, stack artwork image/pile, item look on the map, best-equipped sheet accent, arrival pop, Buxa item sheet default + Configure (Buxa) on native item windows). Not done: drag handles in the pile/map previews (numbers only), equip size editor (M5), hotbar crests (M8). M2d complete; waiting for owner check. Image Library BUILT 2026-11-09 (board 7 on the M2d canvas, approved with picks 1A/2A/3A): Buxa picture picker for item picture, stack art, map image, portrait/token; world home folder, per-user favorites/recent/tile size/window size (user-scope setting), search across subfolders (first 400 folders), In use marks, upload (button + drop), folder mode ready for later settings. Owner feedback 2026-11-09 done: folders show all subfolder images, right-click folder menu (always open here per user, GM home, favorite), picture click removed from the item sheet (Configure only), carried ground tile now uses the item's inventory art. Build order after approval: M2d-1 world defaults + overrides (ADR 0015, items R87–R88, R95) → M2d-2 writing (R64–R68, R91–R92) → M2d-3 discovery, kind, template vs copy (R62–R63, R69, R89–R90, R71) → M2d-4 charges extras (R72–R77) → M2d-5 tooltip, menu, breakdown rows (R85, R96–R100) → M2d-6 visual extras (R79–R84, R86). Effects R33–R44 move to M5 with effect templates (proposal on the canvas). Still open on M4: owner check in Foundry; prototype token save (needs the console error).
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
