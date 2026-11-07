# ADR 0010 — How secret item data is kept from players
Status: accepted (owner, 2026-11-07): option A, fallback B (amends ADR 0003)
**Fact (verified).** Foundry sends every document, flag and setting (all scopes) to every client; no per-field redaction.
**Options.** A) GM-only world compendium, served on reveal via authority channel — server enforcement UNVERIFIED, spike in M1 with a player login. B) Encryption with a key held only in the GM's browser — truly secret, key loss = secret loss. C) Cosmetic.
**Decision.** A (GM-only compendium), spiked in M1 with a player login; if the server does not enforce compendium ownership on reads, switch to B (GM-held key) before M2.

**Update 2026-11-07.** Owner chose to skip the live spike for now. Consequence: all secret item data goes through one `secret-store` service interface (M2), so the storage (compendium or encryption) can be swapped without touching features. The spike must run before secrecy is called done; until then secrecy is UNVERIFIED and treated as cosmetic in owner checklists.
