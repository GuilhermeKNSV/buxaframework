# M9 — Scene items and effects (status 2026-11-13)

Spec: `docs/spec/scene-items.md`. Most of it shipped earlier with M4 (loot on the map, beams, name tags, drag,
pickup, carry, drop range) and M6 (bags on the ground, opening rules). This milestone closed the rest.

## Built in M9
- GM drawer (board 35): left-edge arrow, tabs Items / Characters / Effects / Scene / More.
  - Items: hide or show shadow and beam, clear items (pick by click, box, Ctrl+click), resize and rotate on the map
    (saved into the item's own map size), reveal every item while held.
  - Characters: give points, level up/down, refill resources, short/long rest (selected tokens).
  - Effects: apply an effect, clear harmful effects. Scene: looting on/off, pickup distance, check this scene's items (R59).
  - More: Buxa settings, Effects list, equipment layout.
- Configure → Visuals → On the map: token for scale, drag to resize/turn, sliders.
- Sequencer effects (R30, R48): optional, safe paths, played locally on each client, never on hidden items.
- One right-click menu everywhere (board 34 B), beam behind the item, scene-change cleanup (ground bag windows and
  menus close, tools stop).

## Left for later (owner decides)
- R44 trash can as a drop target for ground items: covered by "Clear items" and the directories' multi-select delete.
- R59 transfer review queue (pending transfers marked for review): no transfer is journaled as "for review" yet.
- R47 combined vision of several linked tokens: Foundry's own vision is used.
