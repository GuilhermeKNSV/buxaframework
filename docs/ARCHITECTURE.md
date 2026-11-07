# Buxa V2 — Architecture (Phase 2 draft, needs owner approval)

Targets Foundry V14.369 + dnd5e 6.0.5. API facts: `foundry-api-notes.md`. Decisions: `adr/`. Data: `DATA_MODEL.md`.

## 1. Layers (enforced by `npm run check`)
```
src/
  core/          pure logic. No Foundry globals, no DOM, no imports from other layers.
  data/          schemas, versions, normalizers, defaults, migrations (pure; imports core only)
  services/      Foundry-aware orchestration (imports core, data)
  ui/            ApplicationV2 apps, component kit, templates, CSS (imports services, core, data)
  integrations/  canvas/PIXI, Sequencer, Combat Tracker Dock, dnd5e adapters (imports services, core, data)
  main.mjs       wiring only: hooks → registration → services start
```
Rules checked by `tools/check-architecture.mjs`: import direction; `core/` and `data/` free of `game`, `foundry`, `CONFIG`, `ui`, `canvas`, `Hooks`, `document`, `window`; soft 400 / hard 600 lines per JS file; no hardcoded UI strings in templates/JS (i18n check); no `!important` in CSS outside the reset; no per-cell listener patterns (`querySelectorAll(...).forEach(addEventListener)`).

## 2. Single sources of truth
| Concern | One owner |
|---|---|
| Rarities (12, hardcoded) | `core/rarity/` (ordered list = ranking) + `ui/styles/rarity/` (one file per tier) — ADR 0002 |
| Geometry (shape, rotation, mask, mode footprint) | `core/geometry/` — used by ghost, hover, legality, save |
| Inventory placement & stacking | `core/inventory/` returns a **plan**; `services/transactions` applies it |
| Progression balances | `core/progression/` derives from ledger events + current config — ADR 0007 |
| Document writes | `services/write-gateway` — ADR 0006 |
| Shared/GM-only operations | `services/authority` (socket → active GM) — ADR 0006 |
| Item use | `services/item-use` pipeline — ADR 0012 |
| Settings | `services/settings-registry` + `data/settings/*` schemas |
| Lifecycle (listeners, RAF, timers, overlays) | `services/lifecycle` — every resource registered with an owner and disposed on close / scene change / actor delete |

## 3. Data placement (ADR 0005, details in DATA_MODEL.md)
- **Item rules** → `flags.buxaframework.item` on Item documents. **Actor state** → separate sub-flags per domain (`progression`, `inventory`, `equipment`, `npc`) so a drag writes only the inventory flag.
- **Pouch contents** = real Actor items; parent link uses dnd5e's native `system.container` where the bag is a dnd5e container, plus our compartment/cell placement in the actor's inventory flag (answer 5; dnd5e native container model verified).
- **Hotbar** → User flags, keyed by actor uuid (answer 6).
- **Scene loot** → Scene flags, one record per pile (answer 7). No size cap exists (verified), but everything is broadcast, so records stay compact.
- **Config** → several small world settings by domain (not one giant object); client UI prefs → client settings.
- Every stored object carries `schemaVersion` and `rev` (revision counter). Reads normalize **without writing**; unknown/missing version → ignored (ADR 0001).

## 4. Writes, authority, transactions (ADR 0006)
- **Write gateway:** all writes go through it. It diffs against current data, skips no-ops, serializes per document, uses V14 `_del`/`_replace` operators (not deprecated `-=`), and reports failures as user notifications + log. No silent writes.
- **Revision check:** each flag object has `rev`. A write states the `rev` it was based on; if it changed, the operation is re-planned from fresh data (or fails visibly). This replaces legacy client-local locks.
- **Authority:** player actions on their own actor run locally through the gateway. Anything touching documents the player can't own (scene loot, other actors, GM-only data, world settings) is a **request** over `module.buxaframework` socket to `game.users.activeGM`, validated on the GM (sender id, ownership, distance, sight), applied as a transaction, answered with a result. No active GM → the action is refused with a clear message (answer 14).
- **Transactions:** a multi-document operation = ordered steps with compensations. If a step fails, completed steps are compensated in reverse; a failed compensation is logged as "needs review" in a small GM-visible journal. One helper, used everywhere.

## 5. Eventing & rendering (ADR 0013)
- Foundry hooks → `services/events` (typed bus: `actor.inventoryChanged`, `item.rulesChanged`…) → apps re-render **only affected parts** (`render({parts})`).
- Sheets are our own `ActorSheetV2` / `ItemSheetV2` subclasses (not extending dnd5e's), registered by **one** `registration` module calling `DocumentSheetConfig.registerSheet` as a method (verified: unbound call throws).
- Active tab/page and scroll stored in app state and restored after render. Tab links handle clicks via `closest()` (verified gotcha: core reads `event.target`).
- Boards: one delegated pointer controller per board; the drag ghost is a transformed element; **no render during drag**.

## 6. dnd5e integration (ADR 0011, 0012)
- Bonuses that must affect real rolls → ActiveEffect changes on dnd5e 6 roll-bonus fields (`…check.roll.bonus`, `system.rolls.*`), never old `bonuses.*` keys (removed in 6.2).
- Item use wraps `activity.use` with `usage.consume=false` when Buxa consumes; writes `uses.spent`. Idempotency token per use; re-read before write.
- Recharge: `dnd5e.combatRecovery` / `restCompleted` hooks + our per-turn rule (answer 16).

## 7. Effects (ADR 0009)
Effect **templates** live on items (flag). Using the item applies a real V14 **ActiveEffect** to the target carrying our flag (`tick formula`, `turn rule`, `remaining`). Stat mods = AE changes. Per-turn ticks run on the active GM from `combatTurnChange`; rule per effect: every turn or affected actor's own turn. Expiry uses V14's native duration fields.

## 8. Secrecy (ADR 0010 — accepted: A, fallback B)
Verified: Foundry sends **all** documents, flags and settings to every client. Options:
- **A. GM-only compendium (recommended to spike in M1):** secret records stored in a world compendium with player ownership NONE; GM serves revealed parts through the authority channel. Whether the server enforces compendium ownership on reads is **UNVERIFIED** — M1 spike tests it with a player login.
- **B. Encryption:** secrets encrypted with a key kept only in the GM's browser (client setting). Truly secret, but losing the key loses the secrets; every GM device needs the key.
- **C. Cosmetic** (players with dev tools can read it).
Proposal: A, fall back to B if the spike fails.

## 9. UI system
CSS layers `bxf.tokens → bxf.base → bxf.components → bxf.features`, all under `.bxf` scope. Tokens in `ui/styles/tokens.css`, mirrored in the Claude Design system. Component kit v1: button, tab strip, tile, slot, tooltip, orb, nameplate, dialog frame, number field. Rarity variables set on the element **before** insertion (first paint correct; drag ghost gets them at creation — answer 2). `prefers-reduced-motion` honored by tokens.

## 10. Errors, logging, i18n
Logger with levels + debug setting; user notifications only for user-actionable problems. Corrupt config → **safe mode** (defaults in memory, banner for GM, nothing written). All strings via `lang/en.json` keys.

## 11. Performance budgets (measured from M1 on)
Drag at display rate with 200 items on board (no long task > 16 ms during move); tab switch < 50 ms, no full re-render; sheet open < 300 ms on owner's PC; zero per-cell listeners; hotbar click → visible state < 1 frame.

## 12. Testing (ADR 0014)
- **Vitest + fast-check** for `core/` and `data/` (property tests for geometry, packing, stacking, ledger).
- **Service tests** with a minimal faithful Foundry stub (documents, update/diff, hooks, socket relay excluding sender, `registerSheet` class-receiver semantics).
- **Playwright previews** of components/templates in a static harness with real tokens — labeled *preview, not Foundry*.
- **In-Foundry**: Quench V14 support is unverified → we ship a dev-only "Buxa self-test" macro that runs smoke checks and prints a report the owner pastes back. Quench added later if it works on V14.

## 13. Extensibility
Registries for: item function kinds, slot types, storage kinds, effect trigger kinds, sidebar/directory panels. New kinds register at `init` without editing core files. Rarities are deliberately **not** extensible (ADR 0002).
