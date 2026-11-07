# ADR 0008 — Pure inventory engine returning plans
Status: proposed

**Decision.** `core/inventory` takes (board model, items, request) and returns a plan (placements, stack merges, creates/deletes) or a typed rejection. Reads never place, sort or drop. The mode-effective footprint is computed by `core/geometry`. `services/transactions` applies plans atomically with rev checks.

**Why.** Legacy reads mutated state, and auto-sort diverged from the preview.
