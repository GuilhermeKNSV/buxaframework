/**
 * Icons a dice / bonus / ★ line can carry (items R66; design m2d/Writing). Ids are validated in
 * core/items/writing.mjs (LINE_ICONS); only these fixed SVGs are ever inserted as markup.
 * Stroke icons on a 24 grid, drawn in the line's colour (currentColor).
 */
const P = {
  bolt: "M13 2 4 14h7l-1 8 9-12h-7z",
  frost: "M12 2v20M4.5 6.5l15 11M19.5 6.5l-15 11M9 4l3 3 3-3M9 20l3-3 3 3",
  fire: "M12 22c4 0 7-3 7-7 0-4-3-6-4-10-2 2-3 4-3 6-1-1-2-2-2-4-3 3-5 6-5 8 0 4 3 7 7 7z",
  star: "M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z",
  skull: "M12 3a8 8 0 0 0-5 14v3h10v-3a8 8 0 0 0-5-14zM9 11h.01M15 11h.01M10 20v-3M14 20v-3",
  heart: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z",
  shield: "M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z",
  sword: "M14.5 3H21v6.5L9 21l-3.5-3.5zM4 14l6 6M3 21l3-3",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v3M12 20v3M1 12h3M20 12h3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1",
  drop: "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"
};

export const LINE_ICON_IDS = Object.freeze(Object.keys(P));

/** SVG markup for an icon id (or "" for none / unknown). */
export const lineIconSvg = (id) => (P[id]
  ? `<svg class="bxf-licon" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[id]}"/></svg>` : "");
