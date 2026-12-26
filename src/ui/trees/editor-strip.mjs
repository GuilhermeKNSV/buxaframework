import { checkTree } from "../../core/trees/check.mjs";
import { pointsByLevel, treeTotals } from "../../core/trees/totals.mjs";
import { basePointsName, basePointsOn } from "../../core/trees/tree.mjs";
import { esc } from "../../core/html.mjs";
import { openMenu, closeMenu } from "./editor-menu.mjs";

/**
 * The balance strip at the foot of the tree window (board 134): what the whole tree costs and gives, what level 20 has
 * by then, and what is wrong with it (a click lists the problems; a problem jumps to its node).
 * deps: { env, trees, say (node-say) } → { draw(ed) }
 */
const SHOWN = 5;
const THINGS = ["skill", "item", "effect", "dna", "tree"];

export function createEditorStrip({ env, trees, say }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const exists = (uuid) => { try { return Boolean(env.foundry.utils.fromUuidSync(uuid)); } catch { return true; /* inside a compendium: only opening it would tell */ } };

  function html(tree, problems, dirtyNote) {
    const t = treeTotals(tree);
    const [top] = pointsByLevel(tree, [20]);
    const base = basePointsOn(tree);
    const costs = [
      ...(base ? [[t.cost[""] ?? 0, basePointsName(tree, L("BUXA.TreeEd.Points"))]] : []),
      ...tree.currencies.map((c) => [t.cost[c.id] ?? 0, c.name])
    ];
    const stats = t.stats.slice(0, SHOWN).map((s) => say.gives({ kind: "stat", ...s }));
    const things = THINGS.filter((k) => t.things[k]).map((k) => `${L(`BUXA.TreeEd.Sum.${k}`)} <b>${t.things[k]}</b>`);
    return [
      dirtyNote ? `<span class="is-note">${L("BUXA.TreeEd.ShowsSaved")}</span>` : "",
      ...costs.map(([n, name], i) => `<span><b>${n}</b> ${esc(name)}${i ? "" : ` ${L("BUXA.TreeEd.Sum.all")}`}</span>`),
      base && tree.earn.levels.on ? `<span class="${top.points < (t.cost[""] ?? 0) ? "" : "is-spare"}">${F("BUXA.TreeEd.Sum.level", { level: 20, n: top.points })}</span>` : "",
      ...stats.map((s) => `<span>${esc(s)}</span>`),
      t.stats.length > SHOWN ? `<span>+${t.stats.length - SHOWN}</span>` : "",
      ...things.map((s) => `<span>${s}</span>`),
      problems.length ? `<button type="button" class="bxf-te__fix${problems.every((p) => p.kind === "empty") ? " is-soft" : ""}" data-te="fix" aria-haspopup="menu">${F(problems.length === 1 ? "BUXA.TreeEd.Fix.one" : "BUXA.TreeEd.Fix.many", { n: problems.length })}</button>` : ""
    ].filter(Boolean).join("");
  }

  function menu(ed, problems, b) {
    if (b.getAttribute("aria-expanded") === "true") return closeMenu();
    const nameOf = (p) => (p.node ? ed.draft.nodes[p.node]?.label || L("BUXA.TreeNode.Unnamed") : p.group ? ed.draft.groups.find((g) => g.id === p.group)?.name : "");
    const go = (p) => () => {
      if (ed.tab !== "build") ed.go("build");
      if (p.node && ed.draft.nodes[p.node]) { ed.canvas.focus(p.node); ed.select([p.node]); }
      if (p.group) ed.select([], { group: p.group });
    };
    // Many of a kind are one line that picks them all.
    const many = Object.entries(Object.groupBy(problems.filter((p) => p.node), (p) => p.kind)).filter(([, l]) => l.length > 3);
    const folded = new Set(many.map(([kind]) => kind));
    const rest = problems.filter((p) => !folded.has(p.kind));
    const items = many.map(([kind, l]) => ({ label: `${l.length} · ${L(`BUXA.TreeEd.Fix.${kind}`)}`, run: () => { if (ed.tab !== "build") ed.go("build"); ed.select(l.map((p) => p.node)); } }));
    items.push(...rest.slice(0, 14).map((p) => ({ label: [nameOf(p), L(`BUXA.TreeEd.Fix.${p.kind}`)].filter(Boolean).join(" · "), run: go(p) })));
    if (rest.length > 14) items.push({ title: F("BUXA.TreeEd.Fix.more", { n: rest.length - 14 }) });
    const host = ed.element.querySelector(".bxf-te");
    const r = b.getBoundingClientRect();
    openMenu(host, r.right, r.top, items, { back: b, trigger: b, alignRight: true, onClose: () => b.setAttribute("aria-expanded", "false") });
    const m = host.querySelector(":scope > .bxf-tm");
    if (m) m.style.top = `${Math.max(4, r.top - host.getBoundingClientRect().top - m.offsetHeight - 6)}px`;
    b.setAttribute("aria-expanded", "true");
    return null;
  }

  return {
    draw(ed) {
      const box = ed.part("strip");
      if (!box) return;
      const problems = checkTree(ed.draft, { exists, treeExists: (id) => Boolean(trees.get(id)) });
      ed.fix = (b) => menu(ed, problems, b);
      box.innerHTML = html(ed.draft, problems, ed.dirty && (ed.tab === "people" || ed.tab === "history"));
    }
  };
}
