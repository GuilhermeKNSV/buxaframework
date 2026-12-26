import { SHAPES_NEW, starterTree } from "../../core/trees/starters.mjs";
import { SIZE_PX } from "../../core/trees/tree.mjs";

/** A shape a new tree can start from, drawn small: exactly what Create makes. Pure. → svg text (a plus for the empty one) */
export function shapeSvg(kind, o = {}) {
  let i = 0;
  const tree = starterTree(kind, "", () => `s${i++}`, o);
  const nodes = Object.values(tree.nodes);
  if (!nodes.length) return '<svg viewBox="-60 -40 120 80" aria-hidden="true"><path d="M-8 0h16M0 -8v16"/></svg>';
  const half = (n) => (SIZE_PX[n.size] ?? 44) / 2;
  const [x0, y0] = [Math.min(...nodes.map((n) => n.x - half(n))), Math.min(...nodes.map((n) => n.y - half(n)))];
  const [x1, y1] = [Math.max(...nodes.map((n) => n.x + half(n))), Math.max(...nodes.map((n) => n.y + half(n)))];
  // Small shapes are not blown up: everything is drawn as if it were at least this big.
  const [w, h] = [Math.max(x1 - x0, 760), Math.max(y1 - y0, 420)];
  const paint = (n) => (/^#[0-9a-f]{6}$/i.test(n.color) ? ` style="fill:${n.color}"` : "");
  const lines = tree.links.map((l) => { const [a, b] = [tree.nodes[l.a], tree.nodes[l.b]]; return `<path${l.or ? ' class="is-or"' : ""} d="M${Math.round(a.x)} ${Math.round(a.y)}L${Math.round(b.x)} ${Math.round(b.y)}"/>`; });
  const rows = tree.groups.filter((g) => g.openSpent).map((g) => `<path class="is-row" d="M${Math.round(g.x)} ${Math.round(g.y - 10)}h${Math.round(g.w)}"/>`);
  const dots = nodes.map((n) => { const r = half(n); return n.shape === "round" ? `<circle cx="${Math.round(n.x)}" cy="${Math.round(n.y)}" r="${r}"${paint(n)}/>` : `<rect x="${Math.round(n.x - r)}" y="${Math.round(n.y - r)}" width="${r * 2}" height="${r * 2}"${paint(n)}/>`; });
  return `<svg viewBox="${Math.round((x0 + x1 - w) / 2)} ${Math.round((y0 + y1 - h) / 2)} ${Math.round(w)} ${Math.round(h)}" aria-hidden="true">${rows.join("")}${lines.join("")}${dots.join("")}</svg>`;
}

/** Every shape as a card: { id, name, svg, on }. counts: { [id]: { branches, nodes } } typed so far. */
export const shapeCards = (L, picked = "", counts = {}) => Object.keys(SHAPES_NEW).map((id) => ({ id, name: L(`BUXA.TreeNew.Shape.${id}`), svg: shapeSvg(id, counts[id]), on: id === picked }));
