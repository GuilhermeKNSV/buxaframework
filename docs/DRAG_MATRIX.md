# Drag matrix (owner 2026-11-12: "moving should seem seamless")

Every place an item can be dragged from, to every place it can be dropped. Each cell says what happens and how it
looks. "Preview" = the green/red footprint and the item flying into place. Unit tests cover the service side;
the look is browser preview only until the owner checks it in Foundry.

Sources: **Grid** (your sheet's inventory, a bag on your sheet, a popped-out bag, the floating inventory),
**Slot** (an equipment slot), **Ground** (an item on the map), **GBag** (an item in a bag lying on the map),
**Sidebar** (Items directory or compendium).

| from \ to | Grid / bag of yours | Equipment slot | Map | Bag on the map | Items sidebar | Other character |
|---|---|---|---|---|---|---|
| Grid | move, preview (any of your windows) | equip, fits in slot | drop on ground (ground look, range ring) | put in, preview | world item | give |
| Slot | unequip to that cell, preview | swap/move | drop on ground | put in (after taking off) | world item | give |
| Ground | pick up, tile + footprint, flies in | pick up + equip | move (GM) | **stow in, one write** | world item (GM) | pick up into that character if yours |
| GBag | take, preview, flies in | take + equip | **drop out on the map, one write** | move inside, preview | — | take into that character if yours |
| Sidebar | copy in, footprint (grid and bags) | copy + equip | place on the map (ground look) | **copy into the bag** | — | copy in if yours |

Bold: added in this pass. "—": not offered (a bag on the map is not a place for world items to come from).
