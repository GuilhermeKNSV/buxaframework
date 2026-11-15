import { MODULE_ID } from "../../data/module.mjs";
import { createTrees } from "../../services/trees.mjs";
import { createTreesTabClass, registerTreesTab } from "./trees-tab.mjs";
import { createTreeConfigClass } from "./tree-config.mjs";

/**
 * Skill trees (board 59, owner 2026-11-14), wired at init: the service (trees on JournalEntry documents in a Buxa
 * folder that the Journal sidebar hides), the Skill Trees sidebar tab and its windows.
 * deps: { env, gateway, BuxaAppMixin, levelOf(actor) } → { trees, open }
 */
export function setupTrees({ env, gateway, BuxaAppMixin, levelOf }) {
  const L = (k) => env.game.i18n.localize(k);
  const isFolder = (f) => f?.getFlag?.(MODULE_ID, "treesFolder") === true;
  async function folder() {
    const found = env.game.folders.find((f) => f.type === "JournalEntry" && isFolder(f));
    return found ?? env.getDocumentClass("Folder").create({ name: L("BUXA.Tree.FolderName"), type: "JournalEntry", flags: { [MODULE_ID]: { treesFolder: true } } });
  }
  const trees = createTrees({
    gateway,
    docs: {
      all: () => (env.game.journal ? [...env.game.journal].filter((j) => j._source?.flags?.[MODULE_ID]?.tree) : []),
      create: async (data) => env.getDocumentClass("JournalEntry").create({ ...data, folder: (await folder())?.id ?? null, ownership: { default: 1 } }),
      remove: (doc) => doc.delete(),
      actor: (id) => env.game.actors?.get(id) ?? null
    },
    levelOf,
    hasItem: (actor, uuid) => [...(actor?.items ?? [])].some((i) => i.uuid === uuid || i._source?.flags?.[MODULE_ID]?.origin === uuid || i._source?._stats?.compendiumSource === uuid),
    isGM: () => env.game.user?.isGM === true
  });

  const TreeConfig = createTreeConfigClass(env.foundry.applications, BuxaAppMixin, { env, trees });
  const open = {
    settings: (id) => TreeConfig.open(id, "settings"),
    assign: (id) => TreeConfig.open(id, "assign"),
    // The editor arrives in phase 3; until then Edit opens the settings.
    editor: (id) => TreeConfig.open(id, "settings")
  };
  registerTreesTab(env, createTreesTabClass({ env, trees, open }));
  // The trees' folder stays out of the Journal sidebar.
  env.Hooks.on("renderJournalDirectory", (_app, html) => {
    const root = html instanceof HTMLElement ? html : html?.[0];
    for (const f of env.game.folders.filter((x) => x.type === "JournalEntry" && isFolder(x))) root?.querySelector(`[data-folder-id="${f.id}"]`)?.classList.add("bxf-hidden-folder");
  });
  return { trees, open };
}
