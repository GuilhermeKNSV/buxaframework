# Spec: Scene (ground) items

Status: draft for owner review. Sources: legacy audit `scene-items.md`, FEATURE_MATRIX owner answers 7, 11, 14, ADR 0001-0003, brief 5.2. No legacy code is reused.

## Goal
Items can exist on a scene as artwork. Players with a linked character can drop, pick up, move and open them; containers work as chests. Every change is decided by one GM client, never written by players. Looting feels immediate and minimal (a name, one click) and never loses or duplicates an item.

## Scope
In: ground items stored on the Scene; containers (chests/bags on the ground); drop, loot, move, edit, transfer between surfaces (actor, scene, world Items); GM-authoritative channel; sight/distance/ownership checks; request ledger; loot nameplate; rarity beam; passive ground look; GM in-scene artwork editor (hover + E); GM trashcan; optional Sequencer effect; GM settings for looting and ranges.
Out: inventory placement rules and pouch internals (inventory/storage specs; this spec only requires that a scene transfer packs/unpacks them transactionally); rarity visual definitions (ADR 0002); NPC corpse loot (combat-death spec); legacy data import (ADR 0001: none).

## Requirements
R1. Scene items are stored on the Scene document the item sits on, so they scale with and are deleted with that scene (owner answer 7). Phase 2 must verify document size limits before this is final.
R2. Every scene item record has a stable unique id, a revision number, position, size, rotation, opacity, quantity, a snapshot of the item, and a reference to its origin. Every stored object carries `schemaVersion` (ADR 0001); an unknown or missing version is treated as absent, never interpreted.
R3. Only the authority GM writes scene item records and the actor/world items they trade with. Players send requests; they never write scene storage. One authority channel serves all actions (drop, loot, move, edit, transfer, container, trash).
R4. Looting, dropping, moving and container actions require an active GM (owner answer 14). With no GM online the player sees a clear "A GM must be online" message and nothing is attempted or queued.
R5. If two GMs are online, exactly one is authority at any time by one deterministic rule shared with the foundation authority service. Disagreement fails loudly and blocks writes rather than allowing two authorities.
R6. The GM identifies the requester from Foundry's authenticated sender, never from a field in the message. Requests from non-users are ignored.
R7. Every record write is revisioned: a write based on a stale revision is rejected and reported, never merged silently. Moving one item inside a container rewrites only the affected record or container part, not the whole scene store.
R8. Reads never mutate. Corrupt, duplicate-id or unreadable scene data blocks transfers on that scene (fail closed) and is shown to the GM; it is never treated as empty and never overwritten by a filtered subset.
R9. Interaction requires an explicitly linked character for the requesting user. GM implicit ownership is never a link. A player with no linked character, or whose linked character is not on the scene, is denied.
R10. Distance gate: token-center to item-center in scene units. Any missing or non-numeric coordinate counts as infinitely far and is denied. Coordinates accept numbers or numeric strings only.
R11. Sight gate (when scene token vision is on): an item is interactable only if the requester's linked token can see it. One pure sight function, fed by viewer, record and vision sources, is used both to decide display and to authorize the request. It samples enough points across the artwork that a transparent edge cannot reveal an item through fog. If the GM client cannot evaluate sight for that scene, the request is denied (fail closed) with an explanation, not a silent failure.
R12. The whole artwork must lie inside the scene's playable rectangle (padding respected). Drop point is the artwork center; stored position is top-left; the conversion lives in one place.
R13. Quantity is a safe integer; drop quantity is 1..available; quantity 0 is a valid stored stack but cannot be transferred. A transfer that finds the ground stack changed since the click is refused with "stack changed" and the player may retry.
R14. Order of operations for any transfer: write destination, confirm by re-read, then reduce or delete source; on failure roll the destination back. If rollback cannot be confirmed, mark the request needs-review and tell the GM which two locations to reconcile; never auto-retry.
R15. Request ledger: each request has a client-generated id bound to one user and one payload fingerprint. Replaying a finished id returns the stored result; replaying a pending or needs-review id is refused; reusing an id with a different payload or user is rejected. The ledger is an operation log with age-based pruning, not a size-capped blob.
R16. A GM review panel lists ledger entries needing review, lets the GM verify and mark them reconciled, and never retries on its own.
R17. Client timeout policy: after a fixed wait the client asks for status, then fails with "check before retrying" rather than resending blindly. Limits on queue depth and in-flight requests exist and are reported when hit.
R18. Containers: a ground record whose item has storage acts as a chest; contents are real items with a parent link (owner answer 5). Store, take, reposition and chest-to-chest all go through the authority. A container never contains itself or forms a cycle. A filled container moves and drops whole; partial deletion of a filled container is refused.
R19. Moving a bag to or from the scene packs/unpacks its contents in one transaction (all or nothing).
R20. Player move rules: the GM moves freely; a player may move an item only if enabled, with the linked token within move distance and the destination within a maximum distance of the original spot. Player moving is off by default.
R21. Secrecy (owner answer 11, ADR 0003): a scene item's hidden or GM-only data must not appear in anything a player client can read. A player-visible scene record carries only what a player may see. The mechanism is decided in Phase 2; this spec fixes only the requirement.
R22. Loot nameplate: right-click shows only the item name, in its rarity color, on a low-opacity dark background. No rarity word, thumbnail, buttons or "Take" text. Click loots, or opens storage for containers. Dismiss on outside click, Escape, or action.
R23. Rarity beam (brief 5.2): visible only while the right-click interaction is active; anchored to the bottom edge of the on-screen artwork (from sprite bounds and canvas scale); follows pan/zoom and the item (not the mouse); constant screen-space thickness; never covers or obscures the item; nothing persisted to the scene. The look per rarity is owned by ADR 0002.
R24. Passive ground look: a subtle neutral contact shadow only, never an opaque neon rarity ellipse. Glow layers sit behind the artwork.
R25. The owner's FX rejections are binding: no crossing-swirl, no dense or thick bright shaft, no green OPEN/Crate/pencil buttons, no large right-click menu.
R26. GM in-scene artwork editor: hover a scene item and press E to move, rotate, resize and set opacity, then save. The result must stay inside the scene. Only the GM can open it. Saves are revisioned writes through the authority.
R27. GM trashcan: GM-only; selects and deletes 1..N scene items and accepts world Items and actor items dragged onto it. Each deletion is recorded in the ledger. If any selected id is gone, the whole request is refused with "selection changed".
R28. Quick drop picks a deterministic free point near the actor's token (fixed candidate order, last candidate scene center) that passes fit and range checks; a GM without a token uses camera or scene center.
R29. Canvas drop targets: ground containers are hit-tested before actor tokens.
R30. Sequencer is optional. An effect plays on placed/looted/moved events only if the addon is enabled in config, active, and the chosen asset path is valid (relative, no scheme, no `..`, media extension). Any failure is a silent no-op with one logged warning. Baseline behavior is identical without it. Sequencer subscribes to events; canvas code does not call it directly.
R31. All overlays, tickers and listeners (nameplate, beam, ghosts) register with the lifecycle manager and are removed on scene change, item deletion and app close.
R32. GM ground rules (looting on/off, loot distance, players-may-move, move distances, drop-range limit and outline, always-show-loot, GM item view) are validated, versioned settings (see foundation-config spec).

### Legacy gap additions (2026-11-08, GAPS §D, §C)
R33. Quantity dialog for every drop and transfer of a stack: title, "Available N", −/+, Enter confirms, Escape or outside click cancels; skipped at quantity 1.
R34. World Items dragged from the directory: D1 (decided 2026-11-08: they are templates; a copy is created and the original stays; players need Observer on the world Item; I2 then covers actor, scene and chest only).
R35. A ground item or chest content dragged onto the Items directory or a specific folder becomes a world Item there (players need item-create permission).
R36. A ground item dragged onto a token or an open sheet goes to that actor; the sheet shows a live grid preview that keeps the grabbed cell; R or Shift+wheel rotates during the drag.
R37. During a ground drag a faint origin ghost stays at the start; Escape or window blur cancels and snaps back.
R38. Ground sprites show the stack art for the current quantity (items.md R79).
R39. Quantity on ground nameplates: D3 (decided 2026-11-08: "Name ×3" when quantity is above 1).
R40. Nameplate contrast: dark text on light rarity colours; brighter text and denser plate on high tiers.
R41. Looting plays a short "collected" exit on the nameplate and beam (reduced-motion aware) and a toast "X added to <character>".
R42. GM settings defined: ground look Beam or Shadow; "Always show loot" (D4, proposed: optional, off by default; when on, nameplates and effects stay visible); "GM item view" (on: GM sees every item; off: GM sees through controlled tokens, then linked ones).
R43. Dropping an equipped item to the ground clears its equipped state.
R44. Trashcan "select world Items" mode: click cards in the directory or folder panels (red outline), then "Delete selected" with confirmation. A ground item can be dragged straight onto the trashcan.
R45. GM controls panel: slides out from a screen-edge tab; Item tab with Looting and Trashcan sub-tabs; slider plus number for ranges; explicit "Save rules".
R46. Viewers with no linked character see ground items by Foundry's normal visibility.
R47. Several linked tokens of one player reveal items through their combined vision.
R48. Sequencer effects fade in and out and also play when a container is opened.
R49. Chest window: drag by header, kept in the viewport, one open at a time, closes on scene change or when the chest is gone. Keyboard: arrows move inside the mask, Enter/Space picks up and places, Escape cancels, a live status line announces each step. Only one transfer runs at a time.

### Legacy gap additions, second pass (2026-11-08, docs/legacy-audit/GAPS-2-2026-11-08.md)
R50. Transfers started from an unlinked token's sheet use that token actor's own item, never the world actor's copy.
R51. Distance and link checks apply to every path (directory → chest, chest → chest, chest → board, scene → directory); item-create permission never bypasses them.
R52. Drop range: measured from the dropping actor's own token; the boundary counts as inside; the GM is exempt; off means no limit; the outline shown while dragging equals the radius and follows zoom.
R53. A chest with looting off can still be opened, stored into and taken from; only picking up the chest itself is refused, with a message.
R54. Chests receiving items fill compatible partial stacks first; if not everything fits the whole transfer is refused and the chest is unchanged.
R55. Quick drop uses the actor's selected token when there is one.
R56. Defaults: GM item view ON (wins even with a blind token controlled); ground look Beam; looting on; player drop range off; range outline on; distances 0-10,000.
R57. Ground clicks hit only an item's occupied or visible area, so neighbours and rotated items cannot steal clicks; hidden containers are ignored.
R58. In Shadow mode nameplates use an opaque plate; Beam keeps the translucent one (decision E5, accepted 2026-11-08).
R59. GM tools to review and acknowledge transfers marked for review, and to diagnose a scene's items.

## Invariants (become tests)
I1. No client except the authority GM ever writes a scene item record.
I2. Items are conserved: for any request sequence, the total of an item across actor, scene and world either is unchanged or equals the requested change; never duplicated, never lost.
I3. Replaying any finished request id never repeats its effect.
I4. A stale-revision write is never applied.
I5. Corrupt scene data never gets written back and never reads as empty.
I6. NaN, null, empty, boolean or array coordinates never pass a distance, sight or fit check.
I7. A container never reaches itself through any chain of parents.
I8. Sight display and sight authorization agree for every sampled case.
I9. The nameplate shows exactly one text element (the item name).
I10. Beam bottom stays within a pixel tolerance of artwork bottom at several zooms; beam width in screen pixels is constant across zooms.
I11. After scene change or close, zero overlay objects, tickers or listeners remain.

## Edge cases
No GM online; two GMs; authority disconnects mid-transfer (pending entry not replayed, marked for review); item deleted or quantity changed between click and execution; chest overlapping a token; token hidden, vision disabled, or scene vision off; GM canvas on a different scene; fog edge with transparent artwork; scene with padding; gridless scene; oversized artwork; unplaced items left in removed container cells (kept, recoverable); Sequencer missing; canvas not ready; the same item dragged twice quickly; player with several linked characters (Q1); scene deleted while items remain (items go with it; GM warned beforehand where possible).

## Data that must persist (conceptual)
Per scene: a versioned list of ground records with revisions, and container contents linked by parent. World: ground-rule settings; request ledger (status, requester, fingerprint, result, timestamps). Per item: origin reference and instance identity (so copies are traceable), artwork defaults (size, rotation, opacity), beam and label offsets for scene display, a "cannot be looted" flag.

## UI states (for Claude Design)
Canvas item: normal, hovered, selected by GM for trash, fogged/hidden, art-missing fallback, shadow vs beam mode. Nameplate per rarity color, including dark rarities (readable on the dark background). Beam per rarity at several zooms. Drop: ghost, invalid footprint (distinct red), range outline, container and token highlight. Container window: simple and complex grids, shaped items, rotation, unplaced list. GM panel: looting settings, trash zone with count and "delete selected", ledger review list. Artwork editor: handles, opacity, save/cancel. Errors in plain wording: no GM, out of range, not visible, stack changed, needs review. Reduced-motion variant.

## Legacy bugs this must not repeat
Stale record overwriting newer contents (no revision); whole chest blob rewritten per move; NaN distance granting access; null accepted as a coordinate; empty store resurrecting items; GM implicit ownership treated as a link; unreadable storage treated as empty; fog leak via transparent edge; center vs top-left confusion; scene padding ignored; two copies of sight logic; rollback code copied about fifteen times; ledger capped by size with stuck pending entries; two authorities during connect; unknown rarity silently getting a weaker look; board-image data normalized in two places; ledger migration on the hot write path.

## Open questions (not settled by owner answers)
Q1. Player with several linked characters: nearest token, active one, or must pick?
Q2. Is GM trash permanent only, or soft-delete with undo? May players trash their own drops? (Spec assumes permanent, GM-only.)
Q3. Keep player move rules as in legacy, or drop player movement?
Q4. Are the default distances (loot 10 ft, drop 10 ft, move 10/15 ft) acceptable?
Q5. Server-side sight check needs the GM canvas on that scene; accept "denied with explanation", or add a distance-only fallback when the GM is elsewhere?
Q6. If Scene size limits (Phase 2 check) are too tight for large nested chests, may large containers spill into a GM-owned document?
