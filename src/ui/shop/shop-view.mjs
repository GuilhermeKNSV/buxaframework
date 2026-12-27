import { esc } from "../../core/html.mjs";
import { costOf, costParts, timesCost, entryCost } from "../../core/economy/button-shop.mjs";
import { btn, coin, cross, flip, step } from "../base/kit.mjs";

/**
 * The shop window's HTML (board 123 A). Pure: everything comes in with the model `m`:
 * { gm, tab, econ, shop, actorId, sel, qty, query, note, busy, info (HTML of the chosen item), quote, wallet, held(uuid),
 *   thing(uuid) → { name, img } | null, person(id) → name, L, F }
 */

/** A cost with its coins. m.alike: two currencies look the same, so their names are written too. */
export function costHtml(m, cost) {
  if (!cost) return `<span class="bxf-cost is-none">${esc(m.L("BUXA.BShop.NoPrice"))}</span>`;
  if ((cost.base ?? cost.amount) === 0) return `<span class="bxf-cost">${esc(m.L("BUXA.BShop.Free"))}</span>`;
  const parts = cost.mode === "item" ? [{ ...(m.thing(cost.uuid) ?? { name: "?" }), n: cost.amount }] : costParts(m.econ, cost);
  return `<span class="bxf-cost">${parts.map((p) => `<span aria-label="${esc(`${p.n} ${p.name}`)}">${coin(p)}${p.n}${m.alike && cost.mode !== "item" ? ` ${esc(p.name)}` : ""}</span>`).join("")}</span>`;
}
/** The same in plain words: "2 Gold 8 Silver". */
export function costWords(m, cost) {
  if (!cost) return m.L("BUXA.BShop.NoPrice");
  if ((cost.base ?? cost.amount) === 0) return m.L("BUXA.BShop.Free");
  return cost.mode === "item" ? `${cost.amount} ${m.thing(cost.uuid)?.name ?? "?"}` : costParts(m.econ, cost).map((p) => `${p.n} ${p.name}`).join(" ");
}

/** "20% off" when the price went down in the same money, "New price" for anything else. */
export function offText(m, cost, was) {
  if (!was || !cost) return "";
  const same = was.mode === cost.mode && (was.uuid ?? "") === (cost.uuid ?? "");
  const pct = same ? Math.round((1 - (cost.base ?? cost.amount) / (was.base ?? was.amount)) * 100) : 0;
  return pct >= 1 ? m.F("BUXA.BShop.Off", { n: pct }) : m.L("BUXA.BShop.NewPrice");
}
export function changeText(m, c) {
  const what = c.mode === "percent" ? m.F("BUXA.BShop.Off", { n: c.percent }) : costWords(m, costOf(m.econ, c.price));
  return m.F("BUXA.BShop.ChangeFor", { what, who: c.who === "all" ? m.L("BUXA.BShop.Everyone") : m.person(c.who) });
}
const chip = (m, c) => `<span class="bxf-shop__chip" data-key="${c.id}">${esc(changeText(m, c))}${cross("unchange", m.L("BUXA.BShop.EndChange"), ` data-id="${c.id}"`)}</span>`;

const seen = (m, e) => m.thing(e.uuid) ?? e;
export const shown = (m) => m.shop.items.filter((e) => (m.gm || !e.hidden) && (!m.query || seen(m, e).name.toLowerCase().includes(m.query.toLowerCase())));

function card(m, e) {
  const t = seen(m, e);
  const { cost, was } = entryCost(m.econ, m.shop, e, m.actorId);
  const state = e.locked ? "locked" : e.stock === 0 ? "out" : "";
  const tag = offText(m, cost, was);
  const ends = m.gm ? m.shop.changes.filter((c) => c.item === e.id && c.until === "close") : [];
  return `<div class="bxf-shop__card${state ? ` is-${state}` : ""}${m.sel === e.id ? " is-on" : ""}${e.hidden ? " is-hidden" : ""}" draggable="true" data-key="${e.id}" data-entry="${e.id}" data-uuid="${esc(e.uuid)}" style="--r:var(--bxf-rarity-${esc(t.rarity ?? e.rarity)});--rn:var(--bxf-rarity-${esc(t.rarity ?? e.rarity)}-name)">`
    + `<button type="button" class="bxf-shop__pick" data-act="pick" aria-pressed="${m.sel === e.id}"><span class="bxf-shop__pic"><bxf-material mode="tile" r="${esc(t.rarity ?? e.rarity)}" data-key="m-${esc(t.rarity ?? e.rarity)}"></bxf-material><img src="${esc(t.img)}" alt="" loading="lazy"></span><b>${esc(t.name)}</b>`
    + `<span class="bxf-shop__foot">${was ? `<s>${costHtml(m, was)}</s>` : ""}${costHtml(m, cost)}${e.stock ? `<small data-roll>${esc(m.F("BUXA.BShop.Left", { n: e.stock }))}</small>` : ""}</span></button>`
    + (state === "out" ? `<span class="bxf-shop__mark">${esc(m.L("BUXA.BShop.SoldOut"))}</span>` : "")
    + (state === "locked" ? '<svg class="bxf-shop__cross" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M4 4 96 96M96 4 4 96"/></svg>' : "")
    + (e.hidden ? `<span class="bxf-shop__tag is-quiet">${esc(m.L("BUXA.BShop.Hidden"))}</span>` : tag || ends.length ? `<span class="bxf-shop__tag">${esc(tag || m.L("BUXA.BShop.Discount"))}${ends.length ? cross("endhere", m.L("BUXA.BShop.EndChange"), ` data-id="${e.id}"`) : ""}</span>` : "")
    + "</div>";
}

function detail(m) {
  const e = m.shop.items.find((x) => x.id === m.sel && (m.gm || !x.hidden));
  if (!e) return `<aside class="bxf-shop__det is-empty"><p>${esc(m.L(m.shop.items.length ? "BUXA.BShop.PickOne" : m.gm ? "BUXA.BShop.EmptyGm" : "BUXA.BShop.Empty"))}</p>${m.gm && !m.shop.items.length ? btn("add", m.L("BUXA.BShop.Add"), { kind: "is-go" }) : ""}</aside>`;
  const t = seen(m, e);
  const { cost, was } = entryCost(m.econ, m.shop, e, m.actorId);
  const max = Math.min(99, e.stock ?? 99);
  const q = m.quote;
  const words = (list) => esc(list.map((p) => `${p.n} ${p.name}`).join(" "));
  const line = e.locked ? m.L("BUXA.BShop.Why.locked") : e.stock === 0 ? m.L("BUXA.BShop.Why.sold-out") : !cost ? m.L("BUXA.BShop.Why.no-price") : !m.actorId ? m.L(m.gm ? "BUXA.BShop.NoActorGm" : "BUXA.BShop.NoActor") : q && !q.ok ? m.L(`BUXA.BShop.Why.${q.reason}`) : "";
  const pays = !line && q?.back?.length ? m.F("BUXA.BShop.PayBack", { pay: `<b>${words(q.pays)}</b>`, back: `<b>${words(q.back)}</b>` }) : !line && q?.pays?.length ? m.F("BUXA.BShop.Pay", { pay: `<b>${words(q.pays)}</b>` }) : "";
  const all = m.gm ? m.shop.changes.filter((c) => c.item === e.id) : [];
  const held = cost?.mode === "item" && m.actorId ? `<small>${esc(m.F("BUXA.BShop.YouHave", { n: m.held(cost.uuid), name: m.thing(cost.uuid)?.name ?? "?" }))}</small>` : "";
  return `<aside class="bxf-shop__det" data-key="d-${e.id}" style="--r:var(--bxf-rarity-${esc(t.rarity ?? e.rarity)});--rn:var(--bxf-rarity-${esc(t.rarity ?? e.rarity)}-name)">
<div class="bxf-shop__scroll" data-key="top"><span class="bxf-shop__pic is-big"><bxf-material mode="tile" r="${esc(t.rarity ?? e.rarity)}" data-key="m-${esc(t.rarity ?? e.rarity)}"></bxf-material><img src="${esc(t.img)}" alt=""></span><h3>${esc(t.name)}</h3><div class="bxf-shop__sub">${esc([m.L(`BUXA.Rarity.${t.rarity ?? e.rarity}`), e.stock === null ? "" : e.stock === 0 ? m.L("BUXA.BShop.SoldOut") : m.F("BUXA.BShop.Left", { n: e.stock })].filter(Boolean).join(", "))}</div>
${all.length ? `<div class="bxf-shop__chips">${all.map((c) => chip(m, c)).join("")}</div>` : ""}<div class="bxf-shop__info">${m.info ?? ""}</div></div>
<div class="bxf-shop__buy" data-key="buy"><div class="bxf-shop__sum">${step("qty", m.qty, { min: 1, max: Math.max(1, max), label: m.L("BUXA.BShop.Quantity") })}<span class="bxf-shop__total">${was ? `<s>${costHtml(m, timesCost(was, m.qty))}</s>` : ""}${costHtml(m, timesCost(cost, m.qty))}${held}</span></div>
${m.note ? `<p class="bxf-shop__say is-note" role="status">${esc(m.note)}</p>` : ""}${line ? `<p class="bxf-shop__say" role="status">${esc(line)}</p>` : pays ? `<p class="bxf-shop__say">${pays}</p>` : ""}
<button type="button" class="bxf-k-btn is-go bxf-shop__go" data-act="buy"${line || m.busy ? " disabled" : ""}>${esc(m.qty > 1 ? m.F("BUXA.BShop.BuyN", { n: m.qty }) : m.L("BUXA.BShop.Buy"))}</button></div></aside>`;
}

export function frontHtml(m) {
  const whole = m.gm ? m.shop.changes.filter((c) => c.item === "*") : [];
  const list = shown(m);
  return `<div class="bxf-shop__front"><div class="bxf-shop__left">${whole.length ? `<div class="bxf-shop__whole" data-key="whole"><span>${esc(m.L("BUXA.BShop.Whole"))}</span>${whole.map((c) => chip(m, c)).join("")}</div>` : ""}
<div class="bxf-shop__cards" data-key="cards">${list.length ? list.map((e) => card(m, e)).join("") : `<p class="bxf-shop__none">${esc(m.query ? m.F("BUXA.BShop.NoFind", { q: m.query }) : m.L(m.gm ? "BUXA.BShop.EmptyGm" : "BUXA.BShop.Empty"))}</p>`}</div></div>${detail(m)}</div>`;
}

export function setupHtml(m) {
  const row = (e) => {
    const t = seen(m, e);
    const p = e.price;
    const what = !p ? m.L("BUXA.BShop.SetPrice") : p.mode === "item" ? m.thing(p.uuid)?.name ?? "?" : costParts(m.econ, costOf(m.econ, p))[0]?.name ?? "?";
    return `<div class="bxf-shop__row" data-key="${e.id}" data-id="${e.id}" data-entry="${e.id}" style="--r:var(--bxf-rarity-${esc(t.rarity ?? e.rarity)});--rn:var(--bxf-rarity-${esc(t.rarity ?? e.rarity)}-name)"><i class="bxf-shop__grip fa-solid fa-grip-vertical" aria-hidden="true"></i><img src="${esc(t.img)}" alt=""><b>${esc(t.name)}</b>
<span class="bxf-shop__price"><input type="text" inputmode="numeric" data-num="price" data-min="1" data-max="1000000000" value="${p?.amount ?? ""}" placeholder="0" aria-label="${esc(m.F("BUXA.BShop.PriceOf", { name: t.name }))}"><button type="button" data-act="money">${esc(what)}<i class="fa-solid fa-chevron-down" aria-hidden="true"></i></button></span>
${step("stock", e.stock, { min: 0, max: 9999, label: m.F("BUXA.BShop.StockOf", { name: t.name }), empty: "∞" })}
<button type="button" class="bxf-shop__endless" data-act="endless" aria-pressed="${e.stock === null}">${esc(m.L("BUXA.BShop.Endless"))}</button>
<span class="bxf-shop__state">${esc([e.locked && m.L("BUXA.BShop.Locked"), e.hidden && m.L("BUXA.BShop.Hidden")].filter(Boolean).join(", "))}</span>${cross("remove", m.F("BUXA.BShop.RemoveOf", { name: t.name }))}</div>`;
  };
  return `<div class="bxf-shop__setup"><div class="bxf-shop__tools">${btn("add", m.L("BUXA.BShop.Add"), { kind: "is-go" })}${flip("auto", m.shop.auto, m.L("BUXA.BShop.Auto"))}</div>
${m.shop.items.length ? `<div class="bxf-shop__row is-head"><span></span><span></span><span>${esc(m.L("BUXA.BShop.Item"))}</span><span>${esc(m.L("BUXA.BShop.Price"))}</span><span>${esc(m.L("BUXA.BShop.Stock"))}</span></div>` : ""}<div class="bxf-shop__rows" data-key="rows">${m.shop.items.map(row).join("") || `<p class="bxf-shop__none">${esc(m.L("BUXA.BShop.SetupEmpty"))}</p>`}</div></div>`;
}

export function barHtml(m) {
  const tabs = [["front", m.L("BUXA.BShop.Front")], ["setup", m.L("BUXA.BShop.Setup")]];
  const tab = ([v, t]) => `<button type="button" role="tab" data-act="tab" data-value="${v}" aria-selected="${m.tab === v}">${esc(t)}</button>`;
  return `${m.gm ? `<div class="bxf-shop__tabs" role="tablist" data-key="tabs">${tabs.map(tab).join("")}</div>` : ""}<span class="bxf-shop__gap" data-key="gap"></span><span data-key="find" data-own></span>
<span class="bxf-shop__wallet" data-key="wallet">${m.wallet.map((c) => `<span data-key="${c.id}" aria-label="${esc(`${c.n} ${c.name}`)}">${coin(c)}<b data-roll>${c.n}</b>${m.alike ? ` ${esc(c.name)}` : ""}</span>`).join("")}</span>`;
}
