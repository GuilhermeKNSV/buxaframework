# M6 plan — Bags and storage (draft 2026-11-12)

Owner 2026-11-12: after M11a (directories), M6 storage: "backpack" items whose own compartments hold items, each
compartment in a rarity style; the "+N inventory cells while equipped" part is already built (M5-4).
Spec: `docs/spec/equipment-storage.md` R10–R29, R40–R49. Data model: ADR 0008 (inventory engine), ADR 0016 (placements).
Vision: bags must feel like part of the inventory, not a second system (pillar 1); setting one up is drawing its shape (pillar 2).

## Scope
- Item rules: `storage { compartments: [{ id, label, cols, rows, mask, mode: follow|simple|complex, look { style: item|neutral|custom, color, border, background } }] }`, up to 12 compartments, mask up to 144 cells, connected and non-empty (R12–R14, R40, R48).
- Contents are real actor items with a structured parent link `{ bag: itemId, compartment: id, x, y, rot }` (R16); no cycles (R19); bags never stack while holding items (R20).
- Inventory engine: a compartment is a board like the main grid (same geometry, rotation, stacking, simple/complex), so drag, drop, swap, auto-place and recovery reuse M4 (R13, R22–R24, R46).
- Sheet: equipped bags show their compartments on the Inventory tab; an unequipped bag can be opened for the session (R21).
- Transfers: a bag moves with everything inside, one transaction, positions intact, to another actor, the map or back (R15, R17, R18, R44, R45).
- Configure → Storage: compartments, size, shape painter, mode, look; storage tooltip on the item sheet and hover (R27, R41, R43, R49).

## Needs the owner (boards first)
- Board 24: bags on the Inventory tab (taste: where compartments show).
- Board 25: Configure → Storage (compartment editor and shape painter).

## Build order
| Step | What |
|---|---|
| M6-1 | Core: storage rules, compartment boards, parent links, cycle guard, recovery; property tests "bag round trips never lose items". |
| M6-2 | Service: move into / out of / between compartments, bag transfers as one transaction (actor ↔ actor ↔ map). |
| M6-3 | Sheet: compartments on the Inventory tab, drag and drop, open unequipped bag. |
| M6-4 | Configure → Storage, storage lines on the item sheet and hover (built; preview-checked). |

## M6 end check (2026-11-12)
Built beyond the plan (owner requests): bag windows (board 26), opening rules with keys and Broken (board 27), bag look B (board 28), every drag pair (docs/DRAG_MATRIX.md).

Spec gaps left on purpose or for later:
- R27/R43 storage tooltip customisation (own title, description, style, switches, up to 8 custom rows): built as plain automatic lines only. Recommendation: keep it automatic (pillar 2, no extra settings) unless the owner wants custom rows.
- R23 auto-place in a compartment tries rotation 0 only (the main grid's own rule); trying all four is a small follow-up.
- R41 "reset to the centre cell" in the shape painter: there is "Fill all" instead.
- Opening another character's carried bag (board 27 "another character's"): not built; only your own bags and bags on the map.
- The window's ⇲ cell-size control from board 26: dropped with board 28 B (no window bar).
