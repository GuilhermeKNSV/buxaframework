/**
 * Small HTML pieces of the tree editor that carry names people typed (actors, trees): always escaped. DOM free.
 * i18n: { L(key), F(key, data) }
 */
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** "Previewing as Aria ✕" chip content. */
export const previewChipHtml = (who, { L, F }) => `<span>${F("BUXA.TreeEd.PreviewingAs", { name: esc(who.name) })}</span><button type="button" data-te="unpreview" aria-label="${esc(L("BUXA.TreeEd.StopPreview"))}"><i class="fa-solid fa-xmark" inert></i></button>`;

/** Import a .json tree over the draft? */
export const importAskHtml = (name, F) => `<p>${F("BUXA.TreeEd.ImportAsk", { name: esc(name) })}</p>`;

/** Who loses learned nodes when the tree is saved. lost: [{ name, nodes }] */
export const lostAskHtml = (lost, F) => `<p>${F("BUXA.TreeEd.LostAsk", { who: lost.map((x) => `${esc(x.name)} (${Number(x.nodes) || 0})`).join(", ") })}</p>`;
