import { esc } from "../../core/html.mjs";
/**
 * Search in the Buxa settings window (owner 2026-12-12: "my friend can't find anything"). Pure.
 * Every word typed must appear in the setting's name, hint or place (any order, any case, accents ignored); names
 * that start with the words come first, then names that hold them, then hints.
 */
const fold = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** index: [{ page, sec, key?, text?, name, hint, crumb }] → the matches, best first (at most 40). */
export function searchSettings(index, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored = [];
  for (const e of index) {
    const name = fold(e.name);
    const all = `${name} ${fold(e.hint)} ${fold(e.crumb)}`;
    if (!words.every((w) => all.includes(w))) continue;
    const score = name.startsWith(words[0]) ? 0 : words.every((w) => name.includes(w)) ? 1 : 2;
    scored.push({ e, score: score + (e.key || e.text ? 0 : 0.5) });
  }
  return scored.sort((a, b) => a.score - b.score).slice(0, 40).map((s) => s.e);
}

/** The list the left side shows while searching: a button per match, its place under its name. */
export function hitsHtml(hits, { on = null, none, count }) {
  if (!hits.length) return `<p class="bxf-set__none">${esc(none)}</p>`;
  const items = hits.map((h, i) => `<button type="button" class="bxf-set__hit${i === on ? " is-active" : ""}" data-action="bxfHit" data-hit="${i}">`
    + `<b>${esc(h.name)}</b>${h.crumb ? `<span>${esc(h.crumb)}</span>` : ""}</button>`);
  return `<p class="bxf-set__count">${esc(count)}</p>${items.join("")}`;
}
