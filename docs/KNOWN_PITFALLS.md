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
