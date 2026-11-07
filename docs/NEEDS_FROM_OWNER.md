# Needs from owner (living checklist)

## Open — verify M0 in Foundry
- [ ] Start Foundry (hot reload is now on, so a restart is needed once), open the **v2** world.
- [ ] Settings → Manage Modules → enable **Buxa Framework** (version 2.0.0-m0) → Save. If Foundry asks to enable the dnd5e relationship, accept.
- [ ] Press F12 → Console. Report any red errors that mention `buxaframework`.
- [ ] In the console, run: `game.modules.get("buxaframework").api.selfTest()` and paste the report.
- [ ] Open any actor → sheet header ⋮ → Sheet → pick **Buxa Character Sheet**. You should see a dark navy window with the actor name and a placeholder line. Switch it back to the dnd5e sheet afterwards.

## Done
- Dev tooling approved + installed (2026-11-07).
- `v2` world created by owner.
- Legacy module moved by owner to `D:\Foundrydata\Data\buxaframework` (outside `modules`, not loaded).
- Dev link: `D:\Foundrydata\Data\modules\buxaframework` → `C:\Users\Gui\Desktop\Buxa\buxa-v2` (directory junction).
- Foundry hot reload enabled (`%LOCALAPPDATA%\FoundryVTT\Config\options.json`, `hotReload: true`). Only CSS, templates and lang files hot-reload; JS changes need a browser refresh (F5).
- Quench: skipped for now (V14 support unconfirmed); the self-test above replaces it.
