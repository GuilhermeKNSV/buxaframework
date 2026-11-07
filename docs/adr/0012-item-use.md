# ADR 0012 — One item-use pipeline on top of dnd5e activities
Status: proposed
**Decision.** services/item-use wraps activity.use: authority check, idempotency token, usage.consume=false when Buxa consumes, writes uses.spent, re-reads before write, emits one event.
**Why.** Legacy double-spent across clients; dnd5e consumption hooks verified.
