# Feature matrix (Phase 1 draft — needs owner approval)

Owner rule: **keep every legacy feature** (re-implemented, no code reuse). So "cut" here only means a sub-detail; each is a proposal.
Verdicts: **Keep** (same behavior, new code) · **Redesign** (same goal, different model) · **Simplify** (fewer knobs/edge paths).
Details per slice: `docs/legacy-audit/<slice>.md`. Owner intent: `handoff-intent.md`.

| Feature | Verdict | Why / what changes |
|---|---|---|
| **Foundation: settings** | Redesign | Legacy: one giant `sheetConfig` world object rewritten whole on every save, last-writer-wins, not transactional. V2: split, versioned settings via one registry; per-key writes through the write gateway. |
| **Foundation: CSS** | Redesign | 103 files, ~1850 `!important`, 3 token namespaces. V2: one token layer + CSS layers + component kit. |
| **Foundation: i18n** | Redesign | Legacy has no lang files; everything hardcoded. V2: keys from day one, `en` first. |
| **Foundation: authority** | Redesign | Elected-GM logic copied in 6+ files, per-client election. V2: one authority service (socket), one election rule, GM-side validation. |
| **Item rules/config** | Redesign | Keep all rule kinds (dice, resources, uses/recharge, increases, discovery, rarity, stacking, equip/storage grants). Normalize **on write + version check on read** instead of re-normalizing on every read. No silent truncation or silent target substitution — show errors. |
| **Item config UI (16 tabs)** | Simplify | Regroup to ~4 groups (Overview, Function, Visuals, Access) per brief; designed in Claude Design. |
| **Rarities** | Keep + fix | 12 defaults kept as presets; ranking from one ordered list (custom rarities rank correctly); resolved before first paint. |
| **Inventory simple + complex** | Keep + redesign engine | Pure geometry/placement engine (reads never mutate); explicit actions only place/sort; stack identity by explicit key, not name/image; revisioned writes. |
| **Shape editor** | Keep | Remove fixed 8×8 limit; one grid limit constant. |
| **Equipment slots/loadouts/unlocks** | Keep | Loadout = slot capacity with one active position; bonus cells and slot unlocks granted by equipped items. |
| **External storage (pouches)** | Keep + redesign transport | Per-compartment mode and masks kept. No 12-compartment truncation. Container ownership by structured ids, not `itemId:compartmentId` strings. Transport model is an open question (Q5). |
| **Progression (levels, points, rebirth)** | Redesign | Bare point pool → **ledger** (awards/purchases recorded; balance derived). Fixes level down/up re-grant, bonus→permanent rebirth, negative-attribute refunds, retroactive config changes. |
| **Player sheet** | Keep | Pages Basic / Stats / Inventory (+ Equipment); active page and scroll survive re-render. |
| **NPC sheet Quick/Visual** | Keep | Quick default; shares the inventory/equipment code. Add visible "GM-modified" marker for overrides (proposal). GM-only rules enforced in a `preUpdate` guard, not just the UI. |
| **NPC overrides & level rewards** | Keep | Debt mechanism kept (prevents farming); behavior to confirm (Q3). |
| **Hotbar** | Redesign storage | Keep visuals/motion from handoff (1×10, tabs 1/2/3, lock, GM Select + Esc). Slots keyed by (tab,row,col) not linear index; serialized queue that surfaces failures; storage scope is an open question (Q6). |
| **Token resource HUD** | Keep | PIXI child of token; signature-based rebuild; zoom compensation constants re-derived. |
| **Scene/ground items** | Redesign storage | Legacy: per-scene world settings rewritten on every move, no revision/CAS. V2: storage location decided in ADR (Q7); revisioned records; one authority channel; keep the fail-closed rules and request ledger idea. |
| **Loot nameplate / beam / FX** | Keep | Owner's rejections recorded (no swirl/dense beams, neutral contact shadow, no "POWER ASCENDED"/"R7"). |
| **Combat encounters & staging** | Keep, simplify model | Prefer native Combat + scene tokens over a flag roster with hidden tokens (Q9). Keep transactional placement with rollback. |
| **NPC death & loot drops** | Keep | Roll-first, receipt-based, exactly-once loot kept. |
| **Custom effects** | Redesign | Fix global-turn tick bug and unused `expiresAt`. Prefer building on dnd5e ActiveEffects (Q8). |
| **Directories (Items/Actors/Scenes, Main, tabs)** | Simplify | Prefer decorating Foundry's native directories over parallel engines (Q10). Tabs/Main as settings, not hidden Folders. |
| **Sidebar button editor/dock/flyouts** | Simplify | ~12 releases of geometry fixes; propose reorder/hide/group first, dock later (Q10). |
| **Asset browser** | Keep | Scan design was sound; decouple "In Use" index from ground storage. |
| **Document editor, image/SVG pickers, presets, trashcan, notifications** | Keep | Low risk; rebuild on component kit. |
| **Transaction ledger / world export recovery / partitions / sight auth** | Keep, fold in | Become parts of the authority + storage services rather than separate subsystems. |

## Cross-cutting bug classes confirmed by the audit
- Reads that mutate (inventory reconcile, normalizers) → V2: reads are pure; writes only on explicit actions.
- Client-local locks presented as safety (use/recharge, inventory queue, hotbar) → V2: GM-authoritative or revisioned writes for shared state.
- Silent truncation/substitution of invalid data → V2: validate, keep, and report.
- Copy-pasted rollback and election code → V2: one transaction helper, one authority service.
- Nothing was ever verified live in Foundry → V2: owner checklists per milestone + Quench where possible.
- Red flash on first paint: the auditor could not find the cause in code (Q2 asks where it shows).

## Owner decisions needed (recommended default in bold)
1. **Rarities:** keep the 12 legacy defaults as presets? → **yes, editable**.
2. **Red flash:** where did you see it (sheet open, directory, pickup)? → helps design the first-paint test.
3. **Level down / GM level edits:** allow level-down; points retract from the ledger; spent points become debt? → **yes (keep debt)**.
4. **Rebirth from item bonuses:** may temporary bonuses make a rebirth eligible? → **no: only invested points count for permanent rebirth**.
5. **Pouch contents:** keep contents as real Actor items with a parent reference (not a payload on the bag)? → **yes**; moving a bag to the scene packs them in one transaction.
6. **Hotbar scope:** per user + per actor, stored on the user (shared across their devices)? → **yes**.
7. **Scene items storage:** Scene flags (scale with the scene, deleted with it) instead of world settings? → **yes, to verify size limits in Phase 2**.
8. **Effects:** build custom effects on dnd5e ActiveEffects, durations counted in rounds/the actor's own turns? → **yes**.
9. **Combat staging:** use native Combat with tokens already on the scene (no hidden-token roster)? → **yes**.
10. **Directories:** decorate native directories (tabs, Main, cards) instead of full replacements; sidebar editor = reorder/hide/group first? → **yes**.
11. **Hidden/GM-only item info:** cosmetic only (players could read it from data) as the brief says? → **yes, cosmetic**.
12. **NPC overrides:** replace the computed value (as legacy) and show a GM-modified marker to the GM only? → **yes**.
13. **Kill flow:** manual GM hover-KILL, plus optional auto at 0 HP (setting, off by default)? → **yes**.
14. **No GM online:** looting requires an active GM (single authority)? → **yes**.

## Owner answers (2026-11-07) — these override the defaults above
1. **Rarities: 12 legacy rarities, HARDCODED, not editable.** Each gets its own distinct, rich look (loot beam, item sheet, inventory border). Custom rarities are out. (ADR 0002)
2. **Red flash seen when picking up / dragging items** → first-paint test targets the drag ghost and pickup.
3. **Level down: retract the granted points AND refund spends** — attributes drop back so the ledger stays balanced.
4. **Rebirth from item bonuses is allowed but conditional:** if a bonus enabled a rebirth, removing the bonus revokes that rebirth. (Ledger tracks which rebirths depend on borrowed points.)
5. Pouch contents = real Actor items with a parent link.
6. Hotbar per user + per actor (stored on the User).
7. Scene loot stored on the Scene (verify size limits in Phase 2).
8. **Effects = reusable effect templates attached to items.** Using the item applies the effect. Effects can: run every turn for N turns (heal 2d4/turn, 1d4 fire for 2 turns), or modify stats (+1 Agility modifier). dnd5e ActiveEffects may be used underneath — Phase 2 decides.
9. Combat: native Combat, real tokens on the scene.
10. **Directories & sidebar: full custom replacement** (not decorating native). Bigger milestone; risk noted.
11. **Hidden/GM-only item info: REAL secrecy** — players' clients must never receive secret data. (ADR 0003; mechanism decided in Phase 2.)
12. NPC overrides replace the computed value; GM-only "modified" marker.
13. Manual GM KILL + optional auto-kill at 0 HP (off by default).
14. Looting needs an active GM (single authority).

## Owner answers, round 2 (2026-11-07)
15. **Actor item copies are frozen, no resync.** Dragging a world item onto an actor makes an independent copy; editing the world item never changes it.
16. **Turn rule is a per-effect / per-recharge option:** "every turn" (any combatant's turn) or "the actor's own turn".
17. **Progression config changes recalculate every actor.** So the ledger stores *events* (levels reached, points spent, rebirths) and derives awards from the *current* config. If a recalculation leaves an actor short, spends are refunded (same rule as level-down, answer 3) — never negative balances.
18. **Keep multi-loadout slots** and **Combat Tracker Dock** integration.
