# Handoff intent audit (low-trust source)

Source: BUXA_FRAMEWORK_PROJECT_HANDOFF_UPDATED.md (ChatGPT-written, snapshot 2026-10-14, legacy v0.14.11).
Compared against: BUXA_V2_CLAUDE_CODE_PROMPT.md sections 5, 6, 7 (the authoritative brief).
Trust level: use for owner intent and feature inventory only. Anything stated as a rule, number or process is unverified.

Note: brief sections 5-7 are very close to a distillation of the handoff. Differences are mostly granularity (the handoff keeps many concrete UI details the brief dropped) and process rules (ZIP delivery, Figma, file-size limits).

---

## 1. Owner intent per feature

### Global look and feel (handoff s.3)
- Dark navy, nearly black, subtle metal/RPG framing. Bright effects only when they serve a purpose.
- Mostly square edges. Owner dislikes oversized rounded buttons, bulky borders, unnecessary chrome, wide empty panels.
- The owner judges how it actually looks in Foundry. Passing CSS/DOM tests is not approval. Show only verified results.
- Font, alignment, icon scale and visual balance are explicit concerns.
- Repeated complaint: rarity color flashing red on first paint (CSS Spectrum/transition collision). Chronology shows several attempts (v0.13.88-93), so treat it as a recurring, possibly still-open issue.
- Minimal contextual interactions: no non-applicable actions; do not show icon/rarity word plus color when color alone says it.
- Direct manipulation (artwork, rotate/resize shapes, in-scene editing) over many sliders and popups.
- Motion intentional and restrained. Reduced-motion, hit targets, narrow windows, zoom/pan respected.
- Owner is "exacting": expects polish iterated against screenshots from real Foundry.

### Player Sheet (s.5)
- Pages: Basic, stats/proficiencies, resources, levels, attributes, rebirths, configurable world settings, equipment, inventory.
- Active page survives re-render. Specific complaint: sheet flashing back to Basic while user was on Inventory.
- Attribute point entry is additive (10 then 10 = 20); input starts blank, not prefilled 0.
- Level progression and rebirth are separate systems. Item bonuses may make the displayed score reach the rebirth cap and unlock rebirth, but borrowed points never become permanent.
- Strong concern about exploits: no phantom refunds, no free points.

### NPC Sheet (s.5)
- Three actor creation choices: Player, NPC Visual, NPC Quick (plus normal underlying types).
- Quick: minimal, tightly packed. Each attribute shows dice, abbreviated name, modifier, value. Stats moved into Basic. Decorative animation and rarity treatment reduced. No scene level-up/rebirth FX.
- Visual: full player-style presentation.
- GM right-click edits: level, point balances, attribute value/modifier/dice. Overrides change real rolls and derived mechanics; clearable.
- Direct NPC level edits award/retract points for crossed levels, respect spent points, no free points from down/up.
- NPCs reuse player inventory/equipment/item logic. Never a second implementation.

### Scene progression FX (s.5)
- Gold level-up, rarity-tinted rebirth, SVG/DOM overlay above the token.
- Circle fades/scales in centered on the token. Must not fly in from elsewhere.
- Repeated level-ups reuse one animation: number updates live, timer extends, badge entrance does not replay. Circle rotation may continue.
- No "POWER ASCENDED" text. Rebirth shows "REBIRTH" plus attribute name, no "R7"-style line.
- Must work across clients, rapid events, teardown, no leaks.

### Item Sheet / Item Configuration (s.6)
- Item Sheet: readable fantasy-style presentation. Full controls live in Item Configuration.
- Legacy grouping: 4 groups, 16 sub-tabs (Overview / Function / Visuals / Access).
- Fields moved, not duplicated. Tab switching preserves unsaved inputs.
- Past lag came from rebuilding Dice/Increase source selectors on every keystroke.
- Dice: fixed or attribute-derived, flat bonuses, attribute/proficiency modifiers, tooltip coloring and icons, advantage/disadvantage, optional ranges. No double counting fixed + attribute dice.
- Increases can be passive (apply from inventory unequipped when configured).
- Item use: consumable uses/limits, recharge, resource changes, dice rolls, authority checks. No duplicate expenditure or stale writes.
- Discovery states are UI visibility only.
- Appearance: image, board default size/rotation/opacity, custom footprint, Stack Artwork. Defaults survive inventory/board transfers.
- Embedded Actor items independent of World items.
- Right-click menu contextual and uncluttered.

### Simple and Complex inventory (s.7)
- Simple: one slot per item/stack regardless of shape. Right-click and drag must work in Simple external storage too.
- Complex (RE4-style): arbitrary connected shapes; artwork is one continuous clipped image.
- Pickup from any occupied cell (anchor), R rotates while dragging.
- Ghost, destination highlight, legality and saved placement share one geometry.
- Tight side-by-side placement must work. No invisible margins.
- Rarity outline follows true perimeter, no seams between cells.
- Hover highlights only occupied cells, persists on the moving drag preview. Holes do not trigger hover. Invalid-drop feedback visually distinct.
- Auto-pack/auto-sort must not move manually placed items.
- Dragging between inventory, storage, world Items directory, scene item, ground containers must never misfile a document into a wrong folder or lose the item.
- Sorting, stacking, split/unstack are expected.

### Equipment (s.2)
- Multiple layout tabs, unlockable/hidden slots, active loadouts, item-granted effects, passive increases.

### External storage / pouches (s.7)
- Rectangular or masked shapes; per-compartment mode: Follow Inventory / Simple / Complex.
- Complex item in a Simple compartment occupies one slot only while inside; original shape restored on removal. Reverse also supported.
- Owner wanted the per-pouch mode selector conspicuous (legacy path: Item Configuration > Function > Storage > External Compartments).
- Drag ghost and hit map show the destination's effective footprint in all combinations.
- Items can also grant equipment unlocks and main-inventory capacity, not just pouches.
- Mode survives scene/ground transfers without corrupting the original item.
- Storage-granting items never merge as stacks (would orphan contents). No cyclic/self-storage. Contents survive granting item moving/unequipping.

### Custom hotbar (s.8)
- Optional replacement for native hotbar. Native fully hidden when enabled; compact toggle brings it back.
- Default: 1 row, 10 slots, 3 tabs named 1/2/3. Configurable rows, columns, tab add/rename/remove, accent color.
- Shortcuts reference Item IDs; never duplicate/move/drop/remove inventory items.
- Players use their linked character automatically, no actor selector. GM has a "Select" button below the bar, picks a scene token, Escape cancels.
- Two large resource orbs: configured resources, colors, optional numbers. Moving liquid/wave look. Resource names follow the orb rim, explicitly not rectangular tags.
- Lock toggle protects rearrange/removal.
- Click uses real item/dice/consumable/resource logic. Right-click has no Drop/Equip/Unequip.
- Tab buttons sharp/square; transitions slide horizontally; rapid tab clicks safe.
- Attribute drawer: compact tiles above hotbar, abbreviated name + modifier + dice, color from that attribute's rebirth rarity. Earlier oversized rectangle rejected. Small gold arrow attached to tray top (not rarity-tinted). Tray rises from behind the hotbar and slides back behind it; slots/backplate occlude it until clear. Left-click rolls, right-click offers advantage/disadvantage, same roll logic as sheet incl. NPC overrides.
- Hotbar writes serialized; pending edits stay visible.

### Scene/ground items, loot UI, VFX (s.9)
- Owner explicitly rejected the old green "OPEN / Crate / pencil" buttons and the large right-click menu.
- Right-click shows a minimal Diablo-inspired nameplate: item name only, rarity color, low-opacity dark background. No rarity word, thumbnail, "Take Item" text, buttons. Click loots; for storage containers click opens storage. Dismiss on outside click/Escape/action.
- GM: hover a scene item and press E to open the in-scene artwork editor (move/rotate/resize/save).
- Beam: only while the right-click interaction is active; rarity-driven beam, ground bloom, base ring, particles; item stays readable (no thick bright shaft over art).
- Beam follows the item, not the mouse; base at bottom edge of on-screen artwork; screen-space thickness; follows camera.
- Rejected: crossing-swirl and dense shaft. Current direction (initial, not final): clean pillar, base ring, bloom, small motes.
- Passive ground effect: subtle neutral contact shadow, not an opaque neon rarity ellipse.
- Glow layers behind artwork. Test at real camera zoom.
- Handoff says the VFX is a first implementation, not proven approved. Do not keep redesigning without a request or screenshots.
- Sequencer optional with user-chosen asset (e.g. WebM); baseline works without it.

### Directories, tools, configuration (s.2, s.4)
- Custom Items, Actors, Scenes directories with Main folders, artwork browser, Actor/token editor, batch edit, notifications, visual feedback.
- Module configuration: layouts, icons, item rules, rarities, art, equipment, hotbar, resources, inventory modes, storage, effects, presentation. Addons tab shows status/controls for Sequencer, Automated Animations, socketlib, Game-icons.net, Carousel Combat Tracker.

### Performance and safety (s.1, s.10)
- Smooth dragging and tabs. Avoid full re-renders, redundant writes, hundreds of pointer listeners, animation restarts.
- No lost/duped/misplaced items. Roll back partial multi-document failures.
- Old world settings and flags keep working via normalization, never destructive migration.
- Back up the world before risky migrations (release note).

---

## 2. In the handoff but NOT in the brief (sections 5-7)

Concrete UX details dropped from the brief:
- Hotbar defaults: 1 row x 10 slots, 3 tabs named "1/2/3".
- Hotbar lock toggle.
- GM "Select" button below the bar; Escape cancels; players never see an actor selector.
- Hotbar tabs sharp/square, rapid-click protection.
- Attribute drawer details: compact tiles, abbreviated name + modifier + dice, gold arrow attached to tray top and not rarity-tinted, backplate occlusion, left-click roll / right-click adv-disadv, same roll logic as sheet incl. NPC overrides, oversized rectangle rejected.
- Native hotbar fully hidden when Buxa's is on.
- Quick NPC row content and "Stats moved into Basic".
- Actor creation presets (Player / NPC Visual / NPC Quick); Player = `character`, NPCs = native `npc` + mode flag; Buxa NPC defaults to Quick.
- Level-up FX: no "POWER ASCENDED" text; no "R7" line; circle centered on token, no fly-in; gold vs rarity-tinted.
- Old scene UI explicitly rejected: green OPEN / Crate / pencil buttons and large right-click menu.
- Beam history: crossing-swirl and dense shaft rejected; pillar + base ring + bloom + motes current; passive ground shadow neutral.
- Storage can grant main-inventory capacity and equipment unlocks (brief only says "unlocks").
- Per-pouch mode selector should be conspicuous.
- Scene transfers must preserve a pouch's resolved mode.
- Drags between inventory/world Items directory/scene/ground must not misfile into folders.
- Item Config: fields moved not duplicated; per-keystroke selector rebuild was the lag source; dice tooltip coloring/icons; passive increases apply from inventory unequipped when configured.
- Hover rarity outline follows occupied cells on the drag preview; invalid-drop feedback distinct.
- Sorting, stacking, split/unstack named as inventory features.
- Board defaults (size/rotation/opacity) survive transfers.
- Drawer tile color follows each attribute's rebirth rarity.
- Level progression vs rebirth as separate systems; "bonus-assisted rebirth" nuance (brief has the invariant only).
- Existing Figma file link, noting it has no hotbar design.
- Optional addon module IDs and "recommends, not requires".
- Compatibility numbers: Foundry min/verified 14; dnd5e min 6.0.0 verified 6.0.5 (unverified, see s.4).
- Testing checklists: pouch mode combinations (1x1, long, irregular, masks, rotation, overflow), hotbar (actor switching, missing items, multi tabs, rows/cols, lock, rapid actions), VFX (zoom, pan, sprite scale/rotation, viewport).
- Reporting rule: always distinguish unit tests / Chromium preview / real Foundry validation.
- Process-only: do not redesign beams without a user request.

---

## 3. Contradictions and tensions (handoff vs brief)

1. Design tool. Handoff s.3 "Figma workflow": "inspect an appropriate Figma artboard ... or create/refine a component there". Brief s.6.1: "All UI must be designed in Claude Design first". Brief wins; Figma file is reference only.
2. Item Configuration tabs. Handoff s.6 presents the 4-group/16-tab layout as "current". Brief s.5.1 item 4: "Proposed groups ... do not copy the tab list blindly." Brief wins; handoff list is legacy evidence.
3. Delivery format. Handoff s.1: "provide a clickable download link to the full, installable module ZIP ... Never provide only ... a patch". Brief s.11 replaces this with a dev environment. Not a V2 requirement.
4. Architecture limits. Handoff s.4: "JS soft 500/hard 700 lines; templates soft 350/hard 500". Brief s.7 has no line limits and mandates different structure (single geometry module, write gateway). Legacy lint only.
5. Hotbar storage scope. Handoff s.8: "Stored under per-client `hotbarConfiguration`" and "Actor-specific shortcut bindings". Brief s.5.1: "per-actor shortcut references". Handoff is internally ambiguous. Ask owner.
6. Legacy safeguards vs redesign. Handoff s.5: "Maintain existing anti-overflow/anti-refund safeguards and regression tests". Brief s.7: replace with ledger/derived invariants and property tests. Brief wins; keep only the behavioral intent.
7. Scope firmness. Handoff s.2: "Everything must work with Foundry's real ... documents". Brief s.5 header: "Treat details as proposals to confirm/cut". Brief wins; owner confirms scope.
8. Beam status. Handoff s.9: "initial implementations, not proof the user considers the VFX finished". Brief s.5.2 states beam rules as firm. Treat visual details as provisional.
9. NPC default. Handoff s.5: `getNpcSheetMode` "defaults a Buxa NPC to Quick". Brief sets no default. Needs decision.
10. Testing approach. Handoff s.11: Node `node --test`, Chromium previews. Brief s.6.1/s.7: Playwright screenshots, fuzz/property tests, perf budgets. Brief wins.
11. Migration. Handoff s.10: "Maintain old world settings and Actor/Item flags". Brief s.7: versioned schemas, never destructive. Compatible, but open question: must V2 read legacy world data at all?
12. Rebirth cap rule. Handoff s.5 calls it "nuanced"; brief s.5.2 restates it. Neither gives the exact rule; owner must specify.

---

## 4. Claims that look unreliable (do not trust)

- "1,512 / 1,512 Node tests passed", "8 soft file-size warnings", "architecture validation passed". Unverifiable and irrelevant to V2. The handoff itself concedes tests do not prove UI works.
- "Latest build 0.14.11 / ZIP packaged / `unzip -t`". Handoff admits "Historical changelog headings may be older than the manifest" and live Foundry testing "remains necessary".
- `sandbox:/mnt/data/...zip` links and "attach latest ZIP": ChatGPT sandbox workflow, not a requirement.
- Any "fixed" claim for rarity red flash (v0.13.88-93 "attempts to eliminate"). Evidence is attempts, not confirmed fixes.
- Beam anchoring/zoom behavior (bottom edge, screen-space CSS dimensions, per-frame updates). Described as implemented, never owner-confirmed.
- Hotbar "serialized writes" and v0.13.99 "audit added normalization". Self-reported; brief s.7 treats rapid-save races as a real legacy failure.
- Root cause of the registration crash (private static `#pending`, unbound call). Plausible and echoed in brief s.7; verify against real V14 source (brief s.4).
- Foundry/dnd5e compatibility ("verified 14", "verified 6.0.5", `DocumentSheetConfig.registerSheet`, ApplicationV2, PIXI layers). Re-verify per brief s.4.
- Addon IDs/APIs (`combat-tracker-dock`, `autoanimations`, `game-icons-net`, Sequencer). Handoff itself says "Verify exact active plugin IDs/APIs in code".
- File map (s.4) with specific filenames and numbered CSS files. Legacy structure, stale risk, irrelevant to V2 layout.
- s.1 priority 4 ("no lost Items, no phantom point refunds, no broken sheet initialization ..."). Aspirational, not evidence; the brief lists these as legacy failures.
- Figma file contents. Handoff says it is not up to date and lacks a hotbar. Not a design source.
- "Diablo-inspired" and "RE4-style" are shorthand; no reference images included. Ask owner for screenshots.
- Implied "currently working" status of mixed-mode drag previews and ground-transfer persistence (v0.13.83-85). Unverified.
- Process rules in s.1 and s.13 (ZIP-first replies, "do not answer with a diff", "ask what to change next only after inspecting the next ZIP"). Aimed at a ChatGPT workflow, not owner requirements for V2.
