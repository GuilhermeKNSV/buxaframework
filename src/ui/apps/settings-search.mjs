/**
 * Search in the Buxa settings window (owner 2026-12-12: "my friend can't find anything"). Pure.
 * Every word typed must appear in the setting's name, hint or place (any order, any case, accents ignored); names
 * that start with the words come first, then names that hold them, then hints.
 */
const fold = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** index: [{ tab, page, key?, name, hint, crumb }] → the matches, best first (at most 40). */
export function searchSettings(index, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored = [];
  for (const e of index) {
    const name = fold(e.name);
    const all = `${name} ${fold(e.hint)} ${fold(e.crumb)}`;
    if (!words.every((w) => all.includes(w))) continue;
    const score = name.startsWith(words[0]) ? 0 : words.every((w) => name.includes(w)) ? 1 : 2;
    scored.push({ e, score: score + (e.key ? 0 : 0.5) });
  }
  return scored.sort((a, b) => a.score - b.score).slice(0, 40).map((s) => s.e);
}

/** The list the left side shows while searching: a button per match, its place under its name. */
export function hitsHtml(hits, { page, key, none, count }) {
  if (!hits.length) return `<p class="bxf-set__none">${esc(none)}</p>`;
  const items = hits.map((h) => {
    const on = h.page === page && (h.key ?? null) === (key ?? null) ? " is-active" : "";
    return `<button type="button" class="bxf-set__hit${on}" data-action="bxfHit" data-page="${esc(h.page)}" data-key="${esc(h.key ?? "")}">`
      + `<span class="bxf-set__hitname">${esc(h.name)}</span><span class="bxf-set__hitcrumb">${esc(h.crumb)}</span></button>`;
  });
  return `<p class="bxf-set__count">${esc(count)}</p>${items.join("")}`;
}
