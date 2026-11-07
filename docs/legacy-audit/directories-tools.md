# Legacy audit: Directories, sidebar & tools

Source: legacy `scripts/apps/{directory-*,item-directory-*,item-folder-panels,world-directory-*,sidebar-*,asset-browser,document-editor*,image-picker,svg-picker,actor-creation-presets,actor-token-ghost,source-item-navigation}.js`, `scripts/core/{asset-browser-*,sidebar-button-layout,notification*,icons}.js`, CHANGELOG 0.16.4-0.16.9 and 0.17.17-0.17.31, AUDIT-STATUS-0.17.14/15, AUDIT-0.16.7. Depth: structure plus key logic skimmed; not every line of the ~5.6k LOC was read (sidebar-edit-buttons.js 681 lines and world-directory-generic.js 441 lines only partly). Legacy notes repeatedly say live Foundry V14 verification was never done.

## Purpose
Replace Foundry's native Items/Actors/Scenes directories with Buxa card-based workspaces (pinned Main folder, bottom tabs, floating folder panels, multi-select batch edit). Also: a custom Image Library (asset browser) used by every art field, an Actor/Item document editor (single + batch), a sidebar tab-button editor (reorder, hide, remove, folder buttons, per-player visibility), a toast notification system, an actor-creation preset dialog, a drag ghost for dropping Actors on the canvas, and "reveal source item" navigation inside the actor sheet.

## Behaviors
**Main folder (directory-main-folder.js)**
- One real, pinned "Main" Folder per world type (Item, Actor, Scene), identified by `flags.buxaframework.directoryMain === type` OR simply being a root folder named "Main". The Buxa-flagged one wins on duplicates.
- Active GM auto-creates it at `ready`; recolors pre-existing Main folders to a fixed color; never reparents or rewrites existing documents.
- preCreate hooks put newly created WORLD docs (not embedded, not pack, not `physicalTransfer`-flagged) into Main unless an explicit folder is given. New root folders also default into Main (except tab/main flagged).
- Main cannot be deleted, renamed or moved (preDelete/preUpdate return false). Sort: Main first, then natural-order name.

**Directory tabs (directory-tabs.js)**
- Bottom tab bar per directory: Main plus numbered custom tabs. Each custom tab = a real root Folder flagged `directoryTab === type`, hidden from cards, acting as an invisible container; its children render at view root.
- Visibility rule: an entry belongs to a view if its nearest tab/Main ancestor is Main (shared in every view) or is the selected tab; unassigned root entries show only on the Main tab.
- `+` creates a tab with the lowest unused integer name (no popup). GM-only inline rename and context menu: "Delete tab" (contents moved to Main) / "Delete all" (recursive delete bottom-up, with warning, cycle guard).
- Active tab is per-client; dropping a doc or folder on a tab button moves it there.
- Drop destination (directory-drop-destination.js): explicit folder card wins, then floating-panel folder, then blank workspace = active tab root. Blank space on the Main tab moves OUT of Main to plain root; only dropping ON the Main folder moves into Main. Drops allowed over the whole list except tab bar, toolbar, search, multi-edit toggle.
- Validation: destination must be Main or a tab of the same type; no folder into itself/descendant; Main and tab roots not movable; cross-type rejected; GM only.

**Item directory (item-directory-*.js, item-folder-panels.js)**
- Card rendering (rarity color, `LV n` badge from levelRequirement), tree build, search, sort modes manual/name/rarity, reorder via Foundry integer sort (no parallel order flags).
- Floating folder panels: clicking a folder opens a window listing child folders and items; refreshed on any item/folder create/update/delete hook; can open to the left (`ui.itemUi.openFoldersLeft`); they are drop targets across header/footer and are not re-rendered during an active drag.
- Create Item popup (name + default type; writes `itemKind` and initial rarity flag), create/edit folder popups, action menu, inline delete confirmation (GM trashcan delete in 0.16.4 intentionally has none). "Move folder" context entry for mouse-free moves with cycle protection.

**Actor/Scene directories (world-directory-generic/shared.js)**
- Same engine parameterized by type: toolbar, search, manual/name sort toggle, tree, drag reorder (manual sort only), folder drag move, native Foundry folder drags recognized. Re-render requested via hooks + folder hooks + `updateSetting`, coalesced with requestAnimationFrame.

**Multi-edit (directory-multi-edit.js)**
- Per-kind (Item/Actor only; no Scene) controller: toolbar toggle, selection bar (count, Clear, Apply). In select mode a capture-phase click toggles selection (normal open suppressed), drag is blocked, Escape exits; deleted docs pruned from the selection; classes toggled without re-render. Apply opens the batch editor.

**Document editor (document-editor*.js)**
- ApplicationV2 930x690, resizable, tabbed. Actor mode: general + prototype-token fields with live token preview. Item mode: rarity, stackable, can-equip, etc. GM only, world docs only (no pack, no parent).
- Single mode writes only fields the user touched. Batch mode (more than one doc or forced) has a per-field "apply" checkbox; only checked fields are written; warns if none checked.
- Patches for all docs are built before the first write, then one `updateDocuments`; busy lock; closes on success. Artwork fields open the Asset Browser.

**Asset browser / Image Library (asset-browser*.js, core/asset-browser-*)**
- ApplicationV2 over Foundry `FilePicker.browse` (sole listing authority); sources `data` and `public`; views grid/list; sizes small/medium/large; collections all/favorites/used/unused; debounced search; "show more" paging (180 initially); breadcrumb, up, home; favorite folders and images; delayed preview.
- Start location: always the configured Addons > Icon source (`sheetConfig.addons.iconSource {source,path}`), ignoring the caller's current path; exception: directory-select mode keeps the unsaved selection.
- Gallery scan: breadth-first recursive index under the root, 4 concurrent browses (max 8), budgets 10,000 folders / 100,000 files (hard caps 100k/500k), cancellable, progress every 8 folders, failed paths collected, deterministic order, stays inside the root. A generation counter discards stale responses; close sets a disposed flag.
- "In use" index: world Items (img, `itemImg` flag, stack images and layers, nested backpack snapshots up to depth 12 / 10,000 visits / 250 children), Actors (img, prototype token, embedded items), Scenes (background, tokens, tiles), and for GM only the physical ground-item partitions per scene (`physicalSceneV2_<id>` if initialized, else legacy aggregate / scene flag).
- Result via `onSelect(path)` callback; optional clear; optional folder-select commit.

**Pickers**
- image-picker.js: per-actor form for fullbody (`actor.img`) and token images, each via the Asset Browser, written through core/sync helpers; owner only.
- svg-picker.js: grid of built-in module icons (body, token, 17 equipment glyphs) plus a browse restricted to `.svg` (non-SVG gets a warning); clear supported.
- item-config-image-picker.js: thin wrapper.

**Actor creation presets**
- Choices from available system types: Player (character, sheetClass BuxaPlayerSheet), NPC Visual and NPC Quick (npc, sheetClass BuxaNpcSheet, `npc.sheetMode`), plus any other system actor type as `system:<type>`. UI-only presets, not new document types.

**Actor token ghost**
- While dragging an Actor card over the canvas, shows a CSS-transformed footprint (prototype token width/height x grid size), snapped via `Token._getDropActorPosition` with fallback to token-layer snapping; no snap on gridless; only active over the board element; never creates tokens or writes documents.

**Source item navigation**
- Clicking `[data-source-item-id]` reveals the exact embedded item by id (never by name): switch to Inventory tab, persist UI state, click the right equipment sub-tab, open a closed storage pouch and re-render if needed, scroll and flash the row (about 1.15 s).

**Sidebar button editor (sidebar-*.js, core/sidebar-button-layout.js)**
- "Edit Buttons" launcher on the native tab rail. Edit mode: wiggle, drag with pickup ghost and insertion slot, neighbor shift, keyboard reorder, native tab activation blocked (pointer/mouse/touch/key), right-click context bubbles (Hide / Delete / folder actions), right-click on empty rail opens the Hidden Buttons drawer.
- Floating dock on the opposite screen edge, lower area: Save (me), GM "Save for everyone", Reset (world default / default), Snap, Auto-align, collapse. Repositions on ~12 Foundry render/close hooks and viewport resize, avoids Foundry UI, sits under GM Controls when that opens.
- Folders (max 32, name up to 36 chars, FA class or image icon via the Asset/SVG pickers), no nesting. Click opens a horizontal icon strip beside the sidebar (vertical when narrow) that follows sidebar expand/collapse/resize; entries navigate through V14 `Sidebar.changeTab(id,"primary")` with native-click fallback. Dragging a tab reveals an insertion slot beside each folder; drop on the slot nests, drop on the folder button reorders.
- Hide scope: only me / all players / specific players. GM visibility changes need "Save for everyone"; saving personal while world changes are pending is refused with a warning. Players cannot override GM-enforced hiding. Settings is movable but never hidden, removed or nested.
- Mount robustness: remount on renderSidebar/Tab and collapse/expand hooks, a MutationObserver on `document.body` as backstop, delayed retries at 650 and 1800 ms.

**Notifications**
- Own toast stack (`#buxa-toast-stack`, aria-live polite): info/success/warning/error (titles NOTICE/SAVED/WARNING/ERROR); strips "Buxa Framework:" / "Buxa:" prefixes; max 5 (oldest dismissed); close button; progress bar; role=alert for warning/error; position left/center/right; duration 0-60 s (0 = sticky); per-call timeout/position/title overrides. Settings read lazily from `sheetConfig.ui.warning`, defaulting before settings register.

## Invariants
- Tabs and Main are real Folders; documents are never copied or recreated by presentation; only newly created world docs are auto-placed; existing docs are never rewritten.
- Only GM mutates world structure (tabs, folders, moves, batch edit); players browse only.
- Main is undeletable, unrenamable, unmovable and always first.
- No folder cycles (checked on drop, move and delete ordering).
- Embedded actor Items, compendium docs and docs with a parent are never auto-foldered or batch-edited.
- Batch edit writes only explicitly applied fields; all patches validated before any write.
- FilePicker is the only listing source; paths with traversal (including multi-encoded `..`), URLs, control characters are never browsable as folders.
- Settings tab always reachable. Layout normalization is total: unknown ids dropped, new native/other-module tabs appended, no tab lost or duplicated, folder ids unique and prefixed `folder-`, ids match `^[a-zA-Z0-9_-]{1,70}$`.
- Personal layout flag overrides world default; GM-enforced hidden ids override personal choice for players.
- Ghost and navigation helpers never write documents (apart from the UI-state patch).

## Edge cases
- Pre-existing user folder named "Main" is adopted (recolored, becomes pinned and undeletable) instead of duplicated.
- Deleted tab while active, or stale drag destination (fixed 0.16.7).
- Cross-collection folder accepted as tab target (fixed 0.16.7).
- Blank drop on Main tab means "move out of Main" (deliberate, non-obvious).
- Multi-edit selection across re-renders; deleted docs pruned; Escape exits.
- FilePicker replies out of order, window closed mid-scan, remote S3/WebDAV (bounded concurrency), folder/file budget hit (truncated flag), failed folders reported.
- Favorites cap 400 per source/type; exceeding throws a user-facing error; folder favorites reject traversal.
- Cyclic or malformed backpack snapshots in the in-use scan (depth/visit caps); unregistered scene partition setting (registered on demand before read).
- Gridless scenes never snap; missing token size falls back to 1x1 and 100 px.
- Closed pouch containing the source item; item on a hidden equipment tab.
- Partial V14 re-render replaces tab nodes but not the launcher; full-viewport wrapper elements mistaken for obstacles (0.17.29); narrow viewport for flyouts.
- Toast `timeout: null` previously coerced to 0 = sticky (0.10.1 regression, now guarded).

## Data shapes
- Folder flags: `flags.buxaframework.directoryMain = "Item"|"Actor"|"Scene"`; `flags.buxaframework.directoryTab = <type>`. Tab folder: root, color `#59799b`, name = integer string, ordered by `sort` then name.
- Item flags touched here: `itemKind`, `item.rarityId`, `item.multiple.enabled`, `item.multiple.stackImages[{img,layers[{img}]}]`, `item.equip.enabled`, `itemImg`, `backpackContents[{data}]` (read only by the in-use scan).
- Actor creation: `flags.buxaframework.npc.sheetMode = "visual"|"quick"`; `flags.core.sheetClass = "buxaframework.BuxaNpcSheet"|"buxaframework.BuxaPlayerSheet"`.
- Setting `assetFavorites` (client, hidden): `{data:{folders[],images[]}, public:{folders[],images[]}}`, each at most 400 paths.
- Setting `sidebarButtonsWorld` (world, hidden): `{layout, visibility:{allPlayers:string[], users:{<userId>:string[]}}}` (at most 200 users).
- User flag `sidebarButtonsLayout`: `{version:1, order[], folders:[{id:"folder-*", name<=36, icon:{type:"fa"|"image", value}, items[]}], hidden[], removed[], snap, autoAlign}`. Image icon paths limited to modules/worlds/systems/icons/assets/http(s)/svg data URI, at most 400 chars; FA must match `fa-(solid|regular|brands|light) fa-*`; fallback folder icon. Limits: 32 folders, 64 tabs.
- Default tab ids: chat, combat, scenes, actors, items, journal, tables, cards, macros, playlists, compendium, settings, collapse.
- Inside the module-wide `sheetConfig` setting: `ui.warning {durationSeconds 0-60, position}`, `ui.itemUi.openFoldersLeft`, `addons.iconSource {source, path}`.
- Asset entry `{path,name,src}`; listing node `{files[],dirs[]}`; scan result `{files,folders,failures,failedPaths,cancelled,truncated}`.
- Physical ground items: setting `physicalSceneV2_<sceneId>` `{initialized, records[{data}]}`; legacy `physicalSceneItems`; scene flag `physicalItems`.

## Known bugs (code, tests, notes)
- Image Library "In Use" was wrong: scanned the legacy monolithic ground store instead of v2 partitions and missed quantity-dependent art (AUDIT 0.16.7; fixed, but both legacy fallbacks remain in code).
- Tab drag validation accepted cross-type folders and stale tab ids (0.16.7 items 12-13).
- Blank-space drops mis-routed across Actor/Scene panels; global Item-folder drag/context listeners intercepted Actor and Scene panel events (0.16.9).
- 0.17.19: ancestor-level activation listeners made tabs navigate during edit mode; needed a dedicated interaction-lock module.
- 0.17.20-0.17.31: twelve consecutive releases on dock/flyout placement, square-corner CSS overrides that regressed (0.17.21), flicker on rerender, flyout covering the directory header. Signals fragile heuristic geometry.
- N072 (open): directory installs page-global listeners; duplicate handlers on reinit possible. N091 (open): actor UI-state writes share one client queue.
- Code smells: multi-edit registers document-level capture listeners per kind with no teardown; sidebar editor combines a body-subtree MutationObserver, ~12 hooks and two timeouts; sidebar editor and document editor use native `ui.notifications` while other code uses Buxa toasts; sidebar-edit-buttons.js is dense and over size limits (architecture check warns on 12 files); Main detection by name "Main" can capture an unrelated user folder; toast settings live inside the huge `sheetConfig`.
- image-picker ignores an empty selection (cannot clear through it); batch editor and multi-edit exclude Scenes.
- Tests are mostly source-text assertions and pure-function checks; drag/drop and sidebar geometry were never verified live (stated in every changelog).

## UI states
- Directory: Main tab / custom tab / empty ("No matches") / search active / sort manual|name|rarity / multi-select (bar shown, cards highlighted) / floating panels open / drag-over blank workspace highlight / player view (no edit controls).
- Asset browser: loading folders, scanning with progress, truncated, partial failures, empty, collection filters, grid/list, three sizes, preview, favorite toggles, directory-select mode, clear allowed or not.
- Document editor: single vs batch, active tab, unselected fields dimmed, submitting (busy), token preview.
- Sidebar editor: idle, edit mode, dragging, dock collapsed/expanded, saving, context bubbles, hide dialog, folder name/icon cards, hidden drawer, flyout horizontal/vertical, layered under GM Controls.
- Toasts: four types, entering/visible/leaving, sticky vs timed, three positions, reduced motion.
- Ghost: hidden / over board / snapped / gridless.

## What I'd do differently
- Build on Foundry V14's native directory (DocumentDirectory, folder system, ApplicationV2 render hooks) and decorate cards rather than rebuilding tree, search, sort, drag and reorder. If custom rendering stays, keep ONE generic engine (Item currently has a parallel implementation next to the Actor/Scene one).
- Cut candidates: floating folder panels, "rarity" sort, bare-number tab names, horizontal/vertical flyout dual geometry, the 0.17.x opposite-edge dock auto-placement and GM-layer tracking, staggered circular bubbles, specific-player hide lists, wiggle/pop/spring animations, separate SVG picker app (fold into Asset Browser as an "icons" source), item-config-image-picker wrapper, image-picker app (call the Asset Browser straight from sheet fields).
- Consider replacing the sidebar editor with a settings-page list (up/down, hide toggles, folder grouping) and a fixed dock. High complexity for a cosmetic feature that fought Foundry layout for over a dozen releases.
- Main: hard-flag only (no name-based adoption); offer an opt-in migration for existing "Main" folders.
- Tabs: either a single world setting listing tab ids, or keep folders but encapsulate all special-casing (workspace resolution, isMain, delete rules) in one module tested against a fake `game`.
- One delegated, lifecycle-managed listener per app (AbortController), no document-level capture handlers left behind.
- One notification service (wrap or replace `ui.notifications`); give toast options their own client-scope setting instead of living in `sheetConfig`.
- Asset browser: keep FilePicker scan with budgets and cancellation and the traversal-safe path helpers; make "In use" lazy, cached and hook-invalidated, with the physical-item path source injected as a provider so the asset layer does not know ground-item storage.
- Batch editor: keep apply-checkbox and validate-all-then-write; make the field schema declarative.
- Real integration tests (Quench or Playwright) for drag/drop and sidebar rather than source-text assertions.

## Open questions for the owner
1. Is Foundry's native directory acceptable as the base (decorated cards), or is the full custom replacement (tabs, Main, panels) a product requirement?
2. Must v2 stay compatible with existing worlds' `directoryMain`/`directoryTab` folders, `sidebarButtonsWorld` setting and `sidebarButtonsLayout` flag, or can it break and ship a migration?
3. Is the sidebar button editor (folders, per-player visibility, dock) a must-have, or can it shrink to reorder/hide only?
4. Should the Image Library replace FilePicker everywhere or only for Buxa art fields? Are Used/Unused filters and favorites worth keeping, and who owns the ground-item path source?
5. Should Main auto-assignment apply to all new world docs (including other modules and imports) or only Buxa-created ones?
6. Do players ever need batch edit, tabs or favorites, or is all of this GM-only?
7. Should toasts replace or supplement `ui.notifications`, and keep position/duration settings?
8. Keep NPC Visual/Quick as a creation-time flag, or make sheet mode a sheet-level toggle only?
