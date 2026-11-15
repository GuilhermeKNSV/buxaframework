import { MODULE_ID } from "../../data/module.mjs";
import { createTrees } from "../../services/trees.mjs";
import { createTreesTabClass, registerTreesTab } from "./trees-tab.mjs";
import { createTreeConfigClass } from "./tree-config.mjs";
import { createSheetTrees } from "./sheet-trees.mjs";
import { createTreeEditorClass } from "./tree-editor.mjs";
import { AuthorityRejection } from "../../services/authority.mjs";
import { createTreeRewards, isGranted } from "../../services/tree-rewards.mjs";
import { notices } from "../base/notices.mjs";

/**
 * Skill trees (board 59, owner 2026-11-14), wired at init: the service (trees on JournalEntry documents in a Buxa
 * folder that the Journal sidebar hides), the Skill Trees sidebar tab and its windows.
 * Learning and refunding: on the player's own character directly; in a shared tree (stored on the Journal entry, which
 * players cannot write) through the active GM (authority relay), checked for the asking user.
 * Rewards (phase 4): items, skills and effects are made on the character and marked granted (players cannot give,
 * drop or delete them; the GM can, and a refund does); stats feed Buxa's increase sums (progression bonus source).
 * deps: { env, gateway, authority, BuxaAppMixin, levelOf(actor), statLabel(target), progression, skills, effects }
 *   → { trees, open, sheetTab }
 */
export function setupTrees({ env, gateway, authority = null, BuxaAppMixin, levelOf, statLabel = null, progression = null, skills = null, effects = null, itemUse = null }) {
  // What a stat reward changes, in words: dnd5e's ability names, else the key.
  statLabel ??= (t) => targets().find((x) => x.value === `${t?.kind}:${t?.key}:${t?.field}`)?.label ?? t?.key ?? "";
  const L = (k) => env.game.i18n.localize(k);
  const isFolder = (f) => f?.getFlag?.(MODULE_ID, "treesFolder") === true;
  async function folder() {
    const found = env.game.folders.find((f) => f.type === "JournalEntry" && isFolder(f));
    return found ?? env.getDocumentClass("Folder").create({ name: L("BUXA.Tree.FolderName"), type: "JournalEntry", flags: { [MODULE_ID]: { treesFolder: true } } });
  }
  const refundOpt = { buxaTreeRefund: true };
  const rewards = createTreeRewards({
    moduleId: MODULE_ID,
    skills: skills ?? { teach: async () => ({ ok: false, reason: "no-skill" }) },
    effects: effects ?? { dropCondition: async () => ({ ok: false }) },
    docs: {
      resolve: (uuid) => env.foundry.utils.fromUuid(uuid).catch(() => null),
      items: (actor) => [...actor.items].map((i) => ({ id: i.id, uuid: i.uuid, flags: i._source.flags, stats: i._source._stats })),
      data: (actor, id) => actor.items.get(id)?.toObject(),
      create: (actor, data) => actor.createEmbeddedDocuments("Item", data),
      remove: (actor, ids) => actor.deleteEmbeddedDocuments("Item", ids, refundOpt),
      markEffect: (actor, id, flags) => actor.effects.get(id)?.update({ [`flags.${MODULE_ID}`]: flags }),
      removeEffect: (actor, id) => actor.effects.get(id)?.delete(refundOpt)
    }
  });
  const trees = createTrees({
    gateway, rewards,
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
    for (const r of env.game.settings.get(MODULE_ID, "progression")?.resources ?? []) if (r?.id) out.push({ value: `resource:${r.id}:max`, label: env.game.i18n.format("BUXA.TreeEd.Target.res", { name: r.label ?? r.id }) });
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
      const r = await ops[op]({ ...payload, actor }, user.isGM);
      if (r?.ok !== false) recalc(trees.get(payload.treeId), actor);
      return r;
    });
  }
  // Stats from trees count in Buxa's sums, shown with their tree and node as the source.
  progression?.addBonusSource((actor) => trees.increasesOf(actor).map((x) => ({ inc: x.inc, from: { uuid: `tree:${x.treeId}:${x.nodeId}`, name: `${x.tree.name} · ${x.label || L("BUXA.TreeNode.Unnamed")}`, img: x.tree.img } })));
  // What a tree gave stays: players cannot delete it (the GM can; a refund does).
  const guard = (doc, options, userId) => {
    // Buxa's own flows (inventory moves and merges, item use, effects, skills, refunds) tag their deletes and pass.
    if (!isGranted(doc, MODULE_ID) || options?.buxaTreeRefund || options?.buxa || env.game.users.get(userId)?.isGM) return true;
    if (userId === env.game.user.id) notices.warn(L("BUXA.TreeNode.Why.granted"));
    return false;
  };
  env.Hooks.on("preDeleteItem", guard);
  env.Hooks.on("preDeleteActiveEffect", guard);
  /** After learning or refunding: resources linked to dnd5e follow the new maxima (shared: every character of it). */
  const recalc = (t, actor) => { for (const a of t?.tree.progress === "shared" ? t.tree.assigned.map((id) => env.game.actors.get(id)).filter(Boolean) : [actor]) progression?.recalc?.(a); };

  /** Learn / refund: shared trees (or a character this user may not write) go through the GM. */
  async function act(op, payload) {
    const actor = env.foundry.utils.fromUuidSync?.(payload.actorUuid);
    const t = trees.get(payload.treeId);
    if (!actor || !t) return { ok: false, reason: "missing" };
    let r;
    if (t.tree.progress !== "shared" || env.game.user.isGM) { r = await ops[op]({ ...payload, actor }, env.game.user.isGM); if (r?.ok !== false) recalc(trees.get(payload.treeId), actor); }
    else if (!authority) return { ok: false, reason: "no-gm" };
    else { const x = await authority.request(`tree-${op}`, payload); r = x.ok ? x.result : { ok: false, reason: x.error === "no-gm" || x.error === "NO_GM" ? "no-gm" : "failed" }; }
    if (op === "learn" && r?.ok !== false) learned(t, actor, payload.nodeId);
    return r;
  }
  /** The learn moment (board 60): a sound for whoever learned it, and a chat line (Settings → items: everyone, GM, off). */
  function learned(t, actor, nodeId) {
    const node = trees.get(t.id)?.tree.nodes[nodeId];
    if (!node) return;
    const get = (k) => { try { return env.game.settings.get(MODULE_ID, k); } catch { return null; } };
    const src = get("treeLearnSound");
    if (src) env.foundry.audio.AudioHelper.play({ src, volume: 0.8, channel: "interface" }, false);
    const who = get("treeLearnChat") ?? "all";
    if (who === "off") return;
    const CM = env.CONFIG.ChatMessage.documentClass;
    const esc = env.foundry.utils.escapeHTML ?? ((x) => x);
    const content = `<div class="bxf-tt-chat">${node.img ? `<img src="${esc(node.img)}" alt="">` : ""}<p>${env.game.i18n.format("BUXA.TreeSheet.LearnChat", { actor: esc(actor.name), node: esc(node.label || L("BUXA.TreeNode.Unnamed")), tree: esc(t.tree.name) })}</p></div>`;
    CM.create({ content, speaker: CM.getSpeaker({ actor }), ...(who === "gm" ? { whisper: CM.getWhisperRecipients("GM").map((u) => u.id) } : {}) }).catch(() => {});
  }
  /**
   * Using an item that trees accept (Settings → points from an item): which tree gets the point (asked when more than
   * one), then one item is used up. → result, or null when no tree of this character takes this item.
   */
  async function pointFrom(item) {
    const actor = item.parent;
    if (!actor || actor.documentName !== "Actor") return null;
    const source = item._source.flags?.[MODULE_ID]?.origin ?? item._source._stats?.compendiumSource ?? null;
    const list = trees.treesForItem(actor, item.uuid, source);
    if (!list.length) return null;
    let id = list[0].id;
    if (list.length > 1) {
      const buttons = list.map((t) => ({ action: t.id, label: t.tree.name }));
      id = await env.foundry.applications.api.DialogV2.wait({ window: { title: L("BUXA.TreeSheet.PointTitle") }, classes: ["bxf", "bxf-dialog"], content: `<p>${env.game.i18n.format("BUXA.TreeSheet.PointAsk", { item: item.name })}</p>`, buttons, rejectClose: false }).catch(() => null);
      if (!id) return { ok: false, reason: "cancelled" };
    }
    const t = trees.get(id);
    const accepted = t.tree.earn.item.uuids.length ? (t.tree.earn.item.uuids.includes(item.uuid) ? item.uuid : source) : item.uuid;
    const r = t.tree.progress === "shared" && !env.game.user.isGM && authority
      ? await authority.request("tree-point", { treeId: id, actorUuid: actor.uuid, itemUuid: accepted }).then((x) => (x.ok ? x.result : { ok: false, reason: "failed" }))
      : await trees.itemPoint(id, actor, accepted);
    if (r?.ok === false) { notices.warn(L(`BUXA.TreeNode.Why.${r.reason}`)); return { ok: false, reason: "cancelled" }; }
    const q = Number(item._source.system?.quantity ?? 1);
    if (q > 1) await item.update({ "system.quantity": q - 1 }); else await item.delete({ buxa: { via: "tree-point" } });
    notices.info(env.game.i18n.format("BUXA.TreeSheet.PointGot", { tree: t.tree.name }));
    return { ok: true, quiet: true };
  }
  authority?.register("tree-point", async ({ payload, senderId }) => {
    const user = env.game.users.get(senderId);
    const actor = env.foundry.utils.fromUuidSync?.(payload.actorUuid);
    if (!actor || !user || !actor.testUserPermission(user, "OWNER")) throw new AuthorityRejection("not-allowed");
    return trees.itemPoint(payload.treeId, actor, payload.itemUuid);
  });
  itemUse?.setTreePoint?.(pointFrom);

  const sheetTab = createSheetTrees({ env, trees, act, statLabel, openAssign: (id) => open.assign(id) });
  // The trees' folder stays out of the Journal sidebar.
  env.Hooks.on("renderJournalDirectory", (_app, html) => {
    const root = html instanceof HTMLElement ? html : html?.[0];
    for (const f of env.game.folders.filter((x) => x.type === "JournalEntry" && isFolder(x))) root?.querySelector(`[data-folder-id="${f.id}"]`)?.classList.add("bxf-hidden-folder");
  });
  /** Points left in any tree of this character (the hotbar portrait mark). */
  const unspent = (actor) => trees.treesOf(actor).some((t) => (trees.view(t.id, actor)?.points.left ?? 0) > 0);
  return { trees, open, sheetTab, unspent };
}
