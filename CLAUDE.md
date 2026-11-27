# Buxa Framework V2 — CLAUDE.md

Ground-up rewrite of the Buxa Framework module for **Foundry VTT V14 (build 369) + dnd5e 6.0.5**.
Master brief: `../BUXA_V2_CLAUDE_CODE_PROMPT.md`. Owner decisions: `../PHASE0_DECISIONS.md`.
Resume state: `docs/PROGRESS.md`. Owner to-dos: `docs/NEEDS_FROM_OWNER.md`.

## Vision (owner, 2026-11-12) — read `docs/VISION.md` before designing or changing any feature
BuxaFramework lets a GM who cannot code build practically any TTRPG on top of D&D 5e. "Build anything. Play anything. Keep the immersion."
Three permanent pillars; a feature that works but breaks one is not a good implementation:
1. **Beautiful, responsive, immersive UI.** A modern, polished RPG platform, not old Foundry windows with custom CSS. Rarity and important moments must feel like an achievement (presentation, animation, feedback). No clutter, no overlap.
2. **Easy to understand and customize.** The interface itself explains how things work (organization, hierarchy, icons, previews, clear labels, sensible defaults), not long descriptions or piles of settings in confusing menus.
3. **Semi-automation.** Automate tedious bookkeeping, above all for the GM (durations, damage over time, damage reduction, resource bars, passive modifiers, turns, repetitive maths). Never automate the storytelling: narrating attacks, describing abilities, deciding how an ability is used or how an encounter unfolds.

For every feature ask: does it look and feel polished? can a non-programmer understand and configure it? does it automate chores without taking decisions or narration away?

## Hard rules
1. **No legacy code reuse.** `../buxaframework legacy/` is a behavior reference only (read-only). Extract requirements, never code or structure.
2. **Foundation before features.** No M2+ work before M1 is approved.
3. **Never guess V14/dnd5e 6 APIs.** Verify in local source (paths below); record in `docs/foundry-api-notes.md`; mark unknowns `UNVERIFIED`.
4. **Stop at every gate** (phase/milestone end) and wait for owner approval.
5. **Verification honesty:** say which of (a) unit tests, (b) browser preview, (c) owner-verified in Foundry. Never claim (c) without the owner.
6. **Token economy:** no wholesale legacy reads; subagents for bulk reading; persist knowledge to files; short replies.
7. **Data safety:** no lost/duplicated Items, no silent document writes, partial failures roll back.
8. **All UI is designed in Claude Design first** (`docs/ui-design-workflow.md`), owner-approved, then implemented.
9. Ask when ambiguous; always offer a recommended default.
11. **UI check before "done":** run the `buxa-ui-check` skill (`.claude/skills/buxa-ui-check`) — previews with Foundry's real CSS, layout lint at two widths, screenshots compared with the approved design.
10. **Deep customization is a pillar** (owner): every presentation or rule choice (what is shown, how, when) gets a sensible default AND a way to change it (world setting, per-item override, or both). Never hardcode a display choice. Exception: the 12 rarities are fixed by owner decision (ADR 0002).
12. **Do not agree blindly** (VISION section 5). If an idea, the owner's included, would give a confusing UI, needless complexity, too much automation or a poor experience, say so and propose a better approach before building.

## Identity & data
- Module id: **`buxaframework`** (reuses legacy id; legacy and V2 never installed together).
- No migration from legacy. Every flag/setting V2 owns carries `schemaVersion`; data with no/unknown version is ignored or safely discarded, never misread (ADR 0001).

## Paths
- Foundry app source: `D:/Foundry/Foundry Virtual Tabletop/resources/app/` (`client/`, `common/`, `public/scripts/`)
- Foundry data: `D:/Foundrydata/Data/` — dnd5e source: `systems/dnd5e/`; module dir: `modules/buxaframework/`
- Legacy (read-only): `C:/Users/Gui/Desktop/Buxa/buxaframework legacy/`

## Architecture map (target; details in docs/ARCHITECTURE.md after Phase 2)
- `src/core/` pure logic (geometry, inventory engine, progression ledger, dice, normalization). No Foundry globals, no DOM.
- `src/data/` schemas, versions, migrations, defaults.
- `src/services/` write gateway, authority/socket gateway, item-use pipeline, transfers, settings registry, lifecycle manager, event bus.
- `src/ui/` ApplicationV2 apps, component kit, templates, CSS (layers: tokens → base → components → features; `.bxf-` namespace).
- `src/integrations/` canvas/PIXI, Sequencer and other addon adapters; missing addons never break baseline.
- Dependencies point inward only: `ui → services → core/data`. Enforced by `npm run check`.

## Commands (set up in M0)
- `npm test` — unit + property tests
- `npm run check` — architecture (layering, size ~400 lines, forbidden patterns), lint, i18n
- `npm run build:release` — release ZIP (only at release / owner request)

## Phases
0 interview & tooling → 1 legacy audit → specs → 2 architecture & data model + design system → 3 milestones M0–M11 (+ extra legacy features after M9). Gate after each.

## Helper agents (`.claude/agents/`)
- **ui-reviewer** — after any UI change and before calling UI done (with rule 11): renders with Foundry CSS, compares to the approved board, ranked findings with exact fixes. Edits only when told to fix.
- **feature-guardian** — at milestone start and end (and when asked): checks legacy behaviours against V2 code and specs, reports what is missing/partial/deferred and which milestone owns it.
- **legacy-auditor** (one legacy slice → requirements) and **api-verifier** (Foundry/dnd5e API facts with evidence).
- **multiplayer-auditor** — after changes to item moves, drops, loot, transfers, the party actor or socket/authority code: traces each path across clients (GM routing, races, one mover at a time, every client redraws). Read-only unless told to fix.

## Memory files
`docs/VISION.md` (owner's vision; a copy of `../../BuxaFramework_Vision.md`, the owner's file wins if they differ), `docs/PROGRESS.md`, `docs/ARCHITECTURE.md`, `docs/adr/`, `docs/spec/`, `docs/legacy-audit/`, `docs/foundry-api-notes.md`, `docs/DATA_MODEL.md`, `docs/KNOWN_PITFALLS.md`. Update PROGRESS after every meaningful unit; commit at green checkpoints; tag milestones.

## Reports
Short: what changed · tests (type + counts) · what owner must verify in Foundry · blocked/risks · next. Code/docs in English; chat in the owner's language.
