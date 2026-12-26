import { readTree } from "../../core/trees/tree.mjs";

/**
 * A tree's unsaved changes, kept on this computer until they are saved or discarded (board 134): closing the window, a
 * reload or a crash loses nothing. One draft per world and tree.
 * deps: { env } → { load(treeId) → tree | null, keep(treeId, tree), drop(treeId) }
 */
export function createDraftStore({ env }) {
  const key = (id) => `bxf-tree-draft:${env.game.world?.id ?? ""}:${id}`;
  return {
    load(id) { try { const raw = env.localStorage?.getItem(key(id)); return raw ? readTree(JSON.parse(raw)) : null; } catch { return null; } },
    keep(id, tree) { try { env.localStorage?.setItem(key(id), JSON.stringify(tree)); return true; } catch { return false; /* full or private: the draft lives in the window */ } },
    drop(id) { try { env.localStorage?.removeItem(key(id)); } catch { /* nothing kept */ } }
  };
}
