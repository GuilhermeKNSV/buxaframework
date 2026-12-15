import { STAT_KEYS } from "../../core/gives/catalog.mjs";
import { readPlayedRules } from "../../core/items/played.mjs";
import { linkOf, provideLink } from "../base/links.mjs";
import { readWallet, walletFlag } from "../../core/economy/economy.mjs";
import { diceStatsOf, worldProgression } from "../base/formula-context.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { createTreeBuilds } from "../../services/tree-builds.mjs";
import { createTrees } from "../../services/trees.mjs";
import { createTreesTabClass, registerTreesTab } from "./trees-tab.mjs";
import { createTreeConfigClass } from "./tree-config.mjs";
import { createSheetTrees } from "./sheet-trees.mjs";
import { createTreeEditorClass } from "./tree-editor.mjs";
import { createTreeOverviewClass } from "./tree-overview.mjs";
import { setupTreeChat } from "./tree-chat.mjs";
import { createEditorShare } from "./editor-share.mjs";
import { AuthorityRejection } from "../../services/authority.mjs";
import { createTreeRewards, isGranted } from "../../services/tree-rewards.mjs";
import { notices } from "../base/notices.mjs";
import { createItemThings } from "../../services/item-things.mjs";
import { gmItemPoint, useUpItem } from "../../services/tree-item-point.mjs"; import { esc as escName } from "./tree-html.mjs";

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
    // Board 101: DNA through the DNA service (provided once DNA is set up).
    dna: { grant: (a, g, id) => linkOf("dna")?.grant(a, g, id) ?? { ok: false }, release: (a, g, id) => linkOf("dna")?.release(a, g, id) },
    // Board 100: a journal for the character's players to read, and currency balances.
    journals: {
      reveal: async (actor, uuid) => {
        const entry = await env.foundry.utils.fromUuid(uuid);
        if (!entry) return null;
        const users = env.game.users.filter((u) => !u.isGM && actor.testUserPermission(u, "OWNER"));
        const prev = Object.fromEntries(users.map((u) => [u.id, entry.ownership?.[u.id] ?? null]));
        const up = Object.fromEntries(users.filter((u) => !entry.testUserPermission(u, "OBSERVER")).map((u) => [`ownership.${u.id}`, 2]));
        if (Object.keys(up).length) await entry.update(up);
        return prev;
      },
      restore: async (uuid, prev) => {
        const entry = await env.foundry.utils.fromUuid(uuid);
        if (!entry || !prev) return;
        await entry.update(Object.fromEntries(Object.entries(prev).map(([id, lvl]) => [`ownership.${id}`, lvl === null ? new env.foundry.data.operators.ForcedDeletion() : lvl])));
      }
    },
    wallet: {
      add: async (actor, cur, n) => {
        const w = readWallet(actor._source?.flags?.[MODULE_ID]?.wallet);
        await actor.update({ [`flags.${MODULE_ID}.wallet`]: walletFlag({ ...w, [cur]: Math.max(0, (w[cur] ?? 0) + n) }) });
      }
    },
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
      actor: (id) => env.game.actors?.get(id) ?? null,
      actors: () => [...(env.game.actors ?? [])]
    },
    // ADR 0018: with a progression of the world's own (Power Level), level needs and level points follow it.
    levelOf: (actor) => { try { const st = progression?.state?.(actor); return st?.power ? st.power.value : levelOf(actor); } catch { return levelOf(actor); } },
    // ADR 0018: needs read Buxa attributes too (Buxa-only ones have no dnd5e score).
    attrOf: (actor, key) => Number(diceStatsOf(actor)?.attributes?.[key]?.value ?? actor?.system?.abilities?.[key]?.value) || 0,
    hasClass: (actor, id) => Boolean(actor?.classes?.[id]),
    // Board 101: a DNA the character owns (or has active in a field), a quest journal marked done.
    hasDna: (actor, uuid, how) => {
      const own = [...(actor?.items ?? [])].find((i) => i._source?.flags?.[MODULE_ID]?.origin === uuid);
      if (!own) return false;
      return how !== "active" || Object.values(actor._source?.flags?.[MODULE_ID]?.dna?.active ?? {}).includes(own.id);
    },
    questDone: (uuid) => env.foundry.utils.fromUuidSync?.(uuid)?._source?.flags?.[MODULE_ID]?.journal?.quest?.status === "done",
    hasItem: (actor, uuid) => [...(actor?.items ?? [])].some((i) => i.uuid === uuid || i._source?.flags?.[MODULE_ID]?.origin === uuid || i._source?._stats?.compendiumSource === uuid),
    isGM: () => env.game.user?.isGM === true,
    playersRefund: () => env.game.settings.get(MODULE_ID, "playersRemove") === true
  });

  const TreeConfig = createTreeConfigClass(env.foundry.applications, BuxaAppMixin, { env, trees });
  // What a stat reward can change: abilities (score, modifier), Buxa resources (max), HP max, damage reduction.
  const targets = () => {
    const out = [];
    // The world's Buxa attributes (Buxa-only ones too), else dnd5e's; resources; proficiencies (owner 2026-11-29).
    const cfg = worldProgression();
    const attrs = cfg?.attributes?.length ? cfg.attributes.map((a) => [a.id, a.label]) : Object.entries(env.CONFIG.DND5E?.abilities ?? {}).map(([key, a]) => [key, env.game.i18n.localize(a.label ?? key)]);
    for (const [key, name] of attrs) out.push({ value: `attribute:${key}:value`, label: name }, { value: `attribute:${key}:mod`, label: env.game.i18n.format("BUXA.TreeEd.Target.mod", { name }) });
    for (const r of cfg?.resources ?? env.game.settings.get(MODULE_ID, "progression")?.resources ?? []) if (r?.id) out.push({ value: `resource:${r.id}:max`, label: env.game.i18n.format("BUXA.TreeEd.Target.res", { name: r.label ?? r.id }) });
    for (const p of cfg?.proficiencies?.entries ?? []) if (p?.id && p.enabled !== false) out.push({ value: `proficiency:${p.id}:value`, label: p.label });
    out.push({ value: "other:damageReduction:value", label: L("BUXA.TreeEd.Target.dr") });
    for (const k of STAT_KEYS) if (k !== "damageReduction") out.push({ value: `other:${k}:value`, label: L(`BUXA.Gives.Stat.${k}`) });
    return out;
  };
  // Needs (board 60 B): the system's abilities, and the class identifiers this world knows (world items and characters).
  const abilities = () => (worldProgression()?.attributes?.length ? worldProgression().attributes.map((a) => ({ value: a.id, label: a.label })) : Object.entries(env.CONFIG.DND5E?.abilities ?? {}).map(([value, a]) => ({ value, label: env.game.i18n.localize(a.label ?? value) })));
  const classes = () => [...new Set([...(env.game.items ?? []), ...[...(env.game.actors ?? [])].flatMap((x) => [...x.items])].filter((i) => i.type === "class").map((i) => i.system?.identifier).filter(Boolean))].sort();
  const TreeEditor = createTreeEditorClass(env.foundry.applications, BuxaAppMixin, { env, trees, targets, abilities, classes, openAssign: (id) => TreeConfig.open(id, "assign") });
  // Board 60 D: the GM's overview table (with history) and "give points to the table" in chat.
  const TreeOverview = createTreeOverviewClass(env.foundry.applications, BuxaAppMixin, { env, trees, openAssign: (id) => TreeConfig.open(id, "assign") });
  const chat = setupTreeChat({ env, trees });
  // Board 60 E: a tree to / from a .json file (an imported tree is a new tree, assigned to no one).
  const files = createEditorShare({ env, newId: () => env.foundry.utils.randomID(12) });
  async function importNew() {
    const tree = await files.pickFile();
    if (!tree) return;
    const r = await trees.create(tree.name);
    if (!r.ok) return notices.warn(L(`BUXA.TreeNode.Why.${r.reason}`));
    await trees.edit(r.id, () => ({ ...tree, assigned: [] }), "tree-import");
    notices.info(env.game.i18n.format("BUXA.Tree.Imported", { name: tree.name }));
    TreeEditor.open(r.id);
  }
  const open = {
    settings: (id) => TreeConfig.open(id, "settings"),
    assign: (id) => TreeConfig.open(id, "assign"),
    editor: (id) => TreeEditor.open(id),
    overview: (id) => TreeOverview.open(id),
    giveTable: (id) => chat.giveTable(id),
    exportFile: (id) => { const t = trees.get(id); if (t) files.download(t.tree); },
    importNew,
    character: async (actorId, treeId) => {
      const sheet = env.game.actors.get(actorId)?.sheet;
      if (!sheet) return;
      sheetTab.select(sheet, treeId);
      await sheet.render({ force: true });
      sheet.element?.querySelector('nav[data-bxf-tab-group="sheet"] [data-bxf-tab="trees"]')?.click();
    }
  };
  registerTreesTab(env, createTreesTabClass({ env, trees, open }));

  // Builds (board 60 C): swapping is out of combat only or uses up an item, when the tree says so.
  const inCombat = (actor) => [...(env.game.combats ?? [])].some((c) => c.started && c.combatants.some((x) => x.actor?.id === actor.id));
  async function takeItem(actor, uuids) {
    const item = [...actor.items].find((x) => [x.uuid, x._source.flags?.[MODULE_ID]?.origin, x._source._stats?.compendiumSource].some((u) => u && uuids.includes(u)));
    if (!item) return false;
    // → the undo that gives the item back when the swap fails after it was used up.
    try { return await useUpItem(actor, item); } catch (error) { console.error("Buxa | build swap item could not be used up", error); return false; }
  }
  const builds = createTreeBuilds({ trees, inCombat, takeItem });
  function buildOp(p, byGM) {
    const i = Number.isInteger(p.index) ? p.index : -1;
    switch (p.action) {
      case "save": return builds.save(p.treeId, p.actor, i, p.name ?? "");
      case "rename": return builds.rename(p.treeId, p.actor, i, p.name ?? "");
      case "remove": return builds.remove(p.treeId, p.actor, i);
      case "swap": return builds.swap(p.treeId, p.actor, i, { byGM });
      default: return { ok: false, reason: "failed" };
    }
  }
  // A reset asked by a player for a shared tree: only with an item of theirs that resets this tree (board 60 B).
  const resetItemOk = (p) => {
    const item = env.foundry.utils.fromUuidSync?.(p.itemUuid);
    const t = trees.get(p.treeId);
    if (!item || item.parent !== p.actor || !t) return false;
    const ids = [item.uuid, item._source.flags?.[MODULE_ID]?.origin, item._source._stats?.compendiumSource].filter(Boolean);
    return t.tree.resetItems.some((u) => ids.includes(u));
  };
  const ops = {
    learn: (p, byGM) => trees.learn(p.treeId, p.actor, p.nodeId, { byGM }),
    refund: (p, byGM) => trees.refund(p.treeId, p.actor, p.nodeId, { byGM }),
    reset: (p, byGM) => trees.reset(p.treeId, p.actor, { byGM, viaItem: resetItemOk(p) }),
    build: (p, byGM) => buildOp(p, byGM),
    suggest: (p) => trees.suggest(p.treeId, p.actor, p.nodeId)
  };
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
  // Board 65: items that give other items, skills and effects while worn. The client that made the change syncs.
  const things = createItemThings({
    moduleId: MODULE_ID, readRules: readPlayedRules, logger: { error: (m, e) => console.error(`Buxa | ${m}`, e) },
    skills: skills ?? { teach: async () => ({ ok: false }) }, effects: effects ?? { dropCondition: async () => ({ ok: false }) },
    docs: {
      resolve: (uuid) => env.foundry.utils.fromUuid(uuid).catch(() => null),
      create: (actor, data) => actor.createEmbeddedDocuments("Item", data),
      removeItems: (actor, ids) => actor.deleteEmbeddedDocuments("Item", ids.filter((id) => actor.items.has(id)), { buxa: true }),
      removeEffects: (actor, ids) => actor.deleteEmbeddedDocuments("ActiveEffect", ids.filter((id) => actor.effects.has(id)), { buxa: true }),
      markEffect: (actor, id, flags) => actor.effects.get(id)?.update({ [`flags.${MODULE_ID}`]: flags })
    }
  });
  const thingsHook = (doc, userId) => {
    const actor = doc?.parent;
    if (userId !== env.game.user.id || actor?.documentName !== "Actor" || !actor.isOwner || !things.involved(actor)) return;
    things.sync(actor);
  };
  env.Hooks.on("createItem", (doc, _o, userId) => thingsHook(doc, userId));
  env.Hooks.on("updateItem", (doc, _c, _o, userId) => thingsHook(doc, userId));
  env.Hooks.on("deleteItem", (doc, _o, userId) => thingsHook(doc, userId));
  // Slotting or unslotting a skill (the Skills panel loadout), turning a form on or off, or a DNA trait becoming active
  // or not wears or takes off what it gives.
  env.Hooks.on("updateActor", (actor, changes, _o, userId) => { const f = changes?.flags?.[MODULE_ID]; if (f && (f.skills !== undefined || f.forms !== undefined || f.dna !== undefined)) thingsHook({ parent: actor }, userId); });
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
    if (op === "learn" && r?.ok !== false) for (const id of [payload.nodeId, ...(r.free ?? [])]) learned(t, actor, id);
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
   * Using an item that trees know (board 59 / 60 B): a point or a point type for a tree, unlocking a tree the character
   * lacks, or resetting one it has. Several choices → the player picks; unlock and reset always ask first. One item is
   * used up when it worked. → result, or null when no tree takes this item.
   */
  async function pointFrom(item) {
    const actor = item.parent;
    if (!actor || actor.documentName !== "Actor") return null;
    const source = item._source.flags?.[MODULE_ID]?.origin ?? item._source._stats?.compendiumSource ?? null;
    const ids = [item.uuid, source].filter(Boolean);
    const F = (k, d) => env.game.i18n.format(k, d);
    const choices = [
      ...trees.treesToUnlock(actor, ids).map((t) => ({ kind: "unlock", t, label: F("BUXA.TreeSheet.ChoiceUnlock", { tree: t.tree.name }) })),
      ...trees.treesToReset(actor, ids).map((t) => ({ kind: "reset", t, label: F("BUXA.TreeSheet.ChoiceReset", { tree: t.tree.name }) })),
      ...trees.treesForItem(actor, item.uuid, source).map((t) => ({ kind: "point", t, label: t.tree.name }))
    ];
    if (!choices.length) return null;
    let pick = choices[0];
    const ask = (title, content, buttons) => env.foundry.applications.api.DialogV2.wait({ window: { title: L(title) }, classes: ["bxf", "bxf-dialog"], content: `<p>${content}</p>`, buttons, rejectClose: false }).catch(() => null);
    if (choices.length > 1) {
      const onlyPoints = choices.every((c) => c.kind === "point");
      const at = await ask(onlyPoints ? "BUXA.TreeSheet.PointTitle" : "BUXA.TreeSheet.ItemTitle", F(onlyPoints ? "BUXA.TreeSheet.PointAsk" : "BUXA.TreeSheet.ItemAsk", { item: escName(item.name) }), choices.map((c, i) => ({ action: String(i), label: c.label })));
      if (at === null || at === undefined) return { ok: false, reason: "cancelled" };
      pick = choices[Number(at)];
    } else if (pick.kind !== "point") {
      const yes = await ask(pick.kind === "unlock" ? "BUXA.TreeSheet.UnlockTitle" : "BUXA.TreeSheet.ResetTitle", F(pick.kind === "unlock" ? "BUXA.TreeSheet.UnlockAsk" : "BUXA.TreeSheet.ResetAsk", { item: escName(item.name), tree: escName(pick.t.tree.name) }), [{ action: "yes", label: L("BUXA.TreeSheet.UseIt"), default: true }, { action: "no", label: L("BUXA.Common.Cancel") }]);
      if (yes !== "yes") return { ok: false, reason: "cancelled" };
    }
    const t = pick.t;
    // The item is used up first, then the tree changes; if the tree change fails, the item comes back. (The other way
    // round, a failed use-up left the point AND the item: the same item could give points again and again.)
    // A reset keeps the old order: the GM checks the item is still there, and resetting twice gains nothing.
    // A player's point in a shared tree goes through the GM, who checks the item is there and uses it up itself.
    const viaGm = t.tree.progress === "shared" && !env.game.user.isGM && authority;
    const gmUses = viaGm && pick.kind === "point";
    let giveBack = async () => {};
    const useUp = async () => { giveBack = await useUpItem(actor, item); };
    const first = pick.kind !== "reset" && !gmUses;
    if (first) {
      try { await useUp(); } catch (error) {
        console.error("Buxa | tree item could not be used up", error);
        notices.warn(L("BUXA.TreeNode.Why.failed"));
        return { ok: false, reason: "cancelled" };
      }
    }
    const relay = (op, payload) => authority.request(op, payload).then((x) => (x.ok ? x.result : { ok: false, reason: "failed" }));
    let r;
    let done;
    try {
      if (pick.kind === "unlock") {
        r = await trees.unlock(t.id, actor);
        done = F("BUXA.TreeSheet.Unlocked", { tree: t.tree.name });
      } else if (pick.kind === "reset") {
        const payload = { treeId: t.id, actorUuid: actor.uuid, itemUuid: item.uuid };
        r = viaGm ? await relay("tree-reset", payload) : await trees.reset(t.id, actor, { viaItem: true });
        if (r?.ok !== false) recalc(trees.get(t.id), actor);
        done = F("BUXA.TreeSheet.WasReset", { tree: t.tree.name });
      } else {
        // A point type that lists this item wins over the tree's points.
        const cur = t.tree.currencies.find((c) => ids.some((u) => c.items.includes(u)));
        const accepted = cur ? ids.find((u) => cur.items.includes(u)) : t.tree.earn.item.uuids.length ? (t.tree.earn.item.uuids.includes(item.uuid) ? item.uuid : source) : item.uuid;
        r = viaGm ? await relay("tree-point", { treeId: t.id, actorUuid: actor.uuid, itemId: item.id, itemUuid: accepted }) : await trees.itemPoint(t.id, actor, accepted);
        done = cur ? F("BUXA.TreeSheet.CurGot", { cur: cur.name, tree: t.tree.name }) : F("BUXA.TreeSheet.PointGot", { tree: t.tree.name });
      }
    } catch (error) { console.error("Buxa | tree item use failed", error); r = { ok: false, reason: "failed" }; }
    if (r?.ok === false) { if (first) await giveBack(); notices.warn(L(`BUXA.TreeNode.Why.${r.reason}`)); return { ok: false, reason: "cancelled" }; }
    if (!first && !gmUses) { try { await useUp(); } catch (error) { console.error("Buxa | tree item could not be used up", error); } }
    notices.info(done);
    return { ok: true, quiet: true };
  }
  authority?.register("tree-point", async ({ payload, senderId }) => {
    const user = env.game.users.get(senderId);
    const actor = env.foundry.utils.fromUuidSync?.(payload.actorUuid);
    if (!actor || !user || !actor.testUserPermission(user, "OWNER")) throw new AuthorityRejection("not-allowed");
    return gmItemPoint(trees, actor, payload);
  });
  // Board 69: an item that is a tree point keeps its Use button although its own rules do nothing on use.
  const isPoint = (item) => {
    const actor = item.parent;
    if (!actor || actor.documentName !== "Actor") return false;
    const ids = [item.uuid, item._source.flags?.[MODULE_ID]?.origin ?? item._source._stats?.compendiumSource ?? null].filter(Boolean);
    return trees.treesToUnlock(actor, ids).length > 0 || trees.treesToReset(actor, ids).length > 0;
  };
  itemUse?.setTreePoint?.(pointFrom, isPoint);

  const sheetTab = createSheetTrees({ env, trees, act, statLabel, openAssign: (id) => open.assign(id), builds });
  // The trees' folder stays out of the Journal sidebar.
  env.Hooks.on("renderJournalDirectory", (_app, html) => {
    const root = html instanceof HTMLElement ? html : html?.[0];
    for (const f of env.game.folders.filter((x) => x.type === "JournalEntry" && isFolder(x))) root?.querySelector(`[data-folder-id="${f.id}"]`)?.classList.add("bxf-hidden-folder");
  });
  /** Points left in any tree of this character (the hotbar portrait mark). */
  const unspent = (actor) => trees.treesOf(actor).some((t) => { const v = trees.view(t.id, actor); return (v?.points.left ?? 0) > 0 || Object.values(v?.currencies ?? {}).some((c) => c.left > 0); });
  // Board 101: quests give what skill trees give (effects, journals, tree points, trees) through the same services.
  provideLink("trees", {
    list: () => trees.list(),
    edit: (id) => TreeEditor.open(id),
    effect: (actor, uuid) => effects?.dropCondition(actor, uuid) ?? { ok: false },
    journal: (actor, uuid) => rewards.apply(actor, { kind: "journal", uuid }, {}),
    points: (treeId, actor, n) => trees.givePoints(treeId, actor, n),
    unlock: (treeId, actor) => trees.unlock(treeId, actor)
  });
  return { trees, open, sheetTab, unspent };
}
