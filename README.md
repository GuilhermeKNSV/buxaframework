<div align="center">

# Buxa Framework

**Build anything. Play anything. Keep the immersion.**

A complete RPG layer for **Foundry VTT v14** and **D&D 5e 6**: grid inventory, equipment, skills and skill trees,
effects and stacks, forms, DNA, progression, a campaign codex, scene zones and shops, all in one polished interface
a GM can configure without writing a line of code.

[Install](#install) · [Features](#features) · [Changelog](CHANGELOG.md)

<img src="https://raw.githubusercontent.com/GuilhermeKNSV/buxaframework/v2.0.0-m5u/docs/media/character-sheet.png" alt="The Buxa character sheet" width="760">

</div>

---

## Why Buxa

- **Beautiful, immersive UI.** A modern RPG interface instead of old Foundry windows. Rarities, levels and big moments feel like an achievement.
- **Easy to customize.** Every rule has a sensible default and a way to change it. The interface explains itself with live previews.
- **Semi-automation.** Buxa does the bookkeeping (durations, damage over time, resources, passive bonuses, turns, maths). The story stays yours.

## Features

### Inventory and equipment
A real grid inventory: shaped items, rotation, stacks, bags with their own compartments, weight, and items waiting for a place.
Equipment slots you design yourself, party storage, and loot on the map with beams, names and drag-to-pick-up.

<img src="https://raw.githubusercontent.com/GuilhermeKNSV/buxaframework/v2.0.0-m5u/docs/media/inventory.png" alt="Grid inventory with a bag" width="640">

### Items, skills and forms
One configuration window for everything an item or skill does: dice (damage, healing, tests), costs, bonuses, stacks,
effects, charges, evolutions with quests, DNA, and a live preview of the card as you build it.

- **Categories:** tag things (Sword, Fire, Magic) and give bonuses to a whole category at once.
- **Forms:** transformations, stances and modes with a duration, a keep-up cost, a look, DNA changes and after-effects.
- **Skill trees:** large, beautiful trees with points, currencies, capstones and builds.

<img src="https://raw.githubusercontent.com/GuilhermeKNSV/buxaframework/v2.0.0-m5u/docs/media/item-config.png" alt="Item configuration with live preview" width="760">

### Effects and stacks
Timed, passive and permanent effects with turn ticks, stack counters and "when this happens, do that" rules.

<img src="https://raw.githubusercontent.com/GuilhermeKNSV/buxaframework/v2.0.0-m5u/docs/media/effects.png" alt="Effect editor" width="640">

### Journals
Every journal in the sidebar: folders, search through the text, active quests on top, and pages that open beside it.

- **Writing** journals with secret blocks and `[[links]]` between journals.
- **Image** galleries with pictures you reveal one by one.
- **Map** journals: landmarks that open journals, notes on the map, fog you paint away, and the party marker.
- **Tournament** brackets built from actors, with hidden participants and a champion.
- Any journal can become an **item**: a book, a photograph, a map the players carry.

<p>
<img src="https://raw.githubusercontent.com/GuilhermeKNSV/buxaframework/v2.0.0-m5u/docs/media/codex-map.png" alt="Map journal" width="49%">
<img src="https://raw.githubusercontent.com/GuilhermeKNSV/buxaframework/v2.0.0-m5u/docs/media/codex-tournament.png" alt="Tournament journal" width="49%">
</p>

### Scene zones and shops
A Zones tool on the scene: **roleplay** zones (walking only), **forbidden** zones (only teleporters get in),
**teleport** zones, and **shop** zones where items on the floor are for sale, paid with your own coin ladder and change given.

<img src="https://raw.githubusercontent.com/GuilhermeKNSV/buxaframework/v2.0.0-m5u/docs/media/zones-shop.png" alt="Zones tool, shop card and price editor" width="760">

### Table tools
A hotbar with the party's turn, a quest tracker, party sheets, a GM drawer with everything at hand, and more.

<p>
<img src="https://raw.githubusercontent.com/GuilhermeKNSV/buxaframework/v2.0.0-m5u/docs/media/hotbar.png" alt="Hotbar" width="49%">
<img src="https://raw.githubusercontent.com/GuilhermeKNSV/buxaframework/v2.0.0-m5u/docs/media/quests.png" alt="Quest tracker" width="49%">
</p>

## Install

There are two modules. Take only the first, or both.

| Module | What it is | Manifest link |
|---|---|---|
| **Buxa Framework** | The module itself | `https://github.com/GuilhermeKNSV/buxaframework/releases/latest/download/module.json` |
| **Buxa AI Bridge** (optional) | Lets an AI chat make items, creatures, skill trees and more for your world; you see every change before it is applied. Needs Buxa Framework | `https://github.com/GuilhermeKNSV/buxaframework/releases/latest/download/buxaframework-ai.json` |

In Foundry: **Add-on Modules → Install Module**, paste the link and press Install. The zip files are on the
[latest release](https://github.com/GuilhermeKNSV/buxaframework/releases/latest).

Requires Foundry VTT **v14** and the **D&D 5e 6.0** system.

## Credits

The token stamper's Silver, Pearl, Bronze and Steel rings are the Token Stamp borders by [RollAdvantage](https://rolladvantage.com/tokenstamp/), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (see `assets/tokens/borders/LICENSE.txt`). Buxa may tint them when it draws a token.
