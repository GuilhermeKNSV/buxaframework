# ADR 0006 — Write gateway, revision checks, GM authority, compensating transactions
Status: proposed
**Decision.** All writes via one gateway (diff, skip no-ops, per-document serialization, V14 _del/_replace). Each flag object has rev; stale writes re-plan or fail visibly. Cross-owner / GM-only operations are socket requests to game.users.activeGM, validated there. Multi-document ops use one transaction helper with reverse compensations and a GM 'needs review' journal.
**Why.** Legacy relied on client-local locks (no cross-client safety) and copied rollback code ~15 times. Verified: socket relays to others only; pre-hooks run only on the initiating client.
