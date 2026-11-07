# Needs from owner (living checklist)

## Open — answers
- [ ] **Create the `v2` world** yourself (Setup → Create World, system dnd5e). I don't type passwords.
- [ ] Approve (or not) me moving the legacy module folder (see below).

## Open — setup (do when M0 starts; I'll remind you)
- [ ] **Move the legacy module out of Foundry.** V2 uses the same id, so `D:\Foundrydata\Data\modules\buxaframework` (legacy 0.17.35) must go.
  1. Close Foundry.
  2. Move that folder somewhere outside `Data\modules`, e.g. `D:\Foundrydata\legacy-backup\buxaframework`.
  3. Tell me; I'll create a link `modules\buxaframework` → `C:\Users\Gui\Desktop\Buxa\buxa-v2\` (a Windows directory junction, no admin needed). Or you can approve me doing the move too.
- [ ] **Test world:** a fresh world with no legacy Buxa flags (or confirm the existing world can be wiped of `flags.buxaframework`).
- [ ] **Quench** (in-Foundry test runner module): install from Foundry's module browser *if* it supports V14 (I'll check first).

## Done
- Dev tooling approved + installed (2026-11-07).
