# Needs from owner (living checklist)

## Open — move the picture in the GM resize tool
- [ ] GM drawer → Resize: right-click a ground item; drag inside the frame to move its picture (Shift snaps 5 %); Save. The sword stands on its shadow; dragging it, dropping it and picking it up keep the offset.

## Open — shared drag of ground items: check in Foundry with two players
- [ ] Player A drags an item: player B sees it lifted and following A, with A's name over it in A's colour.
- [ ] Player B tries to grab it meanwhile: "Aria Vel is holding that."; nothing moves.
- [ ] A lets go on the map (slides back) or picks it up: B sees it go home / disappear. If A closes the browser mid-drag, the hold ends after ~3 s.

## Open — loot drag onto a token (board 47 A): check in Foundry
- [ ] Drag a ground item over your token: gold corners + "→ name / fits"; drop: it flies in, square flash in its rarity colour, "+1 item".
- [ ] As a player, over a token too far away: red corners + "Too far · 35 ft · pick-up 10 ft"; drop: it slides back. Over someone else's token: red "Not your character".

## Open — NPC sheet and creation (owner 2026-11-14): check in Foundry
- [ ] New actor offers only Player, NPC · Quick, NPC · Visual.
- [ ] An NPC sheet has no Inventory tab and no equipment: the inventory (and the GM's drop table) sit under Basic, one scroll.
- [ ] KILL an NPC carrying things: its weapons/armor/potions/coins appear on the corpse next to the drop table's roll (copies; features and spells never). Buxa settings → Combat & death → "NPCs drop what they carry" off: table only.
- [ ] Right-click an NPC item → Equip: gold edge + E; its bonuses / "while equipped" effects turn on; Take off turns them off.

## Open — My settings (board 46 A): check in Foundry
- [ ] As a player: the "My settings" button sits just above the players list (and follows it); it opens the window.
- [ ] Carousel size / hotbar size sliders change them live; "changed ↺" puts one back; "Reset all to defaults" puts everything back (keys too).
- [ ] Keys: I opens your sheet on Inventory, I again closes it; C (Foundry's) opens/closes the sheet. Click a key in the window, press another: it changes.
- [ ] As GM: Buxa settings → Player defaults changes what players see unless they changed it themselves.
- [ ] The carousel is smaller by default now (100% ≈ 25% smaller than before).

## Open — centred combat carousel (board 45 A): check in Foundry
- [ ] The acting card is big in the centre with the gold ROUND tab; two cards each side (left dimmed: just acted; right: next, wrapping into the next round).
- [ ] End turn: the strip slides one place and the next card grows into the centre (players see it too).
- [ ] Size setting s / m / l still works; position bottom still works.

## Open — turn marker (board 44, B) and square UI: check in Foundry
- [ ] In combat, a gold arrow bobs above the token whose turn it is (no ring, no spinning); it moves to the next token on End turn.
- [ ] Buxa settings → Combat → Turn marker style: brackets / bar / lit square also work.
- [ ] No rounded corners left anywhere (round things stay round: portraits, token pictures, orbs, level badge).

## Open — Looks (board 43): check in Foundry
- [ ] Sheet: the small gold button on the portrait (bottom-left) opens Looks. "New look" (first one starts as the actor now), rename, pick Token / Full body pictures, pick an animation, Play preview, Duplicate, Delete.
- [ ] "Wear this look": sheet portrait, combat carousel picture and the token on the map change; the animation plays for everyone (a player client too).
- [ ] Token right-click: the masks button shows the actor's looks; a click switches with the animation. Owners and GM only. Try all ten animations on the map (only the window preview was checked in a browser).

## Open — morning 2026-11-13: board 42 and bug fixes (check in Foundry)
- [ ] **Movement ruler (board 42):** drag a token: one white line, no coloured squares; one label at the end: this move, "walked N" this turn and total / speed (red when over). Settings → Combat & death → Buxa movement ruler off gives the system's ruler back.
- [ ] **Turn marker (board 42):** the token whose turn it is has a gold ring with a slow glow (no spinning); Next moves it; ending combat removes it. Setting off gives Foundry's marker.
- [ ] **Bug fixes (69):** also dragging a ground item someone else just picked up, bag windows of two unlinked tokens, double-click New effect, storage size that would split a shape, also GM drawer (no double actions, honest "done" counts), map tools (Hide/Clear safe on a damaged scene, resize save), NPC "Clear override" now really clears, **changed:** dragging an item from the Items sidebar onto the map is now GM-only (a player could make endless copies; say if players should keep it, with a limit), also effects (stacks, removals, targeted effects, confirm cards), hotbar (one place per item), giving items, stacks and bags rolling back, item transforms, directories (drops, Delete key), Image Library (fresh folders, upload errors). combat (turns after deleting a combatant, fast double Next, KILL twice, two players taking one corpse item, hidden corpses), document editor (plain items, tick without editing, empty number), sidebar edit mode (middle/right click), New item/actor double click, loot pickups and bags rolling back cleanly. Details in docs/PROGRESS.md.

## Gates closed on the owner's behalf (2026-11-14)
The owner said: "approve everything yourself… I will look and test the finished module tomorrow". So M10, M11a and M11b
are closed by Claude, with the recommended options, and tagged. **None of it is verified in Foundry yet**: the open
checks below stay open until the owner tests; anything wrong becomes a change request.
Skipped on the owner's word: release ZIP, public install link, final install docs (drafts exist).

## Open — overnight work 2026-11-13 (owner asleep; Claude picked the recommended options, please confirm)
Backup of the state before the night: `C:/Users/Gui/Desktop/Buxa/pre sleeping build` (full copy with git history, commit 299d3c7).
- [ ] **Combat fixes:** after Prev, pressing Next again no longer runs effects or recharge twice (high-water mark per combat). Macros: `game.modules.get("buxaframework").api.combat.snapshot()` / `.history()`, hooks `buxaframework.combatTurn`, `buxaframework.combatantDefeated`, `buxaframework.combatantRevived`. Tray: right-click an attribute for advantage / disadvantage.
- [ ] **Board 39 (picked A):** Actors sidebar → + : the New actor form (Player / NPC Quick / NPC Visual / other types; the Characters/NPCs switch picks the default). Drag an actor from the sidebar over the map: footprint where it will land (Shift: no snap) and the distance from your selected token. Character sheet → open an attribute's breakdown → click an item line (dotted): the sheet jumps to the Inventory and flashes that item.
- [ ] **Board 40 (picked A):** Ctrl-click several actors or items → **Edit** on the selection bar (or right-click one → Edit): sections, tick only what to change, Apply. Actors: name, picture, token image, size, scale, disposition, name/bars display, lock rotation, vision, light (live preview). Items: name, picture, rarity, stackable + max, can be equipped.
- [ ] **Board 41 (picked A, lean on purpose):** ✎ under the sidebar buttons → drag buttons (or ↑ ↓), click the eye to hide, **Save for me** / **Save for everyone** (GM) / Reset / Cancel; Escape leaves. A button the GM hides for everyone stays hidden for players. Folders of buttons were left out (rule 12: little gain for many settings); say if you want them.
- [ ] **Docs (drafts):** `docs/INSTALL.md`, `docs/GM_GUIDE.md`, CHANGELOG. Release ZIP not built (only on your request).

## Open — M10 board 38: Buxa combat carousel (owner 2026-11-13: our own instead of the Combat Tracker Dock)
- [x] Owner picked A Crown, 2026-11-13. Built.

## Open — M10 gate: combat, death, effects over time (verify in Foundry, then approve)
Reload Foundry once (new settings and templates). Settings → Combat & death has: Buxa combat pane (on), NPCs die at 0 HP (off), the carousel settings.
- [ ] **Effects over time:** apply a timed effect (e.g. 2 turns, damage at start of turn) to a combatant; Next a few turns: damage runs on its own turn, the count goes down, it ends once. An "every turn" effect counts on everyone's turn.
- [ ] **Auto-defeat:** drop anyone (player too) to 0 HP in combat: marked defeated, moves to Defeated (drawer opens). Heal above 0: revived only if Buxa marked it.
- [ ] **KILL:** as GM hover an NPC at 0 HP → KILL; it rolls its drops, ground items land around it, token goes grey, button turns LOOT.
- [ ] **Corpse:** double-click the corpse (GM, then a player within 10 ft): take an item; it arrives once; the window updates for both.
- [ ] **Drop table:** NPC sheet → Inventory (GM): drop items in, right-click a row: chance, quantities, Corpse/Ground, custom odds + presets.
- [ ] **Combat pane:** + new encounter, Add (search, drag from Actors, Add selected), Place NPCs (ghost, click, Escape), Start only after all are placed; Prev / Roll NPC init / Next / End; tray (attributes, shortcuts); drag reorder; delete removes the NPC tokens it placed.
- [ ] **Players:** the pane shows only what they may see; "End my turn" on their turn. The tray is only on NPC rows, for the GM.
- [ ] **Combat carousel (board 38 A):** start a combat: cards above the map with the sheet portraits, the acting one bigger and gold, HP + first resource bars, effect icons with turns left; as a player, enemies show bars without numbers and no initiative. Settings → Combat & death changes bars, enemies, effects, defeated, position, size. (Buxa's Combat Tracker Dock support was removed.)
- [ ] **Auto-kill (optional):** turn "NPCs die at 0 HP" on and drop an NPC to 0 in combat: killed by itself, once.

## Open — M6 bags and storage (boards first)
- [ ] **Board 24 (bags on the Inventory tab):** A under the inventory (recommended) or B beside it.
- [ ] **Board 25 (Configure → Storage):** approve or change.

## Open — M11a directories (boards first)
- [x] Board 20: owner picked A (folders open as panels), 2026-11-12.
- [ ] **Items directory in Foundry (F5; reload asked once because of the new setting):**
  - The Items tab is the Buxa one: Items / Effects switch, search, sort (your order → name → rarity), + new item, new folder; a red **Main** folder appears once (GM).
  - Click a folder: it opens as a panel beside the sidebar; a folder inside opens the next panel; Escape closes them.
  - Drag a card onto a folder, a panel, a tab at the bottom, or blank space (goes to the open tab, or Main). Drag folders the same way; Main and tabs refuse to move.
  - Right-click a card or a folder: Foundry's own menu (Edit, Duplicate, Ownership, Delete…); Main and tabs offer no Delete / Remove.
  - GM: + at the bottom adds a tab ("1", "2"…). Effects: switch to Effects, + makes a new effect in the open folder and opens its editor.
  - As a player: only what you may see; no tab +.
  - Settings → "Buxa Items directory" off: Foundry's own Items tab comes back, everything in the same folders.
  - GM: right-click a tab → Rename / Delete. Deleting moves its folders and items to the Main tab; nothing is deleted.
  - Settings → Effects and Configure → Effects → Open Effects list now open the Effects side of the Items directory.
- [x] Board 22 approved 2026-11-12 (recommended answers).
- [ ] **Actors and Scenes directories in Foundry:** same as Items (Main folder, panels, tabs, drag). Actors: Characters / NPCs switch, round portrait in the owner's colour, You on your character, Level or CR, health bar (GM: all; players: actors they own). Scenes: thumbnail (or background colour), Active / In navigation tags, size in squares; click views the scene, right-click is Foundry's scene menu. Drag an actor from the list onto the map still places a token.
- [ ] **New item / New effect window (board 23):** + in the Items directory (or "New item here" on a folder) opens Buxa's window: picture (Image Library), name, rarity colours, What is it? (Weapon… Spell / feature) and Item / Magic. On the Effects side: Start from (Damage over time, Healing over time, Stat boost, Condition, One-time hit or heal, Empty) and Helpful / Harmful. Create and configure opens Configure / the effect editor; Create just makes it; Enter = Create and configure. It lands in the folder named at the bottom.
- [ ] **Select several (owner 2026-11-12):** Ctrl-click (Cmd on Mac) cards in a list or a panel: they light up gold and the bottom bar says "N selected" with Clear and a bin. The bin (or the Delete key) asks once, listing names, then deletes them all; only what you may delete. Escape or switching Items/Effects clears the selection.
- [x] Board 21 approved 2026-11-12.
- [ ] **Buxa settings window (F5):** Foundry's Settings → Buxa shows one button, "Open Buxa settings". Groups on the left; each row says World or Just me; changes save at once (the directories switch asks to reload). The Player sheet, Item display, Equipment layout and Effects editors open from their groups. As a player: only your own rows, no editors.
- [ ] Not built from board 21: the "pin" on the effect cards (side and size). Their two settings are hidden and stay on Automatic.
- [ ] **Board 21 (one Buxa settings window)**: approve or change. The effect-card side and size settings would become a pin on the cards.

## Open — M5 equipment (restart Foundry once: version 2.0.0-m5a; then F5)
- [ ] Ground item banners (board 18 approved 2026-11-12: B, Rare 1, Relic 2), F5: drop items of different rarities on the map and right-click them (or hold right-click on the empty map): each rarity has its own banner; Legendary and above move. Zoom far out and in: the banner stays readable. With "reduce motion" on in your system the shapes stay and the movement stops.
- [ ] Ground items 2026-11-12 (F5): right-click an item, then left-click anywhere else: beam and name close. Right-click it again (or just beside it): it closes, it no longer shows every item. Right-click the empty map with nothing showing still shows every item.
- [ ] **Effects on others wait for the GM (owner 2026-11-12), F5 + a player and GM client:** a player uses an item with a Targeted effect on a goblin: the chat card says "Waiting for the GM"; only the GM sees **Apply** / **Missed**. Apply: the effect lands and its "when applied" amounts are rolled then, and the card line shows the result. Missed: the line says it was not applied. Effects on the user's own character apply at once. Settings → "Apply effects on others without GM confirmation" (world, off by default) brings back the old instant behaviour.
- [ ] **Worn items (owner 2026-11-12):** a "while equipped" effect with a heal "when applied" no longer heals on each equip or X loadout switch; only its lasting part (modifiers) is on while worn.
- [ ] **Push-out:** lower a character's level below a worn item's level requirement: the item goes back to the inventory with a notice.
- [ ] **Startup fix 2026-11-12:** F5, open the console (F12): no red "Error thrown in hooked function '' for hook 'init'". Buxa sheets open again; Settings → Buxa → Effects opens the Effects list. Since the module did not load from M5-5 on, the M5-5, M5-6 and M5-7 lists below are all first checks: send me any red console error as you did this one.
- [ ] M5-7 in Foundry (F5 first; boards 15–16 approved, pick A):
  - Open a Buxa character sheet with effects on it and room beside the window: cards appear beside it, under the header, and the strip is gone. Move the window to the right edge of the screen: cards jump to the left; no room on either side: the strip comes back.
  - Drag, resize, minimise and restore the sheet, click another window then the sheet: the cards follow and stay with it.
  - Hover a card: ✕ only when you may remove it (not for a worn item's effect; players not for harmful ones). Click ✕: the card dims, then slides out.
  - Apply the same stacking effect again: the card changes to ×2 in place, without re-appearing.
  - Click a card or a chip: the effect sheet opens (Active block, what it does now, behaviour). Remove it from there: the sheet closes.
  - Items sidebar → open an Effect: the effect sheet, with **Edit effect** in the title bar (GM) and "On these items".
  - Settings → Buxa (per user): "Show effects as" (Automatic / Cards / Strip / Both / Off), "Effect cards: side", "Effect cards: size"; the open sheet follows at once.
  - As a player: an effect set to Hidden shows as "Unknown effect"; Locked shows name and time but not what it does; GM only is not shown at all.
- [ ] M5-7 note: "Show effects as" and the two card settings are dropdowns in Foundry's own settings list (the board drew them as button rows). Say if you want a Buxa window for per-user settings instead.
- [ ] M5-6 in Foundry (F5 first):
  - Effects list → open an effect: new **Nature** row (Helpful / Harmful).
  - Item → Configure → **Effects**: "+ Attach effect", or drag a row from the Effects list onto the dashed box; set On use / While equipped and Self / Targeted tokens / Ask; Save.
  - Use the item: Self lands on you; Targeted with no target says "Target a token first" and spends nothing; Ask opens the picker (closing it spends nothing). The chat card shows one line per target.
  - Equip an item with a "While equipped" effect: a chip appears under the sheet header; take it off: the chip goes.
  - Drag an effect from the Effects list onto a sheet (or a token on the map): it becomes a chip, not an inventory item. Hover a chip: what it does, Remove.
  - As a player: a Harmful effect shows "Remove · GM only" unless Settings → "Players can remove harmful effects" is on.
  - Two clients: a player uses an item with a Targeted effect on a GM-owned token while the GM is online (it goes through the GM).
- [ ] M5-6 small call: the use chat card keeps its title "Aria Vel uses Flame Brand" with charges at the bottom (board 13 drew the item name as title and "uses it · 2 of 3 charges left" under it). Say if you want the board's header.
- [ ] M5-6 rule to confirm: a bonus on an attribute's **modifier** (items or effects) is added on top of the rebirth modifier cap. Say if it should be capped instead.
- [ ] M5-6 engine test without UI (GM console, optional): `const fx = game.modules.get("buxaframework").api.effects; await fx.apply(actor, "<effect item uuid>"); fx.list(actor); await fx.remove(actor, fx.list(actor)[0].id)` — the effect shows in the actor's dnd5e Effects list; its "when applied" resource change happens once; modifiers show in the attribute breakdown.
- [ ] M5-5 Effects: Items sidebar → **Effects** button (GM) or Settings → Buxa → Effects opens the list. New effect creates it in a "Buxa Effects" folder and opens the editor. Change kind, turns, stacking, switch triggers on and add resource changes / dice rolls, add modifiers; the summary on the right follows as you type. Save / Discard / Delete. Effects are not applied to characters yet (M5-6) and turns don't tick until combat (M10).
- [ ] Inventory tab: **Equipment** above the inventory, both visible in the default window (620 × 940; close and reopen the sheet). Scroll the tab, then move an item: the scroll position stays. (dark framed panel, slot outlines). Default layout: hands both sides with loadout buttons **1 2** under them, helmet, amulet, body, two rings, gloves, belt, boots, five flasks, two small stack slots.
- [ ] dnd5e items equip by their type until the Configure section (M5-4) lets you choose: weapons/rods/wands → hands, armor → body, shields → offhand, rings → rings, trinkets → amulet/misc, clothing → any clothing slot, wondrous → any, potions → flasks, scrolls → scroll/misc, other consumables → misc, containers → backpack. Loot and tools can't be equipped.
- [ ] Drag an item onto a fitting slot: green while over it, red when it doesn't fit (wrong type, level); it flies in and squashes. Drag it back onto the grid: it's taken off there.
- [ ] Drop onto a filled slot: swap; the old item goes where the new one came from.
- [ ] Double-click an equippable item: it goes to a free fitting slot (current set first); double-click it in the slot: back to the inventory. Other items still open on double-click.
- [ ] Right-click: **Equip** (says which slot), or greyed with why (level, no free slot, can't be equipped); on a worn item **Take off**.
- [ ] The **1 / 2** buttons under a hand switch that slot only (green dot = that loadout holds an item); **X** moves every loadout slot to its next loadout for the selected token's character (Configure Controls → Buxa).
- [ ] dnd5e's "equipped" follows: equipped items' bonuses apply, taken-off ones stop. The sheet colour follows the best equipped item.
- [ ] A stack in a slot (e.g. 27 scrolls) shows its count and is not also in the grid.
- [ ] Settings → Buxa → **Equipment layout** (GM): add slots from the left list, drag them (Snap on/off), click one to edit label/type/size/weapon sets/colour/background (Image Library)/hidden; right-click a slot: Colour, Copy (click where to put it), Delete; + Tab, tab size, panel art + darken; Reset to default; Cancel / **Apply layout** (open sheets redraw).
- [ ] **Pop-out inventory**: drag the INVENTORY plate out of the sheet and let go outside it: the grid opens as its own window there; the sheet shows "The inventory is in its own window · Bring it back". In the window: move, stack, split, use, double-click equip, right-click menu, drag to the map, drag onto the sheet's equipment slots, drag from a slot into the window's grid, pick up map items into it.
- [ ] Window: drag it around; the **pin** (header) locks it in place (no moving or resizing; click again to unpin); **✕** puts the inventory back in the sheet. F5 / closing the sheet: it comes back where it was (per user).
- [ ] Scrolled down in the Inventory tab, move an item: the page no longer slides sideways or jumps.
- [ ] **Configure → Equipment** (GM): Equipping = By its type (shows what that means) / Choose slots (Any slot or slot chips) / Can't be equipped; Extra inventory cells (− / +); Unlocks hidden slots (chips of the layout's hidden slots); Picture = World default / Fit / Fill / Diagonal; preview of the item in a hand slot and a small slot. Save changes, then equip it on a sheet.
- [ ] Weapons sit diagonal-turned (upright, filling the hand slots); armour, shields, potions fit without turning.
- [ ] **Adjust per slot size…**: pick a size on top, drag the picture / corner (zoom) / dot (turn, Shift 15°) or type numbers; Reset this size / all; Apply, then Save changes: the sheet's slot shows it.
- [ ] Settings → Equipment layout: **Pictures** Fit / Fill / Diagonal (world default) and **Fade edges** (off by default; owner: it cut into pictures), Apply layout.
- [ ] Drag an equipped item out of its slot: it becomes its inventory tile (its own size and shape) right away.
- [ ] Equipping (drag, double-click or menu): the picture pops into its slot with a short flash and a ring in its rarity colour; the result shows as a small toast at the bottom-right of the game view (left of the sidebar), not over the sheet. Warnings still appear next to the pointer.

## Done — M4 inventory + loot checked by owner 2026-11-09
- [ ] Player Sheet settings → **Inventory**: try Simple first (default), later switch to **Complex** (e.g. 10 × 5). Save.
- [ ] Drag a few items from the **Items sidebar** onto a character sheet's Inventory tab: they land near where you dropped them (the sidebar item stays).
- [ ] Drag items around the grid: the item lifts, trails the pointer and tilts with speed; green cells = it fits, red = blocked with the reason; it flies in and settles. **Esc** sends it back. In Complex, press **R** while dragging to turn it.
- [ ] Item sheet → **Configure** → **Shape & stacking**: click dashed cells to grow the shape, click a cell of the shape to remove it (a cell that would split it shakes and stays). The picture shows no handles until you **right-click it**; then drag it, pull a corner to resize, drag the dot to turn (Shift snaps 15°), arrow keys nudge; click anywhere else (or Esc) to finish. Turn on **Stackable**, set a max, Save.
  In a Complex inventory, L / T / S shapes have one outline around the whole item (no lines between its cells), nothing of the item shows over its empty corners, the grid lines don't show through items, and the dragged copy keeps the shape.
- [ ] Right-click an item: Use / Split / Drop on the scene / Open sheet / Delete. Double-click opens it.
- [ ] Drag an item from the sheet **onto the map**: "How many?" for stacks, then it falls onto the map with a bounce. Drag one onto the **Items sidebar**: it becomes a world item and leaves the sheet.
- [ ] Drop items on the map: **no beams** until you right-click. Player Sheet settings → Loot → **Beams always on** can keep beams up from a rarity; also try **Beam height** and **Item names**.
- [ ] Press **F5** with items on the map: they are still there after the reload.
- [ ] With the Token controls active, **drag an item on the map** (GM): the item itself lifts, tilts and follows the pointer, and sets down where you release it. Carry it **over a character's inventory**: the map spot empties, the item becomes its inventory tile (rarity box, its shape) and the grid shows the cells it will take (green = there; dashed gold = taken, it goes to the nearest free spot). Release: it flies into that spot. Over the rest of a sheet or the Items sidebar it is just its icon; on the sidebar it becomes a world item. Esc or a failed pickup: it slides back onto the map. Players: onto their own sheet (pick-up distance); on the map it slides back.
- [ ] Drag a ground item **onto a token** (one whose character you own): the token gets a ring in the item's rarity colour while you hover; on release the item hops into the token, a ring pulses out, and it is in that character's inventory.
- [ ] **Notices** (no more full-width banners from Buxa): picking items up shows "+3 Silver Ingot" rising over the token in the rarity colour; warnings (e.g. too far) show as a small amber note next to the pointer; saves and links as a small note there too. Configure Settings → "How long Buxa notices stay".
- [ ] Configure Controls → Buxa Framework → **Turn the item you are dragging** (R by default; change it if you like). While dragging in a Complex inventory R turns the item; **Shift + mouse wheel** turns it too. With nothing dragged, R still toggles Foundry's ruler.
- [ ] Player Sheet settings → Loot: turn on **Limit how far players may drop** (e.g. 30). As a player, drag an item from your sheet over the map: a ring around your token shows the range, green with the pointer inside, red outside; dropping outside is refused.
- [ ] Right-click **on an item**: only that item shows its beam and name. Right-click on empty map: every item.
- [ ] Character sheet ⋮ → **Link players**: tidy rows with online/offline, Next → a summary (Owner / None) → Apply. A notice confirms; the player can now open the sheet, and loot they collect goes to that character when no token is selected.
- [ ] Drag an item from the **Items sidebar** onto a character's inventory: a lifted, tilting item follows the pointer (not Foundry's flat picture), a dashed or solid outline shows where it goes, and it flies into its tile.
- [ ] Complex inventory: drag an item, press **R**, drop: it lands exactly on the outlined cells with no jump and no flash at its old spot.
- [ ] Hold **right-click** on the map: names (×N) and thin rarity beams appear; a quick right-click keeps them until your next click. Click a name (or double-click the item) with your token selected: it is collected into the inventory with "… added to …".
- [ ] As a player (second window): looting farther than the pick-up distance is refused with "Too far from your token"; with no GM online: "A GM must be online for that".
- [ ] Drag an item from one character's sheet onto another open character sheet: it moves (asks how many for stacks).
- [ ] Any red console errors mentioning buxaframework.

## Done — last M3 pieces verified by owner 2026-11-08
- [ ] Player Sheet settings → Other stats: turn on Damage reduction (Health) and Initiative (e.g. Dexterity). On the Stats tab set damage reduction to 3.
- [ ] Apply damage to that character from a dnd5e chat card (e.g. 10 damage): HP drops by 7. Typing a lower HP by hand is not reduced.
- [ ] Roll initiative in the combat tracker: the roll includes the attribute's modifier (formula shows `+ @buxaInitiative` / the number).
- [ ] Click the portrait: "Character images" with Full body and Token; change the token image and see the token on the scene change.
- [ ] GM: sheet header ⋮ → "Give points": give 5, then give −5 (takes back; newest spends are refunded if needed).
- [ ] Reload the world as GM: no errors; characters stay as they were (startup check).

## Done — M3 first pass checked by owner 2026-11-08 (fixes applied after feedback)
- [ ] Settings → Configure Settings → Buxa Framework → **Player Sheet settings** (GM): turn on Attribute points (e.g. starting 20, gain 2 every 1 level). Turn on rebirth for one attribute (Rebirths section, points per cycle 10). Add a header field "Race". Save.
- [ ] Open a character with the Buxa sheet (Sheet → choose "Buxa Character Sheet" if needed). Type in Race; change the name; type HP current/max.
- [ ] Press + on an attribute (one point); click the value and add several points at once; press −. Points banner updates, a small "+N" floats briefly.
- [ ] Fill the rebirth attribute to its cycle: + becomes ↑ and the row says "Ready to rebirth"; rebirth it from the row button → confirm dialog → the effect plays over the token (if the token is on the scene).
- [ ] Level + (GM): level-up effect over the token, on every connected client. Level −: preview dialog lists what gets refunded.
- [ ] Click an attribute name: roll menu → Advantage → a chat card lists every d20 with the kept one in gold. Try a private GM roll mode in chat.
- [ ] ☰ on a row opens the breakdown; lock icon stops dragging; drag a row by ⋮⋮ to reorder; ‹ opens a row.
- [ ] Sheet header ⋮ → "Link players" (GM): pick a player, confirm the ownership summary.
- [ ] Any red console errors mentioning buxaframework.

## Done — second-pass decisions E1-E7 accepted by owner 2026-11-08
- [x] E1 Hotbar orbs may be set to None (empty)? Accepted: yes. (hotbar-hud R40)
- [x] E2 Hovering a hotbar slot shows the full item tooltip? Accepted: yes. (hotbar-hud R43)
- [x] E3 Token HUD default visibility: legacy = everyone. Accepted: everyone for player characters, owner + GM for NPCs. (hotbar-hud R50)
- [x] E4 Image picker: empty path keeps the image; a Clear button removes it? Accepted: yes. (directories R52)
- [x] E5 Opaque nameplates in Shadow mode, translucent in Beam (legacy)? Accepted: yes. (scene-items R58)
- [x] E6 External image URLs as values (legacy allowed)? Accepted: no, stay rejected for safety. (directories R52)
- [x] E7 Scopes: sheet memory and image favourites per browser; directory tab per browser; "open folders as panels" world default + per-user override; effect HUD side automatic with optional pin. Accepted: as listed.

## Done — legacy gap decisions D1-D10 accepted by owner 2026-11-08
- [x] D1 World Items dragged from the directory: copy (template) or move? Accepted: copy. (scene-items R34)
- [x] D2 Transform on exhaust: same item keeps slot and contents, or a new item? Accepted: same item. (items R74)
- [x] D3 Quantity on ground nameplates ("Sword ×3")? Accepted: yes. (scene-items R39)
- [x] D4 "Always show loot" option? Accepted: yes, off by default. (scene-items R42)
- [x] D5 Bonus inventory cells: partial rows or whole rows? Accepted: partial rows. (equipment-storage R39)
- [x] D6 Actor drag onto map: ruler or footprint? Accepted: footprint + distance label. (directories R44)
- [x] D7 Warning settings: per world or per player? Accepted: world default, player may override. (foundation R54)
- [x] D8 Theme from best equipped rarity on sheet and hotbar? Accepted: yes, level-up stays gold. (items R82, hotbar R37) — **2026-11-09: removed for the sheet by the owner; ask again for the hotbar crests at M8.**
- [x] D9 Rarity look switches kept as world settings? Accepted: animations, name colour, background style, opacity/brightness, beam opacity. (items R81)
- [x] D10 Discovery panel saves instantly or on Save? Accepted: instantly, with undo. (items R69)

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

## M2d-1 — Item display defaults (done, owner 2026-11-09)
- [ ] Game Settings → Buxa Framework → **Open item display defaults** (GM). Four sections: Item sheet, Bonus & effect lines, New items, Units. Turn **Flavor quote** off and Save: every item without its own choice loses its flavor line at once (open item sheets redraw).
- [ ] Configure an item → **Visuals**: each option's first choice is **World default (…)**, showing the world value. Pick On/Off to give the item its own choice; pick World default again to follow the world. The gold note in the defaults window counts items with their own choice.
- [ ] Access group: Locked value / Hidden style / Condition each start with **Default (…)**.
- [ ] Units → **kg**: every sheet shows kg. The item config no longer has a lb/kg switch.
- [ ] Configure Settings → **GM tags on item sheets** (your own choice; other GMs keep theirs).
- [ ] If you had turned on "Frame item images" or off "Show dice ranges" before: those choices carried over into the new defaults (once).

## M2d-2 — Writing the item (done, owner 2026-11-09)
- [ ] Configure an item → Overview: **Type label** has a switch; off = no type in the subtitle (it never shows dnd5e's "Weapon"/"Loot" any more). Up to 48 characters.
- [ ] **Description**: Off / Standard / Modular. Modular: add pieces, set each one Revealed / Locked / Hidden / GM only, how it joins the one before (space, directly, new line), and an optional text that replaces it once revealed. Check the Player and GM preview. Your old flavor text is the Standard description.
- [ ] **Decorations**: add a divider, symbols (✦ × 5), a short text and a spacer; place them before the dice, between dice and bonuses, or before the description; colour neutral / item rarity / a rarity.
- [ ] Function → the brush button on a dice, bonus or ★ row opens its **Line style**: show on item, label, colour (neutral, item rarity, a rarity, custom), icon, and "When revealed, change to" for bonus and ★ lines. A locked line never shows its colour.
- [ ] Dice text: "2d6 + 3", ranges as "[5–15]" after the line, no "+ 0", a missing source "?d6", 0 dice show just the number.

## M2d-3 — Discovery, kind, world item vs copy (done, owner 2026-11-09)
- [ ] Configure an item → **Discovery**: every dice, bonus, ★ and description piece with Revealed / Locked / Hidden / GM only. A click saves at once (no Save) and shows a note with **Undo**. Reveal all / Lock all. The badge counts what is not revealed.
- [ ] Lock the item's dice: **Use** no longer rolls them (only Revealed dice roll).
- [ ] Overview → **Kind**: Item / Magic / Effect. Magic adds a "✦ Magic" badge after the subtitle; Effect shows "✦ Effect template" (what effects do comes with M5).
- [ ] Drag a world item from the Items sidebar onto a character, then open that copy's configuration: a gold bar says it is that character's copy and whether it follows the world item. Change its rarity and save: the bar says it has its own rule for 1 thing; **Follow the world item again** puts it back (discovery stays as it was on the copy).
- [ ] Change the **world item** and save: the note says how many copies were brought up to date; copies keep what they changed themselves. (Copies made before this build do not know their world item.)
- [ ] On a copy with charges (GM): Discovery → **Uses already spent** − / + and **Reset to 0**, saved at once.

## M2d-4 — Charges extras (done, owner 2026-11-09)
- [ ] Configure an item → Charges → **Recharge button**: Restores N (0 = all), Cost Free / Flat / % of max + a resource. On the sheet the button reads e.g. "Recharge (5 Mana)", takes the Mana, and refuses when there is not enough.
- [ ] **Every few turns**: run a combat; the item restores its amount every N of the owner's turns (or every turn). **After a rest**: a dnd5e short/long rest restores it (a long rest also counts as a short one). These were stored before but never ran.
- [ ] **Material**: pick a world item (duplicate names show an id; a deleted one shows "Missing source"). Put a copy of that material in the same inventory, drag it onto the item: one material is used up and the item recharges (+N).
- [ ] **When used**: add changes like HP +2d4, Mana -5. Use the item: the resources change and one chat card shows "Aria uses …", the +/- amounts, charges left, and what happened when it ran empty. The card follows your chat mode (public / private GM / blind / self).
- [ ] Transform on empty (single item): the same item changes into the target — it keeps its place in the inventory; charges reset. A stack still splits one off.
- [ ] Item sheet: charges "2 / 3 per copy", when-empty text, one line per recharge method, a "When used" list.

## M2d-5 — Tooltip, menu, breakdown (done, owner 2026-11-09)
- [ ] Inventory: rest the pointer on an item for 1 s: a tooltip opens to its right (left near the screen edge) with name ×N, Rarity · Type, level (red when too low) and total weight, charges and recharge lines, When used, dice, bonuses (PASSIVE tag), decorations and the description. Move into it: it stays. Click, right-click, scroll or drag: it hides. Not shown for an item whose sheet is open. Tab onto a tile: it opens at once.
- [ ] Right-click an item: entries that do not apply right now are greyed and say why (no charges, already full, open a scene first). Use / Recharge / Drop / Delete each report what happened.
- [ ] Attribute breakdown: item rows show the line's own label or a PASSIVE tag; a "Proficiencies using it" group lists proficiencies that add this modifier. Resource name → breakdown: base max, each item raising it, current.

## M2d-6 — Visual extras (done, owner 2026-11-09)
- [ ] Item display defaults → **Rarity look**: animated effects off (Legendary+ stop moving), names in rarity colour off, background Glint / Full, strength and brightness %, beam opacity per rarity (beams on the map follow). Open sheets change at once.
- [ ] Configure an item → Visuals → **Plain icon** (World default / On / Off): a monochrome icon on a dark square loses the square on the sheet and its inventory tile.
- [ ] Visuals → **Stack artwork**: "Add a quantity"; Image (Browse…) or Pile of copies (− / + copies, numbers per layer). Give a stack that quantity: its inventory tile and its map item show the art.
- [ ] Visuals → **On the map**: own image, size, turn, opacity, beam and name offsets/size, Reset. Drop it on the map and hold right-click.
- [ ] Equip a Rare-or-better item: the character sheet's header glow, portrait ring and tab underline take its rarity colour (level badge stays gold).
- [ ] A new item arriving in an inventory pops on its tile (none with reduced motion).
- [ ] New items open in the Buxa item sheet by default. A dnd5e item sheet (switch an item's sheet) shows a **Configure (Buxa)** header button for the GM.
- [ ] **Change an item's picture** (GM): Configure → Overview → **Picture** (clicking the picture on the item sheet does nothing, for everyone): click the thumbnail or Browse…, or type a path; saved with Save changes, Discard puts the old one back.

## Image Library (check in Foundry)
- [ ] Carry a ground item with a resized/turned picture (Configure → Shape) over an inventory grid: the carried tile shows the same size and turn as its inventory tile, and it lands without changing.
- [ ] Configure → Overview → Picture, a stack art Browse…, the map image Browse…, or the portrait picker's Browse: the **Buxa Image Library** opens (not Foundry's browser) at the folder of the current picture.
- [ ] User data / Core data, folder tree (▸ opens), path above (click a part), ⌂ home, ↑ parent. Double-click a tile or Use image picks it; None clears; Cancel / Esc / ✕ keep the old one.
- [ ] Hover a tile: the preview shows it (size in pixels); click selects. Arrows move, Enter picks, typing a letter goes to the search.
- [ ] Clicking a folder shows every image in it **and all its subfolders** (they appear as they are found; status shows the count). Search filters them.
- [ ] ★ a folder (path row) and an image (preview): Favorite folders on the left, Favorites filter. Recent lists what you picked. In use marks pictures used by items, actors, tokens, scenes.
- [ ] **Right-click a folder** (tree, favorites or path): Always open here (the library then always opens there first; "Opens here first" at the bottom left), Stop always opening here, GM: Home folder for everyone (⌂), favorite.
- [ ] Upload (button, or drop files on the grid) into a folder of your world: the new image is selected. Tile size S/M/L, window size and last folder are remembered per user.


## M6 bags — check in Foundry (board 24 A chosen, board 25 built)
- [ ] Configure an item → Storage: add a compartment, resize, paint cells out (a split shape is refused), Save.
- [ ] Equip that bag: its compartments show under the inventory; drag items in and out; drop on the bag tile fills the first free space.
- [ ] Right-click a bag that is not worn → Open bag shows it for this session.
- [ ] A bag cannot go inside itself; dropping a bag on the ground/another actor keeps its contents.

- [x] **Board 26 (floating bag window)**: approved, Q1 A (rules → board 27), Q2 A.
- [x] **Board 27**: approved (Q3 build Broken, Q4 reusable opening rules).
- [ ] **M6 bag windows, check in Foundry:**
  - Bag header ⇱ pops a carried bag into its own window; the sheet shows "Open in its own window · Bring it back". Drag items between the window, the grid and other bags. F5 brings the window back.
  - Drop a bag on the scene, right-click it: Open bag / Pick up. Open bag opens its window beside it; drag items out onto your sheet, drag items from your sheet into it, double-click takes into your selected character.
  - Configure → Storage → Opening: try GM only, Chosen players, Needs an item (pick a key or drop one), each "Then the key" option, Once unlocked vs every time. A locked bag shows "Locked" in its right-click menu; opening with a key posts a chat line.
  - A broken key is grey with a red slash, can't be used; GM right-click → Repair.
- [x] **Board 28**: B chosen and built (name plate on the frame; the frame grows to fit a long name instead of cutting it). Check in Foundry: sheet bags, pop-out window (grab the plate to move), ground bag window.
- [ ] **Drag matrix (docs/DRAG_MATRIX.md)**: try each from→to pair in Foundry; tell me any that feels wrong.
- [x] **M6 gate**: approved by the owner 2026-11-12.

## Open — M7 NPC sheets (boards first)
- [x] **Board 29**: A (stat block).
- [x] **Board 30**: approved; Q1 GM only, Q2 world setting for new NPC mode, Q3 marker on overrides only.
- [ ] **M7 NPC sheets, check in Foundry:** open an NPC (Buxa NPC sheet is now its default); Quick page; ⋮ → NPC settings switches Quick/Visual; right-click an attribute (GM) → override, EDITED ✕ clears; a player owner sees only the number and cannot change the flag; right-click the level → preview, apply; Buxa settings → New NPCs start as.
- [x] **M7 gate**: approved by the owner 2026-11-12.

## Open — M8 hotbar and token HUD (boards first)
- [x] **Board 31**: A; Q1 number keys yes (rebindable), Q2 limits 12 tabs / 1-4 rows / 4-14 cols / 16 chars, Q3 removed with the actor, Q4 keep gold.
- [x] **Board 32**: approved.
- [ ] **M8 hotbar and token bars, check in Foundry:** the "Buxa hotbar" button beside Foundry's hotbar; drag items from the sheet or Items list (own items only) onto slots; click uses, right-click menu, drag inside the bar; number keys 1-0; the gold arrow (attribute rolls, right-click advantage); GM Select then click a token; ⚙ settings (size, tabs, orbs, accent); sheet header "Token bars": styles, sides, who sees it.
- [x] **M8 gate**: approved 2026-11-13.
- [x] **Board 33**: A forged.
- [x] **Board 34**: B item card, without the icon square in the header.
- [x] **Board 35**: approved.
- [ ] **GM drawer, check in Foundry:** gold arrow on the left edge (GM); Items tab: Hide / Show shadow and beam and Clear items (click, drag a box, Ctrl+click to unpick, Confirm), Resize and rotate (right-click an item, corners, dot on top, Save), Reveal every item (hold). Configure, Visuals, On the map: token beside the item, drag the corner or the dot, sliders.
- [ ] **Effects on the map (Sequencer)**: Buxa settings → Effects on the map → on; drop, pick up, open a bag.
- [x] **M8 and M9 gates**: approved by the owner 2026-11-13.

## Open — M10 combat, death, loot (boards first)
- [x] Decisions: own combat pane; own turn; corpses visible, 10 ft; Dock portraits.
- [x] **Board 36**: approved.
- [x] **Board 37**: approved.

## NPC kinds: NPC, Boss, Mob (board 49 A without plate, 2026-11-14)
- New actor window: Player, NPC, Boss, Mob. Every NPC opens on the quick sheet (Visual is gone).
- Sheet ⋮ NPC settings (GM): switch NPC / Boss / Mob.
- Boss: red double frame in the turn tracker; on its turn the card is bigger with a red glow and the round tab turns red; the turn marker on the map is red and thicker. Switch: Buxa settings → Combat → Bosses stand out.
- Tags: BOSS (red) and MOB (outlined) beside the name on the sheet and in the Actors → NPCs list.

## Boss showcase (2026-11-14)
- Sheet → click the portrait (Character images): a third picture, Showcase, with "Config showcase". Looks also have their own Showcase; wearing a look with one makes it the character's.
- Config showcase: drag to move, wheel / slider to size, Shift + wheel / slider to turn, subtitle, Reset, Play.
- Combat pane, before starting: right-click a Boss → "Boss showcase: turn on". On its first turn everyone sees the entrance once; click or Esc skips it. "Play now" plays it only on your screen.
- Switch: Buxa settings → Combat → Boss showcase.
- Check: the picture placement matches the editor on a real screen size; it plays once for every player; a player who joins later does not see it again.

## Looks rename + showcase again (2026-11-14)
- Looks: "Character name while worn" (empty keeps the name). Wearing it renames the sheet, the prototype token and the linked tokens on the scene.
- Combat pane, right-click a boss with the showcase on: "Show again on a new look". Changing the boss to another look during the combat plays the showcase again at once for everyone (with the new look's picture and name).

## Showcase on a chosen look + faster pictures (2026-11-14)
- Combat pane, right-click a boss (showcase on) → "Show only on a look…": pick a look. Then it does not play on the first turn; it plays once, for everyone, when the boss changes to that look. "On its first turn (usual)" goes back.
- Picture slots (Character images and Looks): Browse opens the Image Library in the folder used last. There, Ctrl + click up to three pictures (numbered) → "Use 3 pictures" fills the slots in screen order. Drag a picture onto another slot to swap them (they fly across).
- Check in Foundry: Ctrl + click is not caught by anything else; drag-swap works in both windows; the library really reopens in the last folder.

## Encounter plans (board 52 B, 2026-11-14)
- Combat pane (GM): Plan / Battle switch at the top. Battle is the pane as before.
- Plan: tabs (+ to add, right-click to rename/delete), search, folders (click to open, right-click: new plan here / rename / delete), plans (click: planner; right-click: Start battle / Edit / Rename / Duplicate / Move to… / Delete; drag a plan onto a folder).
- Planner window: plan name, formation board (drag tokens; onto another = trade places; 2×2 actors take 4 squares), units (copies − / +, eye = starts hidden, off by default, × remove), add by search, "The party", or drop from the Actors list; note. No Start battle here: only the plan's right-click starts one.
- Start battle: new battle on the scene you are looking at, named after the plan; tokens of those actors already on the scene are used; the rest follow your pointer as the formation, one click drops them (red = cannot stand there; those wait in Place NPCs). Units not marked hidden show once placed. The plan stays saved.
- Check: the formation lands where expected on gridded scenes of different grid sizes; large tokens; players never see the Plan switch.

## Death marks and numbers over tokens (board 53 A, 2026-11-14)
- Killing / 0 HP: no Bloodied, no dnd5e Dead effect, no Foundry skull (switch "dnd5e and Foundry death marks", off).
- Damage / healing / temp HP / effects show as Buxa chips over the token (switch "Buxa numbers over tokens", on). Big hits (¼ of max HP) are bigger with a shake; several at once stack upward.
- Check: chips follow the map when panning/zooming; players see nothing for hidden tokens; dynamic token rings still flash.

## Hotbar, board 54 B "Floating tiles" (2026-11-14)
- Left: the character's picture with its level badge; the name and a bar per resource with numbers (no rings). Pages 1 2 3 as squares; a dice square under them opens the attributes to roll.
- Page marks (short bars) instead of tabs; the open page's name sits over the strip. Lock / settings / hide are small at the strip's end and light up on hover.
- Glassy tiles: rarity line at the bottom, uses top-right, quantity bottom-right, key number under each tile. End turn above the strip's right end.
- Check: the hotbar size setting, 2+ rows, dragging items in/out, the attribute tray, picking a token as GM.

## Roll cards and drag to damage/heal (board 55 B, 2026-11-14)
- Rolls in the chat: dice as small die shapes with their faces (dropped advantage die faded), bonuses, "=", total in a box; a line for advantage / natural 20 / natural 1 / damage type. Click still opens the dice details. Switch "Buxa roll cards" (Combat & death).
- GM: drag a total onto a token (or a combat-pane row): red corners + "−17 damage · Name"; let go = damage. Hold still ½ s: a green slot beside it; let go there = heal. Escape or elsewhere: nothing.
- Check: dnd5e attack/damage cards with several rolls; blind/private rolls for players; temp HP and damage reduction; the drag over tokens at different zooms.

## Chat messages reworked (board 56 C, 2026-11-14)
- Messages with rolls or Buxa item uses are one card: the total in a tile on the left (click: dice details; GM: drag it onto a creature), portrait + name (long names cut with …, a broken portrait shows the default one), what was rolled with advantage / natural 20 / damage type, the item line, and the dice as squares with the bonus.
- dnd5e's own buttons in a message (damage application, …) stay under the card. Players keep Foundry's card for rolls they may not see.
- Check: dnd5e attack, damage and saving-throw messages; whispers ("To: …" shows in the card's head); the delete button and dnd5e's ⋮ menu in the card's head; timestamps update.

## NPC inventories: simple grid (2026-11-14)
- NPC, Boss and Mob always use the simple grid (one item per square, no shapes or turning), whatever the world's inventory setting; players keep the world setting.
- Items an NPC already had in the complex grid take the first free squares (nothing is rewritten until you move something).
- Check: an existing NPC with items, dragging items in its grid, equip / drop from its right-click, the drop table.
- Drag an item from an NPC's own inventory onto its drop table (same page): the table lights up; letting go adds a copy as a drop entry (the item stays in the inventory, as for any drop-table entry). Check this in Foundry (not covered by the browser previews).

## Skills (board 57 A, 2026-11-14)
- "Magic" is now **Skill** everywhere (kinds: Skill, Passive, Branch). Existing Magic items keep working (same stored kind).
- Item configuration → **Skills** tab: on an item, drop the skill it teaches (Used up / Stays) and the extra skill / passive slots it gives; on a Branch, drop its moves (reorder, remove).
- Using a Learn skill item asks first, then teaches (a branch comes with all its moves), says so, posts a chat line, and uses the item up (or not).
- The item card shows "Teaches" (skill, a branch's move icons, "Used up when learned") and the extra slots.
- Character sheet → Inventory: the gold arrow beside the inventory slides the Skills panel out (the window grows when there is no room, and shrinks back on close). Drag skills between Equipped / Passive / Not equipped; a branch's side arrow slides its moves out; drag an equipped skill or a move to the hotbar; double-click opens a skill's sheet.
- A skill dragged from the sidebar or a compendium onto a character sheet is taught straight away (nothing used up) and never lands in the inventory.
- Slot limits: Buxa settings → Items → Skill slots / Passive slots (0 = unlimited, the default).
- Check in Foundry (browser previews only so far): learning from a book (with and without quantity), the panel drags (between sections, to the hotbar, a skill dropped on the inventory grid does nothing), the window growing/shrinking, a compendium skill dropped on the sheet.
- Review fixes (2026-11-14): right-click a skill in the panel to forget it (asks first; a branch goes with its moves; deleting a branch anywhere removes its moves). Passives and branches have no Use button and stay off the hotbar; so do skills that are not equipped. NPCs keep skills in their simple inventory (no panel) and a skill dropped on a drop table becomes a drop entry. A skill dropped on the pop-out inventory is taught like on the sheet. "While equipped" effects follow equipped skills. Learn failures show one clear notice. Check these in Foundry.

## Sound (board 58 A, 2026-11-14)
- Equalize sound: My settings → Sound → Equalize (also offered once on first login, top of the screen). Each card plays a test sound in its channel (Foundry's Music / Ambience / Interface volumes, and Buxa's Boss showcase share); the slider changes that player's volume live. Check: sounds play, sliders change loudness, Foundry's own Playlists volume sliders show the same values, Done stops the offer from coming back.
- Playlists tab (Buxa view; "Classic list" switches back): paste a YouTube link in the box (checks it can play inside Foundry, asks name / playlist / kind) or Files for a local file. Click a track to play / pause; now playing has previous / pause / next / repeat / stop and the track volume. Right-click a track: Edit (music picker: waveform, drag start/end, fades, loop, volume, Even out), Play now, Move, Copy link, Remove. Right-click a playlist: Change order, Even out (same loudness for its files), Settings, Delete. Check: YouTube plays for every player at the same point (someone joining late lands in the right place), a YouTube ad shows the small corner player only for that player, the next track starts at the end, trimmed parts start/fade/stop where set, Equalize sound music volume also changes YouTube.
- Boss showcase settings (the character, not a look) → Music: choose a file or YouTube part in the music picker; Meanwhile the playlists go quiet / silent / keep playing; After the boss's first turn: back to the playlists or the boss music keeps going (until the combat ends). Check it plays with the entrance for everyone and ends as set.

## Skill trees phase 1 (board 59, 2026-11-14)
- New sidebar tab "Skill trees" (GM, after Playlists). + Tree makes one (a Journal entry in the hidden folder "Buxa · Skill trees"). Right-click a tree: Settings (picture, name, colour, points from levels / GM / items dropped in, refunds, look), Assign (individual or shared, characters, GM points with − / +), Duplicate, Delete. Edit opens Settings until the editor (phase 3). Check: the tab appears and works, the folder does not show in the Journal sidebar, players do not see the tab.
- Skill trees phase 2: character sheet → Skill trees tab (shows when the character has a tree; the GM always sees it). Chips per tree with points left; the tree on a canvas (drag to move, wheel to zoom, search, −/+, show all, go to my start, minimap on big trees). Hover a node for its card (now / next rank and cost / needs / lore; granted things clickable); click to keep it open; Learn / Refund. Shared trees go through the GM. Check: learning spends points and survives a reload, refund gives them back, a node after an unlearned one says "Learn a node that leads here first", a big tree stays smooth.
- Skill trees phase 3: Skill trees sidebar → right-click a tree → Edit tree (or click it). Toolbar: Node, Big node, Group, Ring, Chain, undo/redo, snap, show all; Save / Discard (asks before closing with unsaved changes). Canvas: double-click empty space adds a node; drag nodes (Shift-click several, Shift+drag a box); drag the gold dot of a selected node onto another to link (again: both ways, again: removed), arrows show one-way lines; right-click a line removes it; drag a group by its name, resize by its corner; Delete, Ctrl+C/V/D, arrows, Ctrl+Z/Y. Side panel: Node (picture, name, size, shape, rarity, border, starting node, hidden), Ranks (count, cost per rank, rewards: item/skill/effect dropped in, stat with value and flat/%, exchange/upgrade/remove; same rewards on every rank), Needs (level, item, tree), Lore. Check all of it in Foundry, especially dragging, linking, and Save then the player view.
- Skill trees phase 4 (rewards): learning a node now gives what its rank says. Items and skills arrive marked "From <tree> · <node>"; players cannot give, drop, send to the sidebar or delete them (the GM can; a refund removes them). Effects arrive as lasting conditions players cannot remove. Stats (attribute, modifier, resource max, damage reduction, flat or %) count live in the sheet totals with the node as their source. Exchange / upgrade swap the character's item for another (refund swaps back); remove takes one away (refund gives it back). Using an item a tree accepts gives that tree a point (asks which tree when several), using one up. Check in Foundry: each reward kind, refund undoing it, a player trying to drop/delete a granted item, HP max with a % reward, a Demon Heart giving a point.
- Skill trees board 60 A: in the editor, pick Leads to / Both ways / Or above the canvas, then drag a gold dot; an Or line is red and dotted, and learning one end locks the other ("You chose X"). With nothing selected: Background picture and "Learned lines glow and flow"; a selected group has its own background. On the sheet: hover a far node to see its path and cost; Plan (or Shift-click) adds it to a gold plan, "Learn the plan" learns it in order and stops with a reason. Learning bursts the node, plays a sound and posts a chat line (Buxa settings → Items: who sees it, which sound). Points left show a gold dot on the Skill trees tab, a glow on the tree chip and a mark on the hotbar portrait. Check all of this in Foundry.
- Skill trees board 60 B: Settings → Point types (+ Point type: name, picture, colour, from levels / the GM / items dropped in); a rank can be paid in one (editor → Ranks → the picker beside the cost) and the sheet shows how many are left. Settings → Items: drop items that unlock the tree or reset it; using one asks first and is used up. Assign: per character − / + of each point type and Reset tree (asks; every point back, rewards taken away). Editor → Needs: Attribute, Class, Node (this tree or another), Points spent (whole tree or a group). A selected group can pick a Capstone: it is learned for free with its burst once the rest of the group is; refunding a group node takes it back. Ranks → + tree: learning adds that tree to the character. Check all of this in Foundry, above all reset and unlock on a shared tree as a player.
- Skill trees board 60 C (builds): tree Settings → Builds (on by default; swapping costs Nothing / Out of combat only / An item, used up, with the item dropped in). On the sheet, "Build: …" opens the menu: Save as a new build (up to 3), Save what I have now here, rename, delete, click another build to swap (asks; everything is refunded and the other build is learned again in order; it says where it stopped if a need is no longer met). Check in Foundry: swap keeps every item/skill/effect exact (nothing duplicated or left behind), the combat rule, the item is used up once, and a shared tree swapped by a player.
- Skill trees board 60 D (GM tools): Skill trees sidebar → right-click a tree → "Overview and history": nodes × characters; click a cell gives a rank (with rewards, free), right-click takes one back; Give points, Reset tree; the history below (learns, refunds, gifts, items, resets, swaps). Right-click → "Give points to the table": pick how many (and which point type); a chat line appears with Undo (only GMs see the button; it works once). Editor toolbar → "Preview as…" a character: the draft shows locked / hidden / learned as that character would see it. Shared trees: small portraits beside each learned node show who learned it; the card has "Suggest to the party" and the node shows a green +N. Check all of this in Foundry, above all Undo in chat and suggestions sent by a player.
- Skill trees board 60 E: in the editor, right-click a node (or Node tab → Save as template) and name it; Templates (toolbar) lists them in every tree with Place and delete. Ctrl+C in one tree and Ctrl+V in another tree's editor pastes the nodes with their lines. The toolbar export icon downloads the tree as .json; the import icon replaces this tree with a file (undo until Save). Sidebar: right-click → "Export as a file"; the import icon next to "+ Tree" makes a new tree from a file. Check in Foundry that the download and the file picker work in your browser / the desktop app.
- Tree editor rework (board 61, A1 B1 C1): drag on empty space draws a selection box (Shift adds); right-drag, middle-drag or Space + drag moves the view; right-click a node, a line or empty space opens its menu; the toolbar is one row (Add ▾, the 3 line types, undo / redo / fit, More ▾ with Preview as, Snap, Export, Import, Manage templates); one-way lines end in an arrowhead at the node they lead to. Check in Foundry: Space does not pause the game while the editor has focus, right-drag never opens the browser menu, the menus close on Escape and on a click elsewhere.
- Tree editor library (board 62, pick A): toolbar → Library opens a drawer on the left (Skills / Items / Effects / Templates; World / Compendiums / All; search). Drag a row onto empty canvas: a finished node (picture, name, rarity, rank 1 gives it). Drag onto a node: one more reward on the rank open in the side panel (Shift: a new linked node beside it). Dragging from Foundry's Items sidebar or a compendium works too. Check in Foundry: compendium lists fill in, the drawer stays open after reopening the editor, and a dropped skill is learned (not given as an item) when a character learns the node.

## Bug hunt 2026-11-15: check in Foundry
- Players can no longer drag a sidebar/compendium item into a ground bag (it made endless copies); only the GM can.
- Track volume reads the same in Buxa's Playlists tab and Foundry's own list; a YouTube boss showcase brings the music back up when it ends.
- Level up keeps current resources that item bonuses paid for; damage reduction keeps temp HP that dnd5e grants in the same hit.
- Unequipped skills can no longer be used from the hotbar; skills in the Skills panel now give their "while equipped" stat increases.
- The combat carousel no longer shows players hidden or GM-only effects (they are left out, not shown as "unknown").
- Decisions: extra skills stay equipped when the item giving the extra slots is removed (drop them?); damage over time does not use temp HP first (should it?); Foundry's classic playlist pause with YouTube tracks / trimmed parts (route through Buxa?).


## Starter compendiums removed (2026-11-24)
- The 7 "Buxa ·" item compendiums are gone; items now come from the AI Bridge. Backup (pack files, old module.json, tools, test): `C:/Users/Gui/Desktop/Buxa/buxa-backups/starter-packs-2026-11-24`.
- Close the world (back to Setup), delete the leftover folders `modules/buxaframework/packs/` (Foundry locks them while the world runs), then launch again. Items already dragged into the world or onto actors stay.

## Party Sheet (board 64, picks A and C, 2026-11-16)
- Log in as GM once: a hidden "The Party" actor (dnd5e group, owned by every player) is made. A **Party** button sits above My settings for everyone.
- Inventory tab: drag items between your inventory (the gold tab on the left opens it beside the sheet) and the party storage; a stack asks how many. Right-click an item in the party storage → Pick up. Party equipment uses the same slots as a character's Equipment. Party settings (GM): name, colour, crest (click it), storage columns × rows.
- People tab: Players is automatic; the GM adds groups (✎ colour, size, hidden), opens Actors to drag actors in, adds subtabs (normal / advanced). Advanced: drag an actor in, then drag Buxa skills/items/effects onto its row (copied onto that NPC). A player right-clicks one → Ask; the GM gets a chat card with Allow / Deny.
- Check in Foundry above all: two players moving items at the same time, a player without a GM connected (asking needs a GM), and that the Party button sits right above My settings.
- Skill trees tab: GM → Assign a tree, then per tree set who can spend points (everyone / only the GM / chosen players), who gets the rewards (whole party / who learned it / chosen) and whether players can refund. Open shows the shared tree canvas. Check: a player who is not allowed cannot spend; rewards land on the right characters; Unassign keeps progress.
- Known trade-off: players own the hidden party actor (so storage drags need no GM), which means a player could edit its flags from the browser console.

## Gives and Icons (board 65, picks A and C, 2026-11-21)
- Item configuration → Function → Bonuses: "+ Give" opens a picker (search, icons): attribute score or modifier, proficiency, any resource max, armor class, speed, initiative, damage reduction. Click a row's name to change it. AC, speed and initiative are flat only.
- Skill tree editor → a node → Ranks → + stat: the same picker.
- Buxa settings → Items → Icons: a picture per attribute, proficiency, resource and combat stat (click: image library, SVG allowed; right-click: back to built-in). A tree node with no picture shows the icon of the first stat it gives.
- Check in Foundry: an item giving +2 AC (equipped) raises the sheet's AC; +10 speed raises walking speed; +3 initiative shows in the initiative roll; a proficiency bonus shows on the sheet.
- Things (built 2026-11-21): item configuration → Function → Gives → "+ Give" → Things → Item / Skill / Effect, then drop a Buxa item, skill or effect on the row; choose Equipped or Carried. A skill counts as equipped while it is in the Skills panel.
  - What is given is made on the character, marked like tree rewards (players cannot drop, trade or delete it), and taken back when the item is unequipped, dropped or deleted. A given item never gives things itself (no chains).
  - Check in Foundry: equip a ring that gives a torch, a skill and an effect, then unequip it (all three go); a player doing the same; a skill already known is left alone (and not taken back).

## Image library folders (board 66, picks A + C + E, 2026-11-21)
- Folders show as tiles (a peek of 4 pictures and a count) above the pictures; click one to open it. Back / forward / up / home buttons; Backspace or Alt + ← goes back, Alt + → forward. The ▾ after the folder's name lists its subfolders. A folder shows its own pictures; "Also from subfolders" brings back the old mixed view (remembered per person). Search still looks in every subfolder.
- New folder (button, tile, or right-click a folder → New folder inside), Upload pictures here, Add rarity folders. Drop files from your computer onto a folder tile or a tree folder to upload there. Drag pictures from the grid onto a folder to copy them there (Foundry cannot move files).
- Albums (GM makes them, everyone sees them): + New album in the tree; drag pictures onto an album, or right-click a picture → Add to album; right-click an album → Rename, Colour, Move into…, New album inside, Delete (albums inside move up; pictures stay on disk). In an album, right-click a picture → Remove from this album.
- Check in Foundry: a big folder (peeks load as you look), making a folder in your world's folder, copying a picture, an album seen by a player.
- Not possible from inside Foundry: renaming or deleting real folders and files (Foundry's server has no way to do it).

## Stacks, part 1 of 4 (board 68 A + E, 2026-11-21)
- Effects window → an effect → Type: **Stack**. Max (or No max), Timers (None / Shared / Each stack its own, with turns), One more arrives (others keep theirs / refresh all / add turns), At the max one more (ignore / refresh / turn into another effect, ×count, uses up the stacks), Does something (off = only a counter). With Does something on, every amount and modifier has "per stack": Once, × stacks, +1 die each (1d1, 2d1, 3d1), Bigger die (1d1, 1d2, 1d3), +% each.
- Sheets: stack cards show the count big, "4 / 5" for counters, "Next one ends in 2 turns" with timers per stack, a MAX mark at the max.
- Tokens: a badge per stack under the token (Buxa settings → Effects → Show stacks on tokens), "+1 Bleed" rising when it changes, a pulse at the max, a burst when it turns into another.
- Check in Foundry: make Bleed (max 3, each stack 2 turns, turn into Severe Blood Loss), drop it on a token 4 times (it should turn); end turns in combat (stacks fall off one by one); Combo Points as a counter (no timers).
- Next parts: 2 GM Shortcut, 3 rules and thresholds, 4 the Stacks card on items and skills.

## GM Shortcut, part 2 of 4 (board 67 A + C + E, 2026-11-21)
- Tap Alt alone: gold frame and "GM Shortcut" chip; tap again to leave. (Configure Controls → Buxa Framework → GM Shortcut to change the key.)
- Pin: right-click an item on any sheet (GM) → Pin to GM Shortcut. While on, pins sit in a bar under the token (named, coloured); click uses it as from the sheet, right-click unpins.
- While on, right-click a token: Give stack (S), Give effect (E), Manage resources (R). Give: click +1, Shift+click −1, right-click for how many / how long / running timers. Resources: type an amount, − or + (Enter adds, Shift+Enter takes away); the pencil on hover changes the max.
- Check in Foundry: Alt+Tab and holding Alt to highlight do not toggle it; players see nothing; pins on two tokens close together do not overlap; using a pinned attack makes the same chat card as the sheet.
- Pinning skills from the Skills panel is not there yet (it has no right-click menu); skills can be pinned from the inventory menu if they are listed there.

## Stack rules, part 3 of 4 (board 68 A, 2026-11-21)
- A stack's window → Rules → + Rule. When: first applied, one added, count reaches N (once / every time / while at or above / drops below), at its max, one more at the max, stacks taken off, a timer runs out, the last one gone, its turn starts / ends, it takes damage, it is healed. Do (several): damage or heal (grows with the count if you choose), roll, give an effect or stack, remove one, use up stacks of this one, a burst on the token.
- "While at or above": what it gives is taken off again when the count drops below (Rage: at 3, a Fury buff; spend 2 and it goes).
- A rule's result shows as a corner notice on the client that ran it (usually the GM's); a burst plays on the token for everyone who can see the stack.
- Check in Foundry: Bleed with "each time it reaches 3: drain 2d6 Health + burst"; Rage with "while at or above 3: give Fury"; a stack with "takes damage" (apply damage from a chat card).
- Next: part 4, the Stacks card on items and skills (give with a chance on hit, needs, use up, if…).

## Stacks on items and skills, part 4 of 4 (board 68 C, 2026-11-21)
- Configure an item or skill → Function → Stacks. Rows run top to bottom when it is used:
  - Needs: user or target has a stack at least / exactly / at most N; if not: can't be used (nothing spent, its menu entry is locked and says why), or works without the rows after it.
  - Use up: N of a stack (0 = all) from the user or the target.
  - Give: N of a stack to the user or the target, with a chance %, on use or on hit.
  - If: the user or target has a stack at least / exactly / at most N → + damage (dice, per stack if you want), give another, or use them all up.
- On the user (or a target you own, on use) rows happen at once. On someone else, and every "on hit" row, they wait in the chat card for your Apply / Missed, like effects; the chance is rolled when you press Apply ("Bleed: 20% → 64, not this time").
- The item card lists what it does with stacks; GM Shortcut's Related now includes the stacks items give, need, use up or check.
- Check in Foundry: Holy Power (needs 3 → use up 3 → give Holy Blessing ×2 on hit); a sword with 20% Bleed on hit (press Apply several times); a finisher "if user has 5 Combo → +1d6 per stack, then use up all Combo" (put the If row before the Use up row).

## Spec gaps closed (boards 67 / 68 follow-up, 2026-11-21)
- Rules: new "When it uses an item or skill" and the reach mode "Any change at or above" (Count reaches 3 → every +1 or −1 while at 3+). Try: Rage stack, rule "uses an item or skill → Burst".
- Damage dealt % and Damage taken % are new combat stats (Gives picker, tree rewards, Icons page). An effect modifier can now change any combat stat or a resource max (Modifiers select is grouped). Try: Rage stack with modifier "Damage dealt +5, × stacks"; at 3 stacks, a hit applied from that actor's dnd5e damage card (or a Buxa roll dragged onto a token) does 15% more. Cursed Mark: "Damage taken +20" on the target. Order: both percents, then damage reduction; rounded down.
- The attacker is the speaker of the damage card the hit was applied from. A hit typed in by hand or from a token bar has no attacker, so only "damage taken" counts.
- Skills panel (GM): right-click a skill → Pin to GM Shortcut / Open / Forget. Players keep right-click = Forget.

## Item sheet, small items (board 69 pick 1, 2026-11-22)
- Open a ring with only a bonus, a letter with only text, a potion with "when used", an amulet with one effect: compact header, no lonely dividers, the type only under the name, no Use button unless using does something (dice, when used, effects on use, charges, teaches a skill, stack rows, a skill-tree point).
- Gains read green and losses red, value first ("+2d4 Health when used"). "Effects" heading only for two or more.
- Short text is a note with a rarity accent bar; a longer one is plain body text.
- Hover a taught move's icon on an item that teaches a branch: the Buxa hover card opens.
- Check the inventory hover card shows "when used" once.

## Evolution Quests, part 3 of 6: progress and GM approvals (board 70 C, 2026-11-22)
- Nothing to click yet on the sheet (part 4 adds it). What exists: Finish sends a "Quest finished" card to the GMs with Approve / Reject; when enough quests are approved the GMs get "Evolution ready" with Unlock / Not yet; Unlock posts "Evolution unlocked" for everyone and the reward starts counting at once.
- Reject keeps the progress; Not yet keeps every approval; the asking player gets a short whispered answer. A card can be settled only once (a second click says "Already settled").
- Test in part 4, when the sheet has the buttons.

## Evolution Quests, part 4 of 6: on the sheet (board 70 A/B, 2026-11-22)
- To try it now (the GM editor is part 6): as GM run `game.modules.get("buxaframework").api.dev.createSampleItems()`; the last item, **Ancient Sword**, has three evolutions: Awakened Blade (one checkbox quest, +2% damage dealt), Divine Awakening (after Awakened Blade; +20% Health max; four quests, all needed) and a secret Bloodthirst. Give it to a player's actor.
- As the player: open the sword. Awakened Blade is open: Mark done, then Finish. As GM: Approve in chat, then Unlock on the "Evolution ready" card. Divine Awakening opens up (its quests stop saying "After Awakened Blade"): count with − / +, Finish, Approve / Reject, Unlock; the sheet shows "+20% Health max" as gained and Health max rises.
- Check the looks: rare / epic / legendary (corner brackets) / divine (double frame and glow) quests; the secret Bloodthirst is invisible to the player and dashed with "Secret" for the GM.
- The pin in each quest's corner arrives with part 5 (it is hidden until then).

## Evolution Quests, part 5 of 6: pinned tracker (board 70 C, 2026-11-22)
- On the Ancient Sword, click the pin in a quest's corner: it turns gold and the quest appears on screen in a "Quests" stack left of the sidebar, near the top (under windows).
- − / +, Mark done and Finish work from the stack; the sheet follows at once (and the other way round).
- Drag the stack by its header; fold it to one bar with the arrow. Drag a card by its name out of the stack: it stays alone where dropped; drag it back onto the stack to rejoin. Positions are remembered per player (also after a reload).
- Pin quests from two items; unpin from the stack's pin or the sheet's. Delete the item: its pinned quests disappear.

## Evolutions on their own page (board 71 pick A, 2026-11-22)
- An item or skill with evolutions you may see gets two tabs at the bottom: Item (or Skill) and Evolutions n / m. The item page looks exactly as before; the quests are on the Evolutions page. The sheet remembers the page per item while Foundry is open.

## Evolution Quests, part 6 of 6: the GM editor (board 70 D, 2026-11-22)
- Configure → Evolutions (side menu, under Storage): "+ Evolution" adds one with a first quest. Name, rarity, picture, story; Players see (Everything / No reward / Name only / Secret); Needs (All quests, or Any N); In order; After; Not with (both ways: Holy Blade and Cursed Blade).
- Quests: click one to edit it on the right (name, Checkbox or Counter, goal and start, rarity, look: accent colour, frame, picture, banner; Optional; story). Arrows reorder, ✕ removes, "+ Counter quest" / "+ Checkbox quest" add.
- Reward: "Edit reward" switches the window to the Function and Effects pages (and Skills on a branch) with a gold bar "Editing the reward of …": everything added there is the reward. "Done" (or Save) brings you back. A new name, rarity or picture is set on the Evolutions page.
- On a world item, Save updates every copy players own (a goal changed from 20 to 10 shows on their sheets; progress over the goal is capped).
- On a copy a player owns ("This copy"): set a counter, Approve, Reset, Unlock now, Lock again, Reveal / Hide a secret evolution. These act at once (no Save).
- Check: closing the window while editing a reward and reopening it keeps both the item and the reward edits.

## Multiplayer check for Evolution Quests (2026-11-22) — two browsers: GM + a player
- Player: count, Finish → the GM sees the card at once; GM Approve → the player's sheet and pinned tracker update without reopening.
- GM: "Not yet" on the ready card → the player's sheet shows "Ready to unlock. Ask the GM" → the GM gets the Unlock card again. GM's own sheet shows "Unlock now" instead.
- GM Unlock → every client sees the reward (player sheet, Health max on the player's actor, chat card for all).
- GM: Configure on the world item, change a goal 20 → 10, Save → the player's copy shows / 10 at once.
- Player: pin a quest, then the GM deletes that item → the pin leaves the tracker (it no longer sits invisible in the list).
- Two GMs: only one "Evolution ready" card should appear per unlock (if two GMs click Approve at the exact same moment a second card can appear; tell me if you see it).

## Items and skills: no dupes (2026-11-22) — please try with a player
- Split a stack twice very fast (or with two split windows): the total never grows.
- Give a stack to another character while splitting/merging it: the total stays the same.
- Two scrolls of the same skill used one right after the other: the skill is learned once, the second scroll stays.
- If a scroll can't be used up (no permission, disconnect), the skill is not kept.
- As a player, forget a skill given by a skill tree or by a worn item: refused with a reason (the GM can still do it).
- As a player, drag an item from your character onto another actor that uses dnd5e's own sheet (a vehicle, a dnd5e character sheet): it moves (asks the GM), never copies.
- Known limit: a player's own action on a stack (use, split) at the exact same instant as a GM-side give of that stack can still race (two computers); hard to hit.

## Skill trees and more: no dupes, second pass (2026-11-22)
- A tree point / unlock item is used up before the point or unlock lands; if the tree change fails, the item comes back. (Before, a failed use-up kept both: the same item could give points again.) Resetting a tree with an item keeps the old order (the GM checks the item is there; resetting twice gains nothing).
- Items a skill tree or a worn item gave never stack with other items (a refund removed the wrong amount: copies left behind, or your own items taken).
- An item with evolution progress never stacks, can't be split, and only moves as a whole (each part would have carried the same quests and could unlock the reward twice).
- Turning an item into a world item (sidebar) drops its evolution progress, so new copies start fresh.
- Try: learn a tree node that gives a potion, pick up a normal potion (no merge), refund the node (only the given potion goes).
- Known: the GM-side "tree point" request trusts the player's client that an item was used up (only reachable from the browser console, not from the UI).

## No dupes, third pass: the party's storage (2026-11-22)
- Every player owns the party actor, so two players could split or merge the same party stack at the same moment from their own computers (or one split while another took it): the stack could double. Splits and merges on any actor several players own now go through the GM, in the same queue as gives and drops.
- Try with two players: both split the same party stack at once, or one splits while the other drags it to their character: the total never grows. (A GM must be online for party splits, like for gives.)

## Token card, part 1 of 3 (board 72 A, 2026-11-22)
- Right-click a token (GM: any; player: their own): the Buxa card opens beside it instead of Foundry's HUD. "⋯" opens Foundry's HUD. Click elsewhere or Esc closes it. With GM Shortcut on (Alt), the right-click still opens the GM toolbox (part 2 merges them).
- Each Buxa resource is a bar; click one to open it. Quick buttons −10 −5 −1 / +1 +5 +10; or type −12, +5, =30, 2d6 and press Enter (the bar stripes what will go); mouse wheel over a bar: ±1 (written when the wheel stops).
- Damage / heal on Health goes through dnd5e (temp HP first, damage reduction, damage taken %, stack rules "takes damage"); Set writes the number. The choice is remembered.
- Select several tokens and right-click one: one card, changes go to all.
- Not yet: the option chips (Effects, Give, Pins, GM), Kill in the card, the setting to keep Foundry's HUD (parts 2 and 3).

## Token card, part 2 of 3: options (board 72 A, 2026-11-22)
- Under the bars: Effects (count), Give, Pins (count), GM for the GM; Effects, Pins, Sheet for a player. Each opens a small panel beside the card (Give opens the GM toolbox beside the card).
- Effects: what is on; a stack has − / + (GM); ✕ takes one off (GM: any; a player: a helpful one on their own token).
- Pins: click to use, as from the sheet. Players can now pin their own items and skills too (right-click on the sheet: Pin).
- GM: Add to / Leave combat, Roll initiative, Hide / Show (all selected tokens), To front / To back, Elevation − / + (one grid step), Target, Looks, Open sheet, Token settings.
- With GM Shortcut on (Alt), right-click now opens the same card (one menu); the pins bar under tokens stays.

## Token card, part 3 of 3 (board 72 A, 2026-11-22)
- Kill / Retry / Loot are only in the card now (GM, one NPC selected): at 0 HP the card leads with a red KILL; after the kill, LOOT opens the corpse window. The hover button on the map is gone; double-clicking a corpse still opens it.
- My settings → Display → "Right-click a token": Buxa card (default) or Foundry's HUD. The GM sets the world default in Buxa settings → Player defaults.
- Players: right-click their own token → their resources, Effects (take off helpful ones), Pins, Sheet, and "⋯" for Foundry's HUD. No GM tools, no Give, no Kill.

## Who has a resource; items and skills that enable one (owner 2026-11-23)
- Player Sheet settings → Resources → open a resource (›): "Who has it": Everyone / Chosen / No one. Chosen: add characters or NPCs as chips (✕ removes). Health is always everyone's. Health and Mana start with everyone; a NEW resource starts with no one (it opens at once so you pick). Resources made before today stay "Everyone" until you change them.
- Configure an item or skill → Function → Gives → "+ Give" → Things → "Enables resource": pick the resource; Worn / Always. The item sheet says "Stamina · Enables resource · while equipped". A skill counts as worn while it is in the Skills panel loadout; a skill a skill tree gave still enables its resource.
- Try: make "Spin" (No one), a skill "Spin" that enables it: the Spin bar shows on the sheet, the token card and the hotbar only while the skill is slotted. Effects or items that change Spin do nothing to someone without it.

## Roleplay → Image, and Show to the table (board 73 A + C, 2026-11-23)
- Configure an item → Roleplay → Image on → Browse a picture (a letter, a page, a map). Shown as: The picture / Zoom and pan. Fit, Window (picture's size / small / large), Title (item name / none / custom).
- Opening the item now shows only the picture. The GM always has an "Item" button to flip to the card (and "Picture" in the window bar to flip back); players get it only with "Players can see the item card" on.
- Zoom and pan: mouse wheel zooms around the cursor, drag moves, the window bar has − / % / + / fit.
- "Show to the table" on: whoever has the item (and the GM) gets a "Show to the table" button; every other connected player gets a window "Aria shows: Sealed Letter" and closes it themselves. Showing it again replaces their window. Nothing is saved; players who log in later do not get it.
- Check: the window takes the picture's shape on open; a very big map stays on screen; the item tooltip in the inventory still shows the normal card.

## Buxa AI Bridge add-on (board 74 A, 2026-11-23)
Separate module `buxaframework-ai` (repo `C:\Users\Gui\Desktop\Buxa\buxa-ai`, linked into `Data/modules`). Codex's folder: `D:\Foundrydata\Data\buxa-ai`.
- Restart Foundry, enable **Buxa AI Bridge** in Manage Modules (it needs Buxa Framework on).
- Compendium sidebar → **AI Bridge** (GM only). Setup tab: Copy the folder and the first message.
- Open Codex with `D:\Foundrydata\Data\buxa-ai` as its project folder, and keep its permission to writing inside that folder only (not full access). Ask it for a few items.
- Back in Foundry: refresh (↻). Check the list, the hover-card preview, an item with an error. Import. The compendium appears; open an item.
- Ask Codex to change one item (same key): it shows as Changed; import; a backup appears in `Data/buxa-ai-backups`.
- History → Undo: the added items go, the changed one comes back.
- Check `Data/buxa-ai/reports/last.json` is written (Codex reads it). UNVERIFIED: that Foundry's upload overwrites the old report.

## Item cards without icons (board 80, ledger, 2026-11-24)
- Open a few item sheets and hover cards: stats are rows (name left in its stat colour, value right), item mechanics (inventory cells, slot) are rows too, ★ powers are gold text with a bar, unknown properties are grey "?" rows.
- A weapon with no owner (sidebar or compendium): the dice show "1d6" with a "+STR" chip; the damage type is written under the roll in its colour (Portuguese names too, from dnd5e).
- Footer: weight · "Lv 8" (red when your level is too low). Charges read "2/3 charges".
- Icons on rows are now off by default; Buxa Settings → Item display → "Gives icons" brings them back.

## The party starts with nothing (board 81, 2026-11-25)
- Buxa settings → Equipment layout: a Character / Party switch at the top. The party layout starts empty. Add a Vehicle slot (new types: Vehicle, Mount, Base, Cargo, shown first in gold) and Cargo slots set to Hidden. Apply layout.
- Make a carriage item: Configure → Equipment → it goes in a Vehicle slot; While worn: +20 inventory cells and unlock the Cargo slots.
- Party sheet → Party settings → Starting storage: Width and Starting rows (0 rows = no storage). The line under it adds up starting cells and what equipped items give. An existing party keeps its old size (12 × 8) until you set rows to 0.
- With 0 cells the party storage shows "Nothing to carry things in yet". Equip the carriage on the party: 20 cells (rows of your width) and the Cargo slots appear.
- Anything the party had equipped in the old character slots goes back to its storage or "Needs a place" (the party now wears the party layout).

## Multiplayer item fixes (audit 2026-11-27, needs two clients: GM + a player, ideally two players)
- Party storage: two players drag different items into the same square at the same time → one lands, the other swaps or snaps back with a reason; never two items on one square. Same for party bags and party equipment.
- A player drags ground loot onto the open party sheet, and a party item onto the map: both work now (the player's own character token is used for the range).
- Loot a corpse item while another player loots the same one: only one gets it.
- Token card and combat pane redraw when someone else uses up, gives away or loots a pinned/listed item.
- Error notices for timeouts and conflicts now read as sentences instead of BUXA.… keys.
- Board 82 A (needs two players on the party sheet): while one drags a party item, the other sees it greyed with a frame in the mover's player colour and their name under it, and pressing it says "Aria is moving the …". It frees on drop, after about 12 s if the mover's game freezes, or when they disconnect.

## Save for all (board 83 part 3, 2026-11-27)
- Configure a world item (or a copy of one), change something, press "Save for all". The dialog lists where the copies are (inventories with names, map scenes, corpse loot). Confirm.
- Check a copy in a character's inventory, one on the map, one inside a bag on the ground, and one in a corpse: all show the new rules, name and picture; quantities, charges used and places stay.
- A copy someone changed on purpose keeps its own changes unless you tick "Also overwrite the copies with their own changes".
- Not covered: the separate Effects editor, compendium items, and NPC drop tables (what drops later).

## Configure as a tool (board 84 A, 2026-11-27)
- Open Configure on a plain item: only Overview is in the top list; every other section sits dimmed under "Not used" (click one to open it).
- On a rich item the used sections come first, each with one line of what is set ("2d6 Lightning", "4 bonuses", "3 charges"). Function is now four entries: Dice, Bonuses, Stacks, Powers.
- Ctrl F inside the window (or the box at the top of the list): type "charg", "slot", "rarity"… and pick a result; it opens that section and flashes the setting. Enter takes the first match, Esc clears.
- Damage type colours (2026-11-27): Buxa settings → Item display → Rarity look → Damage types. Change Piercing's colour, Save, open a weapon card: the type under the roll uses the new colour.
- Party bag windows (board 82 A): a bag of the party opened in its own window also shows items another player is moving greyed with their name.
- All stat colours (2026-11-27): Buxa settings → Icons. Each tile (attributes, proficiencies, resources, combat stats) has a colour swatch under it; change one and an item card's matching row name (and "+ DEX", skill tree text) takes the new colour.
- Plain "Save changes" on a world item (2026-11-27) now also updates its copies on unlinked tokens, loot on the map, bags on the ground and corpses (copies keep their own changes; following copies also take the new name and picture).

## DNA phase 1 (ADR 0017, board 86, 2026-11-28)
- Player sheet settings → Header fields: set Race (and Class…) to type **DNA**; pick who can change it (Player / Only the GM / Only items & skills). General → DNA tab: Everyone or GM only. Save.
- Make DNA: Items sidebar → New item → **DNA** (or Configure an item → Overview → Kind: DNA). Configure → **Fits in**: tick Race (and others). Give it bonuses, effects, skills like any item.
- Drag a DNA onto a character sheet or token (GM): "Inject DNA?" → Inject (optionally active right away). Dropping a DNA on empty ground is refused; a DNA never enters the inventory and cannot be dropped or given.
- Basic tab: DNA fields show a small picture and the name; click one to go to the DNA tab. DNA tab: click a field to pick an owned DNA that fits (locked fields show a lock for players); search and filter the collection; GM right-click a DNA: Make active in…, Open its sheet, Remove.
- Check: a DNA's bonuses apply only while it is active in a field (switch Race between two DNA and watch the attribute change).
- Not yet (phase 2): items/skills/effects that give, change, evolve or temporarily grant DNA, expiry with fallback, the per-actor DNA settings window.

## DNA phase 2 (2026-11-28)
- Configure an item or skill → **DNA** (left list, under Not used until you add one) → + DNA. Each row: Give / Evolve, which DNA, how long (For good when used, For some turns when used, While worn, While carried), and whether it becomes active (only add / if the field is empty / replacing what is there) and in which field.
- Werewolf Claw (Example B): Evolve Semi-Werewolf into Werewolf, for good. Use it on a character with Semi-Werewolf: the field now shows Werewolf, Semi-Werewolf is gone, the Claw stays an ordinary item.
- Transformation (Example C): a skill gives Werewolf for 3 turns, replacing. Use it in combat: Race shows "Temporary · 3 turns · back to Human"; after the character's 3rd turn ends it wears off, Human is back, the owners get a whisper.
- Cursed ring: Give Vampire while worn. Equip it: Vampire appears; unequip: it goes. If the character also owns Vampire for good (injected), unequipping never removes it.
- Not yet: effects that give DNA, the per-character DNA settings window (phase 3), a picture in the field picker.

## DNA phase 3 (2026-11-28)
- Open a character's sheet as GM: a **DNA settings** button sits in the title bar (also in the ⋮ menu). It opens this character's DNA window:
  - Fields: what is active in each DNA field, and who may change it for this character only ("World: …" follows Player sheet settings).
  - Owned DNA: where each comes from (given by the GM, for good, N turns left, while an item holds it). Temporary ones: ✕ ends that source, "Keep for good" makes it permanent. Remove DNA asks first.
  - Give DNA: pick a world DNA to give it for good.
  - Who sees it: the DNA tab for this character (World / Everyone / GM only).
- Every choice saves at once and the sheet's DNA tab follows.

## Board 88 A: writing tools and power styles (2026-11-28)
- Configure an item → Description: toolbar (B, I, • List, — Divider, colours, Font, pencil, More ▸). "Shows as" updates while you type.
- Select a word and press a colour or font: only that word changes. Nothing selected: what you type next gets it.
- Pencil on: drag over words to paint them in the chosen colour / font.
- More ▸ opens the kit beside the window: click a piece, or drag it into the text (check that dragging works in Foundry).
- Decorations: a Text decoration is now a multi-line box with the same tools.
- Powers: each row has a colour and a style (Line, Marker, Box, Banner, Glow); Item display → Rarity look → Power style sets the default.

## ADR 0018: formulas, Buxa-only attributes, Power Level (2026-11-28)
- Player Sheet settings → Attributes: set one attribute to "Buxa only (not D&D)"; its D&D ability no longer changes.
- Settings → Calculated values: add "Ki Efetivo" = Ki × (Controle ÷ 100) with the formula box (click names, or type; letters search). The line under it shows the answer for your first player character. "Show on the sheet" puts it under the attributes.
- Settings → Resources → Health → Max from "A formula" (10 + RES × 2): the sheet's max follows the attribute.
- Settings → Other stats: Initiative "From: A formula" and DR "Set by: A formula"; roll initiative and take damage in combat.
- An item's dice row: Makes Dice / Range (15–35 + FOR, rolls in chat) / Fixed (a number, or Formula on: FOR + Ki Efetivo ÷ 2, steps in chat).
- Settings → Level → "Use a progression of my own" (Power Level, set by the GM or a formula): shows under the portrait instead of the Level.
- GM drawer → Characters (select tokens): Change an attribute (give points or set the value), Progression up / down / set.
- Pencil and eraser (2026-11-28): turn the pencil on, pick a colour (or turn the eraser on to make words plain), then press and drag over the words in "Shows as"; the colour shows while you drag. Painting the same words again replaces the colour (no stacked codes). With the pencil off, a chosen colour colours what you type next; click the swatch again to stop.
- Proficiencies: open one → "Bonus from: A formula".
- Board 90 A + A: Configure a DNA (or any item) → Visuals → Small picture: drag to move, wheel/slider to zoom; check the DNA tab fields and collection, the header field, the DNA settings window and the Items directory. A DNA's card shows its fields as tags beside ✦ DNA.

## Boards 91 + 92 (2026-11-29)
- Inventory tab with a 5×5 inventory: title and Sort no longer overlap; the skills panel stays under the inventory.
- Skill trees tab: only the points the tree uses show; Build and Manage (GM) sit in the window bar next to DNA settings while the tab is open.
- Tree editor: empty selection → "Only the nodes just ahead" + how many; a node → "From here on, only nodes just ahead". Check on a player's sheet that further nodes read "?".
- An item with 2+ dice rows: "Using the item" Each on its own / All added / Pick one; each row can cost a resource. Right-click the item: "Use · Cut", "Use · Sweep".
- Quick edit (one or many): NPCs only → HP max, walk speed, CR, kind; items only → weight, price, how many; type label for any items.
- Looks window: "In the combat banner" framing per look; check the turn carousel.

## Skill tree fixes (2026-11-29)
- Tree settings → a point type's picture, the tree picture, a node's picture, backgrounds: Buxa's picture picker.
- Tree editor: the how-to is under "How to use the editor" (closed). Node look: Tiny / Small / Medium / Big / Huge and Square / Round / Diamond / Hexagon.
- Click a line: change From / To, Leads to / Both ways / Or, flip, colour (or usual), Solid / Dashed / Dotted, Thin / Normal / Thick, remove (Delete key works too).
- Stat rewards and attribute needs list the world's Buxa attributes (Buxa-only too) and proficiencies; with Power Level on, level needs and level points follow it; a DNA reward is never given twice.

## Teleport zones and invisible/locked items (2026-11-29) — check in Foundry
- Ground items: GM drawer › Items › Make invisible: grey for you, gone for players, still right-click/drag-able (shows while dragged). Lock items: players cannot drag or take them.
- Teleport zones: draw two regions (Foundry Regions tool), GM drawer › Scene › Teleport zones › pick one › Goes to the other › Apply. Walk a player token in: "Ask" asks, "Button" shows a button over the token; Go moves it to the same spot of the other zone; Black screen fades out and in. Step out and back in: it works again.

## Evolutions, dice, costs (2026-11-29) — check in Foundry
- Evolution reward page: "When it unlocks" → Upgrade this one (new name / rarity / picture + Dice, Bonuses, Stacks, Powers, Effects pages) or Turn into another (pick an item or skill of the same type). Unlock one with "turn into": the item is swapped and keeps its place.
- Preview: Now / Evolved switch (Evolved while editing a reward). An unfinished quest no longer freezes the preview.
- Dice: "Used for" Damage / Healing / Test / Other; chat tile says Dmg, Heal or Total.
- Costs: Dice page → "Cost to use" (every use); each roll's cost is "on top" or "instead". Shown on the sheet as cost lines.
- Show only: attached effects (When → Show only) and stack rows (Show only button) are listed but never applied.
- Dice edit bug: please retry the steps that kept a deleted dice/text; deleting a row now closes its style panel and an edit to a gone row is dropped.

## Categories (board 95 A, 2026-11-29) — check in Foundry
- Buxa settings → Items → Categories: add, rename, recolour, remove.
- Item config → Overview: type a category name + Enter (existing one is added; a new one is created, GM only). Click a chip to remove it.
- Bonuses → Gives to → Categories: "Things in Sword · damage +2", "Magic · cost −2", "Against Undead · damage +25%". Use the item: the roll / cost changes.
- "Against" counts when every targeted token has that category on its active DNA (forms too, once built).
- Effect editor: modifiers can target a category; stack rule "uses an item or skill" can ask for one category.
- Skill tree node stat rewards can give a category bonus.

## Forms (board 95 A, 2026-11-29) — check in Foundry
- New skill → type Form (or Overview → Skill type → Form). Configure → Form page: how long, keep-up cost, ends below, with other forms, look (token / portrait / animation), lends skills, turns off items / categories, after it ends.
- Bonuses, Stacks, Effects (while equipped) of a form count only while it is on. DNA page: "While the form is on" (e.g. become Saiyan God, the old DNA comes back).
- Use the form: chat says it starts, the sheet shows a bar (turns left, keep-up cost, End). Use it again or press End: it ends.
- In combat: keep-up cost is paid at the start of the character's turn; can't pay → it ends. Timed forms end after N of the character's turns.
- When it ends: look comes back, lent skills go, "after it ends" effects land (e.g. Exhausted).
- Starting a non-stacking form ends the other one. An item / skill a form turned off says "Can't be used while in …".
- Skill trees: a node that teaches a skill can teach a form.

## Zones, Shop zones, Economy (board 98, 2026-11-29) — check in Foundry
- Left toolbar → Zones (GM): a bar at the top picks the type of new zones (Roleplay / Forbidden / Shop / Teleport); draw with rectangle / polygon / ellipse. Every zone shows a label; click it to rename, change type or remove.
- Roleplay: a player whose token stands inside can't use items, skills, the hotbar or dnd5e attacks; the sheet's Inventory page is covered. Moving works. GM unaffected.
- Forbidden: a player walking in is stopped before entering (black flash, notice), GMs get a whisper. A teleport zone leading inside still works.
- Teleport zones drawn from the tool are linked in the GM drawer → Scene, as before.
- Buxa settings → Items → Economy: add coin items smallest first, set "= 5 Copper" etc.
- Shop: drop items on the ground inside a Shop zone. GM right-click → Set price (coins or an item, sold once or never runs out). Players see a price tag, hover for the card, right-click → Buy / Inspect; they can't drag it. Buying takes coins and gives change.

## Journal codex (board 96 A, 2026-11-29) — check in Foundry
- Journal sidebar → "Codex" button, or open any journal: the codex opens at it (skill tree journals keep Foundry's window).
- "+" → pick Writing / Image / Map / Tournament. Writing: click the text to edit (Foundry's editor); [[Another journal]] becomes a link on save; secret blocks are GM only. Right column: what links here.
- Image: add pictures (new ones start hidden), caption, reveal / hide, reorder, click to view full size.
- Item config → Roleplay → "Opens a journal": double-clicking the item opens that journal. A player holding it can read it (the GM must be online the first time).
- Map journal: pick the picture, tools Move / Landmark / Text / Reveal / Hide / Party, Fog switch. Landmarks start hidden; link one to a journal and reveal it: players click it to open that journal. Players see fog as solid black and only revealed landmarks and notes.
- Tournament journal: drop actors (or pick from the list), "Start in this order" or "Shuffle and start". Click a name to make it the winner (again to undo); right-click a name to hide / reveal it; "Hide" on a match hides the whole match. Players see "???" and the Champion card once the final is decided. Board 97 used a standard bracket: the owner's reference picture never arrived.

## Add to battle (2026-11-29) — check in Foundry
- Actors sidebar, right-click an actor (GM): "Add to battle" puts its tokens on this scene in the combat (starts one if none); with no token here the actor joins alone. In battle: "Remove from battle".

## Named zones (board 99) — check in Foundry
- Zones tool → New zones are "Named"; draw one. Click its label: name shown, subtitle, style (Center / Corner / Cinematic), colour, seconds, sound, only the first time. Walk a token in: the name shows on that player's screen and fades.

## Quest and Board journals (board 99) — check in Foundry
- Codex "+" → Quest. GM: Edit (picture, rarity, level, giver, text, objectives tick / counter and hidden, rewards item / skill / coins / ???, who ticks, accepted by each player or the party), Status, "Give rewards" once Done (items go to the characters of who accepted). Player: Accept (stamp lands), tick / count if allowed, "Pin to screen" (small list, drag its header).
- Codex "+" → Board. + Picture, + Note (double-click to write), + Journal or quest, drop items / skills / journals from the sidebar. Drag to move, the round handle at the corner to turn, String then click two things. Right-click: players can take / only look, hide, bring to front, remove. Board settings: who may edit, background, pins, strings. Players right-click → Take (journal readable for them; item to inventory and off the board; skill learned).

## Expanded economy (board 100) — check in Foundry
- Buxa settings → Economy: your old coin ladder shows as group "coins" with "Turn item into number" on. Add currencies (Soul Shards, Arena Points…), group them to exchange, link a coin item and its worth, turn currencies off. Money is: Numbers / Coin items / Both.
- Character sheet: balance chips under the header; Exchange (shows what you get and what stays). Right-click a coin item → Convert.
- Shop price editor and quest coin rewards pick a currency; buying uses balances first, then coin items; change goes back as balance.

## Summons (board 100) — check in Foundry
- New actor → Summon preset. On its sheet (GM): "Summon settings": which attributes and resources show, Skills / Effects / Inventory / Equipment, and auras (range, who, effect or stack, while inside / on entering / each turn, stays N turns after leaving).
- Item or skill → Configure → Summons: which summon, one / several (at most N) / new replaces old, until dismissed or some turns, keep-up cost, needed item (owned / equipped / used up on call / used each turn), ends when.
- Use it (GM online): the summon's token appears next to the user; chat says so. In combat: keep-up paid at the start of the summoner's turn, timed ones count down at its end; chat says why one ends.
- Hover a summon (GM or its summoner): who called it, turns left, cost, aura rings, Dismiss. Auras give their effect when tokens move into range and take "while inside" ones away when they leave.

## Integration pass (2026-11-29) — check in Foundry
- Drag an item / journal / actor from the sidebar onto any Buxa picker list (summon actor, quest journal, needs-an-item): it should pick it; a wrong kind flashes red.
- Image buttons (economy currency, board, codex, map, quest) all open the same image picker.
- GM drawer → a character → Give money: positive adds, negative takes away; the wallet chips update.
- Skill tree node reward "Money" and "Journal": buy the node (money arrives, journal becomes readable), refund it (both go back).
- Item config → Dice → Needs an item (e.g. Arrow ×1, used up): using with no arrows is refused; with arrows, one goes.
- Evolution checkbox quest "Done by reading" a journal: as a player, open that journal in the codex — the quest ticks.
- Summon aura "A specific actor", and summon categories (category boosts apply to the summon).

## Board 101 · Connected features (2026-11-29) — check in Foundry
- Quest journal → Edit → "+ Add reward": the menu shows Things / Progress / Story. Add an Effect, a DNA, Skill tree points and a Journal; drag an item or a journal from the sidebar onto the reward list. Mark the quest Done → Give rewards: each player's character gets them (DNA goes into an empty field; points show in that tree).
- Skill tree editor → Needs: "+ DNA" (Owned / Active in a field) and "+ Quest done". The node stays locked until the DNA is there / the quest is marked Done.
- Skill tree reward "DNA": Give, or Evolve (drop the DNA it grows from). Learn the node, then refund it: the DNA goes (an evolution goes back to the old DNA).
- Item config → Evolutions → a checkbox quest → Done by "A journal quest finishing" + pick the quest. Mark that journal quest Done: the evolution quest ticks for every character carrying the item. "Reading a journal" still works as before.
- Summon settings → "Grows with the summoner": HP = 10 + 5 × Level, Strength = 8 + Strength ÷ 2. Summon with a level 2 and a level 8 character: the wolves get different numbers. A wolf already on the field keeps its numbers.
- As GM, open the config of an item used somewhere (a tree reward, a quest reward, shop stock, a recharge material): "Used in N" under the header; each row opens that place. Also in the Summon settings and on a codex journal.
