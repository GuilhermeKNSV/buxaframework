# Needs from owner (living checklist)

## Open — answers
- [ ] See the Phase 0 questions in chat (test world, languages, priorities, Figma, users).

## Open — setup (do when M0 starts; I'll remind you)
- [ ] **Move the legacy module out of Foundry.** V2 uses the same id, so `D:\Foundrydata\Data\modules\buxaframework` (legacy 0.17.35) must go.
  1. Close Foundry.
  2. Move that folder somewhere outside `Data\modules`, e.g. `D:\Foundrydata\legacy-backup\buxaframework`.
  3. Tell me; I'll create a link `modules\buxaframework` → `C:\Users\Gui\Desktop\Buxa\buxa-v2\` (a Windows directory junction, no admin needed). Or you can approve me doing the move too.
- [ ] **Test world:** a fresh world with no legacy Buxa flags (or confirm the existing world can be wiped of `flags.buxaframework`).
- [ ] **Approve dev tooling install** (npm, local to `buxa-v2` only): vitest, fast-check, eslint, prettier, playwright + Chromium (~150 MB download).
- [ ] **Quench** (in-Foundry test runner module): install from Foundry's module browser *if* it supports V14 (I'll check first).

## Done
- (none yet)
