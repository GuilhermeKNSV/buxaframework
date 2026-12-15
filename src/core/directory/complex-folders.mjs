/**
 * Complex folders (owner 2026-12-14, Buxa settings → Advanced). Pure. The open folder panels of one directory, first
 * next to the sidebar: opening a folder adds a panel without closing its siblings; closing one also closes the
 * folders opened inside it. parentOf(id) → the folder's parent id | null.
 */
const inside = (id, root, parentOf) => {
  for (let p = parentOf(id), n = 0; p && n < 50; p = parentOf(p), n++) if (p === root) return true;
  return false;
};

/** Open folderId from depth (0 = the sidebar, n = from the n-th panel); open already → closed with what is inside. */
export function openPanels(open, folderId, depth, parentOf) {
  if (open.includes(folderId)) return closePanel(open, folderId, parentOf);
  const at = Math.max(0, Math.min(open.length, depth));
  // Right after the panel it was opened from, after that panel's other open subfolders.
  let i = at;
  const from = at > 0 ? open[at - 1] : null;
  while (from && i < open.length && inside(open[i], from, parentOf)) i++;
  return depth === 0 ? [...open, folderId] : [...open.slice(0, i), folderId, ...open.slice(i)];
}

export function closePanel(open, folderId, parentOf) {
  return open.filter((id) => id !== folderId && !inside(id, folderId, parentOf));
}
