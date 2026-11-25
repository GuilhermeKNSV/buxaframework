import { SLOT_TYPES, SLOT_SIZES, slotFootprint, outOfRange } from "../../core/equipment/layout.mjs";
import { slotIconSvg } from "../base/slot-icons.mjs";

export const DESIGN_CELL = 44;
/** Board 81: slot types made for the party (shown first and in gold when editing the party layout). */
export const PARTY_TYPES = new Set(["vehicle", "mount", "base", "cargo"]);

/**
 * View for the equipment layout designer (spec equipment R1-R3, R31-R34; design m5/Designer). Pure.
 * s: { draft, tab, selected, copying, errors, dirty, which: "character" | "party" }
 */
export function buildDesignerView(s, { localize: L, format: F }) {
  const layout = s.draft;
  const tab = layout.tabs.find((t) => t.id === s.tab) ?? layout.tabs[0];
  const sizeText = (size) => { const [w, h] = SLOT_SIZES[size]; return `${L(`BUXA.EqD.Size.${size}`)} · ${w}×${h}`; };
  const flagged = new Set(outOfRange(layout));
  const sel = layout.slots.find((x) => x.id === s.selected && x.tab === tab.id) ?? null;
  const D = DESIGN_CELL;
  return {
    // Board 81: which layout is edited (characters or the party); the party's own slot types come first for it.
    layouts: ["character", "party"].map((id) => ({ id, label: L(`BUXA.EqD.For.${id}`), on: (s.which === "party") === (id === "party") })),
    isParty: s.which === "party",
    palette: Object.entries(SLOT_TYPES).map(([type, d]) => ({ type, label: L(`BUXA.EqD.Type.${type}`), size: sizeText(d.size), party: PARTY_TYPES.has(type), gold: s.which === "party" && PARTY_TYPES.has(type) }))
      .sort((a, b) => (s.which === "party" ? Number(b.party) - Number(a.party) : 0)),
    tabs: layout.tabs.map((t) => ({ id: t.id, label: t.label, on: t.id === tab.id })),
    canAddTab: layout.tabs.length < 16,
    tab: { size: F("BUXA.EqD.TabSize", { cols: tab.cols, rows: tab.rows }), id: tab.id, label: tab.label, cols: tab.cols, rows: tab.rows, bg: tab.bg ?? "", dim: tab.dim ?? 40, canDelete: layout.tabs.length > 1 },
    snap: layout.snap,
    fade: layout.fade === true,
    artDiagonal: (layout.art ?? "diagonal") === "diagonal",
    // World default for item pictures in slots (owner pick 2026-11-09: diagonal, for weapon pictures).
    arts: ["fit", "fill", "diagonal"].map((v) => ({ value: v, label: L(`BUXA.EqC.Fill.${v}`), on: (layout.art ?? "diagonal") === v })),
    grid: { width: tab.cols * D, height: tab.rows * D, cell: D, bg: tab.bg ?? "", dim: (tab.dim ?? 40) / 100 },
    copying: Boolean(s.copying),
    slots: layout.slots.filter((x) => x.tab === tab.id).map((x) => {
      const [w, h] = slotFootprint(x);
      return {
        id: x.id, label: x.label, left: Math.round(x.x * D), top: Math.round(x.y * D), width: w * D, height: h * D,
        color: x.color, bg: x.bg, icon: x.bg ? "" : slotIconSvg(x.type), hidden: x.hidden, sel: x.id === s.selected, flagged: flagged.has(x.id),
        sets: x.capacity > 1 ? x.capacity : 0
      };
    }),
    flaggedText: flagged.size ? F("BUXA.EqD.Flagged", { n: flagged.size }) : "",
    sel: sel ? {
      id: sel.id, label: sel.label, color: sel.color, bg: sel.bg, hidden: sel.hidden, capacity: sel.capacity,
      position: `x ${sel.x} · y ${sel.y}`,
      types: Object.keys(SLOT_TYPES).map((t) => ({ value: t, label: L(`BUXA.EqD.Type.${t}`), selected: t === sel.type })),
      sizes: Object.entries(SLOT_SIZES).map(([z, [w, h]]) => ({ value: z, label: `${w}×${h}`, aria: sizeText(z), on: z === sel.size }))
    } : null,
    errors: s.errors ?? [],
    dirty: s.dirty
  };
}
