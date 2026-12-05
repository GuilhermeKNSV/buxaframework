# Combat dice rework: spec (owner 2026-12-05, boards 111–114, all A)

Status: **design approved, not built.** A verified save backup comes before any code (see "Save safety").
Owner rule for every combat rule: a **module default** plus a **per-item override** ("more customization = better").

## What it is
With the world setting **Item dice: Combat**, Configure shows a **Combat** tab instead of Dice and Usage. An item or
skill has one or more **attacks**. Each attack is **Test → Results → Cost**:
- **Test** (optional): `dice + modifier` against a **CD** (at least / exact / between) or **another actor**, who rolls
  their own counter-test (`1d20 + AGI`). A player clicks to roll their own defense; the GM can roll it for them.
- **Results**: Hit, Miss, Dodged, Natural max (crit), Natural min (fumble), and optional **ranges** on the die face or
  the total. Each result is a list of the existing pieces: dice rows (damage / healing / other / fixed), effects,
  stacks, costs, resource steal.
- **Cost**: resource + amount, **when**: on use / on a win / on a loss.
Items with no test roll exactly like today. **Basic** mode keeps Dice and Usage untouched; switching never deletes data.

## Owner decisions
- Defender always rolls by default (an opposed roll); a player clicks to roll their own defense, the GM can roll it.
- Targets are chosen by **dragging the test die onto an actor** (no Foundry-target shortcut). "Several targets" per test.
- Ties, crit (max / double dice / roleplay / custom), fumble, dodged damage (none / half / custom), range basis
  (die face / total), auto-roll after a win: module default + per-item override for each.
- Several attacks: one hotbar slot with the half-circle menu, and any attack can be dragged to its own slot.
- Strong Attack "1d10 / 2d10" was only an example.
- One release, not staged. Built in the order below, each part tested before the next.
- Board picks (all A): 111 attacks as a strip of tabs · 112 hover preview one line per attack · 113 text labels on an
  arc · 114 the previous die slides aside, small.

## Data (item rules, flag `flags.buxaframework.item`)
New optional field `combat`; ITEM_RULES_VERSION stays 1 because old data is unchanged and still valid (ADR 0001):
```
combat: { attacks: [ {
  id, name,
  test: null | { count, faces, modifier, also, label,
                 against: "cd" | "actor",
                 cd: { op: "atLeast" | "exact" | "between", value, max },
                 counter: { count, faces, modifier, label },
                 tie, crit, fumble, dodged, rangeBasis, autoRoll,   // "default" or an override
                 multi: false, rollMode: "normal" | "advantage" | "disadvantage" },
  results: [ { id, on: "hit" | "miss" | "dodged" | "crit" | "fumble" | "range" | "maxDamage",
               from, to, name, dice: [diceEntry], effects: [attachment], stacks: [stackRule],
               costs: [cost], steal: null | { amount: number | "damage", byCategory: [{ cat, resource }] } } ],
  costs: [ { resource, amount, kind, when: "use" | "win" | "loss" } ],
  anims: [ { basis: "natural" | "total" | "damage", op, value, max, preset | look } ]
} ] }
```
Ranges: no overlaps (refused by validation); gaps allowed with a warning; ranges apply on a hit; the top range may be
open ("16+"). Dice rows reuse today's entry shape (purpose, modifier, also, rollMode, label, cost).

World setting `combatDefaults` `{ schemaVersion, mode: "basic"|"combat", crit, fumble, tie, dodged, rangeBasis,
autoRoll, playerDefense, diceOverTokens, diceLinger }`.

## Runtime
- **One chat message per use** holds the whole action (rolls, targets, outcome, applied state) in a flag: the single
  source of truth, synced to every client by Foundry. The chat card and the floating dice both draw from it.
- Counter-test request: a socket call to the defender's owner (player prompt) or the GM; GM can roll on their behalf.
- Costs are paid by the GM authority path at the configured moment; a loss/win decides which ones.
- Applying damage/healing/steal goes through the GM authority path (with today's HP sync and DR); the message records
  "applied to X" so a second drop is refused; the GM can undo.
- Natural = the kept die face (advantage keeps one); crit/fumble = natural max/min of the test die (configurable).
- Category bonuses: existing increases (roll / damage / healing / against) apply to tests and results; new: a roll-mode
  rule against a category (advantage vs Spiders). Several advantage/disadvantage sources follow the 5e rule (any of
  both = normal); the card names the source.

## UI parts (boards)
- 111 Combat tab: attack strip, Test / Results / Cost, dashed "Module default · …" rows with Change, More (auto-roll,
  several targets, ranges, dice animation). Module settings → Combat defaults.
- 112 Hover preview line per attack; item sheet Attacks section (no settings); chat card with both rolls, ✕, reason,
  Applied + Undo.
- 113 Hotbar: left-click = first attack, normal; right-click = half-circle (attacks, Roll dice only, Remove last in
  muted red), roll-mode strip on hover; drag an attack to its own slot (tagged). Inventory right-click gets the same.
- 114 Dice over tokens: square die (~56 px on screen, any zoom), label on top, follows the token; drag to a target,
  ✕ on the loser, › for the next die, drag to apply, ✓ applied; hidden rolls show ???. Animations: presets
  (5 good, 5 bad, 4 others) or a simple look; cosmetic only; reduced motion respected.

## Build order (one release)
1. Data: `combat` schema, validation, defaults setting, Basic/Combat switch (pure + tests).
2. Engine (pure): test resolution, natural/total, ranges, crit/fumble transforms, ties, cost timing.
3. Flow service: chat-message session, counter-test socket, costs, apply/undo, permissions.
4. Combat tab (Configure) + module defaults UI.
5. Floating dice layer + drag targeting/apply.
6. Hotbar half-circle, attack slots, inventory menu.
7. Hover preview, item sheet Attacks, chat card.
8. Dice animations.
9. Category roll-mode rules, resource steal.

## Save safety
- Affected: Buxa item flags (world items, items inside actors incl. NPC actions, compendiums), world settings, chat.
- Backup: with the world closed, copy `D:/Foundrydata/Data/worlds/heros-legacy` to a dated folder outside Data
  (plus Foundry's own Setup → Backups if wanted). Module code is in git.
- Verify: compare file lists and sizes, and open the copied databases read-only to count actors/items/messages.
- No migration is planned: the new field is optional, old items read as "no test". If one is ever needed: dry-run
  report first, upgrade on read, and never before the backup is confirmed.
