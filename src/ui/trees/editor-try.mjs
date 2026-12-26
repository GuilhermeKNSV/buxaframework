import { gainsOf } from "../../core/trees/totals.mjs";
import { tryLearn, tryRefund, tryStart, tryView } from "../../core/trees/try.mjs";
import { pathTo } from "../../core/trees/progress.mjs";
import { basePointsName, basePointsOn } from "../../core/trees/tree.mjs";
import { notices } from "../base/notices.mjs";
import { whyText } from "./tree-html.mjs";

/**
 * Try it (board 134): the draft played as a character of any level, in the window. Click a node to learn it (a far one
 * learns the way there), right-click to take it back; the side panel counts points and what is gained. Writes nothing.
 * deps: { env, say (node-say) }
 */
const THINGS = ["skill", "item", "effect", "dna", "tree", "money", "journal", "exchange", "upgrade", "remove"];

export function createEditorTry({ env, say }) {
  const L = (k) => env.game.i18n.localize(k);
  const why = (s) => whyText(L, s.reason, s.groupN);
  const view = (ed) => tryView(ed.draft, ed.trying);
  const show = (ed) => { ed.paint(); ed.inspector(); };

  return {
    start: () => tryStart(5),
    view,
    panel(ed) {
      const v = view(ed);
      const { now } = gainsOf(ed.draft, v.prog);
      return {
        level: v.level, nodes: Object.keys(v.prog.ranks).length, of: Object.keys(ed.draft.nodes).length,
        points: [
          ...(basePointsOn(ed.draft) ? [{ left: v.points.left, name: basePointsName(ed.draft, L("BUXA.TreeEd.Points")), color: ed.draft.earn.color || ed.draft.color }] : []),
          ...ed.draft.currencies.map((c) => ({ left: v.currencies[c.id]?.left ?? 0, name: c.name, color: c.color }))
        ],
        stats: now.stats.map((s) => say.gives({ kind: "stat", ...s })),
        things: THINGS.filter((k) => now.things[k]).map((k) => ({ label: L(`BUXA.TreeNode.Kind.${k}`), n: now.things[k] }))
      };
    },
    learn(ed, id) {
      const first = tryLearn(ed.draft, ed.trying, id);
      if (first.ok) { ed.trying = first.state; ed.canvas.celebrate(id); return show(ed); }
      // Not next to anything learned yet: learn the cheapest way there.
      const way = first.reason === "path" ? pathTo(ed.draft, ed.trying.prog, id) : null;
      let stop = first.reason;
      for (const step of way?.ids ?? []) {
        const r = tryLearn(ed.draft, ed.trying, step);
        if (!r.ok) { stop = r.reason; break; }
        ed.trying = r.state;
        ed.canvas.celebrate(step);
        stop = null;
      }
      if (stop) { const s = view(ed).states[id]; notices.info(why({ reason: stop, groupN: s?.groupN })); }
      return show(ed);
    },
    unlearn(ed, id) {
      if (!ed.trying.prog.ranks[id]) return null;
      const r = tryRefund(ed.draft, ed.trying, id);
      if (r.ok) ed.trying = r.state; else notices.info(why(r));
      return show(ed);
    },
    click(ed, e) {
      const b = e.target.closest("[data-try]");
      if (b?.dataset.try === "again") { ed.trying = tryStart(ed.trying.level); return show(ed); }
      return b?.dataset.try === "stop" ? ed.tryIt(false) : null;
    },
    change(ed, e) {
      if (e.target.dataset.tryLevel === undefined) return null;
      ed.trying = { ...ed.trying, level: Math.max(0, Math.min(1000, Math.round(Number(e.target.value)) || 0)) };
      return show(ed);
    }
  };
}
