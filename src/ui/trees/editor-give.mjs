import * as E from "../../core/trees/edit.mjs";
import { giveTo } from "../../core/trees/grow.mjs";
import { findIn, parseGive } from "../../core/trees/find.mjs";
import { cleanRarity } from "../../core/rarity.mjs";
import { esc } from "../../core/html.mjs";
import { catalog, treeTargetOf } from "../base/gives.mjs";
import { buxaRulesOf, isPickable } from "../base/buxa-items.mjs";
import { openPicker } from "../base/doc-picker.mjs";

/**
 * "Type to add" (board 134): one box that finds anything a node can give. "strength 2" → Strength +2; the name of a
 * skill, item, effect or DNA of the world gives it; a tree's name unlocks it. Empty, it lists the special kinds (one item
 * becomes another, money, a journal…) and the full picker. Arrows and Enter, or a click. A node without a name takes the
 * name and picture of the first thing it gives. With several nodes picked, all of them get it.
 * deps: { env, treesOf() → [{ id, name }], currencies() → [{ id, name }] }
 */
const SPECIAL = ["exchange", "upgrade", "remove", "journal", "dna"];

export function createGiveFinder({ env, treesOf = () => [], currencies = () => [] }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const kindOf = (k) => L(`BUXA.TreeNode.Kind.${k}`);

  /** The world's Buxa things, as what they are given as. */
  const things = () => [...(env.game.items ?? [])].flatMap((d) => {
    const rules = buxaRulesOf(d);
    if (!rules || !isPickable(d)) return [];
    const kind = rules.kind === "dna" ? "dna" : E.rewardKindOf(rules.kind);
    return [{ type: "thing", label: d.name ?? "?", sub: kindOf(kind), icon: d.img ?? "", thing: { uuid: d.uuid, name: d.name ?? "", img: d.img ?? "", rarity: cleanRarity(rules.rarity, "common"), kind } }];
  });
  function entries() {
    return [
      ...catalog().groups.flatMap((g) => g.entries).map((e) => ({ type: "stat", label: e.label, sub: e.sub, icon: e.icon, color: e.color, entry: e })),
      ...things(),
      ...treesOf().map((t) => ({ type: "reward", label: t.name, sub: L("BUXA.TreeEd.Give.tree"), reward: { kind: "tree", treeId: t.id } })),
      ...currencies().map((c) => ({ type: "money", label: c.name, sub: kindOf("money"), reward: { kind: "money", cur: c.id, amount: 1 } }))
    ];
  }
  const special = () => [
    { type: "browse", label: L("BUXA.TreeEd.Give.browse"), sub: "" },
    ...SPECIAL.map((k) => ({ type: "reward", label: L(`BUXA.TreeEd.Give.${k}`), sub: "", reward: { kind: k } })),
    ...currencies().slice(0, 1).map((c) => ({ type: "money", label: L("BUXA.TreeEd.Give.money"), sub: "", reward: { kind: "money", cur: c.id, amount: 1 } }))
  ];

  let list = [];
  let at = 0;
  let asked = { value: null, percent: false };
  const boxOf = (input) => input.closest("[data-ins-find]")?.querySelector("[data-ins-found]");

  function draw(input) {
    const box = boxOf(input);
    if (!box) return;
    asked = parseGive(input.value);
    list = asked.words.length ? findIn(asked.words, [...entries(), ...special()]) : special();
    at = Math.max(0, Math.min(at, list.length - 1));
    const amount = (e) => (e.type === "stat" && !e.entry.noAmount ? `${(asked.value ?? 1) < 0 ? "−" : "+"}${Math.abs(asked.value ?? 1)}${asked.percent && !e.entry.flatOnly ? "%" : ""}` : "");
    box.innerHTML = list.map((e, i) => `<button type="button" class="bxf-ti__found${i === at ? " is-on" : ""}" data-ins-hit="${i}" tabindex="-1">${e.icon ? `<img src="${esc(e.icon)}" alt="">` : ""}<b>${esc(e.label)}</b>${amount(e) ? `<u>${amount(e)}</u>` : ""}<em>${esc(e.sub)}</em></button>`).join("")
      || `<p class="bxf-ti__none">${esc(F("BUXA.TreeEd.Give.none", { text: input.value.trim() }))}</p>`;
    box.hidden = false;
  }
  function close(input) { const box = boxOf(input); if (box) { box.hidden = true; box.replaceChildren(); } at = 0; }

  /** Give a reward to every picked node (one node: the rank the panel shows). named: what an unnamed node is called after. */
  function give(ed, reward, named = null) {
    const one = ed.sel.nodes.length === 1;
    let t = ed.draft;
    for (const id of ed.sel.nodes) {
      const n = t.nodes[id];
      if (!n) continue;
      const rank = one ? ed.rankAt : 0;
      t = giveTo(t, id, rank, structuredClone(reward));
      if (one && named && !n.label && !n.img) t = E.patchNode(t, id, { label: named.name.slice(0, 80), ...(named.img ? { img: named.img } : {}), ...(named.rarity ? { rarity: named.rarity } : {}) });
    }
    ed.commit(t, { reindex: false });
  }
  const thingReward = (x) => (x.kind === "dna" ? { kind: "dna", uuid: x.uuid, mode: "give" } : { kind: x.kind, uuid: x.uuid });

  async function browse(ed) {
    const picked = await openPicker({ tab: "items", multi: true });
    for (const p of picked ?? []) {
      const doc = await env.foundry.utils.fromUuid(p.uuid).catch(() => null);
      const rules = doc ? buxaRulesOf(doc) : null;
      if (doc?.documentName === "JournalEntry") give(ed, { kind: "journal", uuid: p.uuid }, { name: doc.name });
      else if (rules) { const kind = rules.kind === "dna" ? "dna" : E.rewardKindOf(rules.kind); give(ed, thingReward({ kind, uuid: p.uuid }), { name: doc.name, img: doc.img, rarity: cleanRarity(rules.rarity, "common") }); }
    }
  }
  function pick(ed, i) {
    const e = list[i];
    if (!e) return null;
    const n = asked.value;
    if (e.type === "browse") return browse(ed);
    if (e.type === "stat") return give(ed, { kind: "stat", target: treeTargetOf(e.entry.target), mode: asked.percent && !e.entry.flatOnly ? "percent" : "flat", value: n ?? 1 }, { name: e.label });
    if (e.type === "thing") return give(ed, thingReward(e.thing), e.thing);
    if (e.type === "money") return give(ed, { ...e.reward, amount: Math.max(1, Math.round(n ?? 1)) });
    return give(ed, e.reward);
  }

  return {
    draw, close, pick,
    /** → true when the key was used. */
    key(ed, e) {
      const input = e.target;
      if (e.key === "Escape" && !boxOf(input)?.hidden) { e.stopPropagation(); input.value = ""; close(input); return true; }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); at = (at + (e.key === "ArrowDown" ? 1 : list.length - 1)) % Math.max(1, list.length); draw(input); boxOf(input)?.querySelector(".is-on")?.scrollIntoView({ block: "nearest" }); return true; }
      if (e.key === "Enter") { e.preventDefault(); const i = at; input.value = ""; pick(ed, i); return true; }
      return false;
    }
  };
}
