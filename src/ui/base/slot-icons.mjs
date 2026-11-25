/**
 * Empty equipment slot outlines (spec equipment R33; design m5/Sheet): one stroke icon per slot type, drawn faint.
 * Only these fixed SVGs are ever inserted as markup.
 */
const P = {
  weapon: "M12 2v14M9 16h6M12 16v5M10 21h4",
  offhand: "M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z",
  helmet: "M5 15a7 7 0 0114 0v3H5zM12 8v10M5 15h14",
  chestplate: "M7 4l5 3 5-3 3 4-3 3v9H7v-9L4 8z",
  pants: "M7 3h10l1 18h-4l-2-11-2 11H6z",
  boots: "M8 3h5v11l6 3v4H6l2-7z",
  gloves: "M8 21v-8L6 9V6h2v5M10 11V4h2v7M12 11V3h2v8M14 11V5h2v8l-2 8",
  belt: "M3 10h18v4H3zM10 9h4v6h-4z",
  mask: "M4 7c3-2 13-2 16 0 0 6-3 11-8 11S4 13 4 7zM8 11h2M14 11h2",
  cape: "M8 3h8l3 18-7-3-7 3z",
  ring: "M12 21a6 6 0 100-12 6 6 0 000 12zM10 6l2-3 2 3",
  necklace: "M6 3c0 7 3 10 6 10s6-3 6-10M12 13v3M10 18l2 3 2-3-2-2z",
  misc: "M5 8l7-4 7 4v8l-7 4-7-4zM5 8l7 4 7-4M12 12v8",
  potion: "M10 3h4M11 3v5l-4 7a4 4 0 004 6h2a4 4 0 004-6l-4-7V3",
  scroll: "M7 4h11v14a2 2 0 01-2 2H6M7 4a2 2 0 00-2 2v2h2M7 4v14a2 2 0 01-2 2M10 8h5M10 12h5",
  backpack: "M7 7a5 5 0 0110 0v13H7zM9 13h6M10 4V3h4v1",
  gold: "M12 15a6 3 0 100-6 6 3 0 000 6zM6 12v4c0 1.7 2.7 3 6 3s6-1.3 6-3v-4",
  vehicle: "M3 15V8h12v7M15 10h3l3 3v2h-6M6 18a2 2 0 100-4 2 2 0 000 4zM17 18a2 2 0 100-4 2 2 0 000 4z",
  mount: "M5 20v-6l-2-3 3-4 3 1 4-3h4l3 4v3l-3 1v7M16 9h.01",
  base: "M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6",
  cargo: "M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9M8 6l8 4"
};

/** Faint outline for an empty slot of this type ("" for unknown types). */
export const slotIconSvg = (type) => (P[type]
  ? `<svg class="bxf-eq__sil" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[type]}"/></svg>` : "");
