# Legacy audit: Module configuration, foundation & visual style

Legacy root: `buxaframework legacy/` (v0.17.35). Behavior only; no code copied. Paths relative to legacy root.

## Purpose
Covers how the legacy module boots, stores configuration, exposes the GM config window, styles itself, and what its own architecture rules said versus what actually happened.

## Manifest facts (`module.json`)
- id `buxaframework`, v0.17.35, compat min 14 / verified 14. `socket: true`. Single esmodule `scripts/main.js`.
- System relationship: dnd5e min 6.0.0, verified 6.0.5.
- `recommends` (not `requires`): combat-tracker-dock, sequencer, autoanimations, socketlib, game-icons-net. None hard-required.
- NO `languages` entry and NO `lang/` folder. Localization is effectively absent (one `localize` call in all scripts); UI strings are hard-coded English, with Portuguese data defaults (e.g. "BASICO", "NOME").
- `styles` lists 6 files: the `buxa.css` entrypoint plus 5 loose files (138, 139, 183, 184, 185) NOT imported by `buxa.css`. `168-rarity-personalities.css` is orphaned (neither imported nor in manifest) = dead CSS.
- No manifest/download URLs, no packs. About 130 AUDIT/CHANGELOG/RELEASE md files ship in the module root.

## Bootstrap (`scripts/main.js`, 245 lines, cap 250)
- `init`: registers settings, one settings menu, builds public API object `game.buxaframework`, registers sheets.
- `ready`: normalization/migration pass and integration installs.
- Document hooks in main: createActor, createItem, updateItem, deleteItem, updateActor, deleteActor, canvasTearDown.
- File sits at its size cap, which pushes new hooks into scattered installers (e.g. `installRarityPickupFlash`) instead of one registry.

## Settings inventory
Registered through 9 `game.settings.register` sites. All `config:false` (hidden); only one menu is visible.

| Key | Scope | Type | Where | Content |
|---|---|---|---|---|
| `sheetConfig` | world | Object | main.js | THE monolith: fields, resources, attributes, proficiencies, inventory/equipment layout, items (rarities + background opacity/brightness), ui (toast duration/position, openFoldersLeft), addons, NPC, version |
| `sheetUiState` | client | Object | main.js | selected sheet page, presentation state |
| `assetFavorites` | client | Object | core/asset-browser-settings.js | favorite folders/images (data and public) |
| hotbar key | client | Object | apps/hotbar.js | custom hotbar state |
| sidebar world key | world | Object | apps/sidebar-edit-buttons.js | sidebar layout + per-user visibility |
| physical settings | world | Object | integrations/physical-item-settings.js | GM controls for physical items (incl. visual mode) |
| physical scene store | world | Object | same | legacy scene item records |
| transaction ledger | world | Object | same | item transfer idempotency records |
| `Buxa Scene Items (<sceneId>)` | world | Object, dynamic key per scene | core/physical-scene-partitions.js | scene item records, version 2 |

- Menu `playerSheetLayout` (restricted, GM only) opens the config app.
- Every setting is a free-form `Object`; no DataModel/schema, no `requiresReload`. Per-scene dynamic keys mean unbounded world-settings growth.
- Defaults in `core/constants.js` (217 lines): `SETTINGS` key list, toast defaults 5s / right, resource links, rebirth palette, full default sheet config (equipment grid 12x7, snap on, 50 inventory slots, addons: svgIcons off, carouselTracker on, sequencer off).

## Foundation modules
- `core/config.js` (489): normalizes world config once, caches it, invalidates on `settings.set` and the world-setting onChange hook; any other writer must call the invalidate helper (fragile contract). Hand-written per-section normalizers with clamps (rarities capped 50, labels 32 chars). Migrations are inline version checks (`version < 4` rewrites legacy yellow `#d5a814`; old dice settings migrated), no migration registry.
- `core/value-equality.js` (19): deep structural equality for plain JSON, avoids redundant world-setting writes.
- `core/sync.js` (89): keeps actor name/portrait/token image in sync across prototype token and current-scene tokens only (other scenes not synced); uses an update-option flag against loops.
- `core/runtime.js` (54): pure re-export barrel kept "for compatibility", contradicting the no-dumping-ground intent.
- `core/notification-settings.js`: toast duration clamp 0-60s, position left/center/right; works before settings register (defaults).

## Config UI behaviors (`apps/layout-config*.js`, `templates/layout-config.hbs`, `styles/30-module-config-system.css`)
- One large GM-only window with 6 left-nav sections: Player Sheet, Inventory, NPC, Items, UI, Addons. Player Sheet and UI have sub-tabs. The active-tab indicator slides, positioned by JS-measured offsets written into CSS variables.
- One Save writes the whole `sheetConfig`; sub-pickers only fill form inputs and never save on their own, so unsaved sibling edits are preserved.
- Save also writes the physical-items visual mode into a separate setting: one button, several settings, not atomic.
- Layout editing: fields/resources/attributes lists, equipment layout editor (grid, snap, slot types such as gloves, belt, pants, boots), icon picker (built-in SVG addon from `assets/icons`, game-icons.net as external folder).
- Rarity config: add/remove rows (minimum one), name, color picker, flags (name color, animated glow, ornament, spectrum/RGB, name glint), per-rarity beam opacity 0-100, background mode (glint vs full), plus global background opacity and brightness sliders. Live preview via one CSS variable on the row. Remove has no confirmation and no warning about items that reference the rarity.
- Notifications: duration seconds, position (3 choices), preview button that uses unsaved form values.
- Addons page: cards for SVG Icons (built-in toggle), Carousel Combat Tracker (shows active/installed/not installed), Sequencer scene VFX (toggle plus asset path chosen via asset browser; accepts webm/mp4/gif/png/webp/svg), Automated Animations (info only), socketlib (info only; module keeps its own transfer channel), Game-icons.net (one click sets icon source to a hard-coded `modules/game-icons-net/whitebackgrounds` path).
- VFX picker and asset browser rely on Foundry FilePicker public APIs, source `data`.
- Values are read by scraping `data-*` attributes from DOM; rows are built as HTML strings (escaped). Templates exceed soft limits (layout-config.hbs 436 lines).

## Visual style facts
Organization: 103 CSS files, about 17.8k lines, numeric-prefix cascade 00 to 185, loaded via one 97-import `buxa.css` entry (serial `@import` chain, first-paint risk) plus the 5 manifest extras. File names show patch layering ("polish", "refresh", "latest-polish", "refinement"); rarity alone spans about 10+ files (95, 99-101, 107, 148, 162, 165-166, 168, 173-178). About 1850 `!important`. ARCHITECTURE style tree (30-config, 31, 35, 37) does not match the real files.

Tokens: `00-foundation.css` defines `--buxa-*` on `.buxa` (grayer palette, 3px radius). `122-design-tokens.css` redefines the same names on several scopes (sheet, world item directory, folder panel, popovers) as a "dark navy restoration". Later files also use `--buxa-v2-*` and a separate `--bfx-*` set (184); three token namespaces coexist and many files still hard-code the same hex values.

Palette (final navy layer): bg-0 #070b12, bg-1 #0b111b, bg-2 #0e1623, bg-3 #142033, bg-4 #1a2a40, border #27394e, border-soft #202e41, text #eaf2fc, muted #91a4ba, faint #667f99, accent #7fbce9, gold #e0bc64, danger #dd5668, success #79c8a5. Radius 0 (square surfaces, enforced with `!important`; config window excluded). Transition 120ms; shadow 0 8px 22px rgba(0,0,0,.22). Original first layer for reference: bg #090b11, accent #43a6ed, gold #d5a814.

Rarity defaults (12; id, color): junk #59616d, common #9098a6, uncommon #55c86a, rare #4d98f0, epic #9a68e8, legendary #f2ca43 (glint), mythical #ffca43 (animated, ornament, spectrum, glint), relic #f060b8, masterwork #df4e56, secret #08090c, divine #78ddff, special #ff202c. Relic through special: animated + ornament + glint. New custom rarity default #9aa4b2. Config default `items.rarities` is empty; the normalizer substitutes these defaults (cap 50). Name colors under luminance 0.34 are lifted for legibility. Rarity tier 0-4 (`core/rarity-tier.js`) drives loot-beam intensity. Effects are data-driven via per-element CSS variables; animations use registered custom properties because `!important` inside keyframes is ignored by browsers (fixed in 0.15.0).

Rebirth (attribute) styles: 11 colors with roman numerals I-XI (#8b93a1, #55b86a, #4d8fe6, #9b6de3, #d6a832, #e58638, #df5b67, #e85aa5, #50c8ce, #50c8ce, #69d7ff).

Fonts: inherits Foundry `--font-primary`; ad-hoc stacks `Inter, Segoe UI, system-ui`, `Arial` (scene item menu), serif `Georgia, Times New Roman` for rarity names and increase headings. No bundled web fonts.

Spacing: compact density, 12px labels, weights 650-800; no spacing-scale token.

First-paint / red flash: no explicit finding in what I read. Nearest items: the arrival-pop flash (`apps/rarity-pickup-flash.js`) retries at 140ms and 420ms because the sheet re-renders asynchronously after createItem; rarity `special`/`masterwork` are saturated reds; the `@import` chain plus three competing token layers could let the older gray palette show briefly (hypothesis, unverified). Toasts fall back to defaults before settings register (explicit first-load guard).

## ARCHITECTURE.md rules and drift (`ARCHITECTURE.md`, `check-architecture.mjs`)
Rules: main.js bootstrap only (hard 250); apps may import core, core must not import apps; integrations must not own sheet rules; dnd5e document paths only in `core/dnd5e.js`; no generic utils file; world config in world settings, actor gameplay state in flags, presentation state in a client setting, temporary state in instances; one module per feature with its own state/UI/style; size limits JS 500 soft/700 hard, CSS 800/1000, hbs 350/500; pure geometry modules must not call Foundry APIs.
Checker enforces only: line counts, existence of relative JS and CSS imports, manifest style files exist, main.js cap. It does NOT check dependency direction, dnd5e path isolation, settings registry, `!important`, unused CSS (orphan 168 passes), token duplication, or i18n.
Current run: passes, 383 files, 12 soft warnings. Closest to hard cap: inventory-controls.js 699/700, physical-item-transfers 683, sidebar-edit-buttons 682, inventory.js 674, combat-encounters 668; templates item-config 499/500, layout-config 436, player-sheet 425.
Drift: files sit 1 line under cap (split to satisfy the counter, not designed); doc trees list about 45 scripts vs about 260 real; runtime.js barrel persists; settings registered in 6 files despite "main registers settings"; core/ holds unrelated domains (physical scenes, notifications, asset-browser settings); sidebar, hotbar, encounters, physical items and scene FX exceed the documented structure.

## Legacy self-report (AUDIT-STATUS-0.17.15)
107-finding audit: 44 addressed, 11 partial, 3 guarded but unverified, 34 open, 15 integration/test gaps. Legacy admits only 29 were source limitations, 62 potential risks, 16 test gaps, and there is no live V14 multi-GM certification; passing Node tests do not prove a working world. Open themes nearby: separate write queues for roster vs dead drawer (N001), per-client hotbar shortcuts differ for GM vs players (N003), normalization silently drops corrupt rows (N006), stale packed container contents (N011).

## Foundation weaknesses
1. One giant `sheetConfig` world setting: whole-object rewrite, last-writer-wins between GMs, growth, costly normalization (hence cache plus fragile invalidation).
2. Untyped `Object` settings; schema only in hand-rolled normalizers; no version registry.
3. Per-scene dynamic setting keys and a transaction ledger in world settings (unbounded growth, no pruning).
4. No localization; Portuguese data defaults mixed with English UI.
5. CSS: 103 files, 1850 `!important`, three token namespaces, patch layering, serial `@import`, orphan file, manifest/entry split.
6. Config UI: DOM scraping, HTML-string rows, non-atomic multi-setting save.
7. Hard-coded external module paths; only active/installed flags for optional modules.
8. Compatibility barrel and shims freeze internals.
9. Docs and checker drift; size limits are the only enforced architecture.
10. Name/image sync misses tokens in non-active scenes.

## Known bugs / defects
- `168-rarity-personalities.css` never loads (dead feature styling).
- Rebirth palette IX and X share one color (likely unintended).
- `secret` rarity #08090c is nearly invisible on the navy surfaces unless lifted; borders/backgrounds using the raw color vanish.
- Rarity removal is silent; items referencing it fall back by index.
- Config Save spans several settings without a transaction.
- Token sync ignores non-active scenes.
- Hard-coded game-icons path breaks on a different install layout.
- Architecture doc stale; checker cannot catch layering regressions.

## What I would do differently (v2)
- Typed, DataModel-backed settings per domain (rarities, layout, notifications, addons, physical), each versioned with a migration list; keep keyed stable ids.
- One token layer, rarity colors generated from data into one style block; no `!important`; CSS `@layer`; single bundled entry, no `@import` chains.
- Rarity as pure data (color, tier, effect flags) consumed via CSS variables; contrast validation at config time (warn on near-black or near-surface colors).
- Real `lang/en.json` (plus pt-BR if wanted) and `languages` in manifest from day one.
- ApplicationV2 forms with proper form data and draft/apply/cancel; confirm destructive removals; keep the unsaved-preview idea.
- Decide hard `requires` vs `recommends` per feature; detect via module API.
- CI to enforce layering (import graph), a settings-key registry, and CSS lint (no important, orphan detection, token usage).
- Keep audit/changelog notes out of the shipped package.

## Open questions for the owner
1. Is the 12-rarity default set (order, colors, near-black "secret", red "special") canonical, or should v2 start smaller?
2. Languages: English, Portuguese, or both? Which locale for data defaults?
3. Keep a single GM-wide Save with whole-config rewrite, or per-section autosave?
4. Is dnd5e 6.0.x on V14 the only target (no V13 support)?
5. Which addons stay optional vs required (Sequencer, socketlib, combat-tracker-dock, game-icons-net, AutoAnimations)?
6. Keep the square navy look as final, or revisit the palette (legacy referenced a Figma design)?
7. Keep all rarity effects (beam, ornament, spectrum, glint, full background) or reduce to a few tiers?
8. Where did you see the red flash / first-paint problem (sheet open, directory, pickup)? None found in the files read.
