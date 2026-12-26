import * as E from "../../core/trees/edit.mjs";
import * as B from "../../core/trees/build.mjs";
import * as G from "../../core/trees/grow.mjs";
import { GROUP_RULES } from "../../core/trees/groups.mjs";
import { TREE_LIMITS } from "../../core/trees/tree.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { pickedBuxaItem } from "../base/buxa-items.mjs";
import { treeTargetOf } from "../base/gives.mjs";
import { openGivePicker } from "../base/give-picker.mjs";
import { increaseTarget } from "../../core/trees/rewards.mjs";

/**
 * The tree window's side panel input (board 134; first built on boards 59 / 60): clicks, field changes and item drops
 * on [data-te-ins]. What is set for several picked nodes is set for all of them.
 * ed (the window): { draft, sel: { nodes, group, link, text }, rankAt (get / set), node(), commit(tree, o?), select(ids, other?), inspector() }
 * deps: { env, share (editor-share), newId, abilities(), give (editor-give) }
 */
// New needs start with a sensible value (board 60 B).
const NEW_NEED = {
  level: () => ({ kind: "level", min: 5 }),
  attribute: (abilities) => ({ kind: "attribute", key: abilities[0]?.value ?? "str", min: 13 }),
  class: () => ({ kind: "class", names: [] }),
  node: () => ({ kind: "node", treeId: "", nodeId: "" }),
  spent: () => ({ kind: "spent", min: 5, groupId: "" }),
  dna: () => ({ kind: "dna", uuid: "", how: "owned" }),
  quest: () => ({ kind: "quest", uuid: "" })
};
const KEEP = { reindex: false };
const LINK_FIELD = { linkStyle: "style", linkWidth: "width" };

export function createPanelInput({ env, share, newId, abilities = () => [], give = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const whole = (v, min, max) => Math.max(min, Math.min(max, Math.round(Number(v)) || 0));
  const need = (t, id, kind) => E.addNeed(t, id, NEW_NEED[kind]?.(abilities()) ?? { kind });

  function segment(ed, k, v) {
    const t = ed.draft;
    if (ed.sel.text) return ed.commit(B.patchText(t, ed.sel.text, { size: v }), KEEP);
    if (!ed.sel.nodes.length && ed.sel.link !== null && ed.sel.link !== undefined) {
      return ed.commit(k === "linkKind" ? E.setLinkType(t, ed.sel.link, v) : E.patchLink(t, ed.sel.link, { [LINK_FIELD[k]]: v }), KEEP);
    }
    return ed.sel.nodes.length ? ed.commit(B.patchMany(t, ed.sel.nodes, { [k]: v }), KEEP) : null;
  }

  return {
    click(ed, e) {
      const hit = e.target.closest("[data-ins-hit]");
      if (hit && give) return give.pick(ed, Number(hit.dataset.insHit));
      const rank = e.target.closest("[data-ins-rank]");
      if (rank) { ed.rankAt = Number(rank.dataset.insRank); return ed.inspector(); }
      const seg = e.target.closest("[data-ins-seg]");
      if (seg) return segment(ed, seg.dataset.insSeg, seg.dataset.value);
      const b = e.target.closest("[data-ins-do]");
      if (!b) return null;
      const id = ed.node();
      const ids = ed.sel.nodes;
      const i = Number(b.dataset.i);
      const t = ed.draft;
      const n = t.nodes[id];
      switch (b.dataset.insDo) {
        case "start": return ed.commit(E.patchNode(t, id, { start: !n.start }), KEEP);
        case "noColor": return ed.commit(B.patchMany(t, ids, { color: "" }), KEEP);
        case "img": return pickImage({ current: n?.img ?? "", last: true }).then((path) => (path === null ? null : ed.commit(E.patchNode(ed.draft, id, { img: path }), KEEP)));
        case "rankMore": ed.rankAt = Math.min(TREE_LIMITS.ranks - 1, n.ranks.length); return ed.commit(G.moreRanks(t, id), KEEP);
        case "rankDel": case "rankLess": {
          if (n.ranks.length <= 1) return null;
          const r = ed.rankAt;
          ed.rankAt = Math.max(0, Math.min(r, n.ranks.length - 2));
          return ed.commit(G.fewerRanks(t, id, r), KEEP);
        }
        case "grow": return ed.commit(G.switchGrow(t, id), KEEP);
        // Board 65 A: the same Give picker as the item configuration.
        case "statPick": {
          const w = n?.ranks[ed.rankAt]?.rewards[i];
          return openGivePicker({
            root: b.closest(".application") ?? document.body, anchor: b, scope: null, current: increaseTarget(w?.target), title: L("BUXA.Gives.Search"),
            onPick: (entry) => ed.commit(G.changeReward(ed.draft, id, ed.rankAt, i, { target: treeTargetOf(entry.target), ...(entry.flatOnly ? { mode: "flat" } : {}) }), KEEP)
          });
        }
        case "unreward": return ed.commit(G.takeFrom(t, id, ed.rankAt, i), KEEP);
        case "statMode": { const w = n.ranks[ed.rankAt].rewards[i]; return ed.commit(G.changeReward(t, id, ed.rankAt, i, { mode: w.mode === "percent" ? "flat" : "percent" }), KEEP); }
        case "copyAll": notices.info(L("BUXA.TreeEd.Copied")); return ed.commit(E.copyRewardsToAll(E.patchNode(t, id, { grow: undefined }), id, ed.rankAt), KEEP);
        case "unneed": return ed.commit(E.removeNeed(t, id, i), KEEP);
        // Board 101: a DNA need (owned / active), a DNA reward (give / evolve).
        case "dnaHow": return ed.commit(E.patchNeed(t, id, i, { how: b.dataset.value }), KEEP);
        case "dnaMode": return ed.commit(G.changeReward(t, id, ed.rankAt, i, { mode: b.dataset.value }), KEEP);
        case "saveTemplate": return share.saveTemplate(n);
        case "nodeFog": return ed.commit(E.patchNode(t, id, { fog: { on: !(n?.fog?.on === true), ahead: n?.fog?.ahead ?? 1 } }), KEEP);
        // Several nodes.
        case "row": case "column": return ed.commit(B.alignNodes(t, ids, b.dataset.insDo));
        case "spread": return ed.commit(B.spreadNodes(t, ids));
        case "tidy": return ed.commit(B.tidyNodes(t, ids));
        case "mirror": return ed.commit(B.flipNodes(t, ids));
        case "copyLook": return ed.commit(B.patchMany(t, ids.slice(1), B.lookOf(t.nodes[ids[0]])), KEEP);
        case "copyGives": return ed.commit(B.patchMany(t, ids.slice(1), B.givesOf(t.nodes[ids[0]])), KEEP);
        case "chain": return ed.commit(ids.slice(1).reduce((acc, x, k) => (acc.links.some((l) => (l.a === ids[k] && l.b === x) || (l.a === x && l.b === ids[k])) ? acc : E.connect(acc, ids[k], x, "to")), t), KEEP);
        case "toGroup": return ed.tool("group");
        case "duplicate": { const d = E.duplicate(t, ids, newId); ed.commit(d.tree); return ed.select(d.ids); }
        case "delete": return ed.commit(E.deleteNodes(t, ids));
        // A group.
        case "deleteGroup": return ed.commit(E.deleteGroup(t, ed.sel.group));
        case "groupFree": {
          const g = t.groups.find((x) => x.id === ed.sel.group);
          const inside = E.nodesIn(t, g.x, g.y, g.x + g.w, g.y + g.h);
          return ed.commit(E.patchGroup(t, g.id, { capstone: g.capstone ? "" : inside.at(-1) ?? "", capAt: 0 }), KEEP);
        }
        case "groupPick": { const g = t.groups.find((x) => x.id === ed.sel.group); return ed.select(E.nodesIn(t, g.x, g.y, g.x + g.w, g.y + g.h)); }
        case "bg": case "groupBg": {
          // Background art (board 60): the tree's or the picked group's picture, faded behind the nodes.
          const g = ed.sel.group;
          const current = b.dataset.insDo === "bg" ? t.bg : t.groups.find((x) => x.id === g)?.bg;
          return pickImage({ current: current ?? "", last: true }).then((path) => (path === null ? null : ed.commit(b.dataset.insDo === "bg" ? { ...ed.draft, bg: path } : E.patchGroup(ed.draft, g, { bg: path }), KEEP)));
        }
        case "noBg": return ed.commit({ ...t, bg: "" }, KEEP);
        case "noGroupBg": return ed.commit(E.patchGroup(t, ed.sel.group, { bg: "" }), KEEP);
        // A line.
        case "linkFlip": return ed.commit(E.flipLink(t, ed.sel.link), KEEP);
        case "linkNoColor": return ed.commit(E.patchLink(t, ed.sel.link, { color: null }), KEEP);
        case "linkDelete": { const li = ed.sel.link; ed.select([]); return ed.commit(E.disconnect(t, li)); }
        case "textDelete": { const x = ed.sel.text; ed.select([]); return ed.commit(B.deleteText(t, x), KEEP); }
        // The tree.
        case "flow": return ed.commit({ ...t, flow: t.flow === false }, KEEP);
        case "names": return ed.commit({ ...t, names: t.names === false }, KEEP);
        case "fog": return ed.commit({ ...t, fog: { on: !(t.fog?.on === true), ahead: t.fog?.ahead ?? 1 } }, KEEP);
        default: return null;
      }
    },

    change(ed, e) {
      const f = e.target.dataset.ins;
      if (!f) return null;
      const id = ed.node();
      const ids = ed.sel.nodes;
      const t = ed.draft;
      const v = e.target.value;
      const i = Number(e.target.dataset.i);
      const num = Number(v);
      const r = ed.rankAt;
      const reward = (patch) => ed.commit(G.changeReward(t, id, r, i, patch), KEEP);
      const needs = (patch) => ed.commit(E.patchNeed(t, id, i, patch), KEEP);
      const group = (patch) => ed.commit(E.patchGroup(t, ed.sel.group, patch), KEEP);
      switch (f) {
        case "addNeed": return v ? ed.commit(need(t, id, v), KEEP) : null;
        case "label": return ed.commit(E.patchNode(t, id, { label: v.slice(0, TREE_LIMITS.name) }), KEEP);
        case "rarity": return v === "?" ? null : ed.commit(B.patchMany(t, ids, { rarity: v }), KEEP);
        case "color": return ed.commit(B.patchMany(t, ids, { color: v }), KEEP);
        case "lore": return v.slice(0, 4000) === (t.nodes[id]?.lore ?? "") ? null : ed.commit(E.patchNode(t, id, { lore: v.slice(0, 4000) }), KEEP);
        case "cost": return ed.commit(G.changeRank(t, id, r, { cost: whole(v, 0, TREE_LIMITS.cost) }), KEEP);
        case "allCost": return v === "" ? null : ed.commit(ids.reduce((acc, x) => G.changeRank(acc, x, 0, { cost: whole(v, 0, TREE_LIMITS.cost) }), t), KEEP);
        case "rankCur": return ed.commit(G.changeRank(t, id, r, { cur: v }), KEEP);
        case "growCost": return ed.commit(G.changeGrow(t, id, { cost: whole(v, -TREE_LIMITS.cost, TREE_LIMITS.cost) }), KEEP);
        case "growBy": return ed.commit(G.changeGrow(t, id, { by: { [i]: Number.isFinite(num) ? num : 0 } }), KEEP);
        case "statValue": return reward({ value: Number.isFinite(num) ? num : 0 });
        case "rewardTree": return reward({ treeId: v });
        case "rewardCur": return reward({ cur: v });
        case "rewardAmount": return reward({ amount: Math.max(1, Math.round(num) || 1) });
        case "dnaActivate": return reward({ activate: v });
        case "needMin": return needs({ min: Math.max(1, Math.round(num) || 1) });
        case "needScore": return needs({ min: Math.max(0, Math.round(num) || 0) });
        case "needTree": return needs({ treeId: v });
        case "needKey": return needs({ key: v });
        case "needClass": return needs({ names: v.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean).slice(0, 8) });
        case "needNodeTree": return needs({ treeId: v, nodeId: "" });
        case "needNode": return needs({ nodeId: v });
        case "needGroup": return needs({ groupId: v });
        case "needQuest": return needs({ uuid: v });
        case "groupCap": return group({ capstone: v });
        case "groupName": return group({ name: v.slice(0, TREE_LIMITS.name) });
        case "groupColor": return group({ color: v });
        case "groupCapAt": return group({ capAt: whole(v, 0, GROUP_RULES.capAt) });
        case "groupMax": return group({ max: whole(v, 0, GROUP_RULES.max) });
        case "groupLevel": return group({ openLevel: whole(v, 0, GROUP_RULES.openLevel) });
        case "groupSpent": return group({ openSpent: whole(v, 0, GROUP_RULES.openSpent) });
        case "linkColor": return ed.commit(E.patchLink(t, ed.sel.link, { color: v }), KEEP);
        case "linkA": return ed.commit(E.relink(t, ed.sel.link, "a", v), KEEP);
        case "linkB": return ed.commit(E.relink(t, ed.sel.link, "b", v), KEEP);
        case "text": return v.trim() ? ed.commit(B.patchText(t, ed.sel.text, { text: v.trim().slice(0, TREE_LIMITS.name) }), KEEP) : null;
        case "textColor": return ed.commit(B.patchText(t, ed.sel.text, { color: v }), KEEP);
        case "fogAhead": return ed.commit({ ...t, fog: { on: true, ahead: whole(v, 0, 20) } }, KEEP);
        case "nodeFogAhead": return ed.commit(E.patchNode(t, id, { fog: { on: true, ahead: whole(v, 0, 20) } }), KEEP);
        default: return null;
      }
    },

    async drop(ed, e) {
      const zone = e.target.closest("[data-ins-drop]");
      const id = ed.node();
      if (!zone && !(id && e.target.closest("[data-ins-gives]"))) return undefined;
      e.preventDefault();
      let data = null;
      try { data = JSON.parse(e.dataTransfer.getData("text/plain")); } catch { /* not ours */ }
      // Dropped anywhere on "Gives": one more reward of the open rank (a journal may be read, an item given).
      if (!zone) {
        if (data?.type === "JournalEntry" && data.uuid) return ed.commit(G.giveTo(ed.draft, id, ed.rankAt, { kind: "journal", uuid: data.uuid }), KEEP);
        if (data?.type !== "Item" || !data.uuid) return notices.warn(L("BUXA.TreeEd.DropItem"));
        const got = await pickedBuxaItem(env, data);
        const kind = got ? env.foundry.utils.fromUuidSync?.(data.uuid)?.flags?.[MODULE_ID]?.item?.kind : null;
        return got ? ed.commit(G.giveTo(ed.draft, id, ed.rankAt, kind === "dna" ? { kind: "dna", uuid: data.uuid, mode: "give" } : { kind: E.rewardKindOf(kind), uuid: data.uuid }), KEEP) : undefined;
      }
      const [what, i0, field] = zone.dataset.insDrop.split(":");
      const i = Number(i0);
      const rank = ed.rankAt;
      const rw = what === "reward" ? ed.draft.nodes?.[id]?.ranks?.[rank]?.rewards?.[i] : null;
      // Board 100: a "journal" reward takes a journal dropped from the Journal tab.
      if (rw?.kind === "journal") {
        if (data?.type !== "JournalEntry" || !data.uuid) return notices.warn(L("BUXA.TreeEd.DropJournal"));
        return ed.commit(G.changeReward(ed.draft, id, rank, i, { uuid: data.uuid }), KEEP);
      }
      if (data?.type !== "Item" || !data.uuid) return notices.warn(L("BUXA.TreeEd.DropItem"));
      // Buxa items only (owner): a plain dnd5e item is refused with a short reason.
      if (!(await pickedBuxaItem(env, data)) || !id) return undefined;
      // Board 101: DNA rows take a DNA only.
      const nd = what === "need" ? ed.draft.nodes?.[id]?.needs?.[i] : null;
      if ((rw?.kind === "dna" || nd?.kind === "dna") && env.foundry.utils.fromUuidSync?.(data.uuid)?.flags?.[MODULE_ID]?.item?.kind !== "dna") return notices.warn(L("BUXA.TreeEd.DropDna"));
      if (what === "reward") ed.commit(G.changeReward(ed.draft, id, rank, i, { [field]: data.uuid }), KEEP);
      if (what === "need") ed.commit(E.patchNeed(ed.draft, id, i, { uuid: data.uuid }), KEEP);
      return undefined;
    }
  };
}
