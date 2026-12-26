import { TREE_LIMITS, REFUND_COSTS, SWAPS } from "../../core/trees/tree.mjs";
import * as R from "../../core/trees/rules-edit.mjs";
import { pickedBuxaItem } from "../base/buxa-items.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { notices } from "../base/notices.mjs";
import { esc } from "../../core/html.mjs";

/**
 * The Points and rules tab of the tree window (board 134): where points come from, what taking them back costs, builds,
 * what players see, the items that give or reset the tree. It edits the window's draft, so everything can be undone and
 * nothing counts before Save. One field = one path into the tree (core/trees/rules-edit).
 * deps: { env, info(uuid) → { name, img } | null, coins() → [{ id, name }], quests() → [{ uuid, name }] }
 */
const KEEP = { reindex: false };

export function createEditorRules({ env, info, coins, quests }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const thing = (uuid) => ({ uuid, name: info(uuid)?.name ?? L("BUXA.TreeEd.Gone"), img: info(uuid)?.img ?? "", gone: !info(uuid) });
  const seg = (path, list, on, word) => ({ path, opts: list.map((id) => ({ id, label: L(`${word}.${id}`), on: id === on })) });
  const levels = (path, l) => ({ path: `${path}.on`, on: l.on, every: l.every, everyPath: `${path}.every`, points: l.points, pointsPath: `${path}.points`, maxEvery: TREE_LIMITS.every, maxPoints: TREE_LIMITS.points });

  function view(ed) {
    const t = ed.draft;
    const { earn, refundCost: cost, builds } = t;
    return {
      name: t.name, img: t.img, color: t.color,
      base: earn.on ? {
        id: "", name: earn.name, placeholder: L("BUXA.TreeEd.Points"), img: earn.img, color: earn.color || t.color, canDel: t.currencies.length > 0,
        levels: levels("earn.levels", earn.levels), max: earn.max || "", isBase: true, gm: { path: "earn.gm", on: earn.gm },
        quests: { on: earn.quests.on, points: earn.quests.points, max: TREE_LIMITS.points, list: earn.quests.uuids.map(thing), add: quests().filter((q) => !earn.quests.uuids.includes(q.uuid)) },
        item: { path: "earn.item.on", on: earn.item.on, where: "earn", list: earn.item.uuids.map(thing) }
      } : null,
      curs: t.currencies.map((c) => ({
        id: c.id, name: c.name, img: c.img, color: c.color, canDel: true, levels: levels(`cur:${c.id}.levels`, c.levels), gm: { path: `cur:${c.id}.gm`, on: c.gm },
        item: { always: true, where: `cur:${c.id}`, list: c.items.map(thing) }
      })),
      canAdd: t.currencies.length < TREE_LIMITS.currencies,
      refunds: seg("refunds", ["players", "gm"], t.refunds, "BUXA.TreeEd.Set.refunds"),
      costs: seg("refundCost.kind", REFUND_COSTS, cost.kind, "BUXA.TreeEd.Set.costs"),
      money: cost.kind === "money" ? { amount: cost.amount, coins: coins().map((c) => ({ ...c, on: c.id === cost.cur })) } : null,
      costItem: cost.kind === "item" ? { where: "refund", list: cost.uuid ? [thing(cost.uuid)] : [] } : null,
      builds: builds.on, swap: seg("builds.swap", SWAPS, builds.swap, "BUXA.Tree.Swap"), swapItem: builds.swap === "item" ? { where: "swap", list: builds.items.map(thing) } : null,
      fog: { on: t.fog?.on === true, ahead: t.fog?.ahead ?? 1 }, names: t.names !== false, flow: t.flow !== false,
      look: seg("look", ["framed", "stars"], t.look, "BUXA.TreeEd.Set.look"),
      unlock: { where: "unlock", list: t.unlockItems.map(thing) }, reset: { where: "reset", list: t.resetItems.map(thing) }
    };
  }

  async function remove(ed, id) {
    const t = ed.draft;
    if (!id && !t.currencies.length) return null;
    const used = R.paidIn(t, id);
    const name = esc(id ? t.currencies.find((c) => c.id === id)?.name ?? "" : t.earn.name || L("BUXA.TreeEd.Points"));
    const key = !used ? "DelCurAsk" : id ? "DelCurAskUsed" : "DelBaseAskUsed";
    // Nothing is paid in it: no question, Undo brings it back.
    if (used && !(await ed.ask(L("BUXA.Tree.DelCurTitle"), `<p>${F(`BUXA.Tree.${key}`, { name, n: used, to: esc(t.currencies[0]?.name ?? "") })}</p>`))) return null;
    return ed.commit(id ? R.removeCur(ed.draft, id) : R.removeBase(ed.draft), KEEP);
  }

  return {
    view,
    click(ed, e) {
      const b = e.target.closest("[data-ru]");
      if (!b) return null;
      const { ru, path, value } = b.dataset;
      const t = ed.draft;
      switch (ru) {
        case "flip": return ed.commit(R.setRule(t, path, !(path === "names" || path === "flow" ? t[path] !== false : R.ruleAt(t, path) === true)), KEEP);
        case "set": {
          const next = R.setRule(t, path, value);
          // Money starts with the world's first coin.
          return ed.commit(path === "refundCost.kind" && value === "money" && !next.refundCost.cur && coins().length ? R.setRule(next, "refundCost.cur", coins()[0].id) : next, KEEP);
        }
        case "fog": return ed.commit({ ...t, fog: { on: !(t.fog?.on === true), ahead: t.fog?.ahead ?? 1 } }, KEEP);
        case "drop": return ed.commit(R.dropFromList(t, b.dataset.where, value), KEEP);
        case "add": return ed.commit(R.addCur(t, env.foundry.utils.randomID(8), L("BUXA.Tree.NewCurrency")), KEEP);
        case "addBase": return ed.commit(R.addBase(t), KEEP);
        case "remove": return remove(ed, value);
        case "img": return pickImage({ current: R.ruleAt(t, path) ?? "", last: true }).then((file) => (file === null ? null : ed.commit(R.setRule(ed.draft, path, file), KEEP)));
        default: return null;
      }
    },
    change(ed, e) {
      const { ruf, path } = e.target.dataset;
      if (!ruf) return null;
      const v = e.target.value;
      if (ruf === "quest") return v ? ed.commit(R.addToList(ed.draft, "quest", v), KEEP) : null;
      if (ruf === "num") {
        const n = Math.round(Number(v)) || 0;
        return ed.commit(R.setRule(ed.draft, path, Math.max(Number(e.target.min) || 0, Math.min(Number(e.target.max) || 9999, n))), KEEP);
      }
      if (ruf === "fog") return ed.commit({ ...ed.draft, fog: { on: true, ahead: Math.max(0, Math.min(20, Math.round(Number(v)) || 0)) } }, KEEP);
      if (ruf === "text") {
        const text = v.trim().slice(0, TREE_LIMITS.name);
        if (!text && path !== "earn.name") return ed.refresh();
        ed.commit(R.setRule(ed.draft, path, text), KEEP);
        return path === "name" ? ed.updateTitle() : null;
      }
      return ed.commit(R.setRule(ed.draft, path, v), KEEP);
    },
    async drop(ed, e) {
      const zone = e.target.closest("[data-tc-drop]");
      if (!zone) return undefined;
      e.preventDefault();
      let data = null;
      try { data = JSON.parse(e.dataTransfer.getData("text/plain")); } catch { /* not ours */ }
      if (data?.type !== "Item" || !data.uuid) return notices.warn(L("BUXA.Tree.DropItem"));
      return (await pickedBuxaItem(env, data)) ? ed.commit(R.addToList(ed.draft, zone.dataset.tcDrop, data.uuid), KEEP) : undefined;
    }
  };
}
