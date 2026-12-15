/**
 * Colour maths for Buxa's colour picker (owner 2026-12-12: colours are picked and shown as hex, never RGB). Pure.
 * h 0–360, s and v 0–1.
 */

/** "8b8f96" / "#8B8F96" / "#abc" / " #abc " → "#8b8f96"; anything else → null. */
export function parseHex(text) {
  const s = String(text ?? "").trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{6}$/.test(s)) return `#${s}`;
  if (/^[0-9a-f]{3}$/.test(s)) return `#${[...s].map((c) => c + c).join("")}`;
  return null;
}

export function hexToHsv(hex) {
  const h6 = parseHex(hex) ?? "#000000";
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(h6.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return { h, s: max ? d / max : 0, v: max };
}

export function hsvToHex({ h, s, v }) {
  const hh = ((Number(h) % 360) + 360) % 360;
  const ss = clamp01(s);
  const vv = clamp01(v);
  const f = (n) => {
    const k = (n + hh / 60) % 6;
    return vv - vv * ss * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return `#${[f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("")}`;
}

const clamp01 = (x) => Math.min(1, Math.max(0, Number(x) || 0));
