# Needs from owner (living checklist)

## Open — decisions from the legacy gap audit (2026-11-08; proposals already written into the specs)
- [ ] D1 World Items dragged from the directory: copy (template) or move? Proposed: copy. (scene-items R34)
- [ ] D2 Transform on exhaust: same item keeps slot and contents, or a new item? Proposed: same item. (items R74)
- [ ] D3 Quantity on ground nameplates ("Sword ×3")? Proposed: yes. (scene-items R39)
- [ ] D4 "Always show loot" option? Proposed: yes, off by default. (scene-items R42)
- [ ] D5 Bonus inventory cells: partial rows or whole rows? Proposed: partial rows. (equipment-storage R39)
- [ ] D6 Actor drag onto map: ruler or footprint? Proposed: footprint + distance label. (directories R44)
- [ ] D7 Warning settings: per world or per player? Proposed: world default, player may override. (foundation R54)
- [ ] D8 Theme from best equipped rarity on sheet and hotbar? Proposed: yes, level-up stays gold. (items R82, hotbar R37)
- [ ] D9 Rarity look switches kept as world settings? Proposed: animations, name colour, background style, opacity/brightness, beam opacity. (items R81)
- [ ] D10 Discovery panel saves instantly or on Save? Proposed: instantly, with undo. (items R69)

## Open — verify M2a in Foundry (restart Foundry once: module version changed; then F5)
- [ ] As GM, in the console: `await game.modules.get("buxaframework").api.dev.createSampleItems()` — creates 12 items (one per rarity) in an Items folder "Buxa Samples". They open with the Buxa item sheet.
- [ ] Open a few (try Legendary, Mythical, Divine, Special): does each look like the approved design, with its own effect?
- [ ] Drag Stormcaller's Gauntlet onto a character: the dice line should show the real range using that character's Dexterity.
- [ ] Game Settings → Configure Settings → Buxa Framework → "Frame item images": turn on, reopen an item, then turn off again.
- [ ] Any red console errors mentioning buxaframework.
- Note: Foundry's built-in icons have their own square backgrounds; try one item with your own transparent PNG to judge the no-frame look.

## Open — verify M2b in Foundry (restart Foundry once: version changed; then F5)
- [ ] Open any item with the Buxa item sheet as GM: a **Configure** button sits in the title bar (also in the ⋮ menu). Log in as a player: no button.
- [ ] In Configure: change rarity, add a dice line, add a bonus, set a bonus to Hidden, try "Mask as ?" on a Locked one, switch groups while typing (text must stay), Save. The item sheet should update.
- [ ] Type letters into a number field and Save: the field turns red, the group gets a red dot, nothing is saved.
- [ ] Close Configure with unsaved changes and reopen it: your changes are still there ("Unsaved changes"). Discard resets them.

## Open — verify M2c in Foundry (restart Foundry once: version changed)
- [ ] Delete the old "Buxa Samples" folder, then run `await game.modules.get("buxaframework").api.dev.createSampleItems()` again (the Gauntlet and Aegis Prism now have charges).
- [ ] Drag Stormcaller's Gauntlet onto a character, open it from the character: press **Use** — a roll appears in chat with "Stormcaller's Gauntlet used", one charge pip empties. Use it until empty: Use greys out with "No charges left." Press **Recharge**: charges refill.
- [ ] As GM, Configure → **Charges**: switch charges off/on, change the count with − / +, pick "Destroy one", Save; use the item until empty and check it disappears (or the stack goes down by one).

## Later
- [ ] Secrecy spike (needs a player account and a second browser window):
  1. GM: `await game.modules.get("buxaframework").api.secrecySpike.setup()`
  2. Player: `await game.modules.get("buxaframework").api.secrecySpike.probe()` — paste the report
  3. GM: `await game.modules.get("buxaframework").api.secrecySpike.cleanup()`

## Done
- Dev tooling installed (vitest, fast-check, eslint, prettier, playwright, happy-dom, handlebars).
- `v2` world created; legacy module moved to `D:\Foundrydata\Data\buxaframework`; dev junction + hot reload set up.
- M0 and M1 verified by owner. Component kit v1 and M2 designs approved.
