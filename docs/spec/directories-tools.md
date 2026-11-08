# Spec: Directories, sidebar and tools

Status: draft for owner review. Sources: legacy audit `directories-tools.md`, FEATURE_MATRIX owner answer 10 (full custom replacement), ADR 0001. No legacy code is reused.

## Goal
Buxa provides its own Items, Actors and Scenes directories and its own sidebar button layout, plus the tools around them: image library, document editor, pickers, actor creation presets, notifications. The replacement must feel faster and clearer than Foundry's native directories without ever losing, misfiling or exposing a document, and without bypassing Foundry's permission rules.

## Scope
In: custom Items/Actors/Scenes directories (cards, tree, search, sort, drag, folders); Main folder; tabs; multi-select and batch edit; sidebar button editor, dock and flyouts; asset browser (image library); document editor (single and batch); image and SVG pickers; actor creation presets (Player, NPC Visual, NPC Quick); actor drag ghost on the canvas; "reveal source item" navigation; notification toasts.
Out: item and sheet content; scene item storage (scene-items spec); Journal, Tables, Cards, Macros, Playlists and Compendium directories (stay native); legacy folder or layout import (ADR 0001).

## Risk statement (owner decision 10 acknowledged)
Full replacement is a large milestone. The central risk is data safety: any bug in drag, move, delete, folder or batch logic can lose or misfile real documents, and any bug in permission handling can show or allow what Foundry would forbid. Therefore: the directories are a presentation and command layer over Foundry's real documents and folders; they create no parallel copies of documents; every mutation goes through the write gateway; and Foundry's own permission checks decide what a user may see or do. A safe-mode switch (R30) returns the native directory if Buxa's fails.

## Requirements
R1. The custom directories replace the native Items, Actors and Scenes sidebar tabs (owner answer 10). They display only documents the current user is allowed to see by Foundry's own permission and visibility rules; hidden or limited documents behave as in the native directory.
R2. Only users with the matching Foundry permission can create, move, rename, delete or batch edit; the GM-only parts (tabs, Main, structure changes) are GM-only. Every action re-checks permission at execution time, not only when the control is drawn.
R3. Documents are never copied or recreated by presentation. Moving a document changes its folder only. A move that fails leaves the document where it was and says so.
R4. A document must never end up in a wrong or nonexistent folder. After any move, delete-folder, tab-delete or batch operation, a verification step confirms every affected document still exists exactly once and is reachable; a mismatch is reported to the GM with the list of affected documents.
R5. Deleting a folder or tab never deletes documents unless the user explicitly picks "Delete all"; the default moves contents to Main. "Delete all" shows a count and a warning and processes in a safe order.
R6. Main folder: one real, flagged, pinned Main folder per document type. It cannot be deleted, renamed or moved and always sorts first. Main is identified only by the Buxa flag, never by name. If a user folder named "Main" already exists it is left alone and the GM is told.
R7. Newly created world documents without an explicit folder go to Main. This applies only to documents created through Buxa; documents from imports or other modules are not rewritten (Q1). Embedded documents, compendium documents and documents with a parent are never auto-foldered.
R8. Tabs: a bottom tab bar per directory with Main and numbered custom tabs. The GM can add, rename (inline) and delete tabs. An entry belongs to a view by its nearest tab or Main ancestor; the active tab is per client. Dropping a document or folder on a tab moves it there. Tab definitions are persisted in a way that cannot be confused with ordinary folders (Q2).
R9. Drop destination rule: an explicit folder card wins; then an open folder panel; then blank workspace means the active tab root. Blank space on the Main tab means "move out of Main to root" only if the UI says so explicitly with a distinct highlight. Dropping into itself or a descendant is refused; cross-type folder drops are refused.
R10. Cards show name, art, rarity color (Items) and level requirement badge; search, sort (manual, name) and drag reorder use Foundry's own sort values, never a parallel order store.
R11. Folder access: a folder opens as a panel or inline expansion (one design decision for Claude Design); panels refresh on document and folder changes and are not rebuilt during a drag.
R12. Multi-select: a toolbar toggle enters select mode (Items and Actors; Scenes as well if batch fields exist). Clicks toggle selection, drag is blocked, Escape exits, deleted documents are pruned from the selection, and Apply opens the batch editor.
R13. Document editor: GM only, world documents only. Single mode writes only fields the user touched. Batch mode has a per-field "apply" checkbox; only checked fields are written; none checked shows a warning. All patches are validated before the first write; writes are one batch through the write gateway; failure reports which documents were not changed. Field definitions are declarative.
R14. Actor editing includes general fields and prototype-token fields with a live token preview; Item editing includes rarity, stackable, can-equip. Artwork fields open the image library.
R15. Image library (asset browser): lists via Foundry's FilePicker only; sources data and public; grid and list; three sizes; collections all, favorites, in-use, unused; debounced search; paging; breadcrumb, up, home; favorite folders and images (cap enforced with a clear message); delayed preview; selection returns through a callback; optional clear; optional folder-select mode.
R16. Image library start location is the configured icon source in the Addons config, except in folder-select mode.
R17. Scan: recursive, bounded concurrency, budgets for folders and files with a visible "truncated" state, cancellable, progress shown, failed paths listed, stays inside the root; stale responses are discarded after close or restart.
R18. Path safety: paths containing traversal (including repeated encoding), URLs or control characters are never browsable or accepted.
R19. "In use" is computed lazily, cached, and invalidated by document hooks. It covers world Items (including stack art and nested bag snapshots with depth limits), Actors (image, token, embedded items), Scenes (background, tokens, tiles) and scene ground items through a provider supplied by the scene-items feature, so the library does not know ground storage.
R20. Pickers: one image picker flow (full-body and token art for an actor, clearing supported) and one SVG icon picker (built-in icons plus browse limited to `.svg`; non-SVG warns) inside the image library as an "icons" source; no separate picker windows duplicating the library.
R21. Actor creation presets: Player (character type), NPC Visual and NPC Quick (npc type with a stored mode, defaulting to Quick), plus any other system actor type. Presets are creation-time choices only, not new document types; sheet mode can still be switched later by the GM (Q3).
R22. Canvas drag ghost: while dragging an actor card over the board, show a footprint of the prototype token size snapped like Foundry would (none on gridless); active only over the canvas; never creates tokens or writes documents.
R23. Reveal source item: clicking a source reference reveals the exact embedded item by id (never by name): switches to the right sheet page and sub-tab, opens a closed pouch if needed, scrolls and flashes the row.
R24. Sidebar button editor: GM and players can reorder buttons and hide buttons for themselves; the GM can "save for everyone" and set world hidden buttons; folders group buttons (no nesting, capped count, name length cap, icon from the image library). The Settings button is never hidden, removed or nested. Normalization is total: unknown ids dropped, new native or other-module buttons appended, no button lost or duplicated, folder ids unique.
R25. Personal layout overrides the world default; GM-enforced hidden buttons override personal choices for players. Saving personal changes while world changes are pending is refused with an explanation. Reset returns to world default or system default.
R26. Sidebar dock: a small dock with Save, Save for everyone (GM), Reset, collapse. Placement is a fixed, documented position; it never auto-chases other UI by geometry heuristics. Flyouts for folders open beside the sidebar and follow sidebar collapse and resize.
R27. Navigation from sidebar buttons uses Foundry's own tab switching; native tab activation is blocked only while edit mode is on, and edit mode always has a visible exit.
R28. Notifications: one notification service with four types, a stack of at most five, close button, progress bar, accessible announcements (alert for warning and error), position (left, center, right), duration 0 to 60 seconds (0 means sticky). It wraps or replaces Foundry's notifications consistently so no feature uses a second mechanism. Settings are their own client-scope setting.
R29. Each app uses one delegated listener per window with cleanup; no document-level handlers left behind after close or re-init; all registered with the lifecycle manager.
R30. Safe mode: if directory or sidebar rendering throws at startup, or the GM turns the replacement off, Foundry's native tabs are restored without data loss and a notice explains why. Documents and folders are untouched by this switch.
R31. All user-facing text uses localization keys (English first).

### Legacy gap additions (2026-11-08, GAPS §D, §E)
R32. Create forms: New Item (kind, name, rarity), New Folder (name, colour), New Scene.
R33. Folder colours: chosen on create and editable; the Main folder is fixed red; shown on cards and panels.
R34. Context menus — Item: Edit, Duplicate "(Copy)", Ownership, Delete (inline confirm). Actor: also "Edit actor and token". Folder: Open, Create item, Create folder inside, Edit name and colour, Move folder (picker, no mouse drag needed), Delete.
R35. Cards show: rarity label, kind badge (Magic / Effect), type label, "×N", folder path on search hits, glint for animated rarities, "N entries" on folders. Actor cards: type · Level or CR · HP. Scene cards: thumbnail · W × H. Search matches custom labels.
R36. Sort cycles Manual, Name, Rarity (Items), with the same idea per directory.
R37. "Open folders as panels to the left" is a user setting (on: stacked side panels; off: inline tree). Panels have "+ create" and close in the header, "New folder" and a count in the footer; Escape or switching tab closes them all.
R38. Multi-select bar has a "Clear" button; select mode also offers bulk delete with confirmation (scene-items.md R44).
R39. Document editor actor sections: Actor, Token, Vision, Detection, Light (size, disposition, name and bar display, scale, bars, vision mode, light animation); the preview draws sight, light and detection radii. Item fields add quantity, weight, equipped.
R40. Sidebar edit dock: Cancel (discard), Add folder, Hidden buttons, Snap to grid and Auto-align (saved with the layout), Save ▾ (for me / for everyone), More ▾ (Reset to default, Reset to world default).
R41. Sidebar buttons have two states, Hidden and Removed. Hide scope: only me, all players, specific players (checklist). The hidden-buttons drawer opens by right-clicking empty sidebar space; restore by click or drag; GM-hidden entries show "Hidden by the GM".
R42. Sidebar reorder also works with the keyboard (ArrowUp / ArrowDown); pointer drag starts on a 170 ms press.
R43. Sidebar folders: icon from a Font Awesome class (live preview) or an image; name up to 36 characters; up to 32 folders.
R44. Actor drag onto the canvas: D6 (decided 2026-11-08: footprint plus a distance label "N ft"; Shift disables snapping).

### Legacy gap additions, second pass (2026-11-08, docs/legacy-audit/GAPS-2-2026-11-08.md)
R45. The Main folder's contents show in every tab beside that tab's own folders. A new tab is created at once with the next free number, no form.
R46. Creating an actor (or item) from a folder places it in that folder.
R47. Image library: search, favourites and in-use filters stay inside the current folder and subfolders; double-click picks once; Use is disabled until something is selected; hover preview; broken thumbnails marked; preview shows name, path and "used by".
R48. Image library resilience: a folder that cannot open keeps the previous one with a message; a failed source switch reverts; closing cancels the scan; late replies never reopen the window. Refresh recomputes "in use"; listings page in 180s; search keeps focus, caret and scroll.
R49. Ground items count as "in use" only for GMs, so players cannot learn of hidden items from "used by".
R50. Favourites per source, folders and images separately (400 each), per browser (decision E7, accepted 2026-11-08). Callers can set title, extension filter and allow-clear.
R51. Built-in SVG set: Body, Token, Weapon, Shield, Helmet, Chest, Pants, Boots, Gloves, Belt, Mask, Cape, Ring, Necklace, Misc, Potion, Scroll, Backpack, Gold; unknown slot types use Misc. These are V2's own original artwork with a stated licence.
R52. Image picker: an empty path leaves the image unchanged; an explicit Clear button removes it (decision E4, accepted 2026-11-08). External URLs stay rejected (decision E6, R18).
R53. Clicking a sidebar folder button opens the Foundry sidebar if it is collapsed.
R54. Notifications: headings Notice / Saved / Warning / Error with icons; empty messages dropped; each call may override duration and position; open toasts move when placement changes; on narrow screens the stack is full-width at the top; an invalid duration falls back to 5 s.
R55. Scopes (decision E7, accepted 2026-11-08): directory active tab per browser; "open folders as panels" world default with per-user override.

## Invariants (become tests)
I1. After any sequence of move, folder delete, tab delete and batch edit, the set of document ids is unchanged except for explicit deletes, and each document has exactly one folder.
I2. A user without permission to change a document cannot change it through any Buxa control, including via batch edit and drag.
I3. Folder move never creates a cycle.
I4. Main exists once per type, is never deleted, renamed or moved.
I5. Batch edit writes only checked fields; if validation fails for any document, no document is written.
I6. Layout normalization is idempotent and never loses or duplicates a button; Settings is always reachable.
I7. The image library never lists or returns a path outside the configured roots or containing traversal.
I8. Closing any app leaves zero global listeners, observers or timers.
I9. Turning safe mode on and off leaves all documents identical.
I10. Existing documents are never rewritten by directory presentation.

## Edge cases
Pre-existing "Main" folder; deleted tab while active; stale drag destination; cross-type folder as tab target; selection across re-renders; documents deleted by another client mid-drag; two GMs editing tabs; limited or hidden documents; very large directories (thousands of cards); search with no matches; FilePicker replies out of order; window closed mid-scan; remote storage latency; scan budget hit; favorites cap exceeded; cyclic bag snapshots in the in-use scan; gridless scenes; missing token size; closed pouch holding the source item; narrow viewports; sidebar collapsed during flyout; another module adds sidebar buttons; player with observer-only access; world with zero folders.

## Data that must persist (conceptual)
World: directory structure markers (Main, tabs) with schema version; sidebar world layout and enforced hidden buttons; notification defaults; icon source. Per user: personal sidebar layout, active tab per directory, asset favorites, notification preferences, directory view preferences. Per actor: creation mode (Quick or Visual). No document copies.

## UI states (for Claude Design)
Directory: Main tab, custom tab, empty, no matches, search active, sort manual or name, multi-select with bar, folder open, drag over blank space, drag over folder, drag invalid, player view without edit controls, loading large lists. Image library: loading, scanning with progress, truncated, partial failures, empty, collection filters, grid and list, three sizes, preview, favorite toggles, folder-select, clear allowed or not. Document editor: single and batch, tabs, dimmed unapplied fields, busy, token preview, error list. Sidebar editor: idle, edit mode, dragging with insertion slot, dock collapsed and expanded, saving, hide dialog, folder editor, hidden drawer, flyout horizontal and vertical. Toasts: four types, entering, leaving, sticky, three positions, reduced motion. Actor ghost: hidden, over board, snapped, gridless. Preset dialog: three presets plus other types. Safe-mode notice.

## Legacy bugs this must not repeat
Ground-item "In use" reading the wrong store; tab drag accepting cross-type folders and stale tabs; blank drops routed to the wrong directory; global Item-folder listeners intercepting Actor and Scene events; dozen releases of dock and flyout placement fixes from fragile geometry; activation listeners letting tabs navigate during edit mode; Main adopted by name capturing an unrelated folder; page-global listeners duplicated on re-init and never torn down; sidebar editor with a body-wide observer and delayed retries; two notification systems; toast settings buried in one giant config; image picker unable to clear; batch edit excluding Scenes without saying so; tests that only checked source text, never real drag and drop.

## Open questions (not settled by owner answers)
Q1. Should Main auto-assignment apply to every new world document (imports, other modules) or only Buxa-created ones? (Spec assumes Buxa-created only.)
Q2. Tabs as flagged hidden folders (as legacy) or as a setting listing tab ids with a field on documents?
Q3. NPC Visual/Quick: creation-time choice only, or also a sheet-level toggle? Is Quick the default?
Q4. Which of these may players use: tabs, favorites, batch edit? (Spec assumes GM-only for structure and batch edit; players may have personal favorites and sidebar layout.)
Q5. Per-player hide lists for sidebar buttons (specific players) or only "me" and "all players"?
Q6. Should the image library replace FilePicker everywhere or only Buxa art fields?
Q7. Floating folder panels versus inline expansion; "rarity" sort mode; keep or cut?
