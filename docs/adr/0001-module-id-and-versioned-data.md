# ADR 0001 — Reuse id `buxaframework`; version all owned data; no migration

Status: accepted (owner, 2026-11-06)

**Context.** V2 replaces the legacy module and keeps its id. Worlds that ran the legacy may hold `flags.buxaframework.*` and `buxaframework.*` settings. The owner has no legacy data to keep.

**Decision.**
- Module id `buxaframework`; legacy and V2 are never installed together.
- Every flag object and setting V2 owns carries `schemaVersion` (integer). Reads go through a normalizer: missing or unknown version → treated as absent (defaults), never interpreted. Discarding stale data is an explicit, logged, GM-initiated cleanup — never a silent write.
- No legacy importer; M11 is release only.
- Development and testing use a fresh world (or one with Buxa flags wiped).

**Why.** One id avoids double installs; versioning makes misreading legacy data structurally impossible.
