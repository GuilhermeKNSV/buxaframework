import { esc } from "../../core/html.mjs";
import { activeCurrencies } from "../../core/economy/economy.mjs";
import { costOf, entryCost, readButtonShop, shopEdit } from "../../core/economy/button-shop.mjs";
import { openPicker } from "../base/doc-picker.mjs";
import { closeFloat, floatBox } from "../base/float.mjs";
import { btn, coin, cross, flip, numberOf, seg, step } from "../base/kit.mjs";
import { patch } from "../base/patch.mjs";
import { changeText, costHtml, costWords } from "./shop-view.mjs";

export const closePriceEditor = closeFloat;
const popup = (options) => floatBox({ ...options, kind: "bxf-price" });

/**
 * Change price (board 123, GM): another price or a percentage, for everyone or one player's sheet, forever or until the
 * GM ends it. item: an entry id, or "*" for the whole shop. model(): the shop window's model (always the newest shop).
 * save(change), end(id).
 */
export function openPriceEditor({ env, at, item, model, save, end }) {
  const first = model();
  const { L, F } = first;
  const entryNow = () => { const m = model(); return { m, entry: item === "*" ? null : m.shop.items.find((e) => e.id === item) }; };
  const listed = entryNow().entry?.price ?? null;
  const cur = activeCurrencies(first.econ);
  const s = { mode: "percent", percent: 10, amount: listed?.amount ?? 1, money: listed ? { mode: listed.mode, coin: listed.coin, uuid: listed.uuid } : { mode: "economy", coin: cur.at(-1)?.id ?? "" }, who: "all", until: "forever", add: false };
  /** The change already saved for this item and player opens as it is. */
  const load = () => {
    const c = model().shop.changes.findLast((x) => x.item === item && x.who === s.who);
    if (!c) return;
    Object.assign(s, { mode: c.mode === "price" ? "amount" : "percent", until: c.until, add: c.add });
    if (c.mode === "percent") s.percent = c.percent;
    else Object.assign(s, { amount: c.price.amount, money: { mode: c.price.mode, coin: c.price.coin, uuid: c.price.uuid } });
  };
  load();
  const box = popup({ env, at, label: L("BUXA.BShop.ChangePrice") });
  const { el } = box;
  const change = () => ({ id: env.foundry.utils.randomID(), item, who: s.who, until: s.until, add: s.add, ...(s.mode === "percent" ? { mode: "percent", percent: s.percent } : { mode: "price", price: { ...s.money, amount: s.amount } }) });
  const limit = () => (s.mode === "percent" ? 100 : Math.max(20, (listed && sameMoney(listed, s.money) ? listed.amount : s.amount) * 2, s.amount));

  function draw() {
    const { m, entry } = entryNow();
    if (item !== "*" && !entry) { box.close(); return; }
    const value = s.mode === "percent" ? s.percent : s.amount;
    const name = entry ? m.thing(entry.uuid)?.name ?? entry.name : L("BUXA.BShop.Whole");
    // What it would do, worked out by the same rules the shop uses.
    const after = entry ? entryCost(m.econ, readButtonShop(shopEdit(m.shop, { kind: "change", change: change() })), entry, s.who === "all" ? null : s.who).cost : null;
    const who = s.who === "all" ? L("BUXA.BShop.All") : m.person(s.who);
    const say = !entry ? "" : listed ? F("BUXA.BShop.PaysInstead", { who, now: costWords(m, after), was: costWords(m, costOf(m.econ, listed)) }) : F("BUXA.BShop.Pays", { who, now: costWords(m, after) });
    const saved = m.shop.changes.filter((c) => c.item === item);
    const other = s.money.mode === "item" ? m.thing(s.money.uuid)?.name : null;
    const money = s.mode === "percent" ? "" : `<div class="bxf-price__money" data-key="money">${cur.map((c) => `<button type="button" data-act="coin" data-value="${c.id}" aria-pressed="${s.money.mode === "economy" && s.money.coin === c.id}">${coin(c)}${esc(c.name)}</button>`).join("")}<button type="button" data-act="other" aria-pressed="${s.money.mode === "item"}">${esc(other ?? L("BUXA.BShop.OtherItem"))}</button></div>`;
    patch(el, `<header data-key="h"><b>${esc(name)}</b>${cross("close", L("BUXA.BShop.Close"))}</header>
<div data-key="mode">${seg("mode", [["percent", L("BUXA.BShop.Percent")], ["amount", L("BUXA.BShop.Amount")]], s.mode)}</div>${money}
<div class="bxf-price__big" data-key="big">${listed ? `<s>${costHtml(m, costOf(m.econ, listed))}</s>` : ""}<label><input type="text" inputmode="numeric" data-num="value" data-min="1" data-max="${s.mode === "percent" ? 100 : 1000000000}" value="${value}" style="--ch:${String(value).length}" aria-label="${esc(L(s.mode === "percent" ? "BUXA.BShop.Percent" : "BUXA.BShop.Amount"))}">${s.mode === "percent" ? `<span>${esc(L("BUXA.BShop.PercentOff"))}</span>` : ""}</label></div>
<div class="bxf-price__slide" data-key="slide" role="slider" tabindex="0" aria-valuemin="1" aria-valuemax="${limit()}" aria-valuenow="${value}" aria-label="${esc(L("BUXA.BShop.Price"))}"><i style="transform:scaleX(${value / limit()})"></i><u style="left:${(value / limit()) * 100}%"></u></div>
<label class="bxf-price__row" data-key="who"><span>${esc(L("BUXA.BShop.For"))}</span><select class="bxf-k-in" data-who><option value="all"${s.who === "all" ? " selected" : ""}>${esc(L("BUXA.BShop.All"))}</option>${m.people.map((p) => `<option value="${p.id}"${s.who === p.id ? " selected" : ""}>${esc(p.name === p.player ? p.name : `${p.name} (${p.player})`)}</option>`).join("")}</select></label>
<div class="bxf-price__row" data-key="until"><span>${esc(L("BUXA.BShop.Lasts"))}</span>${seg("until", [["forever", L("BUXA.BShop.Forever")], ["close", L("BUXA.BShop.UntilClose")]], s.until)}</div>
<div data-key="add">${flip("add", s.add, L("BUXA.BShop.Additive"))}</div>
${saved.length ? `<div class="bxf-price__saved" data-key="saved">${saved.map((c) => `<div data-key="${c.id}"><span>${esc(changeText(m, c))}</span>${cross("end", L("BUXA.BShop.EndChange"), ` data-id="${c.id}"`)}</div>`).join("")}</div>` : ""}
<footer data-key="f"><span>${esc(say)}</span>${btn("save", L("BUXA.BShop.SavePrice"), { kind: "is-go" })}</footer>`);
  }
  const set = (v) => { const n = Math.min(limitHard(), Math.max(1, Math.round(v))); if (s.mode === "percent") s.percent = n; else s.amount = n; };
  const limitHard = () => (s.mode === "percent" ? 100 : 1e9);

  el.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act], [data-set], [data-flip]");
    if (!b) return;
    if (b.dataset.set) s[b.dataset.set] = b.dataset.value;
    else if (b.dataset.flip) s.add = !s.add;
    else if (b.dataset.act === "close") { box.close(); return; } else if (b.dataset.act === "coin") s.money = { mode: "economy", coin: b.dataset.value };
    else if (b.dataset.act === "end") { await end(b.dataset.id); } else if (b.dataset.act === "other") {
      const got = await box.hold(() => openPicker({ tab: "items" }));
      if (got) s.money = { mode: "item", uuid: got[0].uuid };
    } else if (b.dataset.act === "save") { box.close(); save(change()); return; }
    draw();
  });
  el.addEventListener("change", (e) => {
    if (e.target.matches("[data-who]")) { s.who = e.target.value; load(); draw(); }
    if (e.target.matches("[data-num]")) { set(numberOf(e.target) ?? 1); e.target.value = s.mode === "percent" ? s.percent : s.amount; draw(); }
  });
  el.addEventListener("input", (e) => { if (e.target.matches("[data-num]")) { e.target.style.setProperty("--ch", Math.max(1, e.target.value.length)); const n = numberOf(e.target); if (n) { set(n); draw(); } } });
  el.addEventListener("focusin", (e) => { if (e.target.matches("[data-num]")) e.target.select(); });
  el.addEventListener("keydown", (e) => {
    if (e.target.matches("[data-num]") && e.key === "Enter") { e.target.blur(); return; }
    if (!e.target.matches("[role=slider]")) return;
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (by) { e.preventDefault(); set((s.mode === "percent" ? s.percent : s.amount) + by * (e.shiftKey ? 10 : 1)); draw(); }
  });
  // The slider counts how far the hand moved, not where it is: a few pixels are always one step, whatever the price.
  // A fast move covers more ground.
  el.addEventListener("pointerdown", (e) => {
    const bar = e.target.closest("[role=slider]");
    if (!bar || e.button !== 0) return;
    e.preventDefault();
    bar.focus({ preventScroll: true });
    bar.setPointerCapture(e.pointerId);
    let last = e.clientX;
    let when = e.timeStamp;
    let at2 = s.mode === "percent" ? s.percent : s.amount;
    const move = (ev) => {
      const dx = ev.clientX - last;
      const speed = Math.abs(dx) / Math.max(1, ev.timeStamp - when);
      last = ev.clientX;
      when = ev.timeStamp;
      at2 = Math.min(limitHard(), Math.max(1, at2 + (dx / 5) * (speed > 1 ? Math.max(1, limit() / 100) * Math.min(4, speed) : 1)));
      set(at2);
      draw();
    };
    const up = () => { bar.removeEventListener("pointermove", move); bar.removeEventListener("lostpointercapture", up); };
    bar.addEventListener("pointermove", move);
    bar.addEventListener("lostpointercapture", up);
  });
  draw();
  box.place();
  return box.close;
}
const sameMoney = (a, b) => a.mode === b.mode && (a.coin ?? "") === (b.coin ?? "") && (a.uuid ?? "") === (b.uuid ?? "");

/** Restock: a number, or endless. → Promise<number | null (endless) | undefined (closed)> */
export function askStock({ env, at, value, L }) {
  return new Promise((resolve) => {
    let answer;
    const box = popup({ env, at, label: L("BUXA.BShop.Restock"), onClose: () => resolve(answer) });
    patch(box.el, `<header><b>${esc(L("BUXA.BShop.Stock"))}</b>${cross("close", L("BUXA.BShop.Close"))}</header>${step("stock", value ?? 1, { min: 0, max: 9999, label: L("BUXA.BShop.Stock") })}<footer>${btn("endless", L("BUXA.BShop.Endless"))}${btn("save", L("BUXA.BShop.Save"), { kind: "is-go" })}</footer>`);
    const input = box.el.querySelector("[data-num]");
    const done = (v) => { answer = v; box.close(); };
    box.el.addEventListener("click", (e) => {
      const by = e.target.closest("[data-step]");
      if (by) { input.value = numberOf(input, Number(by.dataset.by)); return; }
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (act === "close") box.close();
      if (act === "endless") done(null);
      if (act === "save") done(numberOf(input) ?? 0);
    });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") done(numberOf(input) ?? 0); });
    box.place();
    input.focus();
    input.select();
  });
}
