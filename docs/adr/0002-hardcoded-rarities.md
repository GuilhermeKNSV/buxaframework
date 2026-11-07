# ADR 0002 — Rarities are a fixed, hardcoded set of 12

Status: accepted (owner, 2026-11-07)

**Decision.** V2 ships exactly the 12 legacy rarity tiers as code, not as editable settings. Each tier has its own bespoke visuals (beam, sheet, inventory border, animation). No custom rarities.

**Why.** Editable rarities force a lowest-common-denominator visual model; hardcoding lets each tier have unique, complex effects. Also removes the legacy ranking bugs (one ordered list in code) and settings-collision causes of first-paint flashes.

**Consequence.** Items store a rarity id; unknown ids fall back to the lowest tier and are reported. Adding a tier is a code change.
