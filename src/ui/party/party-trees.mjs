import { setTreeRules, removeTree } from "../../core/party/party.mjs";
import { notices } from "../base/notices.mjs";
import { partyMembers, partyTreeCard, rulesLine } from "./party-trees-context.mjs";

/**
 * The Party Sheet's Skill trees tab (board 64, section 5). The GM assigns skill trees to the party: an assigned tree's
 * progress becomes shared and its characters follow the party's player characters. Each tree is a card (name, colour,
 * picture, points to spend, Open) with the GM's rules: who can spend points, who gets the rewards, whether players can
 * refund. Players see the rules as one line. "Open" draws the tree right here with the character sheet's own canvas
 * and node card (ui/trees/sheet-trees), learning as one of the party's characters.
 *
 * Where the rules live: the party flag `trees` (core/party), the one source of truth. This tab hands the trees service
 * a reader for them (trees.setPartyRules), and the service enforces them (services/trees). Unassigning removes the
 * rules only: the tree, its shared progress and everything it gave stay.
 *
 * deps: { env, party (services/party), trees (services/trees), treeSheet (ui/trees/sheet-trees instance, optional) }
 */
export function createPartyTrees({ env, party, trees = null, treeSheet = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const isGM = () => env.game.user?.isGM === true;
  const members = () => partyMembers(env.game.actors);
  const rulesList = () => party.read().trees;
  // The service reads the rules from the party flag every time (one source of truth, never a stale copy).
  trees?.setPartyRules?.((treeId) => rulesList().find((r) => r.treeId === treeId) ?? null);

  const state = new WeakMap(); // sheet → { picking, open: treeId | null, as: actorId | null, proxy }
  const sheets = new Set();
  const hooked = new WeakSet(); // sheets that already have the render/close listeners
  const stOf = (sheet) => {
    let s = state.get(sheet);
    if (!s) {
      // The tree canvas code works on a "sheet": this window's element, one character, and a redraw.
      const proxy = { get element() { return sheet.element; }, get actor() { return env.game.actors.get(s.as) ?? null; }, render: () => sheet.render() };
      s = { picking: false, open: null, as: null, proxy };
      state.set(sheet, s);
    }
    return s;
  };
  /** The characters this user may learn as: the GM any member, a player the members they own. */
  const learners = () => members().filter((a) => isGM() || a.isOwner);
  const leftIn = (id, actor) => { const v = actor ? trees.view(id, actor) : null; return v ? v.points.left : 0; };

  function context(sheet) {
    if (!trees) return { off: true };
    const s = stOf(sheet);
    const gm = isGM();
    const people = members();
    const rules = rulesList().filter((r) => trees.get(r.treeId));
    const mine = learners();
    // Learn as: the one chosen, else the user's own character, else the first one this user may use.
    if (!mine.some((a) => a.id === s.as)) s.as = (mine.find((a) => a.id === env.game.user.character?.id) ?? mine[0])?.id ?? null;
    const as = env.game.actors.get(s.as) ?? null;
    if (s.open && !rules.some((r) => r.treeId === s.open)) s.open = null;
    if (s.open) {
      const t = trees.get(s.open);
      const v = as ? trees.view(s.open, as) : null;
      const r = rules.find((x) => x.treeId === s.open);
      return {
        isGM: gm, open: true, name: t.tree.name, color: t.tree.color, img: t.tree.img,
        left: v ? Math.max(0, v.points.left) : 0, next: v?.nextAt ? F("BUXA.TreeSheet.NextAt", { level: v.nextAt }) : "",
        currencies: v ? t.tree.currencies.map((c) => ({ name: c.name, img: c.img, color: c.color, left: v.currencies?.[c.id]?.left ?? 0 })) : [],
        as: mine.map((a) => ({ id: a.id, name: a.name, img: a.img, on: a.id === s.as })), many: mine.length > 1, noOne: !as,
        line: rulesLine(r, people, L, F)
      };
    }
    const assigned = new Set(rules.map((r) => r.treeId));
    return {
      isGM: gm, open: false, picking: gm && s.picking,
      cards: rules.map((r) => partyTreeCard(trees.get(r.treeId), r, { members: people, left: leftIn(r.treeId, as), L, F })),
      none: !rules.length, noMembers: !people.length,
      choices: gm && s.picking ? trees.list().filter((t) => !assigned.has(t.id)).map((t) => ({ id: t.id, name: t.tree.name, color: t.tree.color, img: t.tree.img, sub: Object.keys(t.tree.nodes).length === 1 ? L("BUXA.PartyTrees.OneNode") : F("BUXA.PartyTrees.Nodes", { nodes: Object.keys(t.tree.nodes).length }) })) : [],
      noTrees: !trees.list().length
    };
  }

  /** Make a tree a party tree: the rules first, then shared progress for the party's characters (undone if that fails). */
  async function assign(treeId) {
    const t = trees.get(treeId);
    if (!t || !isGM()) return;
    // Progress some characters made on their own stays on them, but the tree then shows the party's: ask first.
    const own = t.tree.progress !== "shared" && trees.progressesOf(t).some(({ prog }) => Object.keys(prog.ranks).length);
    if (own) {
      const esc = env.foundry.utils.escapeHTML ?? ((x) => x);
      const ok = await env.foundry.applications.api.DialogV2.confirm({ window: { title: F("BUXA.PartyTrees.AskTitle", { tree: t.tree.name }) }, content: `<p>${esc(L("BUXA.PartyTrees.AskOwn"))}</p>`, classes: ["bxf", "bxf-dialog"] }).catch(() => false);
      if (!ok) return;
    }
    const r = await party.edit((p) => setTreeRules(p, treeId, {}), "party-tree-assign");
    if (r?.ok === false) return notices.warn(L("BUXA.TreeNode.Why.failed"));
    const ids = members().map((a) => a.id);
    const e = await trees.edit(treeId, (x) => ({ ...x, progress: "shared", assigned: ids }), "party-tree-assign");
    if (e?.ok === false) { await party.edit((p) => removeTree(p, treeId), "party-tree-assign-undo"); return notices.warn(L("BUXA.TreeNode.Why.failed")); }
    notices.info(F("BUXA.PartyTrees.Assigned", { tree: t.tree.name }));
  }

  async function unassign(treeId) {
    const t = trees.get(treeId);
    const r = await party.edit((p) => removeTree(p, treeId), "party-tree-unassign");
    if (r?.ok === false) return notices.warn(L("BUXA.TreeNode.Why.failed"));
    notices.info(F("BUXA.PartyTrees.Unassigned", { tree: t?.tree.name ?? "" }));
  }

  /** A rule changed (GM): one field of one tree's rules; chips toggle a member in a list. */
  function setRule(treeId, key, value) {
    if (!isGM()) return;
    return party.edit((p) => {
      const cur = p.trees.find((x) => x.treeId === treeId);
      if (!cur) return p;
      if (key === "spenders" || key === "receivers") {
        const list = cur[key].includes(value) ? cur[key].filter((x) => x !== value) : [...cur[key], value];
        return setTreeRules(p, treeId, { [key]: list });
      }
      return setTreeRules(p, treeId, { [key]: key === "refunds" ? value === "yes" : value });
    }, "party-tree-rules");
  }

  /** The tree's characters follow the party's player characters (the active GM keeps them in line). */
  let timer = null;
  function syncSoon() {
    if (!trees || env.game.user?.isActiveGM !== true) return;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const ids = members().map((a) => a.id);
      for (const r of rulesList()) {
        const t = trees.get(r.treeId);
        if (!t || (t.tree.assigned.length === ids.length && ids.every((id) => t.tree.assigned.includes(id)))) continue;
        await trees.edit(r.treeId, (x) => ({ ...x, assigned: ids }), "party-tree-members");
      }
    }, 300);
  }
  env.Hooks.once("ready", syncSoon);
  env.Hooks.on("createActor", syncSoon);
  env.Hooks.on("deleteActor", syncSoon);
  env.Hooks.on("updateActor", (_a, changes) => { if (changes?.ownership || changes?.type) syncSoon(); });
  // A party tree changed (progress, nodes): redraw the open Party Sheets on this tab.
  env.Hooks.on("updateJournalEntry", (doc) => {
    if (!rulesList().some((r) => r.treeId === doc.id)) return;
    for (const sheet of sheets) if (sheet.rendered && sheet.tab === "trees") sheet.render();
  });

  function release(sheet) {
    const s = state.get(sheet);
    if (s) treeSheet?.close?.(s.proxy);
  }

  function wire(sheet) {
    sheets.add(sheet);
    const s = stOf(sheet);
    if (treeSheet) treeSheet.wire(s.proxy);
    // Leaving the tab or closing the window frees the tree canvas. Once per sheet: reopening it renders "first" again.
    if (!hooked.has(sheet)) {
      hooked.add(sheet);
      sheet.addEventListener?.("render", () => { if (sheet.tab !== "trees") release(sheet); });
      sheet.addEventListener?.("close", () => { release(sheet); sheets.delete(sheet); });
    }
    sheet.element.addEventListener("click", (e) => {
      const el = e.target.closest("[data-pt]");
      if (!el || !sheet.element.contains(el)) return;
      const id = el.closest("[data-pt-tree]")?.dataset.ptTree ?? el.dataset.tree;
      switch (el.dataset.pt) {
        case "pick": s.picking = !s.picking; sheet.render(); break;
        case "assign": s.picking = false; assign(el.dataset.tree).then(() => sheet.render()); break;
        case "unassign": unassign(id); break;
        case "open": openTree(sheet, id); break;
        case "back": release(sheet); s.open = null; sheet.render(); break;
        case "as": s.as = el.dataset.actor; sheet.render(); break;
        case "rule": setRule(id, el.dataset.key, el.dataset.value); break;
        default: break;
      }
    });
  }

  /** Open: the tree right here, or (no canvas code wired) the character's own sheet on its Skill trees tab. */
  function openTree(sheet, id) {
    const s = stOf(sheet);
    if (!treeSheet) {
      const actor = env.game.actors.get(s.as);
      return actor?.sheet?.render({ force: true });
    }
    s.open = id;
    treeSheet.select(s.proxy, id);
    sheet.render();
  }

  function afterRender(sheet) {
    const s = stOf(sheet);
    if (!treeSheet) return;
    if (!s.open || !s.proxy.actor) { treeSheet.close(s.proxy); return; }
    treeSheet.select(s.proxy, s.open);
    treeSheet.afterRender(s.proxy);
  }

  return { context, wire, afterRender };
}
