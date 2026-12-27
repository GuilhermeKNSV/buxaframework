import { esc } from "../../core/html.mjs";
import { activeCurrencies } from "../../core/economy/economy.mjs";
import { btn, coin, find, seg, step } from "../base/kit.mjs";
import { rarityStyle } from "./city-words.mjs";
import { backdrop, seen, slotHtml } from "./town-view.mjs";

/** Where a pile lies: its own group, else the first. */
export const storeOf = (m, l) => (m.stores.some((g) => g.id === l.store) ? l.store : m.stores[0]?.id);
const canPut = (m, g) => m.gm || (g.parts.doors?.put ?? "players") === "players";

/** A warehouse group without its head. A place's own window shows this too. */
export function storeBody(m, g, lines) {
  const { w } = m;
  return `${canPut(m, g) ? `<div class="bxf-city__gacts" data-key="acts">${m.me ? btn("deposit", w.L("Deposit"), { kind: "is-quiet", more: ` data-id="${g.id}"` }) : ""}${m.gm ? btn("create", w.L("AddItems"), { kind: "is-quiet", more: ` data-id="${g.id}"` }) : ""}</div>` : ""}
<div class="bxf-city__slots" data-key="slots">${lines.map((l) => slotHtml(m, l)).join("") || `<p class="bxf-city__none" data-key="none">${esc(w.L("EmptyStore"))}</p>`}</div>`;
}

/** The Warehouse tab: groups of piles, the treasury and the read-only stock list. */
function storeHtml(m, g, lines) {
  const { w } = m;
  const q = m.view.query.toLowerCase();
  const shown = lines.filter((l) => !q || l.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  if (q && !shown.length) return "";
  return `<section class="bxf-city__group is-store${g.hidden ? " is-hidden" : ""}" data-key="g-${g.id}" data-drop-store="${g.id}"${g.color ? ` style="--c:${g.color}"` : ""}>
<header class="bxf-city__ghead" data-group-card="${g.id}" tabindex="0">${backdrop(g)}${w.pic(g.img)}<span><b>${esc(g.name || w.L("NoName"))}</b><small>${esc([lines.length === 1 ? w.L("OnePile") : w.F("NPiles", { n: lines.length }), canPut(m, g) ? "" : w.L("GmOnlyPut"), g.hidden ? w.L("HiddenGm") : ""].filter(Boolean).join(", "))}</small></span></header>
${storeBody(m, g, shown)}</section>`;
}

export function storesHtml(m) {
  const { w } = m;
  const stores = m.stores.filter((g) => seen(m, g));
  const at = (l) => storeOf(m, l);
  const mine = (g) => m.lines.filter((l) => at(l) === g.id);
  const coins = m.econ.mode === "items" ? [] : activeCurrencies(m.econ).slice().reverse();
  const sum = new Map();
  for (const l of m.lines) {
    if (!m.gm && m.stores.find((g) => g.id === at(l))?.hidden) continue;
    const k = l.own ? l.id : `${l.name}|${l.type}`;
    const s = sum.get(k) ?? { name: l.name, img: l.img, n: 0, price: m.priceOf(l.id) };
    s.n += l.n;
    sum.set(k, s);
  }
  const rows = [...sum.values()];
  const priced = rows.some((r) => r.price > 0);
  const by = { name: (a, b) => a.name.localeCompare(b.name), n: (a, b) => b.n - a.n, price: (a, b) => b.price * b.n - a.price * a.n }[priced || m.view.sort !== "price" ? m.view.sort : "name"];
  return `<div class="bxf-city__two"><div class="bxf-city__main" data-key="main"><div class="bxf-city__bar" data-key="bar">${m.lines.length > 8 || m.view.query ? find(m.view.query, w.L("FindItem")) : ""}<span class="bxf-city__gap"></span>${m.gm ? btn("new-group", w.L("AddGroup"), { more: ' data-side="store"' }) : ""}</div>
<div class="bxf-city__groups is-stores" data-key="groups">${stores.map((g) => storeHtml(m, g, mine(g))).join("") || `<p class="bxf-city__empty" data-key="empty">${esc(w.L(m.gm ? "StoreEmptyGm" : "StoreEmpty"))}</p>`}</div></div>
<aside class="bxf-city__rail" data-key="rail">${coins.length ? `<section data-key="money"><h4>${esc(w.L("Treasury"))}</h4>${coins.map((c) => { const n = m.money[c.id] ?? 0; return `<div class="bxf-city__coin${n < 0 ? " is-owed" : ""}" data-key="c-${c.id}">${coin(c)}<span>${esc(c.name)}</span><b data-roll${m.gm ? ` data-edit="coin:${c.id}"` : ""}>${esc(w.fmt(n))}</b></div>`; }).join("")}${m.me ? `<div class="bxf-city__btns">${btn("coin-in", w.L("PutIn"), { kind: "is-quiet" })}${btn("coin-out", w.L("TakeOut"), { kind: "is-quiet" })}</div>` : ""}</section>` : ""}
<section data-key="sum" class="bxf-city__sum"><h4>${esc(w.L("Stock"))}</h4>${rows.length > 1 ? seg("sort", [["name", w.L("ByName")], ["n", w.L("ByAmount")], ...(priced ? [["price", w.L("ByValue")]] : [])], priced || m.view.sort !== "price" ? m.view.sort : "name", { label: w.L("Sort") }) : ""}
<ul>${rows.sort(by).map((r) => `<li class="${r.n < 0 ? "is-owed" : ""}">${w.pic(r.img)}<span>${esc(r.name)}</span><b>${esc(w.fmt(r.n))}</b>${priced && m.view.sort === "price" ? `<small>${esc(w.F("Gold", { n: w.fmt(Math.round(r.price * Math.max(0, r.n) * 100) / 100) }))}</small>` : ""}</li>`).join("") || `<li class="bxf-city__none">${esc(w.L("NothingYet"))}</li>`}</ul></section></aside></div>`;
}

/** The deposit panel: the player's own things, and what the picked one becomes. m.view.deposit: { store, item, n, query } */
export function depositHtml(m) {
  const { w, me } = m;
  const s = m.view.deposit;
  const store = m.stores.find((g) => g.id === s.store);
  if (!store || !me) return "";
  const q = (s.query ?? "").trim().toLowerCase();
  const items = m.bag(me).filter((i) => !q || i.name.toLowerCase().includes(q));
  const pick = items.find((i) => i.id === s.item) ?? null;
  const n = pick ? Math.min(Math.max(1, s.n || 1), pick.qty) : 0;
  const turn = pick ? m.canTurn(pick.doc, n) : null;
  const does = turn?.out > 0;
  const say = !pick ? "" : does
    ? `<div class="bxf-city__turn">${w.amount({ kind: "item", uuid: pick.doc.uuid, name: pick.name, img: pick.img }, turn.used, { tone: "bad" })}<em class="bxf-city__or">${esc(w.L("Becomes"))}</em>${w.amount(turn.to, turn.out, { tone: "good" })}</div><p>${esc(w.L("CannotUndo"))}</p>${turn.left ? `<p>${esc(turn.left === 1 ? w.L("OneStays") : w.F("NStay", { n: turn.left }))}</p>` : ""}`
    : turn ? `<p class="bxf-city__why">${turn.missing || turn.locked ? w.F("StaysBecause", { name: esc(turn.rule.name || w.now(turn.rule.to).name), needs: esc([w.h.needs(turn.missing ?? []), ...(turn.locked ?? []).map(w.h.kind)].filter(Boolean).join(", ")) }) : esc(w.F("NeedsMore", { n: turn.row.n, name: w.now(turn.to).name }))}</p>` : "";
  return `<div class="bxf-city__build" data-key="deposit"><header data-key="head"><h3>${esc(w.F("DepositIn", { name: store.name }))}</h3>${items.length > 12 || q ? `<label class="bxf-k-find"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" data-deposit-find value="${esc(s.query ?? "")}" placeholder="${esc(w.L("FindItem"))}" aria-label="${esc(w.L("FindItem"))}"></label>` : ""}<button type="button" class="bxf-k-x" data-act="build-close" aria-label="${esc(w.L("Close"))}"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></header>
<div class="bxf-city__bag" data-key="bag"><div class="bxf-city__slots" data-key="slots">${items.map((i) => `<button type="button" class="bxf-city__slot" data-key="b-${i.id}" data-act="bag-pick" data-id="${i.id}" data-uuid="${esc(i.doc.uuid)}" aria-pressed="${i.id === pick?.id}" style="${rarityStyle(i.rarity)}" aria-label="${esc(i.name)}"><bxf-material mode="tile" r="${esc(i.rarity)}" data-key="m-${esc(i.rarity)}"></bxf-material>${w.pic(i.img)}${i.qty > 1 ? `<i data-roll>${i.qty}</i>` : ""}</button>`).join("") || `<p class="bxf-city__none">${esc(w.L(q ? "NoMatch" : "BagEmpty"))}</p>`}</div>
<div class="bxf-city__pay" data-key="pay">${pick ? `<h4 style="${rarityStyle(pick.rarity)}">${esc(pick.name)}</h4>${pick.qty > 1 ? `<div class="bxf-city__btns">${step("deposit-n", n, { min: 1, max: pick.qty, label: w.L("Amount") })}${btn("deposit-all", w.F("All", { n: pick.qty }), { kind: "is-quiet", more: ` data-n="${pick.qty}"` })}</div>` : ""}${say}${btn("deposit-go", w.L(does ? "ConvertGo" : "Deposit"), { kind: "is-go", disabled: m.busy })}` : `<p class="bxf-city__none">${esc(w.L("PickFromBag"))}</p>`}</div></div></div>`;
}
