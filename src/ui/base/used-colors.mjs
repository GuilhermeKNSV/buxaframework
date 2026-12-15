/**
 * "Used" in the colour popover (owner 2026-12-12): every colour showing in the current window (rarity, text colours,
 * attribute colours, picked colours…), most used first, so one is easy to reuse.
 * Painted text ({c:#…}) and colour inputs count as they are; for everything else the shown colours are read, leaving
 * out greys and the window's own accent (the theme, not a choice).
 */
const USED_MAX = 16;
const USED_MARK = /\{c:(#[0-9a-fA-F]{6})\}/g;
const usedHex2 = (n) => Math.round(n).toString(16).padStart(2, "0");

/** "rgb(…)" / "rgba(…)" / "#abc" / "#aabbcc" → "#aabbcc", or null (transparent, faint or not a colour). */
export function toHex(css) {
  const s = String(css ?? "").trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${[...s.slice(1)].map((c) => c + c).join("")}`;
  // Mixed colours (color-mix) come back as "color(srgb r g b / a)", each part 0-1.
  const c = /^color\(srgb\s+([\d.e-]+)\s+([\d.e-]+)\s+([\d.e-]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(s);
  if (c) {
    const a = c[4] === undefined ? 1 : c[4].endsWith("%") ? Number(c[4].slice(0, -1)) / 100 : Number(c[4]);
    if (!(a >= 0.6)) return null;
    const part = (x) => usedHex2(Math.min(1, Math.max(0, Number(x))) * 255);
    return `#${part(c[1])}${part(c[2])}${part(c[3])}`;
  }
  const m = /^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(s);
  if (!m) return null;
  const a = m[4] === undefined ? 1 : m[4].endsWith("%") ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
  if (!(a >= 0.6)) return null;
  return `#${usedHex2(m[1])}${usedHex2(m[2])}${usedHex2(m[3])}`;
}

/** The colours written inside a CSS value (gradients): "rgb(…)", "rgba(…)", "color(srgb …)". */
export const colorsIn = (css) => (!css || css === "none" ? [] : String(css).match(/rgba?\([^)]*\)|color\(srgb[^)]*\)/g) ?? []);

/** Colourful enough to be someone's choice: the theme's blue-greys, near-black and near-white are not. */
export function isColourful(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  return max >= 0.25 && max - Math.min(r, g, b) >= 0.22;
}

/** Two colours a person would call the same. */
const near = (x, y) => [1, 3, 5].reduce((d, i) => d + Math.abs(parseInt(x.slice(i, i + 2), 16) - parseInt(y.slice(i, i + 2), 16)), 0) < 30;

/** The colours in a window, most used first. win: the window element; env: { getComputedStyle } */
export function usedColors(win, env = globalThis) {
  if (!win) return [];
  const count = new Map();
  const add = (hex, n = 1) => { if (hex) count.set(hex, (count.get(hex) ?? 0) + n); };
  // Chosen colours count double: they are surely someone's choice.
  for (const box of win.querySelectorAll("textarea[data-rich]")) for (const m of box.value.matchAll(USED_MARK)) add(m[1].toLowerCase(), 2);
  for (const inp of win.querySelectorAll("input[type=color]:not([data-wt-own])")) add(toHex(inp.value), 2);
  const style = env.getComputedStyle?.bind(env);
  if (style) {
    const accent = toHex(style(win).getPropertyValue("--bxf-accent"));
    const els = win.querySelector?.(".window-content") ? win.querySelectorAll(".window-content *") : win.querySelectorAll("*");
    for (let i = 0; i < els.length && i < 2500; i++) {
      const el = els[i];
      if (el.closest("[data-wt-pop], [data-wt-bar]")) continue;
      const cs = style(el);
      // Text, borders, fills, SVG icons, and the solid colours inside gradients (rarity bars and lines).
      for (const v of [cs.color, cs.borderLeftColor, cs.borderTopColor, cs.backgroundColor, cs.fill, cs.stroke, ...colorsIn(cs.backgroundImage)]) {
        const h = toHex(v);
        if (h && h !== accent && isColourful(h)) add(h);
      }
    }
  }
  const out = [];
  for (const [c] of [...count.entries()].sort((a, b) => b[1] - a[1])) if (!out.some((o) => near(o, c)) && out.push(c) >= USED_MAX) break;
  return out;
}
