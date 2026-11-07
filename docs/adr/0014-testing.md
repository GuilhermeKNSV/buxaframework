# ADR 0014 — Test strategy
Status: proposed
**Decision.** Vitest + fast-check for core/data; faithful minimal Foundry stub for services; Playwright previews for components (labelled preview); a dev-only in-Foundry self-test macro the owner runs. Quench optional until its V14 support is confirmed.
**Why.** Quench latest release verifies Foundry 13 only; legacy tests never ran in Foundry.
