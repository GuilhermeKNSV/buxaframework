import { nodeIcon, nodeStatText, treeIconsOn } from "../base/gives.mjs";
import { nodeColor, SIZE_PX } from "../../core/trees/tree.mjs"; import { treeBox, clampView } from "./canvas-bounds.mjs";
import { paintGroupFrame, paintNodeWords, paintWords, lighten } from "./canvas-words.mjs";
/**
 * The skill tree drawing (board 59, owner 2026-11-14): one <canvas>, so very big trees (thousands of nodes) stay fast.
 * - Pan (drag), zoom (wheel, around the pointer), fit, focus a node.
 * - Only what is on screen is drawn (a grid index of the nodes); far out, nodes are plain dots and pictures are skipped.
 * - Looks: "framed" (group frames with names) and "stars" (round glow on a star field).
 * - States: learned (full colour, glow), can (dashed ring that pulses), locked (grey), hidden shape (dashed "?").
 * World units: a small node is 44 wide, a big one 64 (the editor places nodes in the same units).
 *
 * Editing (phase 3): `editing` shows a grid; onPointerDown(e, id, [wx, wy]) → true takes the press (the canvas does not
 * pan); onContext / onDouble for right-click and double-click; decorate(ctx, api) draws over the tree (selection,
 * the line being dragged, the selection box).
 * createTreeCanvas(host, { onHover(id, x, y), onClick(id), onView(view), editing, onPointerDown, onContext, onDouble, decorate }) →
 *   { set({ tree, states, look }), fit(), focus(id), view, setView(v), highlight(ids), select(ids), reindex(), hitAt(cx, cy),
 *     worldAt(cx, cy), screenOf(x, y), destroy() }
 */
const SIZE = SIZE_PX;
const CELL = 256;
const MIN = 0.06;
const MAX = 3;

export function createTreeCanvas(host, { onHover = () => {}, onClick = () => {}, onView = () => {}, reduced = () => false, editing = false, onPointerDown = null, onContext = null, onDouble = null, decorate = null, bounded = false, say = null } = {}) {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  const canvas = doc.createElement("canvas");
  canvas.className = "bxf-tcv__canvas";
  canvas.setAttribute("aria-hidden", "true");
  host.append(canvas);
  const ctx = canvas.getContext("2d");
  let data = null;
  let grid = new Map();
  let lit = new Set();
  let picked = new Set();
  let plan = new Set();
  let preview = new Set();
  let bursts = [];
  let view = { x: 0, y: 0, scale: 1 };
  let w = 0;
  let h = 0;
  let frame = 0;
  let hover = null;
  let anim = 0;
  let pendingFit = false;
  let text = null; // the picked words (editor)
  const images = new Map();
  const stars = Array.from({ length: 220 }, (_, i) => ({ x: (Math.sin(i * 12.9898) * 43758.5453) % 1, y: (Math.sin(i * 78.233) * 12543.123) % 1, r: (i % 7) / 7 }));

  const img = (src) => {
    if (!src) return null;
    let im = images.get(src);
    if (!im) { im = new win.Image(); im.onload = () => draw(); im.src = src; images.set(src, im); }
    return im.complete && im.naturalWidth ? im : null;
  };

  function index() {
    grid = new Map();
    for (const n of Object.values(data.tree.nodes)) {
      const k = `${Math.floor(n.x / CELL)},${Math.floor(n.y / CELL)}`;
      const l = grid.get(k);
      if (l) l.push(n); else grid.set(k, [n]);
    }
  }

  const toScreen = (x, y) => [(x - view.x) * view.scale + w / 2, (y - view.y) * view.scale + h / 2];
  const toWorld = (sx, sy) => [(sx - w / 2) / view.scale + view.x, (sy - h / 2) / view.scale + view.y];

  function visibleNodes(margin = 80) {
    const [x0, y0] = toWorld(-margin, -margin);
    const [x1, y1] = toWorld(w + margin, h + margin);
    const out = [];
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) {
      for (let cy = Math.floor(y0 / CELL); cy <= Math.floor(y1 / CELL); cy++) {
        for (const n of grid.get(`${cx},${cy}`) ?? []) if (n.x >= x0 && n.x <= x1 && n.y >= y0 && n.y <= y1) out.push(n);
      }
    }
    return { nodes: out, box: [x0, y0, x1, y1] };
  }

  const stateOf = (id) => data.states[id]?.state ?? "locked";
  const shown = (id) => { const s = data.states[id]; return !(s?.state === "hidden" && !s.show); };
  const colorOf = (n) => nodeColor(n, data.tree.color);

  function resize() {
    const r = host.getBoundingClientRect();
    const dpr = win.devicePixelRatio || 1;
    w = Math.max(1, r.width);
    h = Math.max(1, r.height);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // A tree drawn while its tab was hidden fits once it gets a size.
    if (pendingFit && w > 1 && h > 1) fit(...pendingFit); else draw();
  }

  function draw() {
    if (frame) return;
    frame = win.requestAnimationFrame(paint);
  }

  function paint(t = 0) {
    frame = 0;
    if (!data) return;
    const stars = data.look === "stars";
    ctx.clearRect(0, 0, w, h);
    const bg = ctx.createRadialGradient(w / 2, h * 0.4, 0, w / 2, h * 0.4, Math.max(w, h) * 0.8);
    bg.addColorStop(0, stars ? "#171a33" : "#16132a");
    bg.addColorStop(1, "#07080f");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    if (stars) paintStars();
    if (editing) paintGrid();
    const { nodes, box } = visibleNodes();
    const s = view.scale;
    paintArt(s);
    // Groups (framed look): glowing frames with their names on the top edge.
    if (!stars) for (const g of data.tree.groups) paintGroup(g, s);
    for (const t of data.tree.texts ?? []) { const [x, y] = toScreen(t.x, t.y); if (x > -400 && x < w + 400 && y > -60 && y < h + 60) paintWords(ctx, t, { x, y, s, picked: text === t.id }); }
    // Links: only those touching the screen.
    const ids = new Set(nodes.map((n) => n.id));
    ctx.lineCap = "round";
    let flowing = false;
    for (const l of data.tree.links) {
      const a = data.tree.nodes[l.a];
      const b = data.tree.nodes[l.b];
      if (!a || !b || !shown(a.id) || !shown(b.id)) continue;
      if (!ids.has(a.id) && !ids.has(b.id) && !crosses(a, b, box)) continue;
      if (l.or) paintOr(a, b, s); else if (paintLink(a, b, s, t, l)) flowing = true;
    }
    const detail = s * 44;
    let pulsing = false;
    for (const n of nodes) {
      if (!shown(n.id)) continue;
      if (paintNode(n, s, detail, t)) pulsing = true;
    }
    const bursting = paintBursts(t, s);
    if (decorate) decorate(ctx, { toScreen, toWorld, scale: view.scale, size: (n) => SIZE[n.size] * view.scale });
    // Pulse, flow and bursts only run while the canvas is on screen (a hidden tab or a closed sheet stops them).
    if ((pulsing || flowing || bursting) && !reduced() && !editing && canvas.isConnected && canvas.offsetParent !== null) { anim = win.requestAnimationFrame(paint); frame = anim; }
  }

  function paintGrid() {
    const step = 22 * view.scale;
    if (step < 7) return;
    const [wx, wy] = toWorld(0, 0);
    const ox = -((((wx % 22) + 22) % 22) * view.scale);
    const oy = -((((wy % 22) + 22) % 22) * view.scale);
    ctx.strokeStyle = "rgba(70,82,111,.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = ox; x < w; x += step) { ctx.moveTo(Math.round(x) + 0.5, 0); ctx.lineTo(Math.round(x) + 0.5, h); }
    for (let y = oy; y < h; y += step) { ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(w, Math.round(y) + 0.5); }
    ctx.stroke();
  }

  function paintStars() {
    for (const st of stars) {
      const x = ((((st.x - view.x * 0.00004) % 1) + 1) % 1) * w;
      const y = ((((st.y - view.y * 0.00004) % 1) + 1) % 1) * h;
      ctx.fillStyle = `rgba(255,255,255,${0.15 + st.r * 0.45})`;
      ctx.fillRect(x, y, 1 + (st.r > 0.8 ? 1 : 0), 1 + (st.r > 0.8 ? 1 : 0));
    }
  }

  function paintGroup(g, s) {
    const [x, y] = toScreen(g.x, g.y);
    const gw = g.w * s;
    const gh = g.h * s;
    if (x > w || y > h || x + gw < 0 || y + gh + 30 < 0) return;
    paintGroupFrame(ctx, g, { x, y, w: gw, h: gh, s, rule: say?.group(data.tree, g) ?? "" });
  }

  function crosses(a, b, [x0, y0, x1, y1]) {
    return !(Math.max(a.x, b.x) < x0 || Math.min(a.x, b.x) > x1 || Math.max(a.y, b.y) < y0 || Math.min(a.y, b.y) > y1);
  }

  /** Background art (board 60): the tree's picture behind everything, each group's inside its frame; faded. */
  function paintArt(s) {
    const art = (src, x0, y0, ww, hh, alpha) => {
      const im = img(src);
      if (!im) return;
      const [x, y] = toScreen(x0, y0);
      const k = Math.max((ww * s) / im.naturalWidth, (hh * s) / im.naturalHeight);
      const dw = im.naturalWidth * k;
      const dh = im.naturalHeight * k;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, ww * s, hh * s);
      ctx.clip();
      ctx.globalAlpha = alpha;
      ctx.drawImage(im, x + (ww * s - dw) / 2, y + (hh * s - dh) / 2, dw, dh);
      ctx.restore();
    };
    if (data.tree.bg) {
      const ns = Object.values(data.tree.nodes);
      if (ns.length) {
        let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
        for (const n of ns) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
        art(data.tree.bg, x0 - 200, y0 - 200, x1 - x0 + 400, y1 - y0 + 400, 0.32);
      }
    }
    for (const g of data.tree.groups) if (g.bg) art(g.bg, g.x, g.y, g.w, g.h, 0.28);
  }

  /** An exclusive choice: a red dotted line with a diamond in the middle. */
  function paintOr(a, b, s) {
    const [ax, ay] = toScreen(a.x, a.y);
    const [bx, by] = toScreen(b.x, b.y);
    ctx.save();
    ctx.strokeStyle = "#e07a7a";
    ctx.lineWidth = Math.max(1, 2 * s);
    ctx.setLineDash([3 * Math.max(0.6, s), 4 * Math.max(0.6, s)]);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    if (s > 0.15) {
      const k = Math.max(5, 8 * s);
      ctx.setLineDash([]);
      ctx.fillStyle = "#e07a7a";
      ctx.translate((ax + bx) / 2, (ay + by) / 2);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-k / 2, -k / 2, k, k);
    }
    ctx.restore();
  }

  /** The learn moment: a ring bursting out of the node and sparks, in its colour (about 0.9 s). */
  function paintBursts(t, s) {
    if (!bursts.length) return false;
    const now = win.performance.now();
    bursts = bursts.filter((b) => now - b.at < 900);
    for (const b of bursts) {
      const n = data.tree.nodes[b.id];
      if (!n) continue;
      const k = (now - b.at) / 900;
      const [x, y] = toScreen(n.x, n.y);
      const r = (SIZE[n.size] / 2) * s;
      const c = colorOf(n);
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = c;
      ctx.lineWidth = Math.max(1, 6 * (1 - k));
      ctx.shadowColor = c;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(x, y, r + k * 60 * Math.max(0.5, s), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + b.seed;
        const d = r + k * (40 + (i % 3) * 18) * Math.max(0.5, s);
        ctx.fillRect(x + Math.cos(a) * d - 1.5, y + Math.sin(a) * d - 1.5, 3, 3);
      }
      ctx.restore();
    }
    return bursts.length > 0;
  }

  /** → true when the line flows (asks for another frame). */
  function paintLink(a, b, s, t = 0, l = {}) {
    const wk = l.width === "thin" ? 0.6 : l.width === "thick" ? 1.7 : 1; // owner 2026-11-29: a line's own look
    const sa = stateOf(a.id);
    const sb = stateOf(b.id);
    const on = (st) => st === "learned" || st === "maxed";
    const [ax, ay] = toScreen(a.x, a.y);
    const [bx, by] = toScreen(b.x, b.y);
    let flows = false;
    ctx.save();
    if ((plan.has(b.id) && (plan.has(a.id) || on(sa))) || (plan.has(a.id) && (plan.has(b.id) || on(sb))) || (preview.has(b.id) && (preview.has(a.id) || on(sa))) || (preview.has(a.id) && (preview.has(b.id) || on(sb)))) {
      ctx.strokeStyle = "#d9b25a";
      ctx.lineWidth = Math.max(1.5, 3 * s);
      ctx.setLineDash([7 * Math.max(0.5, s), 5 * Math.max(0.5, s)]);
    } else if (on(sa) && on(sb)) {
      ctx.strokeStyle = l.color ?? colorOf(b);
      ctx.lineWidth = Math.max(1.5, 4 * s * wk);
      if (data.look === "stars" && s > 0.25) { ctx.shadowColor = colorOf(b); ctx.shadowBlur = 8; }
    } else if ((on(sa) && sb === "can") || (on(sb) && sa === "can")) {
      ctx.strokeStyle = l.color ?? "#8b95a8";
      ctx.lineWidth = Math.max(1, 3 * s * wk);
      ctx.setLineDash([6 * Math.max(0.5, s), 5 * Math.max(0.5, s)]);
    } else {
      ctx.strokeStyle = lit.size && (lit.has(a.id) || lit.has(b.id)) ? "#d9b25a" : l.color ?? "#2c3652";
      if (l.color && !(lit.size && (lit.has(a.id) || lit.has(b.id)))) ctx.globalAlpha = 0.6;
      ctx.lineWidth = Math.max(1, 3 * s * wk);
    }
    if (l.style && !ctx.getLineDash().length) ctx.setLineDash(l.style === "dashed" ? [10 * Math.max(0.5, s), 7 * Math.max(0.5, s)] : [0.1, 8 * Math.max(0.5, s) * wk]);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    // Learned lines carry a slow light (tree setting "flow").
    if (data.tree.flow !== false && !editing && on(sa) && on(sb) && s > 0.2 && !reduced()) {
      const len = Math.hypot(bx - ax, by - ay);
      const k = ((t / 2400) + ((a.x + b.y) % 97) / 97) % 1;
      ctx.setLineDash([]);
      ctx.shadowColor = "#ffffff";
      ctx.shadowBlur = 8;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ax + (bx - ax) * k, ay + (by - ay) * k, Math.max(1.5, 2.5 * s), 0, Math.PI * 2);
      ctx.fill();
      flows = len > 8;
    }
    ctx.restore();
    return flows;
  }

  /** → true when the node pulses (asks for another frame). */
  function paintNode(n, s, detail, t) {
    const st = data.states[n.id] ?? { state: "locked" };
    const size = SIZE[n.size] * s;
    const [x, y] = toScreen(n.x, n.y);
    const c = colorOf(n);
    const shape = data.look === "stars" ? "round" : n.shape;
    const round = shape === "round";
    const learned = st.state === "learned" || st.state === "maxed";
    // Far out: a dot.
    if (detail < 9) {
      ctx.fillStyle = learned ? c : st.state === "can" ? "#8b95a8" : st.state === "hidden" ? "#2c3652" : "#3a4258";
      const r = Math.max(1.5, size / 2);
      if (round) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); } else ctx.fillRect(x - r, y - r, r * 2, r * 2);
      if (lit.has(n.id)) { ctx.strokeStyle = "#d9b25a"; ctx.lineWidth = 2; ctx.strokeRect(x - r - 3, y - r - 3, r * 2 + 6, r * 2 + 6); }
      return false;
    }
    const half = size / 2;
    // Owner 2026-11-29: diamond and hexagon nodes too.
    const path = () => {
      ctx.beginPath();
      if (round) ctx.arc(x, y, half, 0, Math.PI * 2);
      else if (shape === "diamond") { ctx.moveTo(x, y - half * 1.15); ctx.lineTo(x + half * 1.15, y); ctx.lineTo(x, y + half * 1.15); ctx.lineTo(x - half * 1.15, y); ctx.closePath(); }
      else if (shape === "hex") { for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + (k * Math.PI) / 3; const px = x + half * 1.08 * Math.cos(a); const py = y + half * 1.08 * Math.sin(a); if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py); } ctx.closePath(); }
      else ctx.rect(x - half, y - half, size, size);
    };
    ctx.save();
    // Fill.
    const fill = ctx.createRadialGradient(x, y - half * 0.3, 0, x, y, half * 1.2);
    fill.addColorStop(0, st.state === "hidden" ? "#0b0e18" : mix(c, learned ? 0.5 : 0.18));
    fill.addColorStop(1, "#0b0e18");
    if (learned && detail > 16) { ctx.shadowColor = c; ctx.shadowBlur = Math.min(24, 18 * s); }
    path();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.shadowBlur = 0;
    // Picture (when close enough).
    // Board 75: with tree icons off, a stat node without its own picture shows what it gives as text (+2 STR).
    const words = st.state !== "hidden" && detail >= 14 && !n.img && !treeIconsOn() ? nodeStatText(n) : null;
    const pic = st.state !== "hidden" && detail >= 14 && !words ? img(nodeIcon(n)) : null;
    if (pic) {
      ctx.save();
      path();
      ctx.clip();
      if (!learned) ctx.filter = st.state === "can" ? "saturate(.55) brightness(.85)" : "grayscale(1) brightness(.5)";
      const pad = size * 0.08;
      ctx.drawImage(pic, x - half + pad, y - half + pad, size - pad * 2, size - pad * 2);
      ctx.restore();
    } else if (words) {
      ctx.save();
      if (!learned) ctx.globalAlpha = st.state === "can" ? 0.85 : 0.5;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#e6e9f0";
      ctx.font = `700 ${Math.round(half * 0.62)}px "Barlow Condensed", "Barlow", sans-serif`;
      ctx.fillText(words.value, x, y - half * 0.18, size * 0.86);
      ctx.fillStyle = words.color;
      ctx.font = `700 ${Math.round(half * 0.36)}px "Barlow", sans-serif`;
      ctx.fillText(words.short, x, y + half * 0.4, size * 0.86);
      ctx.restore();
    } else if (st.state === "hidden" && detail >= 14) {
      ctx.fillStyle = "#3a4258";
      ctx.font = `700 ${Math.round(half)}px "Barlow", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("?", x, y + 1);
    }
    // Border.
    path();
    ctx.lineWidth = Math.max(1, (SIZE[n.size] >= 64 ? 3 : 2) * Math.min(1.4, s));
    if (learned && detail >= 20) { const edge = ctx.createLinearGradient(x - half, y - half, x + half, y + half); edge.addColorStop(0, lighten(c, 0.55)); edge.addColorStop(0.45, c); edge.addColorStop(1, mix(c, 0.55)); ctx.strokeStyle = edge; } else ctx.strokeStyle = st.state === "hidden" ? "#3a4258" : learned || st.state === "can" ? c : "#3a4258";
    if (st.state === "can" || st.state === "hidden") ctx.setLineDash([5 * Math.max(0.6, s), 4 * Math.max(0.6, s)]);
    ctx.stroke();
    ctx.setLineDash([]);
    let pulsing = false;
    if (st.state === "can") {
      const p = reduced() ? 0.5 : (Math.sin(t / 380) + 1) / 2;
      ctx.globalAlpha = 0.25 + p * 0.45;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (round) ctx.arc(x, y, half + 4 + p * 3, 0, Math.PI * 2); else ctx.rect(x - half - 4 - p * 3, y - half - 4 - p * 3, size + 8 + p * 6, size + 8 + p * 6);
      ctx.stroke();
      ctx.globalAlpha = 1;
      pulsing = true;
    }
    if (plan.has(n.id) || preview.has(n.id)) {
      ctx.strokeStyle = "#d9b25a";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      if (round) { ctx.beginPath(); ctx.arc(x, y, half + 8, 0, Math.PI * 2); ctx.stroke(); } else ctx.strokeRect(x - half - 8, y - half - 8, size + 16, size + 16);
      ctx.setLineDash([]);
    }
    if (picked.has(n.id)) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(x - half - 7, y - half - 7, size + 14, size + 14);
      ctx.setLineDash([]);
    }
    if (hover === n.id || lit.has(n.id)) {
      ctx.strokeStyle = hover === n.id ? "#ffffff" : "#d9b25a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (round) ctx.arc(x, y, half + 6, 0, Math.PI * 2); else ctx.rect(x - half - 6, y - half - 6, size + 12, size + 12);
      ctx.stroke();
    }
    // Start mark and rank badge (when close enough).
    if (n.start && detail >= 18) {
      ctx.fillStyle = "#d9b25a";
      ctx.beginPath();
      ctx.moveTo(x, y - half - 14);
      ctx.lineTo(x - 5, y - half - 6);
      ctx.lineTo(x + 5, y - half - 6);
      ctx.fill();
    }
    if (st.max > 1 && st.state !== "hidden" && detail >= 22) {
      const label = editing ? `×${st.max}` : `${st.rank}/${st.max}`;
      ctx.font = `700 ${Math.max(10, Math.min(13, 11 * s + 2))}px "Barlow", sans-serif`;
      const tw = ctx.measureText(label).width + 8;
      const bx = x + half - tw + 8;
      const by = y + half - 6;
      ctx.fillStyle = "#07090f";
      ctx.fillRect(bx, by, tw, 16);
      ctx.strokeStyle = learned ? c : "#46526f";
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, by + 0.5, tw - 1, 15);
      ctx.fillStyle = "#e6e9f0";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, bx + tw / 2, by + 8.5);
    }
    ctx.restore();
    if (say && data.tree.names !== false && st.state !== "hidden") {
      const low = shape === "diamond" ? half * 1.15 : shape === "hex" ? half * 1.08 : half;
      paintNodeWords(ctx, { x, top: y + low + Math.max(5, 7 * s), s, name: n.label, gives: say.node(n), color: c, dim: !learned && st.state !== "can" });
    }
    return pulsing;
  }

  function hit(sx, sy) {
    const [x, y] = toWorld(sx, sy);
    const cx = Math.floor(x / CELL);
    const cy = Math.floor(y / CELL);
    let best = null;
    let bd = Infinity;
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cy - 1; j <= cy + 1; j++) {
      for (const n of grid.get(`${i},${j}`) ?? []) {
        if (!shown(n.id)) continue;
        const r = Math.max(SIZE[n.size] / 2, 6 / view.scale);
        const d = Math.hypot(n.x - x, n.y - y);
        if (d <= r + 4 / view.scale && d < bd) { best = n.id; bd = d; }
      }
    }
    return best;
  }

  // --- input -------------------------------------------------------------------------------------------------------
  let drag = null;
  const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  // Board 61 (editor): left-drag belongs to the editor (select, move, link); right-drag, middle-drag or Space + drag
  // move the view; a right-click that did not move opens the menu. Outside the editor a left-drag moves the view.
  let space = false;
  let cursor = "default"; // the editor's: a cross while a tool is held
  if (editing) {
    host.addEventListener("keydown", (e) => { if (editing && e.code === "Space" && !e.target.closest?.("input, textarea, select, button")) { e.preventDefault(); e.stopPropagation(); if (!space) { space = true; canvas.style.cursor = "grab"; } } });
    host.addEventListener("keyup", (e) => { if (e.code === "Space") { e.stopPropagation(); space = false; canvas.style.cursor = "default"; } });
    // Space let go while the focus was elsewhere (another window, a field): never stay in "pan" mode.
    host.addEventListener("focusout", (e) => { if (!host.contains(e.relatedTarget)) { space = false; canvas.style.cursor = "default"; } });
  }
  canvas.addEventListener("pointerdown", (e) => {
    const pan = editing ? e.button === 1 || e.button === 2 || (e.button === 0 && space) : e.button === 0 || e.button === 1 || (e.button === 2 && onContext);
    if (!pan && onPointerDown && e.button === 0) {
      const [sx, sy] = local(e);
      if (onPointerDown(e, hit(sx, sy), toWorld(sx, sy)) === true) return;
    }
    if (!pan) return;
    if (e.button === 1) e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false, button: e.button };
  });
  canvas.addEventListener("contextmenu", (e) => { if (onContext || editing) e.preventDefault(); });
  canvas.addEventListener("dblclick", (e) => { if (!onDouble) return; const [sx, sy] = local(e); onDouble(e, hit(sx, sy), toWorld(sx, sy)); });
  canvas.addEventListener("pointermove", (e) => {
    if (drag) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      if (drag.moved) { canvas.style.cursor = "grabbing"; view = bound({ ...view, x: drag.vx - dx / view.scale, y: drag.vy - dy / view.scale }); onHover(null); draw(); onView(view); return; }
    }
    const [sx, sy] = local(e);
    const id = hit(sx, sy);
    if (id !== hover) { hover = id; draw(); }
    canvas.style.cursor = id ? "pointer" : drag ? "grabbing" : editing ? (space ? "grab" : cursor) : "grab";
    onHover(id, e.clientX, e.clientY);
  });
  canvas.addEventListener("pointerup", (e) => {
    const was = drag;
    drag = null;
    if (!was || was.moved) return;
    const [sx, sy] = local(e);
    if (was.button === 2) onContext?.(e, hit(sx, sy), toWorld(sx, sy));
    else if (was.button === 0) onClick(hit(sx, sy), e.clientX, e.clientY, e);
  });
  canvas.addEventListener("pointercancel", () => { drag = null; });
  canvas.addEventListener("pointerleave", () => { if (!drag) { hover = null; onHover(null); draw(); } });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const [sx, sy] = local(e);
    const [wx, wy] = toWorld(sx, sy);
    const scale = Math.max(MIN, Math.min(MAX, view.scale * Math.exp(-e.deltaY * 0.0015)));
    view = bound({ scale, x: wx - (sx - w / 2) / scale, y: wy - (sy - h / 2) / scale });
    onHover(null);
    draw();
    onView(view);
  }, { passive: false });
  const ro = new win.ResizeObserver(() => resize());
  ro.observe(host);

  function fit(pad = 60, floor = MIN, foot = 0) { /* foot: a strip at the bottom to leave free (the editor's dock) */
    if (!data) return;
    if (w <= 1 || h <= 1) { pendingFit = [pad, floor, foot]; return; }
    pendingFit = false;
    const box = treeBox(data.tree, shown, data.look === "framed");
    if (!box) { view = { x: 0, y: 0, scale: 1 }; draw(); return; }
    const { x0, y0, x1, y1 } = box;
    const scale = Math.max(MIN, floor, Math.min(1, Math.min((w - pad * 2) / Math.max(1, x1 - x0 + 64), (h - foot - pad * 2) / Math.max(1, y1 - y0 + 64)))); // owner 2026-12-12: never past life size
    view = { scale, x: (x0 + x1) / 2, y: (y0 + y1) / 2 + foot / 2 / scale };
    draw();
    onView(view);
  }

  function bound(v) { /* the sheet keeps the tree on screen (owner 2026-12-12); the editor moves freely */ return bounded && data ? clampView(v, treeBox(data.tree, shown, data.look === "framed"), w, h) : v; }

  function focus(id, scale = Math.max(view.scale, 0.9)) {
    const n = data?.tree.nodes[id];
    if (!n) return;
    view = { scale, x: n.x, y: n.y };
    draw();
    onView(view);
  }

  resize();
  return {
    set(next) {
      const fresh = data?.tree !== next.tree;
      data = next;
      if (fresh) index();
      draw();
    },
    fit, focus,
    get view() { return view; },
    setView(v) { view = bound({ ...v }); draw(); onView(view); },
    highlight(ids) { lit = new Set(ids); draw(); },
    select(ids, words = null) { picked = new Set(ids); text = words; draw(); },
    /** The same drawing to edit on, or only to look at and click (Characters, Try it). */
    edit(on) { editing = on; draw(); },
    cursor(c) { cursor = c; canvas.style.cursor = c; },
    plan(ids) { plan = new Set(ids); draw(); },
    preview(ids) { const next = new Set(ids); if (next.size === preview.size && [...next].every((x) => preview.has(x))) return; preview = next; draw(); },
    celebrate(id) { if (reduced()) return; bursts.push({ id, at: win.performance.now(), seed: Math.random() * 6 }); draw(); },
    reindex() { if (data) index(); draw(); },
    hitAt(cx, cy) { const r = canvas.getBoundingClientRect(); return hit(cx - r.left, cy - r.top); },
    worldAt(cx, cy) { const r = canvas.getBoundingClientRect(); return toWorld(cx - r.left, cy - r.top); },
    screenOf: (x, y) => toScreen(x, y),
    el: canvas,
    redraw: draw,
    destroy() { ro.disconnect(); win.cancelAnimationFrame(frame); canvas.remove(); }
  };
}

/** A colour darkened toward the background (amount 0–1 of the colour kept). */
function mix(hex, amount) {
  const n = Number.parseInt(String(hex).slice(1), 16);
  if (!Number.isFinite(n)) return "#1a1f2e";
  const bg = [11, 14, 24];
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v, i) => Math.round(bg[i] + (v - bg[i]) * amount));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
