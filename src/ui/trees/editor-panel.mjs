import * as E from "../../core/trees/edit.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { pickedBuxaItem } from "../base/buxa-items.mjs";
import { catalog, treeTargetOf } from "../base/gives.mjs";
import { openGivePicker } from "../base/give-picker.mjs";
import { increaseTarget } from "../../core/trees/rewards.mjs";

/**
 * The tree editor's side panel input (board 59 / 60): clicks, field changes and item drops on [data-te-ins].
 * ed (from the editor): { draft, sel, rankAt (get / set), tab (set), node(), commit(tree, o?), select(ids), inspector() }
 * deps: { env, share (editor-share), newId, abilities() }
 */
// New needs start with a sensible value (board 60 B).
const NEW_NEED = {
  level: () => ({ kind: "level", min: 5 }),
  attribute: (abilities) => ({ kind: "attribute", key: abilities[0]?.value ?? "str", min: 13 }),
  class: () => ({ kind: "class", names: [] }),
  node: () => ({ kind: "node", treeId: "", nodeId: "" }),
  spent: () => ({ kind: "spent", min: 5, groupId: "" }),
  // Board 101.
  dna: () => ({ kind: "dna", uuid: "", how: "owned" }),
  quest: () => ({ kind: "quest", uuid: "" })
};

export function createPanelInput({ env, share, newId, abilities = () => [] }) {
  const L = (k) => env.game.i18n.localize(k);
  const newReward = (kind) => {
    const first = catalog().groups[0]?.entries[0]?.target ?? { kind: "attribute", key: "con", field: "value" };
    return kind === "stat" ? { kind: "stat", target: treeTargetOf(first), mode: "flat", value: 1 } : { kind };
  };
  return {
    click(ed, e) {
      const tab = e.target.closest("[data-ins-tab]");
      if (tab) { ed.tab = tab.dataset.insTab; return ed.inspector(); }
      const rank = e.target.closest("[data-ins-rank]");
      if (rank) { ed.rankAt = Number(rank.dataset.insRank); return ed.inspector(); }
      const seg = e.target.closest("[data-ins-seg]");
      const id = ed.node();
      // Owner 2026-11-29: a picked line — its type (one way / both ways / either-or), style and width.
      const li = ed.sel.link;
      if (seg && li !== null && li !== undefined) {
        const k = seg.dataset.insSeg;
        const v = seg.dataset.value;
        if (k === "linkKind") return ed.commit(E.setLinkType(ed.draft, li, v), { reindex: false });
        if (k === "linkStyle" || k === "linkWidth") return ed.commit(E.patchLink(ed.draft, li, { [k === "linkStyle" ? "style" : "width"]: v }), { reindex: false });
      }
      if (seg && id) return ed.commit(E.patchNode(ed.draft, id, { [seg.dataset.insSeg]: seg.dataset.value }), { reindex: false });
      const b = e.target.closest("[data-ins-do]");
      if (!b) return null;
      const i = Number(b.dataset.i);
      const t = ed.draft;
      const all = (patch) => ed.sel.nodes.reduce((acc, x) => E.patchNode(acc, x, patch), t);
      switch (b.dataset.insDo) {
        case "start": return ed.commit(E.patchNode(t, id, { start: !t.nodes[id].start }), { reindex: false });
        case "noColor": return ed.commit(E.patchNode(t, id, { color: "" }), { reindex: false });
        case "img": return pickImage({ current: t.nodes[id]?.img ?? "", last: true }).then((path) => (path === null ? null : ed.commit(E.patchNode(ed.draft, id, { img: path }), { reindex: false })));
        case "rankMore": ed.rankAt = t.nodes[id].ranks.length; return ed.commit(E.addRankCopy(t, id), { reindex: false });
        case "rankDel": if (t.nodes[id].ranks.length <= 1) return null; ed.rankAt = Math.max(0, Math.min(ed.rankAt, t.nodes[id].ranks.length - 2)); return ed.commit(E.removeRank(t, id, i), { reindex: false });
        case "rankLess": if (t.nodes[id].ranks.length <= 1) return null; ed.rankAt = Math.min(ed.rankAt, t.nodes[id].ranks.length - 2); return ed.commit(E.setRanks(t, id, t.nodes[id].ranks.length - 1), { reindex: false });
        case "reward": return ed.commit(E.addReward(t, id, ed.rankAt, newReward(b.dataset.kind)), { reindex: false });
        // Board 65 A: the same Give picker as the item configuration.
        case "statPick": {
          const w = t.nodes[id]?.ranks[ed.rankAt]?.rewards[i];
          return openGivePicker({
            root: b.closest(".application") ?? document.body, anchor: b, scope: null, current: increaseTarget(w?.target), title: L("BUXA.Gives.Search"),
            onPick: (entry) => ed.commit(E.patchReward(ed.draft, id, ed.rankAt, i, { target: treeTargetOf(entry.target), ...(entry.flatOnly ? { mode: "flat" } : {}) }), { reindex: false })
          });
        }
        case "unreward": return ed.commit(E.removeReward(t, id, ed.rankAt, i), { reindex: false });
        case "statFlat": return ed.commit(E.patchReward(t, id, ed.rankAt, i, { mode: "flat" }), { reindex: false });
        case "statPct": return ed.commit(E.patchReward(t, id, ed.rankAt, i, { mode: "percent" }), { reindex: false });
        case "copyAll": notices.info(L("BUXA.TreeEd.Copied")); return ed.commit(E.copyRewardsToAll(t, id, ed.rankAt), { reindex: false });
        case "need": return ed.commit(E.addNeed(t, id, NEW_NEED[b.dataset.kind]?.(abilities()) ?? { kind: b.dataset.kind }), { reindex: false });
        case "unneed": return ed.commit(E.removeNeed(t, id, i), { reindex: false });
        // Board 101: a DNA need (owned / active), a DNA reward (give / evolve).
        case "dnaHow": return ed.commit(E.patchNeed(t, id, i, { how: b.dataset.value }), { reindex: false });
        case "dnaMode": return ed.commit(E.patchReward(t, id, ed.rankAt, i, { mode: b.dataset.value }), { reindex: false });
        case "deleteGroup": return ed.commit(E.deleteGroup(t, ed.sel.group));
        case "saveTemplate": return share.saveTemplate(t.nodes[id]);
        case "bg": case "groupBg": {
          // Background art (board 60): the tree's or the selected group's picture, faded behind the nodes.
          const g = ed.sel.group;
          const current = b.dataset.insDo === "bg" ? t.bg : t.groups.find((x) => x.id === g)?.bg;
          return pickImage({ current: current ?? "", last: true }).then((path) => (path === null ? null : ed.commit(b.dataset.insDo === "bg" ? { ...ed.draft, bg: path } : E.patchGroup(ed.draft, g, { bg: path }), { reindex: false })));
        }
        case "noBg": return ed.commit({ ...t, bg: "" }, { reindex: false });
        case "noGroupBg": return ed.commit(E.patchGroup(t, ed.sel.group, { bg: "" }), { reindex: false });
        case "flow": return ed.commit({ ...t, flow: t.flow === false }, { reindex: false });
        case "linkFlip": return ed.commit(E.flipLink(t, ed.sel.link), { reindex: false });
        case "linkNoColor": return ed.commit(E.patchLink(t, ed.sel.link, { color: null }), { reindex: false });
        case "linkDelete": { const li = ed.sel.link; ed.select([]); return ed.commit(E.disconnect(t, li)); }
        // Board 91: show only N nodes ahead — for the whole tree, or from this node on.
        case "fog": return ed.commit({ ...t, fog: { on: !(t.fog?.on === true), ahead: t.fog?.ahead ?? 1 } }, { reindex: false });
        case "nodeFog": { const n = t.nodes[id]; return ed.commit(E.patchNode(t, id, { fog: { on: !(n?.fog?.on === true), ahead: n?.fog?.ahead ?? 1 } }), { reindex: false }); }
        case "allSm": return ed.commit(all({ size: "sm" }), { reindex: false });
        case "allLg": return ed.commit(all({ size: "lg" }), { reindex: false });
        case "allSquare": return ed.commit(all({ shape: "square" }), { reindex: false });
        case "allRound": return ed.commit(all({ shape: "round" }), { reindex: false });
        case "duplicate": { const d = E.duplicate(t, ed.sel.nodes, newId); ed.commit(d.tree); return ed.select(d.ids); }
        case "delete": return ed.commit(E.deleteNodes(t, ed.sel.nodes));
        default: return null;
      }
    },

    change(ed, e) {
      const f = e.target.dataset.ins;
      if (!f) return;
      const id = ed.node();
      const t = ed.draft;
      const v = e.target.value;
      const i = Number(e.target.dataset.i);
      const num = Number(v);
      const keep = { reindex: false };
      switch (f) {
        // Board 117 A: "+ Reward" and "+ Need" are menus.
        case "addReward": return v ? ed.commit(E.addReward(t, id, ed.rankAt, newReward(v)), keep) : null;
        case "addNeed": return v ? ed.commit(E.addNeed(t, id, NEW_NEED[v]?.(abilities()) ?? { kind: v }), keep) : null;
        case "label": return ed.commit(E.patchNode(t, id, { label: v.slice(0, 80) }), keep);
        case "rarity": return ed.commit(E.patchNode(t, id, { rarity: v }), keep);
        case "color": return ed.commit(E.patchNode(t, id, { color: v }), keep);
        case "lore": return v.slice(0, 4000) === (t.nodes[id]?.lore ?? "") ? null : ed.commit(E.patchNode(t, id, { lore: v.slice(0, 4000) }), keep);
        case "cost": return ed.commit(E.patchRank(t, id, ed.rankAt, { cost: Math.max(0, Math.min(99, Math.round(num) || 0)) }), keep);
        case "statValue": return ed.commit(E.patchReward(t, id, ed.rankAt, i, { value: Number.isFinite(num) ? num : 0 }), keep);
        case "statTarget": { const [kind, key, field] = v.split(":"); return ed.commit(E.patchReward(t, id, ed.rankAt, i, { target: { kind, key, field } }), keep); }
        case "needMin": return ed.commit(E.patchNeed(t, id, i, { min: Math.max(1, Math.round(num) || 1) }), keep);
        case "needTree": return ed.commit(E.patchNeed(t, id, i, { treeId: v }), keep);
        case "needKey": return ed.commit(E.patchNeed(t, id, i, { key: v }), keep);
        case "needScore": return ed.commit(E.patchNeed(t, id, i, { min: Math.max(0, Math.round(num) || 0) }), keep);
        case "needClass": return ed.commit(E.patchNeed(t, id, i, { names: v.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean).slice(0, 8) }), keep);
        case "needNodeTree": return ed.commit(E.patchNeed(t, id, i, { treeId: v, nodeId: "" }), keep);
        case "needNode": return ed.commit(E.patchNeed(t, id, i, { nodeId: v }), keep);
        case "needGroup": return ed.commit(E.patchNeed(t, id, i, { groupId: v }), keep);
        case "rankCur": return ed.commit(E.patchRank(t, id, ed.rankAt, { cur: v }), keep);
        case "rewardTree": return ed.commit(E.patchReward(t, id, ed.rankAt, i, { treeId: v }), keep);
        case "rewardCur": return ed.commit(E.patchReward(t, id, ed.rankAt, i, { cur: v }), keep);
        case "needQuest": return ed.commit(E.patchNeed(t, id, i, { uuid: v }), keep);
        case "dnaActivate": return ed.commit(E.patchReward(t, id, ed.rankAt, i, { activate: v }), keep);
        case "rewardAmount": return ed.commit(E.patchReward(t, id, ed.rankAt, i, { amount: Math.max(1, Math.round(num) || 1) }), keep);
        case "groupCap": return ed.commit(E.patchGroup(t, ed.sel.group, { capstone: v }), keep);
        case "groupName": return ed.commit(E.patchGroup(t, ed.sel.group, { name: v.slice(0, 80) }), keep);
        case "groupColor": return ed.commit(E.patchGroup(t, ed.sel.group, { color: v }), keep);
        case "linkColor": return ed.commit(E.patchLink(t, ed.sel.link, { color: v }), keep);
        case "linkA": return ed.commit(E.relink(t, ed.sel.link, "a", v), keep);
        case "linkB": return ed.commit(E.relink(t, ed.sel.link, "b", v), keep);
        case "fogAhead": return ed.commit({ ...t, fog: { on: true, ahead: Math.max(0, Math.min(20, Math.round(num) || 0)) } }, keep);
        case "nodeFogAhead": return ed.commit(E.patchNode(t, id, { fog: { on: true, ahead: Math.max(0, Math.min(20, Math.round(num) || 0)) } }), keep);
        case "allColor": return ed.commit(ed.sel.nodes.reduce((acc, x) => E.patchNode(acc, x, { color: v }), t), keep);
        default: return null;
      }
    },

    async drop(ed, e) {
      const zone = e.target.closest("[data-ins-drop]");
      if (!zone) return;
      e.preventDefault();
      let data = null;
      try { data = JSON.parse(e.dataTransfer.getData("text/plain")); } catch { /* not ours */ }
      const [what0, i0] = zone.dataset.insDrop.split(":");
      // Board 100: a "journal" reward takes a journal dropped from the sidebar or the codex.
      const rw = what0 === "reward" ? ed.draft.nodes?.[ed.node()]?.ranks?.[ed.rankAt]?.rewards?.[Number(i0)] : null;
      if (rw?.kind === "journal") {
        if (data?.type !== "JournalEntry" || !data.uuid) return notices.warn(L("BUXA.TreeEd.DropJournal"));
        return ed.commit(E.patchReward(ed.draft, ed.node(), ed.rankAt, Number(i0), { uuid: data.uuid }), { reindex: false });
      }
      if (data?.type !== "Item" || !data.uuid) return notices.warn(L("BUXA.TreeEd.DropItem"));
      // Buxa items only (owner): a plain dnd5e item is refused with a short reason.
      if (!(await pickedBuxaItem(env, data))) return;
      const id = ed.node();
      if (!id) return;
      const [what, i, field] = zone.dataset.insDrop.split(":");
      // Board 101: DNA rows take a DNA only.
      const nd = what === "need" ? ed.draft.nodes?.[id]?.needs?.[Number(i)] : null;
      if ((rw?.kind === "dna" || nd?.kind === "dna") && env.foundry.utils.fromUuidSync?.(data.uuid)?.flags?.[MODULE_ID]?.item?.kind !== "dna") return notices.warn(L("BUXA.TreeEd.DropDna"));
      if (what === "reward") ed.commit(E.patchReward(ed.draft, id, ed.rankAt, Number(i), { [field]: data.uuid }), { reindex: false });
      if (what === "need") ed.commit(E.patchNeed(ed.draft, id, Number(i), { uuid: data.uuid }), { reindex: false });
    }
  };
}
