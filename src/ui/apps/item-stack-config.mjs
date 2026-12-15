import { newRow, ROW_KINDS } from "../../core/items/stack-rows.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { openPopover } from "../base/popover.mjs";
import { groupsOf } from "../../core/items/groups.mjs";
import { scopeView } from "./group-scope.mjs";

/**
 * Configure → Function → Stacks (board 68 C): one ordered list of rows — Needs · Use up · Give · If — read top to
 * bottom when the item is used. The stack of each row is picked from a visual picker (pictures, names, search).
 */
const seg = (path, values, current, label) => values.map((v) => ({ path, value: v, on: v === current, label: label(v) }));

/** info(uuid) → { name, img, rarity } | null · → { rows, add } */
export function buildStackRowsView({ draft, info, localize: L }) {
  // 2026-12-12: "on a win" once a dice group tests against something; "Only for" once there are two groups.
  const canWin = groupsOf(draft).some((g) => g.against?.kind && g.against.kind !== "none");
  const pick = (uuid) => { const d = uuid ? info(uuid) : null; return d ? { name: d.name, img: d.img, color: rarityColorVar(d.rarity ?? "common") } : null; };
  const rows = (draft.stacks ?? []).map((r, i) => {
    const p = `stacks.${i}`;
    const row = { i, p, kind: r.kind, label: L(`BUXA.ItemStacks.Kind.${r.kind}`), picked: pick(r.uuid), n: r.n, showOnly: r.showOnly === true,
      who: seg(`${p}.who`, ["user", "target"], r.who, (v) => L(`BUXA.ItemStacks.Who.${v}`)), scope: scopeView(draft, r, p, L) };
    if (r.kind === "need" || r.kind === "if") row.cmp = seg(`${p}.cmp`, ["min", "exact", "max"], r.cmp, (v) => L(`BUXA.ItemStacks.Cmp.${v}`));
    if (r.kind === "need") Object.assign(row, { isNeed: true, ifNot: seg(`${p}.ifNot`, ["block", "skip"], r.ifNot, (v) => L(`BUXA.ItemStacks.IfNot.${v}`)) });
    if (r.kind === "take") row.isTake = true;
    if (r.kind === "give") Object.assign(row, { isGive: true, chance: r.chance, on: seg(`${p}.on`, canWin || r.on === "win" ? ["use", "hit", "win"] : ["use", "hit"], r.on, (v) => L(`BUXA.ItemStacks.On.${v}`)) });
    if (r.kind === "if") {
      const t = r.then ?? {};
      Object.assign(row, { isIf: true, then: seg(`${p}.then.kind`, ["damage", "give", "take"], t.kind, (v) => L(`BUXA.ItemStacks.Then.${v}`)),
        damage: t.kind === "damage", give: t.kind === "give", formula: t.formula ?? "1d6", per: t.per === true, thenPicked: pick(t.uuid), thenN: t.n ?? 1 });
    }
    return row;
  });
  return { rows, add: ROW_KINDS.map((k) => ({ kind: k, label: L(`BUXA.ItemStacks.Kind.${k}`) })), can: rows.length < 16 };
}

/**
 * Clicks of the Stacks card. deps: { scope, get(), set(draft), newId(), stacks() → [{ uuid, name, img, rarity, line }], L }
 */
export function wireStackRows(root, { scope, get, set, newId, stacks, L }) {
  const esc = (x) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const setPath = (d, path, value) => {
    const parts = path.split(".");
    const out = structuredClone(d);
    let o = out;
    for (const k of parts.slice(0, -1)) o = o[k];
    o[parts.at(-1)] = value;
    return out;
  };

  function picker(anchor, onPick) {
    const tiles = stacks().sort((a, b) => a.name.localeCompare(b.name)).map((r) => `<button type="button" class="bxf-give__tile" data-pop="${esc(r.uuid)}" data-words="${esc(r.name.toLowerCase())}" style="--gc: ${esc(rarityColorVar(r.rarity ?? "common"))}"><span class="bxf-giveic"><img src="${esc(r.img)}" alt=""></span><span class="bxf-give__name"><b>${esc(r.name)}</b><small>${esc(r.line ?? "")}</small></span></button>`).join("");
    const html = `<div class="bxf-give"><label class="bxf-give__search"><i class="fa-solid fa-magnifying-glass" inert></i><input type="search" data-give-search placeholder="${esc(L("BUXA.ItemStacks.Search"))}" aria-label="${esc(L("BUXA.ItemStacks.Search"))}"></label><div class="bxf-give__list"><div class="bxf-give__tiles">${tiles || `<p class="bxf-config__desc">${esc(L("BUXA.ItemStacks.NoStacks"))}</p>`}</div></div></div>`;
    openPopover(root, anchor, html, { scope, className: "bxf-pop--give", onClick: (b, close) => { close(); onPick(b.dataset.pop); } });
    const pop = root.querySelector(".bxf-pop--give");
    const input = pop?.querySelector("[data-give-search]");
    input?.addEventListener("input", () => { const q = input.value.toLowerCase().trim(); for (const t of pop.querySelectorAll(".bxf-give__tile")) t.hidden = Boolean(q) && !t.dataset.words.includes(q); });
    input?.focus();
  }

  scope.listen(root, "click", (e) => {
    const b = e.target.closest?.("[data-stk]");
    if (!b) return;
    const d = get();
    const list = d.stacks ?? [];
    const i = Number(b.dataset.i);
    if (b.dataset.stk === "add") {
      const row = newRow(newId(), b.dataset.kind);
      set({ ...d, stacks: [...list, row] });
      // A new row asks for its stack straight away.
      requestAnimationFrame(() => { const btn = root.querySelector(`[data-stk="pick"][data-path="stacks.${list.length}.uuid"]`); if (btn) picker(btn, (uuid) => set(setPath(get(), `stacks.${list.length}.uuid`, uuid))); });
    }
    if (b.dataset.stk === "remove") set({ ...d, stacks: list.filter((_, j) => j !== i) });
    if (b.dataset.stk === "up" && i > 0) { const next = [...list]; [next[i - 1], next[i]] = [next[i], next[i - 1]]; set({ ...d, stacks: next }); }
    if (b.dataset.stk === "pick") picker(b, (uuid) => set(setPath(get(), b.dataset.path, uuid)));
    // Owner 2026-11-29: listed on the item, never run.
    if (b.dataset.stk === "show") set(setPath(d, `stacks.${i}.showOnly`, !list[i].showOnly));
    if (b.dataset.stk === "per") set(setPath(d, `stacks.${i}.then.per`, !list[i].then?.per));
  });
  // "If … then" changes kind as a whole (a damage roll, a give, or using them all up).
  scope.listen(root, "click", (e) => {
    const s = e.target.closest?.("[data-seg-path$='.then.kind']");
    if (!s) return;
    e.stopImmediatePropagation();
    const kind = s.dataset.segValue;
    const path = s.dataset.segPath.replace(/\.kind$/, "");
    set(setPath(get(), path, kind === "damage" ? { kind, formula: "1d6", per: true } : kind === "give" ? { kind, uuid: "", n: 1 } : { kind }));
  }, { capture: true });
}
