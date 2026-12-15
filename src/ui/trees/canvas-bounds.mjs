/**
 * How far a tree canvas may be moved (owner 2026-12-12: on the sheet a player could drag the tree away for ever and
 * lose it). Pure.
 */

/** The box around the shown nodes (and framed groups), or null when nothing is shown. */
export function treeBox(tree, shown = () => true, framed = false) {
  const ns = Object.values(tree?.nodes ?? {}).filter((n) => shown(n.id));
  if (!ns.length) return null;
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const n of ns) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
  for (const g of framed ? tree.groups ?? [] : []) { x0 = Math.min(x0, g.x); y0 = Math.min(y0, g.y - 20); x1 = Math.max(x1, g.x + g.w); y1 = Math.max(y1, g.y + g.h); }
  return { x0, y0, x1, y1 };
}

/**
 * The view moved back so the tree stays on screen: its centre may leave the tree's box by most of half the screen,
 * so at least a fifth of the screen still shows the tree's edge. view: { x, y, scale } (x, y: the world point at the
 * screen's centre); w, h: the screen in pixels.
 */
export function clampView(view, box, w, h) {
  if (!box || !(w > 1) || !(h > 1)) return view;
  const sx = (w / 2) / view.scale * 0.6 + 40;
  const sy = (h / 2) / view.scale * 0.6 + 40;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const x = clamp(view.x, box.x0 - sx, box.x1 + sx);
  const y = clamp(view.y, box.y0 - sy, box.y1 + sy);
  return x === view.x && y === view.y ? view : { ...view, x, y };
}
