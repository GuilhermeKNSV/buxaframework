/**
 * What each of the 12 solid rarities is made of, drawn on the item sheet's stage in flat tones of its colour
 * (board 136 A, owner 2026-12-26): scratched iron, brushed metal, leaves, a cut gem, a rune circle, gold bands, a night
 * sky, a lattice, hammered steel, a dark shape, shafts of light, a red slash. Colours come from the card: --c the
 * rarity, --g2 its deep tone. Pure text, drawn once per rarity.
 */
const W = 372, H = 186, CX = 266, CY = 94;
const random = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const many = (n, seed, draw) => { const q = random(seed); return Array.from({ length: n }, (_, i) => draw(q, i)).join(""); };
const n1 = (v) => Math.round(v * 10) / 10;
const C = "var(--c)", DEEP = "var(--g2)";
const ground = (fill = DEEP) => `<rect width="${W}" height="${H}" style="fill:${fill}"/>`;

const DRAW = {
  junk: () => many(26, 7, (q) => { const x = q() * W, y = q() * H, l = 14 + q() * 60; return `<path d="M${n1(x)} ${n1(y)}l${n1(l)} ${n1(-l * (0.4 + q() * 0.3))}" stroke="#000" stroke-opacity="${n1(0.25 + q() * 0.3)}" stroke-width="${n1(0.6 + q() * 1.6)}"/>`; })
    + `<path d="M${W - 70} 0l-14 34 18 22-26 38 12 26" stroke="#0a0b0e" stroke-width="2.4"/><path d="M${W - 66} 56l30 14" stroke="#0a0b0e" stroke-width="1.6"/>`,
  common: () => many(70, 3, (q) => `<path d="M${n1(q() * W - 60)} ${n1(q() * H)}h${n1(60 + q() * 200)}" stroke="${q() > 0.5 ? "#fff" : "#000"}" stroke-opacity="${(0.03 + q() * 0.07).toFixed(2)}"/>`) + `<path d="M0 ${H}V${H - 62}H${W}V${H}z" fill="#000" fill-opacity=".16"/>`,
  uncommon: () => many(9, 11, (q, i) => {
    const x = (i + 0.4) * (W / 8), t = 40 + q() * 90;
    const leaf = [0.35, 0.6, 0.85, 1].map((k, j) => { const s = j % 2 ? 1 : -1, y = n1(H - t * k), at = n1(x + (k > 0.5 ? 9 : 0)); return `<path d="M${at} ${y}q${s * 13} -15 ${s * 27} -9q${s * -8} 15 ${s * -27} 9z" style="fill:${j % 2 ? C : DEEP}" fill-opacity="${j % 2 ? 0.42 : 0.95}"/>`; }).join("");
    return `<path d="M${n1(x)} ${H}C${n1(x - 14)} ${n1(H - t * 0.5)} ${n1(x + 22)} ${n1(H - t * 0.7)} ${n1(x + 6)} ${n1(H - t)}" style="stroke:${C}" stroke-opacity=".55" stroke-width="2"/>${leaf}`;
  }),
  rare: () => `<g style="fill:${C}"><path d="M${CX - 96} ${H}L${CX - 30} 0H${CX + 40}L${CX - 14} ${H}z" fill-opacity=".28"/><path class="is-face" d="M${CX + 40} 0H${W}V60L${CX + 70} ${H}H${CX - 14}z" fill-opacity=".5"/></g><g style="fill:${DEEP}"><path d="M${W} 60V${H}H${CX + 70}z"/><path d="M0 0H${CX - 30}L${CX - 96} ${H}H0z"/></g><path d="M${CX - 30} 0L${CX - 96} ${H}M${CX + 40} 0L${CX - 14} ${H}M${W} 60L${CX + 70} ${H}" stroke="#fff" stroke-opacity=".35"/>`,
  epic: () => `${ground()}<g style="stroke:${C}">${[[104, 2, 0.9], [92, 9, 0.34], [60, 1.5, 0.8]].map(([r, w, o]) => `<circle cx="${CX}" cy="${CY}" r="${r}" stroke-width="${w}" stroke-opacity="${o}"/>`).join("")}<path d="M${CX} ${CY - 104}l90 156h-180zM${CX} ${CY + 104}l90-156h-180z" stroke-opacity=".5"/></g><g class="is-runes" stroke="#e7d8ff" stroke-width="1.4">${many(24, 5, (q, i) => {
    const a = (i / 24) * Math.PI * 2;
    return `<path transform="translate(${n1(CX + Math.cos(a) * 92)} ${n1(CY + Math.sin(a) * 92)}) rotate(${n1((a * 180) / Math.PI + 90)})" d="${["M-3-4v8M-3 0h6", "M0-4v8M-3-4h6", "M-3 4L0-4 3 4", "M-3-4h6v8"][Math.floor(q() * 4)]}"/>`;
  })}</g>`,
  legendary: () => `${ground()}<g style="fill:${C}"><path d="M${CX - 60} ${H}L${CX + 26} 0H${CX + 118}L${CX + 32} ${H}z" fill-opacity=".85"/><path d="M${CX - 82} ${H}L${CX + 4} 0H${CX + 14}L${CX - 72} ${H}zM${CX + 44} ${H}L${CX + 130} 0H${CX + 136}L${CX + 50} ${H}z" fill-opacity=".5"/></g><path class="is-shine" d="M-60 ${H}L26 0H54L-32 ${H}z" fill="#fff" fill-opacity=".34"/>`,
  mythical: () => {
    const sky = [[-120, 30], [-74, 62], [-14, 24], [44, 48], [92, 18], [70, 118]];
    return `${ground("#10122a")}<path d="M0 ${H}C80 120 190 170 ${W} 60V${H}z" fill="#2a2350"/><path d="M0 ${H}C120 150 230 190 ${W} 120V${H}z" fill="#4a3560"/><g fill="#fff">${many(60, 9, (q) => `<circle cx="${n1(q() * W)}" cy="${n1(q() * H)}" r="${n1(0.5 + q() * 1.2)}" fill-opacity="${n1(0.3 + q() * 0.6)}"/>`)}</g><path d="M${CX - 120} 30L${CX - 74} 62L${CX - 14} 24L${CX + 44} 48L${CX + 92} 18M${CX + 44} 48L${CX + 70} 118" style="stroke:${C}" stroke-width="1.6"/><g class="is-stars" fill="#fff3c4">${sky.map(([x, y]) => `<path d="M${CX + x} ${y - 7}l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/>`).join("")}</g>`;
  },
  relic: () => many(96, 21, (q, i) => { const s = 31, row = Math.floor(i / 16), x = (i % 16) * s - 20 + (row % 2 ? s / 2 : 0), y = row * s; return `<path d="M${n1(x)} ${y}l${s / 2} ${s} ${-s / 2} ${s} ${-s / 2} ${-s}z" style="fill:${q() > 0.5 ? C : DEEP};stroke:${DEEP}" fill-opacity="${((0.1 + q() * 0.55) * Math.max(0, Math.min(1, 0.3 + x / 260))).toFixed(2)}"/>`; }),
  masterwork: () => many(130, 17, (q) => { const r = 9 + q() * 12, x = q() * W, y = q() * H, lit = q() > 0.5; return `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(r)}" ry="${n1(r * 0.8)}" style="fill:${lit ? C : "#000"}" fill-opacity="${(0.05 + q() * 0.13).toFixed(2)}"/>`; })
    + `<path d="M${W - 118} 0V${H}M0 46H${W - 118}" stroke="#12060a" stroke-width="3"/><path d="M${W - 116} 0V${H}M0 48H${W - 118}" stroke="#fff" stroke-opacity=".18"/>${[14, 58, 102, 146].map((y) => `<circle cx="${W - 106}" cy="${y}" r="4" style="fill:${C}" stroke="#2a0c10" stroke-width="1.5"/>`).join("")}<g class="is-embers" style="fill:var(--bxf-fx-ember)">${[40, 96, 150, 214, 300].map((x) => `<circle cx="${x}" cy="${H + 4}" r="1.8"/>`).join("")}</g>`,
  secret: () => `${ground("var(--bxf-fx-secret-void)")}<path d="M${CX - 120} ${H}Q${CX - 60}-30 ${CX}-30T${CX + 120} ${H}z" fill="#13161f"/><path d="M${CX - 86} ${H}Q${CX - 40} 0 ${CX} 0T${CX + 86} ${H}z" fill="#1f2430"/>`,
  divine: () => `${ground()}<g class="is-light" style="fill:${C}">${[[-120, 26, 0.18], [-74, 44, 0.32], [-18, 74, 0.6], [70, 30, 0.32], [112, 16, 0.2]].map(([x, w, o]) => `<path d="M${CX + x} 0h${w}l${n1(w * 0.24)} ${H}h${n1(-w * 1.48)}z" fill-opacity="${o}"/>`).join("")}</g><circle cx="${CX}" cy="${CY}" r="84" stroke="#fff" stroke-width="2" stroke-opacity=".85"/>`,
  special: () => `${ground("#1a0509")}<path d="M${CX - 150} ${H - 8}L${CX - 96} 88L${CX - 110} 84L${CX + 6} 14L${CX - 16} 40L${W + 10}-26V74L${CX + 60} 128L${CX + 84} 130L${CX - 26} ${H + 8}L${CX - 14} 158z" style="fill:${C}"/><path class="is-pulse" d="M${CX - 120} ${H}L${CX - 40} 96L${CX - 52} 92L${W} 0V26L${CX + 20} 120L${CX + 34} 124L${CX - 60} ${H}z" fill="#7c0a14"/>`
};

export const PLATES = Object.freeze(Object.keys(DRAW));
const drawn = new Map();
/** The plate of a solid rarity as an SVG; "" for any other. */
export function plateSvg(rarity) {
  if (!Object.hasOwn(DRAW, rarity)) return "";
  if (!drawn.has(rarity)) drawn.set(rarity, `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMaxYMid slice" fill="none" aria-hidden="true">${DRAW[rarity]()}</svg>`);
  return drawn.get(rarity);
}
