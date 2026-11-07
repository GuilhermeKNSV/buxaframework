# UI design workflow (verified 2026-11-07)

What exists in this local Claude Code install:
- **Artifact types** "Design System" (tokens, type, components with live previews) and "Design" (screens/artboards on a canvas). Created and edited from here via the Artifact tool. Buxa design system v1: https://claude.ai/artifact/4yWk14eKYPJg1jKbAdAvu3 — source of truth in `design/system/project/tokens.json`, mirrored as `--bxf-*` in code.
- **DesignSync** tool (`/design-sync`) syncs a local component library with a claude.ai/design design-system project. Note: standalone claude.ai/design closes 2026-12-14 — so we use the **Artifact types** as primary, not DesignSync.
- Figma MCP is connected but needs `/mcp` auth; only needed if the old Figma file is still wanted as reference.

Process (per brief §6.1):
1. Phase 2: build the **Buxa Design System** artifact from §6 principles and `src/ui/styles/tokens.css`. Tokens are mirrored in both; any token change updates both in the same commit.
2. Per UI milestone: one **Design** artifact with all screens + states (hover, active, disabled, drag, invalid, rarity variants, narrow window, reduced motion). Owner approves before code.
3. Save approved artifact links + exported notes under `design/<milestone>/` and reference them from `docs/spec/<feature>.md`.
4. Implement as ApplicationV2 + Handlebars + component kit + tokens. Never paste prototype code.
5. Compare browser-preview screenshots against the design; report differences. Visual mismatches found in Foundry → fix the design first.
