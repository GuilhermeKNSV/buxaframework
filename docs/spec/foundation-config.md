# Spec: Foundation, configuration and style

Status: draft for owner review. Sources: legacy audit `config-foundation-style.md`, ADR 0001-0003, FEATURE_MATRIX, brief sections 7 and 8, owner answers 1 and 11. No legacy code is reused. Layering and file-level design are decided in Phase 2 (`ARCHITECTURE.md`); this spec states what must be true.

## Goal
One small, safe base every feature stands on: versioned settings, a module configuration window and honest Addons panel, localization from day one, a single token-driven style layer, a logger with safe mode, one authority service, one write gateway, one lifecycle manager, and measurable performance budgets.

## Scope
In: settings registry and versioning; module config UI; Addons panel; i18n; CSS token layer and component kit contract; logger and safe mode; authority service; write gateway; lifecycle manager; performance budgets; manifest facts; automated checks.
Out: feature-specific settings content (each feature spec lists its own); visual design of screens (Claude Design); legacy settings import (ADR 0001: none).

## Requirements

### Settings and versioning
R1. All settings are registered in one registry. Each key declares scope (world or client), type, default, version, whether it is shown in config, and whether a change needs a reload. No setting is registered anywhere else.
R2. Settings are split by domain (for example rules, layout, notifications, addons, ground rules, combat) instead of one monolith. A domain write changes only that domain.
R3. Every setting value and every flag object V2 owns carries `schemaVersion`. Reading goes through a normalizer: a missing or unknown version is treated as absent (defaults), never interpreted (ADR 0001). Stale data is discarded only by an explicit, logged, GM-initiated cleanup, never silently overwritten.
R4. Reads are pure: reading or normalizing never writes. Writes happen only on explicit user or authority actions.
R5. Writes of shared state go through the write gateway; two GMs saving different domains do not overwrite each other. Concurrent saves of the same domain are detected and the later one is told the data changed.
R6. Invalid input is rejected with a visible message and the previous value kept. Nothing is silently clamped, truncated or substituted; if clamping is by design (documented range), the UI shows the range.
R7. A world needs no unbounded growth: no dynamic per-scene setting keys; logs and ledgers have age-based pruning.
R8. Rarities are hardcoded in code (ADR 0002) and are not a setting. Unknown rarity ids fall back to the lowest tier and are reported once through the logger.

### Module configuration UI
R9. One GM-only configuration window, sections reflecting settings domains (Player Sheet, Inventory, NPC, Items, UI, Addons, plus feature sections added by their specs). Sections are navigable by keyboard.
R10. Forms use real form data (no scraping of DOM attributes, no HTML-string rows). Each section has draft, Apply and Cancel; leaving with unsaved edits warns. Switching sections preserves unsaved inputs.
R11. One Save is atomic from the user's view: if several settings are affected and any fails, none changes and the user is told which failed.
R12. Destructive removals (a resource, an attribute, a layout) ask for confirmation and show how many items or actors reference them.
R13. Previews (such as notification preview) use unsaved values without saving them.
R14. Config validation includes legibility checks (for example warn when a chosen color is near the surface color).

### Addons panel (honest about each addon)
R15. The panel lists each addon with: what it does in Buxa, current status (active, installed but off, not installed), and the control it supports. It never implies an addon does more than it does.
R16. Sequencer: optional, provides only the scene loot and drop effect; toggle plus an effect file chosen from the image library; baseline works without it.
R17. Combat Tracker Dock: optional, only swaps combatant portraits for full-body art (combat-death spec).
R18. Game-icons.net: optional, only offers a one-click icon source preset if its folder is found; if the folder is missing the button explains and does nothing.
R19. Automated Animations and socketlib: informational only unless a future spec gives them a function; the panel says plainly that Buxa uses its own authority channel and does not need them.
R20. Detection uses each addon's real module id and API; unknown or renamed ids show "not detected" instead of failing. Which are recommended versus required is declared in the manifest; none is required for baseline.

### Localization
R21. Every user-facing string comes from a localization key from day one; the manifest declares `languages`; `en` is complete and first. A check fails the build on hardcoded UI text, missing keys, or unused keys.
R22. Data defaults (names of fields, resources, attributes) are English keys too. Adding another language is only adding a file.
R23. Text is never built by concatenating translated fragments; plurals and numbers use localized formatting.

### CSS and style
R24. One token layer defines colors, spacing scale, borders, radii (mostly zero), motion durations and easings, z-index scale and the dark navy palette; the rarity palette for the fixed 12 tiers is defined here and resolved to concrete variables before first paint.
R25. Ordered cascade layers: tokens, base, components, features; all selectors namespaced `.bxf-`; no `!important` in module code (a check enforces it); one bundled entry, no import chains; no orphan stylesheets; no hardcoded colors in feature CSS.
R26. The component kit (button, tab strip, tile, tooltip, slot, orb, nameplate, dialog frame, toast) is the only way features get their chrome; kit and approved Claude Design system stay in sync via tokens.
R27. First paint is correct: rarity colors never flash a wrong color on first render, on drag ghost, or on pickup (owner answer 2 locates the legacy flash at pickup and drag). Animated properties are never transitioned from a default value; a first-frame screenshot test covers sheet open, directory, drag ghost and pickup.
R28. Respect reduced motion, minimum hit target sizes, narrow windows and canvas zoom.

### Logger and safe mode
R29. One structured logger with levels and a debug toggle; no raw console output elsewhere. User-facing messages go through the notification service, with a policy for which errors toast and which only log.
R30. Safe mode: if stored config is corrupt, a feature fails during startup, or the GM requests it, Buxa disables affected features, keeps the world usable, never writes over the data, and shows a notice with a "copy diagnostic" action. Leaving safe mode requires fixing or explicitly discarding the bad data.
R31. Startup registration of sheets, settings and hooks is one module with a smoke test that proves registration succeeds against Foundry's real calling conventions (the legacy sheet registration crash).

### Authority service
R32. One service decides who the authority GM is, by one deterministic rule, and exposes it to all features. Features never implement their own election.
R33. All gameplay requests from players travel on one authenticated channel; the GM takes the sender identity from Foundry, never from the message body; every request is validated on the GM side (permission, ownership, range, data shape).
R34. If no GM is active, requests fail immediately with a clear message and nothing is queued (owner answer 14). If two GMs disagree about authority, writes are blocked and the disagreement is logged and shown.
R35. A request has an id, a user and a payload fingerprint; replays and mismatched reuse are rejected (shared with the scene-items ledger).
R36. Queue limits, timeouts and "check before retrying" messaging are defined once.
R37. Hidden or GM-only item data is served through this channel only on authorized reveal (ADR 0003); the mechanism is Phase 2.

### Write gateway
R38. All document and setting writes by features pass one gateway that compares against current state and skips no-op writes, batches where possible, serializes per document, applies optimistic pending state for the UI, and reports failures with the affected documents.
R39. Multi-document operations use one stage, commit and compensate helper; partial failures roll back or are marked for GM review; no copied rollback code.
R40. Writes carry a revision where shared state demands it (scene items, containers, ledgers); a stale revision is rejected.

### Lifecycle manager
R41. Every overlay, ticker, timer, animation frame, hook and listener registers a cleanup with the lifecycle manager and is disposed on app close, scene change, document deletion and module disable.
R42. A leak test opens and closes each app and changes scenes repeatedly and asserts zero leftover objects, listeners and timers.

### Performance budgets (proposed numbers; measured in tests)
R43. Dragging stays at screen refresh rate with a full inventory; no re-render during drag; one pointer controller per board.
R44. Tab switch in any sheet or window completes without a full re-render and within 100 ms.
R45. Sheet open to interactive within 300 ms for a typical actor (numbers to be re-measured on the owner's machine).
R46. No sheet registers per-cell listeners; listener count per window is bounded and tested.
R47. Settings open and save within 200 ms for typical data; startup work for Buxa under 300 ms before ready.
R48. Directory render for 2000 cards stays responsive (virtualized or paged) and never blocks input for more than 100 ms.
R49. Each budget has an automated test; a regression fails `npm run check` or the perf suite.

### Manifest and checks
R50. Manifest declares id `buxaframework`, Foundry minimum and verified 14, dnd5e minimum 6.0.0 verified 6.0.5 (to be verified against real source), languages, a single style entry, and ships no audit or changelog files in the package.
R51. An automated check enforces dependency direction, file size guidance, forbidden patterns (Foundry globals in pure code, `!important`, hardcoded text, unregistered settings), and orphan CSS.

### Legacy gap additions (2026-11-08, GAPS §A, §E)
R52. Module configuration has a "Reset everything to defaults" action with confirmation that names what is reset; per-window resets cover only that window.
R53. Icon source shows where it points (User data or Core data) and the path ("Root" when empty); it is chosen in folder-select mode limited to .svg. The Game-icons preset points at its white-background folder.
R54. Warning settings (auto-dismiss 0-60 s, default 5; placement left / middle / right, default right, as illustrated choices; "Preview warning" with unsaved values) live in the UI section of module config. Scope: D7 (decided 2026-11-08: world default, each player may override).
R55. Public API and hooks are documented and versioned for inventory (move, cycle loadout, set sort, auto-sort, "inventory updated"), effects (effects.md R39) and combat lifecycle (combat-death.md R33).

### Legacy gap additions, second pass (2026-11-08, docs/legacy-audit/GAPS-2-2026-11-08.md)
R56. In a non-dnd5e world the module shows one clear error and starts nothing else.
R57. Startup: the active GM checks every actor's Buxa state in small batches within the startup budget (R47); a failing actor is logged and skipped, never blocking the rest.
R58. Outside edits (macros, dnd5e quantity edits, native deletes) trigger a reconcile of the affected actor (expired passive bonuses, clamped resources); only the client that made the change writes, or the active GM when no user is known.
R59. Configure Settings has a "Buxa module configuration" entry (GM only) that opens the module config.
R60. Public API: documented and versioned surface for config, actor state, level up, resources, damage reduction, initiative, proficiencies, item rules and rarity, item dice rolls, hotbar, weight, linked users, and window helpers (actor config, player or NPC settings, image picker, image library, item sheet, item config) that check permissions themselves.
R61. Public hook catalogue (versioned): prepareSheetContext (other modules can extend the sheet context), renderSheet, image updated, level up, resource / attribute / rebirth / proficiency / other-stats / linked-users / item / config updated, inventory updated, effect applied / removed / ticked, combat lifecycle.
R62. Socket: one channel (`socket: true` in the manifest) with a catalogue of message types (FX, NPC loot, transfers, GM availability ping); every payload is validated and the sender is taken from Foundry, never from the payload.
R63. Motion: one list of motion tokens (durations and easings) in the design system; every animation uses it and stops or shortens under reduced motion.
R64. Layout: windows adapt with container queries, not per-window magic breakpoints; each window states its minimum size.
R65. Typography and icons come from the design system (Barlow / Barlow Condensed); V2 ships its own original slot icons and FX artwork (level burst, level crown, rebirth sigil) with a stated licence.
R66. Slider plus number fields: typing a value beyond the slider's range extends the slider for that field without changing the configured maximum.
R67. Manifest has project url, manifest and download fields and real author; recommended modules carry compatibility ranges so the Addons panel can flag unsupported versions.

## Invariants (become tests)
I1. Every setting read returns defaults for missing or unknown `schemaVersion` and performs no write.
I2. Saving one settings domain never changes another.
I3. Normalizing normalized data returns the same data.
I4. Config Save is all or nothing.
I5. No localization key used in code is missing from `en`, and no hardcoded UI text exists.
I6. No `!important`, no hardcoded color in feature CSS, no orphan stylesheet.
I7. Rarity variables exist for all 12 tiers before first paint; unknown id resolves to the lowest tier.
I8. Exactly one authority at a time, or writes are blocked.
I9. A no-op write is never sent; two writes to one document never run concurrently.
I10. After any open and close cycle, lifecycle manager reports zero live registrations.
I11. Safe mode never writes to stored data.
I12. Each addon missing, renamed or inactive leaves baseline behavior unchanged.

## Edge cases
Corrupt or hand-edited setting; setting from another version; two GMs saving simultaneously; GM disconnecting during save; addon removed mid-session; localization file missing a key (shows key and logs once); settings read before registration (defaults); very small windows; scene change during save; world with data from legacy V1 under the same id (ignored, offered cleanup); config opened with no GM permission; browser zoom; reduced motion.

## Data that must persist (conceptual)
Versioned world settings per domain; versioned client settings per user (notifications, UI state, favorites); cleanup log of discarded stale data; diagnostic data kept only in memory unless the GM exports it. Rarity definitions are code, not data.

## UI states (for Claude Design)
Config window: section nav, active section, unsaved-changes banner, saving, save failed (names the failing setting), validation error, destructive confirm with reference counts, narrow window. Addons cards: active, installed but off, not installed, detected-but-unsupported version, each with plain description. Safe-mode notice and diagnostic copy. Toast variants. Empty and error states for every list. Light-weight preview states for notifications.

## Legacy bugs this must not repeat
One world-wide config object rewritten whole, last writer wins; untyped settings with no version registry; dynamic per-scene setting keys and an unbounded ledger; no localization with mixed languages in defaults; 103 CSS files, about 1850 `!important`, three token namespaces, serial import chain, orphan stylesheet; patch-layered file names; config window scraping DOM and building rows as strings; non-atomic multi-setting Save; silent rarity removal; unconfirmed destructive removal; near-invisible dark rarity color on dark surfaces; hardcoded game-icons path; barrel file kept for compatibility; architecture doc and checker drifting apart; election logic copied across files; first-paint flash from token collisions; sheet registration crash; name and image sync missing tokens in other scenes (sync must cover all scenes or say it does not).

## Open questions (not settled by owner answers)
Q1. Languages: English only at first (assumed), and is Portuguese wanted later?
Q2. Config saving model: one Apply per section (assumed) or autosave per section?
Q3. Which addons, if any, should become required rather than recommended?
Q4. Are the proposed performance numbers acceptable, and what machine and world size should they be measured on?
Q5. Should name and image sync between actor and tokens cover every scene or only the active one?
