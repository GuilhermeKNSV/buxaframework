# ADR 0003 — Hidden / GM-only item information is truly secret

Status: accepted (owner, 2026-11-07); mechanism TBD in Phase 2

**Decision.** Item data marked Hidden or GM-only must never reach a non-GM client. Not storable in item flags players can read.

**Options to evaluate (Phase 2, verify against V14 source):** GM-only storage (world setting or GM-owned document) keyed by item uuid, served through the authority channel on reveal; cost: reveal needs an active GM, copies of items must carry a reference not the data.

**Why.** Owner requirement; the legacy only hid it in the UI.
