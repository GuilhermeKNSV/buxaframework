/**
 * Per-browser sheet memory (spec sheets R7, R42, R51; decision E7): attribute order, locks,
 * open rows. Keyed "world:user:actor", capped at 750 entries (oldest dropped). Never blocks
 * other sheets: each set() is one small client-setting write.
 */
export const UI_STATE_LIMIT = 750;

export function createUiState({ registry, now = () => Date.now() }) {
  const read = () => registry.get("sheetUi").entries ?? {};

  function get(key) {
    const e = read()[key];
    return e ? { order: e.order ?? [], locked: e.locked ?? [], open: e.open ?? [] } : { order: [], locked: [], open: [] };
  }

  async function set(key, patch) {
    const entries = { ...read() };
    entries[key] = { ...(entries[key] ?? {}), ...patch, updatedAt: now() };
    const keys = Object.keys(entries);
    if (keys.length > UI_STATE_LIMIT) {
      keys.sort((a, b) => (entries[a].updatedAt ?? 0) - (entries[b].updatedAt ?? 0));
      for (const k of keys.slice(0, keys.length - UI_STATE_LIMIT)) delete entries[k];
    }
    return registry.set("sheetUi", { entries });
  }

  /** Forget an actor everywhere (actor deleted, foundation R61 / sheets R53). */
  async function forgetActor(uuid) {
    const entries = { ...read() };
    let changed = false;
    for (const k of Object.keys(entries)) if (k.endsWith(`:${uuid}`)) { delete entries[k]; changed = true; }
    return changed ? registry.set("sheetUi", { entries }) : { ok: true, changed: false };
  }

  return { get, set, forgetActor };
}
