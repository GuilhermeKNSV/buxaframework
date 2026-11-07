# Needs from owner (living checklist)

## Open — verify M1 in Foundry (press F5 first; JS changed)
- [ ] **Later (before secrecy is called done):** secrecy spike (needs a player account and a second browser window):
  1. GM: `await game.modules.get("buxaframework").api.secrecySpike.setup()`
  2. Player (second window, localhost:30000): `await game.modules.get("buxaframework").api.secrecySpike.probe()` — paste the report
  3. GM: `await game.modules.get("buxaframework").api.secrecySpike.cleanup()`

## Done
- Dev tooling approved + installed (2026-11-07). Added dev-only: happy-dom, handlebars (tests and previews).
- `v2` world created by owner. Legacy module moved by owner to `D:\Foundrydata\Data\buxaframework`.
- Dev link: `D:\Foundrydata\Data\modules\buxaframework` → `C:\Users\Gui\Desktop\Buxa\buxa-v2` (junction). Hot reload on (CSS/templates/lang only; JS needs F5).
- M0 verified by owner (no errors, sheets open styled).
- Component kit v1 designs approved by owner.
- M1 verified by owner: kit window renders in Foundry, self-test 12/13 (styles check was wrong, fixed).
