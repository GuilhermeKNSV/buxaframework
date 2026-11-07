# ADR 0010 — How secret item data is kept from players
Status: needs owner choice (amends ADR 0003)
**Fact (verified).** Foundry sends every document, flag and setting (all scopes) to every client; no per-field redaction.
**Options.** A) GM-only world compendium, served on reveal via authority channel — server enforcement UNVERIFIED, spike in M1 with a player login. B) Encryption with a key held only in the GM's browser — truly secret, key loss = secret loss. C) Cosmetic.
**Proposal.** A, fallback B.
