# ADR 0004 — Five layers, inward dependencies, machine-checked
Status: proposed
**Decision.** core / data / services / ui / integrations; imports point inward; core and data have no Foundry or DOM globals; tools/check-architecture.mjs enforces direction, globals, file size (400 soft / 600 hard), i18n and forbidden patterns.
**Why.** Legacy rules were convention only and drifted; pure core is what makes geometry and ledger testable in Node.
