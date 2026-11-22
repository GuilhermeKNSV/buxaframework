# Evolution Quests (owner request 2026-11-22) — proposal for boards 69/70, not built yet

Item or skill → Evolutions → Quests → the Evolution's reward. An Evolution is the upgrade; Quests are what unlocks it.

## Data (proposal)
Definitions live in the item's rules (`flags.buxaframework.item.evolutions`), progress in a separate versioned flag on
the same item (`flags.buxaframework.evolution`, schemaVersion + rev), so a player's writes never touch the GM's setup.
Progress belongs to the owned copy: three players with the same sword have three independent progress records.

```
evolution = { id, name, text, img, rarity, look, show, needs: { mode: "all" | "count", n }, inOrder, after, excludes,
              reward: <item rules layer>, quests: [quest] }
quest     = { id, name, text, img, rarity, look, type: "check" | "counter", need, start, optional }
look      = { accent?, frame?: rarity id, banner?: image }        (missing = the rarity's own look)
show      = "all" | "noReward" | "nameOnly" | "secret"
progress  = { [evolutionId]: { state: "locked" | "ready" | "asked" | "unlocked", quests: { [questId]: { value, state: "open" | "asked" | "approved" } } } }
```

## Rewards: a layer, not a copy
The reward is a partial item configuration edited with the same Configure cards (bonuses, dice, ★ lines, effects,
things given, stack rows, "when used", moves of a branch, description pieces, and optionally a new name, picture or
rarity). Once unlocked, Buxa reads the item as base + unlocked layers, everywhere (sheet, bonuses, use, skills).
Nothing is copied into the base rules, so a reward is granted exactly once, shows as "from Divine Awakening", and a GM
"lock again" removes it cleanly.

## Where I push back (rule 12) and what I propose instead
1. **Required / optional / alternatives / count** as four separate switches would confuse. Proposal: one choice per
   Evolution, "Needs: all quests" or "Needs any N", plus "Optional" on a quest (never counted). Alternatives are "any 1"
   (or "any 3 of 5"). Same power, two controls.
2. **Per-quest dependency graphs** are hard to read. Proposal: one switch per Evolution, "In order": each quest opens
   when the one above is approved; the next ones show locked (name only, or hidden by `show`). Between Evolutions:
   "After: <evolution>" and "Can't have both with: <evolution>" (Holy Blade vs Cursed Blade).
3. **Free-form appearance** (backgrounds, decorations, effects one by one) would mean designing every quest by hand.
   Proposal: rarity gives the full look; "Look" lets the GM override just the accent colour, the frame (any rarity's
   frame) and a banner picture. Divine and the top rarities keep their existing animated frames from items, so a
   Divine quest is recognisable everywhere; reduced motion turns animation off.
4. **Auto-detecting "kill 10 goblins"** is out by owner decision: players count, the GM approves.

## Flow
Player: +/− or check on the sheet or the pinned tracker → at the goal the controls give way to **Finish** → a GM card
(player, actor, item, Evolution, quest, progress) with Approve / Reject. Reject keeps the progress. When the needed
quests are approved, the Evolution turns "ready" and the GM gets one more card: **Unlock** / Not yet. Unlock applies
the reward layer, plays the rarity's reveal on the owner's screen and posts it in chat. The GM can also set any
counter, reset a quest, approve or unlock directly from the item's Configure page.

## Pinned tracker
A user flag lists pinned quests; each shows as a small card (rarity look, name, short text, progress, +/−, Finish).
Cards stack in one movable column by default (no clutter), any card can be pulled out to sit alone; positions are
remembered per user. Sheet and tracker read the same flag, so they always agree.
