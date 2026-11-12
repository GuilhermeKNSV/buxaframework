# Known pitfalls → structural guard

| Pitfall | Guard | Test |
|---|---|---|
| `registerSheet` called unbound → TypeError, all sheets broken | one registration module; always called as a method | stub honoring class receiver (M0) |
| Rarity red flash on pickup/drag | rarity vars set before insert, incl. drag ghost; no transitions from defaults | first-frame screenshot of ghost (M4) |
| Reads that mutate state | pure normalizers; arch-check bans writes from read paths | unit (M1) |
| Client-local locks posing as safety | rev checks + GM authority | two-client stub tests (M1) |
| Silent truncation / substitution | validators return errors; UI shows them | unit |
| Deprecated `-=` deletes (removed in V16) | gateway emits `_del` / `_replace` only | unit (M1) |
| Old dnd5e `bonuses.*` keys (removed in 6.2) | roll-bonus fields only | arch-check grep |
| `pre*` hooks fire only on the initiating client | GM-side validation never relies on another client's pre-hook | design rule |
| Core tab click ignores clicks on child spans | own tab handler uses `closest()` | Playwright (M1) |
| Combat start/end turn emits no hook | `combatTurnChange` + `isActiveGM` | stub test (M10) |
| Every document/flag/setting reaches every client | small per-domain flags; secrets per ADR 0010 | review |
| Listener / RAF / overlay leaks | lifecycle manager owns all resources | leak test (M1) |
| Feature CSS overriding tab-panel hiding (layer order: features beat components) | feature rules that set `display` on a panel must include `.is-active` | arch check (M1) |
| Glow/ray layers showing hard square or round edges | glows use `radial-gradient(closest-side, …)` that reach full transparency inside their box; rotating layers are masked with closest-side circles; no hard-edged linear beams | visual review in design + Playwright (M2) |
| Foundry default `button` styles (fixed height, centered flex, `transition: 0.5s` on everything, hover/focus/.active looks) leak into our controls | scoped reset in `styles/base.css` (`.bxf .window-content button` + states); layout check flags slow inherited transitions | `tools/preview-config.mjs` (Foundry CSS loaded) |
| dnd5e.css is unlayered, so any global dnd5e rule beats all layered CSS (Foundry and ours) | none found today for buttons/inputs; the preview harness loads dnd5e.css so a future conflict shows up | preview harness |
| Previews without Foundry CSS hide real bugs | every UI preview loads foundry2.css + dnd5e.css and runs `lintLayout` at default and narrow widths | `.claude/skills/buxa-ui-check` |
| Two users pressing Use on the same shared item in the same instant can both spend (Foundry has no cross-client compare-and-swap) | per-client lock (double clicks count once) + revision check + re-read before write; strict exactly-once would need every use routed to the GM (rejected: items would stop working with no GM online) | `tests/item-use.test.mjs` |
| Sheet effects drawn behind content can still cut through text when bright (Divine rays) | effects fade out before the text area (masked wrapper) and sheet text has a faint shadow | `tools/crop-card.mjs` close-up check |
| Scene loot snapshot is visible to every client (scene flags are broadcast) | hidden/GM-only item lines can be read from the scene data by a determined player until the secret store lands (ADR 0010, secrecy spike) | players only *see* name, art, rarity, quantity (publicView); real fix = secret store |
| Inventory creates/deletes items with `createEmbeddedDocuments`/`deleteEmbeddedDocuments` (not the write gateway, which only updates) | wrapped in transactions with undo; placements and quantities do go through the gateway | gateway gets create/delete in a later refactor |
| Esc to cancel a drag is a fixed key (R is the changeable keybinding "rotateItem"; Foundry's ruler keeps R when nothing is dragged) | by design | — |

## DialogV2 footer buttons inside .bxf dialogs (found 2026-11-08)
DialogV2 renders its `<footer class="form-footer">` inside `.window-content`, so `styles/base.css`'s button reset stripped
Foundry's styling from every Buxa dialog's buttons (they showed as bare text). `components/controls.css` now styles
`.bxf.bxf-dialog .form-footer button` (gold for the default `[autofocus]` button). Any new dialog must use class `bxf-dialog`.

## Module "ready" comes after the first canvasReady (found 2026-11-08)
After a reload Foundry draws the scene before the module's `ready` hook, so anything that only listens to `canvasReady`
misses the first scene. Integrations that draw on the canvas must also run once at start when `canvas.ready` is true.

## Inventory drag: animations outliving their drag (found 2026-11-08)
Pointer moves kept redrawing the footprint while a drop was still animating (stuck green/red box), and a finished drag's
cleanup could end a newer one. Each drag is now its own object; only the live, non-dropping drag paints the footprint;
grabbing again cuts the old animation short. The target is the item's own snapped position, not the cell under the
pointer. `tools/stress-drag.mjs` reproduces these; run it after any change to `src/ui/base/item-drag.mjs`.

## A throw in `init` kills the whole module (found by the owner 2026-11-12)
`src/main.mjs` wires everything in one `init` hook. From M5-5 (2026-11-09) to 2026-11-12 the Settings → Effects
button was registered with a plain class; `game.settings.registerMenu` only accepts an ApplicationV2 or
FormApplication subclass and throws, so nothing after that line ran: no sheets, no API. Unit tests and browser
previews cannot see this, and the fact was already in `docs/foundry-api-notes.md`: it was not applied.
- A menu that only opens another window is an `ApplicationV2` subclass whose `render()` opens that window
  (`EffectsMenu` in `src/ui/apps/effects-windows.mjs`).
- `tests/startup.test.mjs` runs the real `init` and `ready` hooks against a stand-in Foundry that repeats Foundry's
  registration checks. Run it (it is part of `npm test`) after any change to `src/main.mjs` or to a class handed
  to `registerMenu` / `registerSheet`. It proves startup does not throw, not that the module works in Foundry.
- When a stand-in check is missing for a new kind of registration, add it there with the line of Foundry source
  it copies.

