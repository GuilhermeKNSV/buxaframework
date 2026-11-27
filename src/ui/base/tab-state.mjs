/**
 * Remembers the active tab per window key and group for the session, so a re-render or a
 * reopen never drops the user back to the first tab (legacy "flash back to Basic").
 */
export function createTabMemory() {
  const memory = new Map();
  return {
    get: (key, group, fallback) => memory.get(key)?.[group] ?? fallback,
    set(key, group, tab) {
      memory.set(key, { ...(memory.get(key) ?? {}), [group]: tab });
    }
  };
}

/**
 * Marks the remembered tab active inside `root`. Markup contract:
 *   <nav class="bxf-tabs" data-bxf-tab-group="main">
 *     <button class="bxf-tab" data-bxf-tab="basic">…</button>
 *   <section class="bxf-tab-panel" data-bxf-tab-group="main" data-bxf-tab="basic">…</section>
 * The first tab of a group is the default.
 */
export function applyTabs(root, memory, key) {
  for (const nav of root.querySelectorAll("nav[data-bxf-tab-group]")) {
    const group = nav.dataset.bxfTabGroup;
    const tabs = [...nav.querySelectorAll("[data-bxf-tab]")];
    if (!tabs.length) continue;
    const ids = tabs.map((t) => t.dataset.bxfTab);
    let active = memory.get(key, group, ids[0]);
    if (!ids.includes(active)) active = ids[0];
    for (const el of root.querySelectorAll(`[data-bxf-tab-group="${group}"] [data-bxf-tab], [data-bxf-tab-group="${group}"][data-bxf-tab]`)) {
      // A panel may also stand for other tabs (data-bxf-tab-also, board 84: Dice/Bonuses/Stacks/Powers share one).
      const on = el.dataset.bxfTab === active || (!el.matches("[role=tab]") && (el.dataset.bxfTabAlso ?? "").split(" ").includes(active));
      el.classList.toggle("is-active", on);
      if (el.matches("[role=tab]")) el.setAttribute("aria-selected", String(on));
    }
  }
}

/** Delegated click handler: finds the tab with closest(), so clicks on inner spans work. */
export function handleTabClick(event, root, memory, key) {
  const tab = event.target.closest?.("nav[data-bxf-tab-group] [data-bxf-tab]");
  if (!tab || !root.contains(tab)) return false;
  const group = tab.closest("nav[data-bxf-tab-group]").dataset.bxfTabGroup;
  memory.set(key, group, tab.dataset.bxfTab);
  applyTabs(root, memory, key);
  return true;
}
