# M5 plan — Equipment & effects (draft 2026-11-09)

Source: feature-guardian start check 2026-11-09 (about 75 legacy behaviours: 3 done · 6 partial · ~55 missing · 11 deferred to M6/M8/M10).
V2 has no equipment code yet; effects exist only as item kind "Effect". Specs: `docs/spec/equipment-storage.md` (R1–R49), `docs/spec/effects.md` (R1–R44), ADR 0008/0009/0011/0012.

## Status
- M5-1 BUILT 2026-11-09: layout setting `equipment`, item `equip`/`grants` rules, placements in the inventory flag (ADR 0016), pure state + plans (equip, swap, take off, loadout cycle, auto-equip, push-out, bonus cells, unlocks), service with native equipped sync and rollback, GM startup report of pre-M5 dnd5e-equipped items. Tests: unit + property (random sequences on both board modes never lose an item, never leave items outside the grid, native == effective).
- Design canvas https://claude.ai/artifact/5EAEcfQeWQakRXcs4dmWEG APPROVED 2026-11-09 with owner picks: equipment ON TOP of the Inventory tab (owner reference: ARPG paper-doll), Q2 A one weapon-set switch I / II for every slot with loadouts (replaces per-slot loadout buttons of spec R5/R35; placements keep `set` instead of `active`), Q3 A two new sizes Huge 2×4 and Body 2×3, Q4 A panel art per tab with a darkening slider.
- Owner change 2026-11-09 (after seeing it in Foundry): per-slot numbered loadout buttons (Q2 B) instead of one I / II switch (placements `active { slotId: pos }`; the X key moves every loadout slot to its next position); inventory beside the equipment panel (wraps under it on narrow windows), then (same day) one default size for every tab, 620 × 940, equipment above the inventory; inventory cells 48 px; tab panels keep their scroll on redraw; pressing an item no longer focuses/scrolls.
- Default equip slots from the dnd5e item type when the item's Buxa rules say nothing (`nativeEquipTypes`); the item's own `equip` overrides, `enabled: false` turns it off.
- M5-2 BUILT: GM layout designer (Settings → Equipment layout).
- M5-3 BUILT: equipment panel on the Inventory tab (drag to slot with green/red, swap, take off by drag, double-click equip/take off, menu Equip/Take off with reasons, I / II switch + X key, recovery list, notices). Equipped item art in long/tall slots is not enlarged yet (equip art editor, M5-4).
- ui-reviewer 2026-11-09: fixed panel = grid width, tabs row, own-slot hover, red-slot reason, designer error text, size grid, read-only set buttons, a11y, hover glow, size caption. Open: art fill in tall slots → options board with M5-4 (contain / cover / diagonal); designer keyboard move and auto cell size at narrow widths; preview states for tabs, read-only, locked slot.

- M5-6 ENGINE BUILT 2026-11-11, UI WAITING FOR APPROVAL (boards 12–14 on the canvas): attached effects on items (`rules.attached [{ id, uuid, when: use|equipped, target: self|targeted|ask }]`, `core/effects/attach.mjs`), applied effects as ActiveEffects with a versioned `flags.buxaframework.effect` instance carrying a template snapshot (`core/effects/instances.mjs`: apply again = refresh / stack / replace, 40 per actor, stack scaling, who may remove), service `services/effect-instances.mjs` (write effect then run "when applied" in one transaction, replace fires the old ending, removal fires "when it ends" once, also for effects deleted in dnd5e's own list; effects on other actors go through the GM, who checks the sender owns the item and the item carries the effect; worn items switch their effects on and off; item use settles targets before the charge and gives the charge back when no effect lands). Effect modifiers count in Buxa's own increase aggregation (value and, new, modifier bonuses on top of the cap; item increases on "modifier" now work too), not as ActiveEffect changes (see ADR 0009 note). New: effect `nature` helpful/harmful, world setting `playersRemoveHarmful` (default off), hooks `buxaframework.effectApplied` / `effectRemoved`, API `game.modules.get("buxaframework").api.effects`. NOT yet (needs boards 12–14 approved): Configure → Effects group, target picker for Ask (until then Ask uses the targeted tokens), chips strip + drop on the sheet, Nature row in the effect editor, effect lines in the use chat card, notices. Turn counting stays with M10 (`remaining` is stored, not ticked).
- M5-5 BUILT 2026-11-09 (board 11 approved; owner pick board 10 B: its own window): effect templates in `rules.effect` of items of kind Effect (`core/effects/template.mjs`: defaults R44, validation, plain-language summary), world items type loot in the "Buxa Effects" folder (`services/effects.mjs`), Effects list window (search, All/Timed/Passive/Permanent, New effect, rows draggable as Item data) and one-page effect editor (header, Behaviour, Triggers with resource/roll payloads, Modifiers, description + discovery, live summary, M10 tick note, Delete/Discard/Save). Entry points: Items sidebar button (GM) and Settings → Effects. Not yet: Modular description for effects (Standard text only), applying effects (M5-6), effect HUD/sheet (M5-7).
- M5-4 BUILT 2026-11-09 (boards 5–7 approved, owner pick: Diagonal): Configure → Equipment (by type / choose slots / can't be equipped; any slot or types; +N cells; hidden slot unlocks; picture fill + "Adjust per slot size…"), slot picture rules (`core/equipment/art.mjs`; world default `layout.art` = diagonal, applied to weapon/rod/wand pictures, upright pictures fit; item `equipArt { fill, sizes }`), equip art editor (per slot size move/zoom/turn, Shift 15°), "Pictures" switch in the layout designer.

## Seam with later milestones
- **M5 owns** effects: define, edit, apply, display, remove, condition chips, Effect HUD, Effect Sheet, hooks/API.
- **M10 owns** effect ticks, expiry by turns, out-of-combat expiry. Until then the effect editor shows "Ticking arrives with combat (M10)".
- **M6 owns** storage/pouches. M5 leaves room: a `storage` placement area, a Storage section slot in Function, shared equip planner and `equipped` sync.
- **M8** hotbar menu reuses M5's shared Equip/Unequip menu (a "from hotbar" flag hides Drop/Equip/Unequip).

## Build order
| Step | What | Designed UI |
|---|---|---|
| M5-1 | Equipment data + core logic: `equip` rules on items, `equipment` actor flag (active position per slot), pure planner (equip, unequip, swap, cycle loadout, auto-equip, bonus cells, slot unlocks), native `system.equipped` sync in the same transaction, push-out of items that stop qualifying, startup drift check, property tests "equip round trips never lose items" | none |
| M5-2 | Equipment layout designer (GM): tabs with own size, 17 slot types / 5 footprints, drag + snap toggle, add-slot palette, right-click Colour/Copy/Delete, backgrounds via Image Library, Cancel/Apply, default 8-slot layout | Layout Designer window |
| M5-3 | Equipment on the player sheet: drag to equip, swap, menu Equip/Unequip with reasons, auto-equip, compact ghost, drop flight, loadout buttons, hidden/locked slots + recovery area, tab strip, read-only for non-owners, notices, public API | Equipment area on the Inventory tab |
| M5-4 | Item editors: Configure → Function → Equipment (enabled, any/types, level gate, +N slots, unlocks) and the Equip Size Editor (5 slot-size previews) | Config section + Equip Size Editor |
| M5-5 | Effect template definition + Effect Config window: duration modes, stacking, triggers, resource payloads, stat modifiers, description/discovery (reuse M2d), tick label, live summary | Effect Config window |
| M5-6 | Apply effects: on item use (one operation with the use), condition chips (drop a passive Effect), ActiveEffect storage, hooks/API, notices, target picker | Attached effects section, target picker, chips strip |
| M5-7 | Effect HUD + Buxa Effect Sheet (second item sheet choice) | HUD strip, Effect Sheet |

First owner check after M5-1..3 ("equip round trips never lose items").

## Decisions
Settled by earlier owner answers: loadouts kept (answer 18); turn rule is a per-effect option "every turn" / "own turn" (answer 16; spec R12/R13 to be amended, default "own turn"); bonus cells kept (D5).
Owner answers 2026-11-09:
- **Double-click** an inventory item equips it (first free fitting slot) or unequips it; the sheet opens from the right-click menu.
- **Effects while equipped:** yes — items can attach effects that are on while equipped and removed when taken off.
- **Targeting on use:** per effect on the item: Self, Targeted tokens, or Ask (small picker).
- **Removing harmful effects:** world setting, default "only the GM"; players may always remove helpful effects on themselves.
Defaults unless the owner says otherwise: GM can unlock hidden slots directly; attunement ignored by equip (dnd5e's own attunement untouched); an item whose equip rules change is pushed out like R38; deleting an equipped item asks to confirm.

## Legacy bugs not to repeat (tests)
Auto-equip + loadout activation as two writes; capacity shrink leaving items beyond the grid; malformed position → slot 0; rotated swap with wrong rotation; post-create actor update; designer tab overflow; designer losing selection on re-render; effect flag written before its payload ran.
