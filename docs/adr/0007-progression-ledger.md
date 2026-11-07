# ADR 0007 — Progression as an event ledger, derived from current config
Status: proposed
**Decision.** Store events (level changes, point spends, rebirth claims with the bonus that enabled them). Balances, awards and caps are derived from the current config every time. Shortfalls (level down, config change) refund spends deterministically, newest first. A rebirth enabled by a bonus is marked conditional and revoked when that bonus is gone.
**Why.** Owner answers 3, 4, 17; removes phantom refunds and level farming by construction.
