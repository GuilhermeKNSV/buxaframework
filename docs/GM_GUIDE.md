# Buxa Framework V2 — GM guide (draft)

Buxa lets a GM build their own RPG on top of D&D 5e without code: your attributes, points, resources, items and
effects, with D&D 5e still doing the dice and the rules underneath. This guide says **where things are**; each window
explains itself.

## Characters
- **Character sheet** (players and NPC "Visual"): Basic (resources, attributes with their breakdown), Stats, Inventory.
  Open an attribute to see where its value comes from; an item line in the breakdown is a link that jumps to that item.
- **Points and levels**: Settings → Buxa → Character sheet defines attributes, points per level, rebirths, resources.
  The GM gives points from the sheet (award) or the GM drawer (Characters tab, for every selected token).
- **NPCs**: a new NPC starts as a stat block (Quick) or like players (Visual); ⋮ → NPC settings switches it. Right-click
  an attribute to override it (GM).

## Items
- **New item** (Items sidebar +): name, rarity (12 tiers), what it is, plain or magic.
- **Configure** (title bar, GM): dice, bonuses (equipped or passive, hidden or revealed), charges and recharge,
  stacking, shape in the inventory, storage (bags), equipment slots, effects it applies, how it looks on the map.
- **Edit several at once**: Ctrl-click cards in the Items or Actors sidebar → **Edit** (or right-click → Edit). Tick
  only what should change.

## Inventory, equipment, bags
- Grid inventory with shapes, rotation (while dragging) and stacks; equipment slots and loadouts above it.
- Bags have their own compartments; open one in its own window (⇱). Bags on the ground open through the GM.
- Drag items to the map to drop them; drag them onto your token to pick them up (within the pickup distance).

## Effects
- Effects are items of kind Effect (Items sidebar → Effects). An effect can last N turns (on its owner's turn or
  every turn), run something at the start or end of a turn, change attributes, and stack.
- Apply from an item's use, by dropping the effect on a sheet, or from the GM drawer (Effects tab).
- In combat, turn effects and durations run by themselves; rewinding and replaying a turn never runs them twice.

## Hotbar
- The **Buxa hotbar** (button beside Foundry's): drag items from the sheet; number keys 1–0; the gold arrow rolls
  attributes (right-click: advantage / disadvantage). Players get their linked character's bar; the GM gets the bar of
  the selected token.

## On the map
- Ground items with beams and names (right-click an item); hold right-click on the empty map to see them all.
- **GM drawer** (gold arrow, left edge): hide or show shadows and beams, resize and rotate items on the map, reveal all,
  clear; characters (award, level, refill, rests); effects; scene rules (looting on/off, pickup distance, check scene).

## Combat
- **Combat pane** (sidebar Combat tab): + new encounter, Add (search, drag from Actors, or select tokens → Add
  selected), **Place NPCs** (a ghost follows the pointer; click to place, Escape stops), Start, Prev / Roll NPC init /
  Next / End. Rows show initiative, HP and type; NPC rows open a tray for the GM (attributes to roll, items to use).
  Drag rows to reorder. Anyone at 0 HP moves to **Defeated** (Revive when healed).
- **Combat carousel** above the map: portraits, who acts now, HP and the first Buxa resource, effects with turns left.
  Players see enemies' bars without numbers.
- **KILL**: hover a dead NPC (GM) → KILL rolls its drop table once, drops "ground" items around it and leaves a grey
  corpse; the button becomes LOOT. Players double-click the corpse (within the pickup distance) to take items.
- **Drop table**: NPC sheet → Inventory (GM): drop items in, right-click a row for chance, quantity, odds, where it lands.
- Optional: Settings → Combat & death → "NPCs die at 0 HP" (off by default).

## Sidebar
- Buxa directories for Items, Actors and Scenes: cards, the red **Main** folder, tabs at the bottom, folders open as
  panels, search and sort.
- **✎ under the sidebar buttons**: reorder and hide the buttons for yourself, or (GM) for everyone.

## For macros
`game.modules.get("buxaframework").api`: `progression`, `inventory`, `loot`, `effects` (list, apply, remove),
`combat.snapshot()` / `combat.history()`. Hooks: `buxaframework.effectApplied`, `buxaframework.effectRemoved`,
`buxaframework.combatTurn`, `buxaframework.combatantDefeated`, `buxaframework.combatantRevived`.
