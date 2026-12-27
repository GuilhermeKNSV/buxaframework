import { esc } from "../../core/html.mjs";
import { bills, workingMods } from "../../core/city/days.mjs";
import { btn, seg, step } from "../base/kit.mjs";

/** The Economy tab (City Economy inside): what comes in beside what goes out, how long the stock lasts, and the bonuses. */
const PERIODS = [1, 7, 30];

/** Everything on this page is told over the chosen days; how often it really happens stands under it. */
const over = (m, list, every, times = 1) => list.map((l) => ({ ...l, n: (l.n * times * m.view.period) / every }));

function makesHtml(m) {
  const { w } = m;
  const by = Map.groupBy(m.prods, (p) => p.group);
  return [...by].map(([id, list]) => `<section class="bxf-city__flow is-in" data-key="in-${id}" data-group-card="${id}" tabindex="0"><b>${esc(w.h.group(id))}</b>${list.map((p) => {
    const heads = p.people.filter((x) => x.n > 0).reduce((s, x) => s + x.qty, 0);
    const why = [p.people.length ? (heads === 1 ? w.L("OneWorks") : w.F("NWork", { n: heads })) : "", p.flat ? `${p.flat > 0 ? "+" : "−"}${Math.abs(p.flat)}` : "", p.percent ? `${p.percent > 0 ? "+" : "−"}${Math.abs(p.percent)}%` : ""].filter(Boolean).join(", ");
    return `<div class="bxf-city__flowrow">${w.amount(p.what, (p.n * m.view.period) / p.every, { sign: true, tone: p.n ? "good" : "" })}<small>${esc([p.every === m.view.period ? "" : `${w.fmt(p.n)} ${w.period(p.every)}`, why].filter(Boolean).join(", "))}</small></div>`;
  }).join("")}</section>`).join("") + m.town.filter((g) => !g.off && g.parts.turns?.take.length).map((g) => `<section class="bxf-city__flow is-in" data-key="turn-${g.id}" data-group-card="${g.id}" tabindex="0"><b>${esc(g.name)}</b><div class="bxf-city__flowrow">${w.lines(over(m, g.parts.turns.take, g.parts.turns.every, g.parts.turns.times), { tone: "bad" })}<em class="bxf-city__or">${esc(w.L("Becomes"))}</em>${w.lines(over(m, g.parts.turns.give, g.parts.turns.every, g.parts.turns.times), { tone: "good" })}</div></section>`).join("");
}

function needsHtml(m) {
  const { w } = m;
  return bills(m.city).map((b) => {
    const list = b.options.filter((o) => o.lines.length);
    const choose = b.cost && list.length > 1 && (m.gm || b.by === "players");
    const total = (o) => o.lines.map((l) => ({ ...l, n: l.n * b.times }));
    const next = list.find((o) => m.stock.canPay(total(o)));
    return `<section class="bxf-city__flow is-out${next ? "" : " is-short"}" data-key="${b.key}"><b>${esc(b.name || w.L("NoName"))}</b>${list.map((o, i) => `<div class="bxf-city__flowrow${o === next ? " is-next" : ""}">${i ? `<em class="bxf-city__or">${esc(w.L("Or"))}</em>` : ""}${w.lines(over(m, total(o), b.every), { tone: o === (next ?? list[0]) ? "bad" : "" })}${choose && i ? btn("prefer", w.L("PayFirst"), { kind: "is-quiet", more: ` data-id="${b.cost}" data-option="${o.id}"` }) : ""}</div>`).join("")}<small>${esc([w.F("Paid", { every: w.period(b.every) }), b.times !== 1 ? w.F("ForPeople", { n: w.fmt(b.times) }) : "", next ? "" : w.L("CannotPay")].filter(Boolean).join(", "))}</small></section>`;
  }).join("");
}

function modsHtml(m) {
  const { w } = m;
  const on = new Set(workingMods(m.city, m.stock).map((x) => x.id));
  const list = m.city.mods.filter((x) => !x.off);
  if (!list.length) return "";
  return `<h4 data-key="mh">${esc(w.L("Bonuses"))}</h4><div class="bxf-city__mods" data-key="mods">${list.map((x) => {
    const amount = `${x.n > 0 ? "+" : "−"}${Math.abs(x.n)}${x.as === "percent" ? "%" : ""}`;
    const to = x.to === "group" ? w.h.group(x.group) : x.to === "thing" ? w.h.thing(x.what) : w.L("AllProduction");
    const state = x.how === "days" ? (x.left ? w.F("DaysLeft", { n: x.left }) : w.L("NotInUse")) : x.how === "period" ? (on.has(x.id) ? w.period(x.days) : w.L("MissingItem")) : "";
    return `<div class="bxf-city__mod${on.has(x.id) ? " is-on" : ""}" data-key="${x.id}"><strong>${amount}</strong><span><b>${esc(x.name || to)}</b><small>${esc([x.name ? to : "", state].filter(Boolean).join(", "))}</small></span>${x.lines.length && x.how !== "always" ? w.lines(x.lines) : ""}${x.how === "days" ? btn("boost", w.F("UseFor", { days: w.span(x.days) }), { more: ` data-id="${x.id}"`, disabled: !m.stock.canPay(x.lines) || m.busy }) : ""}</div>`;
  }).join("")}</div>`;
}

export function economyHtml(m) {
  const { w } = m;
  const days = m.view.period;
  const known = PERIODS.includes(days);
  const rows = m.pace.sort((a, b) => (a.lasts ?? 1e9) - (b.lasts ?? 1e9) || a.net - b.net);
  const top = Math.max(1, ...rows.flatMap((r) => [r.makes, r.needs]));
  const makes = makesHtml(m);
  const needs = needsHtml(m);
  return `<div class="bxf-city__bar" data-key="bar">${seg("period", [[1, w.L("Day")], [7, w.L("Week")], [30, w.L("Month")], [0, w.L("Other")]].map(([v, t]) => [String(v), t]), String(known ? days : 0), { label: w.L("Period") })}${known ? "" : step("period-n", days, { min: 1, max: 3650, label: w.L("Days"), unit: w.L("Days") })}<span class="bxf-city__gap"></span></div>
<div class="bxf-city__scroll" data-key="scroll"><div class="bxf-city__sides" data-key="sides"><div data-key="in"><h4>${esc(w.L("Produces"))}</h4>${makes || `<p class="bxf-city__none">${esc(w.L("ProducesNothing"))}</p>`}</div><div data-key="out"><h4>${esc(w.L("Needs"))}</h4>${needs || `<p class="bxf-city__none">${esc(w.L("NeedsNothing"))}</p>`}</div></div>
${rows.length ? `<h4 data-key="bh">${esc(w.F("BalanceOver", { days: w.span(days) }))}</h4><div class="bxf-city__bal" role="table" data-key="bal">${rows.map((r) => { const x = w.now(r.thing); return `<div role="row" class="${r.lasts !== null && r.lasts <= days ? "is-low" : ""}" data-key="${esc(r.thing.uuid ?? r.thing.coin)}"><span role="cell">${x.pic}${esc(x.name)}</span><span role="cell" class="bxf-city__beam" style="--in:${r.makes / top};--out:${r.needs / top}"><i></i><i></i></span><b role="cell" class="is-${r.net < 0 ? "bad" : "good"}">${r.net > 0 ? "+" : ""}${esc(w.fmt(r.net))}</b><span role="cell">${esc(w.F("InStock", { n: w.fmt(r.stock) }))}</span><small role="cell">${r.lasts === null ? "" : esc(r.lasts <= 0 ? w.L("RunsOutNow") : w.F("Lasts", { days: w.span(r.lasts) }))}</small></div>`; }).join("")}</div>` : ""}${modsHtml(m)}</div>`;
}

/** The GM's Pass Time box: how long, and what will happen, before it happens. r: core passDays' answer */
export function passHtml(w, days, r) {
  const list = (title, l, tone, sign) => (l.length ? `<div class="bxf-city__res is-${tone}"><b>${esc(title)}</b>${l.map((x) => w.amount(x.thing, sign * x.n, { sign: true, tone })).join("")}</div>` : "");
  return `<div class="bxf-city__passtop">${seg("pass", [["1", w.L("Day")], ["7", w.L("Week")], ["30", w.L("Month")]], String(days), { label: w.L("PassTime") })}${step("pass-n", days, { min: 1, max: 3650, label: w.L("Days"), unit: w.L("Days") })}</div>
<div class="bxf-city__passres">${list(w.L("Produced"), r.made, "good", 1)}${list(w.L("Spent"), r.spent, "bad", -1)}${list(w.L("Owes"), r.owed, "owed", -1)}${r.idle.length ? `<p>${esc(w.F("Idle", { names: r.idle.join(", ") }))}</p>` : ""}${r.made.length || r.spent.length ? "" : `<p>${esc(w.L("NothingHappens"))}</p>`}</div>${btn("pass-go", w.F("PassN", { days: w.span(days) }), { kind: "is-go" })}`;
}
