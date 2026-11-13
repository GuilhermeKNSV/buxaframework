# Installing Buxa Framework V2 (draft for M12)

## Requirements
- Foundry VTT **V14** (verified on build 369).
- System **D&D 5e 6.x** (verified on 6.0.5).
- Optional: **Sequencer** (map effects for ground items) and the free **JB2A** pack (the default effect files). Buxa works without them; the effects simply do not play.
- Do not install the old Buxa Framework (legacy) at the same time: both use the id `buxaframework`.

## Install (until a release manifest exists)
1. Put the module folder in `<Foundry data>/Data/modules/buxaframework` (on the development machine it is a junction to the repository).
2. Restart Foundry, open the world, Manage Modules → enable **Buxa Framework**.
3. Reload once when Foundry asks (new settings).

A release ZIP is built with `npm run build:release` (owner request only); a public manifest URL comes with the M12 release.

## First steps for the GM
1. **Settings → Buxa** (the gold Buxa settings window): the player sheet (attributes, points, resources), items, equipment layout, effects, notices, directories, map effects, combat & death.
2. Create items from the **Items** sidebar (+): pick a rarity and what it is; **Configure** opens the item configuration.
3. Create characters and NPCs from the **Actors** sidebar (+): Player, NPC · Quick or NPC · Visual.
4. Link players to their characters from the character sheet header (link icon).
5. The gold arrow on the **left edge** opens the GM drawer (map tools, characters, effects, scene rules).

## Safe mode
If something in the sidebar looks wrong, **Settings → Directories → Buxa directories: off** brings back Foundry's own Items / Actors / Scenes tabs. Documents and folders are never changed by switching. **Combat & death → Buxa combat pane: off** brings back the system's combat tracker (reload asked).

## Updating
Buxa data carries a version number. Data from a version it does not know is ignored, never misread; there is no migration from the legacy module.
