# M10 plan — Combat, death and effects over time (draft 2026-11-13)

Spec: `docs/spec/combat-death.md` R1–R40, I1–I10; effects ticks from `docs/spec/effects.md` (turn triggers, durations).
Already built: combat recharge on turn change (recharge-auto, M2d), effect templates with start/end triggers and
durations (M5), GM drawer (M9) where rests and effects live.
Vision: pillar 3 is the heart of this milestone: durations, damage over time, defeat and loot bookkeeping happen by
themselves; the GM still decides who dies and what the scene means.

## Scope
- One combat lifecycle stream on Foundry's native Combat (R10, R11, R38): round/turn started/ended, once per real change.
- Effects tick on it: start/end-of-turn triggers run, durations count down and expire (effects spec), own turn or every turn per effect.
- Automatic defeat at 0 HP for everyone (R29, R37); auto-kill (loot) for NPCs is a separate world setting, off by default (R15).
- KILL for NPCs (R14, R16, R39): saved roll first, then defeated, ground drops, corpse marker; idempotent retry.
- Drop table per NPC (R23–R25, R35, R40): item snapshots, chance, quantity range, weights, destination corpse or ground.
- Corpse window (R20–R22, R34): loot through the GM, exactly once.
- Optional Combat Tracker Dock portraits (R13).

## Owner decisions (2026-11-13)
- Build Buxa's own combat pane (R2–R7, R30–R32).
- Q1: own turn (effects may still choose every turn). Q2/Q4: corpses visible to all, looting within the pickup distance (10 ft). Q5: Dock portraits yes.

## Needs the owner (before)
- Decision: build Buxa's own combat pane (R2–R7, R30–R32: encounter picker, placement, tracker) or keep Foundry's combat
  tracker (and the Combat Tracker Dock) and spend M10 on automation, kill and loot.
- Q1: effects and recharge count on the character's own turn, any turn, or rounds?
- Q2/Q4: corpses visible to everyone; looting range 10 ft?
- Q5: Combat Tracker Dock portraits still wanted?
- Boards after the decision: KILL control and corpse window; drop table editor; (combat pane if chosen).

## Build order (draft)
| Step | What |
|---|---|
| M10-1 | Core + service: lifecycle stream, effect ticks and expiry, automatic defeat (no new UI). |
| M10-2 | KILL flow, saved rolls, ground drops, corpse marker; drop table data and roll rules (tests I2, I3, I9). |
| M10-3 | Drop table editor, corpse window, KILL control (boards). |
| M10-4 | Combat pane: encounter list, actor picker, NPC placement with ghost, tracker with trays and shortcuts, defeated drawer (board 36). |
| M10-5 | Combat Tracker Dock portraits. |

## Status (2026-11-13)
All five steps built and committed (M10-1 e15ec40, M10-2 8544de0, M10-3 8795560, M10-4 b056009, M10-5). Verified by unit tests (533) and
browser previews with Foundry CSS; the owner verifies in Foundry at the gate (docs/NEEDS_FROM_OWNER.md).
