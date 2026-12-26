import { TEXT_PX } from "../../core/trees/build.mjs";

/**
 * The words of the skill tree drawing (board 134): a group's name inside its corner and its rule under it, a node's name
 * and what it gives, free words on the board, and the small face row of who learned a node. Each takes the 2D context
 * and screen numbers; nothing here keeps state.
 */
const DISPLAY = '"Barlow Condensed", "Barlow", sans-serif';
const SANS = '"Barlow", sans-serif';

const cuts = new Map();
/** The text cut with "…" to a width (kept, since the canvas asks every frame). */
export function fitText(ctx, text, max) {
  const k = `${ctx.font}|${Math.round(max)}|${text}`;
  const had = cuts.get(k);
  if (had !== undefined) return had;
  let out = text;
  if (ctx.measureText(out).width > max) {
    let n = Math.max(1, Math.floor((text.length * max) / ctx.measureText(text).width));
    while (n > 1 && ctx.measureText(`${text.slice(0, n)}…`).width > max) n -= 1;
    out = `${text.slice(0, n).trimEnd()}…`;
  }
  if (cuts.size > 4000) cuts.clear();
  cuts.set(k, out);
  return out;
}

/** A hex colour moved toward white (amount 0–1). */
export function lighten(hex, amount) {
  const n = Number.parseInt(String(hex).slice(1), 16);
  if (!Number.isFinite(n)) return "#e6e9f0";
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * amount));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/** The frame of a group: soft fill, thin edge, its name inside the top left corner, its rule in a bar under it. */
export function paintGroupFrame(ctx, g, { x, y, w, h, s, rule = "" }) {
  ctx.save();
  const fill = ctx.createLinearGradient(0, y, 0, y + h);
  fill.addColorStop(0, `${g.color}26`);
  fill.addColorStop(1, `${g.color}0a`);
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = `${g.color}99`;
  ctx.lineWidth = Math.max(1, Math.min(1.5, 1.5 * s));
  ctx.strokeRect(x, y, w, h);
  if (g.name && w > 40) {
    const size = Math.max(11, Math.min(26, 18 * s));
    ctx.font = `700 ${size}px ${DISPLAY}`;
    ctx.fillStyle = lighten(g.color, 0.45);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.shadowColor = "#000000";
    ctx.shadowBlur = 4;
    ctx.fillText(fitText(ctx, g.name, w - size), x + size * 0.55, y + size * 0.45);
    ctx.shadowBlur = 0;
  }
  if (rule && s > 0.28) {
    const size = Math.max(10, Math.min(14, 12.5 * s));
    const bar = size + 9;
    ctx.fillStyle = "#0b0a15";
    ctx.fillRect(x, y + h, w, bar);
    ctx.fillStyle = `${g.color}2e`;
    ctx.fillRect(x, y + h, w, bar);
    ctx.strokeRect(x, y + h, w, bar);
    ctx.font = `600 ${size}px ${SANS}`;
    ctx.fillStyle = "#e6e9f0";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(fitText(ctx, rule, w - 10), x + w / 2, y + h + bar / 2 + 0.5);
  }
  ctx.restore();
}

/** A node's name and, under it, what it gives. top: the screen y under the node. → the height used. */
export function paintNodeWords(ctx, { x, top, s, name, gives, color, dim = false }) {
  if (s < 0.45 || (!name && !gives)) return 0;
  const size = Math.max(9.5, Math.min(14, 12 * s + 0.5));
  const max = Math.max(56, 104 * s);
  const line = size + 2.5;
  let y = top;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const put = (text, font, fill) => {
    ctx.font = font;
    const t = fitText(ctx, text, max);
    const tw = ctx.measureText(t).width;
    ctx.fillStyle = "rgba(11,10,21,.82)";
    ctx.fillRect(x - tw / 2 - 3, y - 1, tw + 6, line);
    ctx.fillStyle = fill;
    ctx.fillText(t, x, y);
    y += line;
  };
  if (name) put(name, `600 ${size}px ${SANS}`, dim ? "#8b95a8" : "#ffffff");
  if (gives && s >= 0.55) put(gives, `500 ${size - 0.5}px ${SANS}`, dim ? "#6b7488" : lighten(color, 0.5));
  ctx.restore();
  return y - top;
}

/** Free words on the board. */
export function paintWords(ctx, t, { x, y, s, picked = false }) {
  const size = TEXT_PX[t.size] * s;
  if (size < 5) return;
  ctx.save();
  ctx.font = `700 ${size}px ${DISPLAY}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "#000000";
  ctx.shadowBlur = 6;
  ctx.fillStyle = t.color;
  ctx.fillText(t.text, x, y);
  if (picked) {
    const w = ctx.measureText(t.text).width + 14;
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#ffffff";
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(x - w / 2, y - size * 0.65, w, size * 1.3);
  }
  ctx.restore();
}

/** Round faces over a node (who learned it), with their rank when the node has several. faces: [{ im, rank, on }] */
export function paintFaces(ctx, { x, bottom, s, faces }) {
  const size = Math.max(14, Math.min(30, 26 * s));
  const step = size * 0.72;
  const list = faces.slice(0, 5);
  let fx = x - ((list.length - 1) * step) / 2;
  ctx.save();
  for (const f of list) {
    const cy = bottom - size / 2;
    ctx.beginPath();
    ctx.arc(fx, cy, size / 2, 0, Math.PI * 2);
    ctx.fillStyle = "#14171f";
    ctx.fill();
    if (f.im) { ctx.save(); ctx.clip(); ctx.drawImage(f.im, fx - size / 2, cy - size / 2, size, size); ctx.restore(); }
    ctx.strokeStyle = f.on ? "#ffffff" : "#d9b25a";
    ctx.lineWidth = f.on ? 2.5 : 1.5;
    ctx.stroke();
    if (f.rank && size > 16) {
      ctx.font = `700 ${Math.round(size * 0.4)}px ${SANS}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#05060c";
      ctx.fillRect(fx + size * 0.12, cy + size * 0.14, size * 0.42, size * 0.42);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(String(f.rank), fx + size * 0.33, cy + size * 0.36);
    }
    fx += step;
  }
  if (faces.length > list.length) {
    ctx.font = `700 ${Math.round(size * 0.45)}px ${SANS}`;
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#e6e9f0";
    ctx.fillText(`+${faces.length - list.length}`, fx, bottom - size / 2);
  }
  ctx.restore();
}
