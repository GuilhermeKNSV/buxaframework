import { gainsOf } from "../../core/trees/totals.mjs";
import { planCost } from "../../core/trees/progress.mjs";
import { esc } from "../../core/html.mjs";

/**
 * Around a tree being played (board 134): what it gives the character and what the plan would add, the line under it
 * (the plan, Undo, Show in chat), the nodes a search or "Can learn" lights up, and the arrow keys.
 * v: a trees.view(). Everything here only reads; sheet-trees learns, refunds and draws the tree.
 * deps: { env, say (node-say), info(uuid) → { name, img, sub } | null }
 */
const THINGS = ["skill", "item", "effect", "dna", "tree"];
const ARROWS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

export function createTreePlay({ env, say, info }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const many = (what, n) => F(`BUXA.TreeSheet.${what}${n === 1 ? "One" : "N"}`, { n });
  const secret = (v, id) => v.states[id]?.state === "hidden";
  const learnedOf = (v) => Object.keys(v.prog.ranks).filter((id) => v.tree.nodes[id] && v.prog.ranks[id] > 0);
  const signed = (s, n = s.value) => `${n >= 0 ? "+" : "−"}${Math.abs(n)}${s.mode === "percent" ? "%" : ""}`;

  /** One row per stat, one per thing given: { name, now, more } (more: only the plan's part). */
  function rows(v, plan) {
    const { now, more } = gainsOf(v.tree, v.prog, plan);
    const key = (s) => `${s.target.kind}:${s.target.key}:${s.target.field}:${s.mode}`;
    const stats = new Map(now.stats.map((s) => [key(s), { name: say.statName(s), now: signed(s), more: "" }]));
    for (const s of more.stats) { const row = stats.get(key(s)) ?? { name: say.statName(s), now: "", more: "" }; stats.set(key(s), { ...row, more: signed(s) }); }
    const things = new Map();
    const put = (r, planned) => {
      for (const w of r?.rewards ?? []) {
        if (!THINGS.includes(w.kind)) continue;
        const k = `${w.kind}:${w.uuid ?? w.treeId}`;
        const d = w.uuid ? info(w.uuid) : null;
        const row = things.get(k) ?? { name: d?.name ?? say.gives(w), img: d?.img ?? "", uuid: d ? w.uuid : "", kind: L(`BUXA.TreeNode.Kind.${w.kind}`), planned };
        things.set(k, { ...row, planned: row.planned && planned });
      }
    };
    for (const id of learnedOf(v)) for (const r of v.tree.nodes[id].ranks.slice(0, v.prog.ranks[id])) put(r, false);
    for (const id of plan) put(v.tree.nodes[id]?.ranks[v.prog.ranks[id] ?? 0], true);
    return { stats: [...stats.values()], things: [...things.values()] };
  }

  /** What the tree gives, beside it. */
  function sideHtml(v, plan) {
    const { stats, things } = rows(v, plan);
    const seen = Object.keys(v.tree.nodes).filter((id) => !secret(v, id)).length;
    const line = (t) => `${t.img ? `<img src="${esc(t.img)}" alt="">` : ""}<span>${esc(t.name)}<small>${esc(t.kind)}</small></span>`;
    return `<h4>${L("BUXA.TreeSheet.GivesYou")}<span>${learnedOf(v).length} / ${seen}</span></h4>
      ${stats.map((s) => `<p class="bxf-tt__gain"><span>${esc(s.name)}</span>${s.now ? `<b>${esc(s.now)}</b>` : ""}${s.more ? `<b class="is-more">${esc(s.more)}</b>` : ""}</p>`).join("")}
      ${things.map((t) => (t.uuid ? `<button type="button" class="bxf-tt__got${t.planned ? " is-more" : ""}" data-tt="open" data-uuid="${esc(t.uuid)}">${line(t)}</button>` : `<p class="bxf-tt__got${t.planned ? " is-more" : ""}">${line(t)}</p>`)).join("")}
      ${stats.length || things.length ? "" : `<p class="bxf-tt__bsay">${L("BUXA.TreeSheet.NothingYet")}</p>`}`;
  }

  /** The line under the tree. undo: the node learned last, when it can be taken back. */
  function footHtml(v, plan, undo) {
    const { need, total } = planCost(v.tree, v.prog, plan);
    const short = Object.entries(need).some(([cur, n]) => n > (cur ? v.currencies?.[cur]?.left ?? 0 : v.points.left));
    const name = undo ? v.tree.nodes[undo]?.label || L("BUXA.TreeNode.Unnamed") : "";
    return [
      plan.length ? `<span class="bxf-tt__plansay${short ? " is-short" : ""}">${L("BUXA.TreeSheet.PlanSays")}: ${many("Nodes", plan.length)} · ${many("Points", total)}</span>` : "<span></span>",
      undo && !plan.length ? `<button type="button" class="bxf-btn bxf-btn--quiet" data-tt="undo">${F("BUXA.TreeSheet.UndoOne", { name: esc(name) })}</button>` : "",
      learnedOf(v).length && !plan.length ? `<button type="button" class="bxf-btn bxf-btn--quiet" data-tt="share">${L("BUXA.TreeSheet.Share")}</button>` : "",
      plan.length ? `<button type="button" class="bxf-btn bxf-btn--quiet" data-tt="clearplan">${L("BUXA.TreeSheet.ClearPlan")}</button><button type="button" class="bxf-btn bxf-btn--primary" data-tt="learnplan"${short ? " disabled" : ""}>${L("BUXA.TreeSheet.LearnPlan")}</button>` : ""
    ].join("");
  }

  /** The nodes to light up: a search (name, lore, what it gives), only what can be learned now, or both. */
  function lit(v, { query = "", can = false }) {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length && !can) return [];
    return Object.values(v.tree.nodes).filter((n) => !secret(v, n.id) && (!can || v.states[n.id]?.canLearn) && words.every((w) => say.words(n).includes(w))).map((n) => n.id);
  }
  const canCount = (v) => Object.values(v.states).filter((s) => s.canLearn).length;

  /** The node an arrow key goes to: the nearest one that way. → id | null (not an arrow, or nothing there) */
  function step(v, from, key) {
    const dir = ARROWS[key];
    if (!dir) return null;
    const at = v.tree.nodes[from];
    if (!at) return (Object.values(v.tree.nodes).find((n) => n.start && !secret(v, n.id)) ?? Object.values(v.tree.nodes).find((n) => !secret(v, n.id)))?.id ?? null;
    let best = null;
    let cost = Infinity;
    for (const n of Object.values(v.tree.nodes)) {
      if (n.id === from || secret(v, n.id)) continue;
      const [dx, dy] = [n.x - at.x, n.y - at.y];
      const along = dx * dir[0] + dy * dir[1];
      const across = Math.abs(dx * dir[1]) + Math.abs(dy * dir[0]);
      if (along < 8 || across > along * 2.2) continue;
      if (along + across * 1.8 < cost) { cost = along + across * 1.8; best = n.id; }
    }
    return best;
  }

  /** The build as a chat card. */
  function share(actor, v) {
    const { stats, things } = rows(v, []);
    const list = [...stats.map((s) => `${s.name} ${s.now}`), ...things.map((t) => t.name)];
    const img = v.tree.img || actor.img;
    const CM = env.CONFIG.ChatMessage.documentClass;
    return CM.create({
      content: `<div class="bxf-tt-chat is-build">${img ? `<img src="${esc(img)}" alt="">` : ""}<div><p><b>${esc(v.tree.name)}</b> · ${many("Nodes", learnedOf(v).length)}</p>${list.length ? `<p>${list.map(esc).join(" · ")}</p>` : ""}</div></div>`,
      speaker: CM.getSpeaker({ actor })
    });
  }

  return { sideHtml, footHtml, lit, canCount, step, share, isArrow: (key) => Object.hasOwn(ARROWS, key) };
}
