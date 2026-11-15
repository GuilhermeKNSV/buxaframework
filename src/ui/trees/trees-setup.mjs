import { MODULE_ID } from "../../data/module.mjs";
import { createTrees } from "../../services/trees.mjs";
import { createTreesTabClass, registerTreesTab } from "./trees-tab.mjs";
import { createTreeConfigClass } from "./tree-config.mjs";
import { createSheetTrees } from "./sheet-trees.mjs";
import { createTreeEditorClass } from "./tree-editor.mjs";
import { AuthorityRejection } from "../../services/authority.mjs";

/**
 * Skill trees (board 59, owner 2026-11-14), wired at init: the service (trees on JournalEntry documents in a Buxa
 * folder that the Journal sidebar hides), the Skill Trees sidebar tab and its windows.
 * Learning and refunding: on the player's own character directly; in a shared tree (stored on the Journal entry, which
 * players cannot write) through the active GM (authority relay), checked for the asking user.
 * deps: { env, gateway, authority, BuxaAppMixin, levelOf(actor), statLabel(target) } → { trees, open, sheetTab }
 */
export function setupTrees({ env, gateway, authority = null, BuxaAppMixin, levelOf, statLabel = null }) {
  // What a stat reward changes, in words: dnd5e's ability names, else the key.
  statLabel ??= (t) => targets().find((x) => x.value === `${t?.kind}:${t?.key}:${t?.field}`)?.label ?? t?.key ?? "";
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
  // What a stat reward can change: abilities (score, modifier), Buxa resources (max), HP max, damage reduction.
  const targets = () => {
    const out = [];
    for (const [key, a] of Object.entries(env.CONFIG.DND5E?.abilities ?? {})) {
      const name = env.game.i18n.localize(a.label ?? key);
      out.push({ value: `attribute:${key}:value`, label: name }, { value: `attribute:${key}:mod`, label: env.game.i18n.format("BUXA.TreeEd.Target.mod", { name }) });
    }
    out.push({ value: "resource:hp:max", label: L("BUXA.TreeEd.Target.hp") });
    for (const r of env.game.settings.get(MODULE_ID, "progression")?.resources ?? []) if (r?.id && r.id !== "hp") out.push({ value: `resource:${r.id}:max`, label: env.game.i18n.format("BUXA.TreeEd.Target.res", { name: r.label ?? r.id }) });
    out.push({ value: "other:damageReduction:value", label: L("BUXA.TreeEd.Target.dr") });
    return out;
  };
  const TreeEditor = createTreeEditorClass(env.foundry.applications, BuxaAppMixin, { env, trees, targets });
  const open = {
    settings: (id) => TreeConfig.open(id, "settings"),
    assign: (id) => TreeConfig.open(id, "assign"),
    editor: (id) => TreeEditor.open(id)
  };
  registerTreesTab(env, createTreesTabClass({ env, trees, open }));

  const ops = { learn: (p) => trees.learn(p.treeId, p.actor, p.nodeId), refund: (p, byGM) => trees.refund(p.treeId, p.actor, p.nodeId, { byGM }) };
  for (const op of Object.keys(ops)) {
    authority?.register(`tree-${op}`, async ({ payload, senderId }) => {
      const user = env.game.users.get(senderId);
      const actor = env.foundry.utils.fromUuidSync?.(payload.actorUuid);
      if (!actor || !user || !actor.testUserPermission(user, "OWNER")) throw new AuthorityRejection("not-allowed");
      return ops[op]({ ...payload, actor }, user.isGM);
    });
  }
  /** Learn / refund: shared trees (or a character this user may not write) go through the GM. */
  async function act(op, payload) {
    const actor = env.foundry.utils.fromUuidSync?.(payload.actorUuid);
    const t = trees.get(payload.treeId);
    if (!actor || !t) return { ok: false, reason: "missing" };
    if (t.tree.progress !== "shared" || env.game.user.isGM) return ops[op]({ ...payload, actor }, env.game.user.isGM);
    if (!authority) return { ok: false, reason: "no-gm" };
    const r = await authority.request(`tree-${op}`, payload);
    return r.ok ? r.result : { ok: false, reason: r.error === "no-gm" || r.error === "NO_GM" ? "no-gm" : "failed" };
  }
  const sheetTab = createSheetTrees({ env, trees, act, statLabel, openAssign: (id) => open.assign(id) });
  // The trees' folder stays out of the Journal sidebar.
  env.Hooks.on("renderJournalDirectory", (_app, html) => {
    const root = html instanceof HTMLElement ? html : html?.[0];
    for (const f of env.game.folders.filter((x) => x.type === "JournalEntry" && isFolder(x))) root?.querySelector(`[data-folder-id="${f.id}"]`)?.classList.add("bxf-hidden-folder");
  });
  return { trees, open, sheetTab };
}
