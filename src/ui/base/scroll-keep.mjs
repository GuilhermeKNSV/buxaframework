/**
 * Scroll positions that survive redraws and moves (owner 2026-11-09 and 2026-12-13: "it resets the ui to the top every
 * time I change an option"). Every scrolled box inside a window is remembered, not only marked panels. DOM only.
 *
 * A box is known by its tab (data-bxf-tab-group + data-bxf-tab), its own key (data-bxf-keep-scroll="…"), or else
 * by where it sits under the root (tag, id, first class and place among like siblings). Restoring puts each box back
 * where it was; a box that is new or now too short stays where the browser put it.
 */
const step = (el) => {
  if (el.dataset?.bxfTab && el.dataset.bxfTabGroup) return `tab:${el.dataset.bxfTabGroup}:${el.dataset.bxfTab}`;
  if (el.dataset?.bxfKeepScroll) return `keep:${el.dataset.bxfKeepScroll}`;
  const cls = el.classList?.[0] ?? "";
  const like = (s) => s.tagName === el.tagName && (s.classList?.[0] ?? "") === cls;
  const sibs = el.parentElement ? [...el.parentElement.children].filter(like) : [el];
  return `${el.tagName}${el.id ? `#${el.id}` : ""}.${cls}:${sibs.indexOf(el)}`;
};

/** Where a box sits under the root. */
export function scrollKey(el, root) {
  const parts = [];
  for (let n = el; n && n !== root; n = n.parentElement) {
    const s = step(n);
    parts.push(s);
    if (s.startsWith("tab:") || s.startsWith("keep:")) break; // a named box is known by its name alone
  }
  return parts.reverse().join(">");
}

/** Every scrolled box under the root (and the root). → Map key → [top, left] */
export function readScroll(root) {
  const out = new Map();
  if (!root?.querySelectorAll) return out;
  for (const el of [root, ...root.querySelectorAll("*")]) {
    if (el.scrollTop > 0 || el.scrollLeft > 0) out.set(el === root ? "" : scrollKey(el, root), [el.scrollTop, el.scrollLeft]);
  }
  return out;
}

/** Puts the remembered boxes back. */
export function putScroll(root, saved) {
  if (!root?.querySelectorAll || !saved?.size) return;
  const want = new Map(saved);
  if (want.has("")) { [root.scrollTop, root.scrollLeft] = want.get(""); want.delete(""); }
  if (!want.size) return;
  for (const el of root.querySelectorAll("*")) {
    const pos = want.get(scrollKey(el, root));
    if (!pos) continue;
    el.scrollTop = pos[0]; el.scrollLeft = pos[1];
  }
}
