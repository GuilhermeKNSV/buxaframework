import { SIZE_PX } from "../../core/trees/tree.mjs";

/**
 * A skill tree drawn small for its card in the sidebar: its real nodes and lines, the learned ones lit. Pure → svg text
 * ("" for a tree without nodes). Every node of a very large tree would not be seen at this size: only some are drawn.
 */
const BOX = { w: 60, h: 42 };
const MOST = 320;

export function treeSvg(tree, learned = new Set()) {
  let nodes = Object.values(tree.nodes);
  if (!nodes.length) return "";
  if (nodes.length > MOST) { const every = Math.ceil(nodes.length / MOST); nodes = nodes.filter((_, i) => i % every === 0); }
  const shown = new Map(nodes.map((n) => [n.id, n]));
  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // Small trees are not blown up; a dot is never smaller than about 3 pixels.
  const unit = Math.max((x1 - x0 + 80) / BOX.w, (y1 - y0 + 80) / BOX.h, 5);
  // As wide as the tree: a narrow one leaves its room to the name.
  const [w, h] = [x1 - x0 + 80, BOX.h * unit];
  const half = (n) => Math.max((SIZE_PX[n.size] ?? 44) / 2, 1.6 * unit);
  const r = Math.round;
  const line = (l) => `M${r(shown.get(l.a).x)} ${r(shown.get(l.a).y)}L${r(shown.get(l.b).x)} ${r(shown.get(l.b).y)}`;
  const dot = (n) => { const s = half(n); return n.shape === "diamond" ? `M${r(n.x)} ${r(n.y - s)}l${r(s)} ${r(s)}l${r(-s)} ${r(s)}l${r(-s)} ${r(-s)}z` : `M${r(n.x - s)} ${r(n.y - s)}h${r(s * 2)}v${r(s * 2)}h${r(-s * 2)}z`; };
  const links = tree.links.filter((l) => shown.has(l.a) && shown.has(l.b));
  const litLine = (l) => learned.has(l.a) && learned.has(l.b);
  const path = (cls, list, draw) => (list.length ? `<path class="${cls}" d="${list.map(draw).join("")}"/>` : "");
  return `<svg viewBox="${r((x0 + x1 - w) / 2)} ${r((y0 + y1 - h) / 2)} ${r(w)} ${r(h)}" width="${r(w / unit)}" height="${BOX.h}" aria-hidden="true">${path("ln", links.filter((l) => !litLine(l)), line)}${path("ln is-lit", links.filter(litLine), line)}${path("nd", nodes.filter((n) => !learned.has(n.id)), dot)}${path("nd is-lit", nodes.filter((n) => learned.has(n.id)), dot)}</svg>`;
}
