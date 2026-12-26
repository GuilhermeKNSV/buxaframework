/**
 * The small map of a skill tree: every node as a dot, the view as a frame; press or drag on it to go there. Shared by
 * the player's tree and the GM's tree window.
 * paintMini(cv, { nodes: [{ x, y, color }], canvas (tree-canvas), host (its element), min }) → hides itself below `min`.
 */
export function paintMini(cv, { nodes, canvas, host, min = 25 }) {
  if (!cv || !canvas) return;
  if (nodes.length < min) { cv.hidden = true; return; }
  cv.hidden = false;
  const g = cv.getContext("2d");
  const W = cv.width;
  const H = cv.height;
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const n of nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
  const k = Math.min((W - 20) / Math.max(1, x1 - x0), (H - 20) / Math.max(1, y1 - y0));
  const ox = (W - (x1 - x0) * k) / 2;
  const oy = (H - (y1 - y0) * k) / 2;
  const px = (x) => ox + (x - x0) * k;
  const py = (y) => oy + (y - y0) * k;
  g.clearRect(0, 0, W, H);
  g.fillStyle = "rgba(11,10,21,.92)";
  g.fillRect(0, 0, W, H);
  const dot = nodes.length > 300 ? 2 : nodes.length > 80 ? 3 : 5;
  for (const n of nodes) { g.fillStyle = n.color; g.fillRect(px(n.x) - dot / 2, py(n.y) - dot / 2, dot, dot); }
  const box = host.getBoundingClientRect();
  const v = canvas.view;
  const vw = box.width / v.scale;
  const vh = box.height / v.scale;
  g.strokeStyle = "rgba(255,255,255,.7)";
  g.lineWidth = 1;
  const at = (n, top) => Math.max(0.5, Math.min(top - 0.5, n));
  const [l, t, r, b] = [at(px(v.x - vw / 2), W), at(py(v.y - vh / 2), H), at(px(v.x + vw / 2), W), at(py(v.y + vh / 2), H)];
  g.strokeRect(l, t, Math.max(4, r - l), Math.max(4, b - t));
  const go = (e) => {
    const r2 = cv.getBoundingClientRect();
    canvas.setView({ ...canvas.view, x: x0 + (((e.clientX - r2.left) / r2.width) * W - ox) / k, y: y0 + (((e.clientY - r2.top) / r2.height) * H - oy) / k });
  };
  cv.onpointerdown = (e) => { e.preventDefault(); e.stopPropagation(); cv.setPointerCapture?.(e.pointerId); go(e); };
  cv.onpointermove = (e) => { if (e.buttons & 1) go(e); };
}
