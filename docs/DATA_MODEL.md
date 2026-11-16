# Data model (Phase 2 draft — conceptual; exact fields fixed per milestone)

All keys under `flags.buxaframework.*` / settings `buxaframework.*`. Every object: `{ schemaVersion, rev, ... }`. Unknown/missing version → ignored, never interpreted (ADR 0001). Reads never write.

| Where | Key | Holds | Written by | Milestone |
|---|---|---|---|---|
| Item | `item` | rules: dice (+range override), increases and ★ effects (+discovery, +per-line `show` options), rarity id, typeLabel, flavor, requirement, uses/recharge (+turn rule), per-item `display` options (R60), stack key, equip/storage grants, shape, visuals, effect templates | GM / owner via gateway | M2 |
| Actor | `progression` | ledger events: level changes, spends, rebirth claims (+ enabling bonus) | owner (spends), GM (levels) | M3 |
| Actor | `inventory` | board mode; placements by item id: container ref, cell, rotation | owner via gateway | M4 |
| Actor | (inside `inventory`) `equip`, `active` | slot assignments and active loadout per slot, same revision as the grid (ADR 0016) | owner | M5 |
| Actor | `npc` | sheet mode, GM overrides, drop table, death state | GM only (UI + GM-side guard) | M7 |
| User | `hotbar` | per actor uuid: tabs → (row, col) → item reference | that user | M8 |
| Scene | `loot` | piles by id: position, artwork, contents snapshot, container info | active GM only | M9 |
| ActiveEffect | `effect` | template id, tick formula, turn rule, remaining ticks, source item | active GM | M2 / M10 |
| World setting | `config.<domain>` (progression, inventory, equipment, hotbar, scene, directories, addons) | small per-domain config | GM | M1+ |
| World setting | `journal` | transaction "needs review" entries (bounded) | active GM | M1 |
| Client setting | `ui.*`, `debug` | per-device prefs | that client | M1 |
| Secret store | per ADR 0010 | hidden / GM-only item data | GM | M1 spike, M2 |

UI state (active tab, scroll) is client-side, never stored on documents.

Native dnd5e fields we write (gateway only): `system.uses.spent`, `system.quantity`, `system.equipped`, `system.container`, ActiveEffects. Never `system.uses.value`.

### Party trees (board 64)
- Rules: party actor flag `party.trees` = `[{ treeId, spend: "all"|"gm"|"chosen", spenders: [actorId], rewards: "party"|"learner"|"chosen", receivers: [actorId], refunds: bool }]` (core/party). The one source of truth; the trees service reads it through `trees.setPartyRules(treeId → rules | null)`, set by ui/party/party-trees.
- Assigning sets the tree's `progress: "shared"` and `assigned` = the party's player characters (kept in line by the active GM). Unassigning removes the rules only.
- Shared-progress ledger entries of a party tree carry `to: [actorId]` (who received that rank); each reward record in `did` carries `to: actorId`. Refunds, resets, build swaps and removed-node refunds undo each record on its `to` actor; stat rewards count for the actors in the entry's `to` (entries without `to` count for every member, as before).
