import { esc } from "../../core/html.mjs";

/**
 * The controls the shop, the GM drawer and the playlists share (styles/components/kit.css). HTML only: the window
 * listens for `data-set` (a choice, with data-value), `data-flip` (a switch), `data-step` (- / +, with data-by) and
 * `data-num` (a typed number). Give the root the class "bxf-k".
 */
/** One choice out of a few; the marker slides. opts: [[value, label]] */
export function seg(name, opts, value, { label = "" } = {}) {
  const i = Math.max(0, opts.findIndex(([v]) => v === value));
  return `<div class="bxf-k-seg" role="radiogroup"${label ? ` aria-label="${esc(label)}"` : ""} style="--n:${opts.length};--i:${i}">${opts.map(([v, text]) => `<button type="button" role="radio" aria-checked="${v === value}" data-set="${esc(name)}" data-value="${esc(v)}">${esc(text)}</button>`).join("")}</div>`;
}
/** An on / off switch with its text; the whole row is the target. */
export const flip = (name, on, label, more = "") => `<button type="button" class="bxf-k-flip" role="switch" aria-checked="${on === true}" data-flip="${esc(name)}"${more}><span>${esc(label)}</span><i aria-hidden="true"></i></button>`;
/** − number +. The number can be typed. */
export const step = (name, value, { min = 0, max = 9999, label = "", unit = "", by = 1, more = "", empty = "" } = {}) => `<div class="bxf-k-step"${more}><button type="button" data-step="${esc(name)}" data-by="${-by}" aria-label="−"${value !== null && value <= min ? " disabled" : ""}><i class="fa-solid fa-minus" aria-hidden="true"></i></button><input type="text" inputmode="numeric" data-num="${esc(name)}" data-min="${min}" data-max="${max}"${by < 1 ? ` data-unit="${by}"` : ""} value="${value ?? ""}" placeholder="${esc(empty)}" aria-label="${esc(label)}">${unit ? `<span>${esc(unit)}</span>` : ""}<button type="button" data-step="${esc(name)}" data-by="${by}" aria-label="+"${value !== null && value >= max ? " disabled" : ""}><i class="fa-solid fa-plus" aria-hidden="true"></i></button></div>`;
export const btn = (act, label, { kind = "", more = "", disabled = false } = {}) => `<button type="button" class="bxf-k-btn${kind ? ` ${kind}` : ""}" data-act="${esc(act)}"${more}${disabled ? " disabled" : ""}>${esc(label)}</button>`;
/** A currency's picture; the plain white svg icons take the currency's colour, and no picture draws a round coin. */
export const coin = (c) => (/\.svg($|\?)/i.test(c.img ?? "") ? `<i class="bxf-coin is-cut" style="--coin:${esc(c.color ?? "var(--bxf-accent)")};mask-image:url(&quot;${esc(encodeURI(decodeURI(c.img)))}&quot;)"></i>`
  : c.img ? `<img class="bxf-coin" src="${esc(c.img)}" alt="">` : `<i class="bxf-coin" style="--coin:${esc(c.color ?? "var(--bxf-accent)")}"></i>`);
export const cross = (act, label, more = "") => `<button type="button" class="bxf-k-x" data-act="${esc(act)}" aria-label="${esc(label)}"${more}><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>`;
export const find = (value, label) => `<label class="bxf-k-find"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" data-find value="${esc(value)}" placeholder="${esc(label)}" aria-label="${esc(label)}"></label>`;

/** A typed or stepped number, kept inside the field's own limits. → number | null (nothing usable) */
export function numberOf(input, by = 0) {
  const lo = Number(input.dataset.min);
  const hi = Number(input.dataset.max);
  const unit = Number(input.dataset.unit) || 1;
  const n = Math.round(Number(String(input.value).replace(",", ".")) / unit) * unit;
  if (String(input.value).trim() === "" || !Number.isFinite(n)) return by > 0 ? Math.max(lo, by) : null;
  return Math.min(hi, Math.max(lo, n + by));
}
