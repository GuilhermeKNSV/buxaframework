import { esc } from "../../core/html.mjs";
import { headsIn } from "../../core/city/city.mjs";
import { btn } from "../base/kit.mjs";
import { backdrop, groupBody } from "./town-view.mjs";
import { storeBody, storeOf } from "./store-view.mjs";

/** One place of a city: its own window (opened from the map) and the card its outline shows. HTML only; m as in city-model.mjs. */
const MOST = 6;
const tint = (g) => (g.color ? `--c:${g.color}` : "");
const linesIn = (m, g) => m.lines.filter((l) => storeOf(m, l) === g.id);

function countOf(m, g) {
  const { w } = m;
  if (g.side === "store") { const n = linesIn(m, g).length; return n === 1 ? w.L("OnePile") : w.F("NPiles", { n }); }
  const n = headsIn(m.city, g.id), max = g.parts.people?.max ?? 0;
  return max ? w.F("OfMax", { n, max }) : n === 1 ? w.L("OnePerson") : w.F("NPeople", { n });
}
const landsOf = (m, g) => m.prods.filter((p) => p.group === g.id);
/** What a place brings in, and what it turns into something else. */
function workHtml(m, g) {
  const { w } = m;
  const turn = g.off ? null : g.parts.turns;
  return `${landsOf(m, g).map((p) => `<li class="${p.n ? "" : "is-idle"}" data-key="${p.row}">${w.amount(p.what, p.n, { sign: true, tone: p.n ? "good" : "" })} <span>${esc(w.period(p.every))}</span></li>`).join("")}${turn?.take.length && turn.give.length ? `<li data-key="turns">${w.lines(turn.take, { tone: "bad" })}<em class="bxf-city__or">${esc(w.L("Becomes"))}</em>${w.lines(turn.give, { tone: "good" })} <span>${esc(w.period(turn.every))}</span></li>` : ""}`;
}

export function placeHead(m, g) {
  const { w } = m;
  return `<header class="bxf-place__head" data-key="top" style="${tint(g)}">${backdrop(g)}${w.pic(g.img)}<span><h2>${esc(g.name || w.L("NoName"))}</h2><small>${esc([m.actor.name, countOf(m, g), g.off ? w.L("Off") : ""].filter(Boolean).join(", "))}</small></span>${btn("open-city", w.L("Place.Open"), { more: ` data-id="${g.id}"` })}</header>`;
}

export function placeHtml(m, g) {
  const { w } = m;
  const work = workHtml(m, g);
  // Its work has a list of its own, with today's numbers: the rule behind it is for the group's hover card.
  const facts = w.facts(g.parts, { only: (f) => !["makes", "turns"].includes(f.k) });
  const goes = [...new Set(landsOf(m, g).map((p) => (m.stores.find((s) => s.id === p.store) ?? m.stores[0])?.name).filter(Boolean))];
  const side = `${g.text ? `<section data-key="text">${w.rich(g.text)}</section>` : ""}${work ? `<section data-key="work"><h4>${esc(w.L("Produces"))}</h4><ul class="bxf-place__work">${work}</ul>${goes.length ? `<p class="bxf-city__none">${esc(w.F("GoesTo", { name: goes.join(", ") }))}</p>` : ""}</section>` : ""}${facts ? `<section data-key="facts"><ul class="bxf-city__facts">${facts}</ul></section>` : ""}`;
  return `<div class="bxf-city__two" style="${tint(g)}"><div class="bxf-city__main bxf-place__main" data-key="main" data-drop-${g.side === "store" ? "store" : "group"}="${g.id}">${g.side === "store" ? storeBody(m, g, linesIn(m, g)) : groupBody(m, g)}</div>${side ? `<aside class="bxf-city__rail" data-key="rail">${side}</aside>` : ""}</div>`;
}

/** The card beside an outline: who is in it, what is stored, what it brings in. */
export function placeCard(m, g) {
  const { w } = m;
  const people = m.city.people.filter((p) => p.group === g.id);
  const lines = g.side === "store" ? linesIn(m, g).sort((a, b) => b.n - a.n) : [];
  const more = (n) => (n > 0 ? `<li class="is-more">${esc(w.F("AndMore", { n }))}</li>` : "");
  const row = (pic, name, n, cls = "") => `<li class="${cls}">${pic}<span>${esc(name)}</span>${n === "" ? "" : `<b>${esc(n)}</b>`}</li>`;
  const work = workHtml(m, g);
  return `<div class="bxf-city-tip bxf-place-tip" style="${tint(g)}"><header>${w.pic(g.img)}<span><b>${esc(g.name || w.L("NoName"))}</b><small>${esc([countOf(m, g), g.off ? w.L("Off") : ""].filter(Boolean).join(", "))}</small></span></header>${w.rich(g.text)}
${people.length ? `<ul class="bxf-place-tip__who">${people.slice(0, MOST).map((p) => { const x = m.look(p); return row(w.pic(x.img), x.name, p.dead ? w.L("Dead") : p.named ? "" : `×${p.qty}`, p.dead ? "is-dead" : p.off ? "is-off" : ""); }).join("")}${more(people.length - MOST)}</ul>` : ""}
${lines.length ? `<ul class="bxf-place-tip__who">${lines.slice(0, MOST).map((l) => row(w.pic(l.img), l.name, w.fmt(l.n), l.n < 0 ? "is-dead" : "")).join("")}${more(lines.length - MOST)}</ul>` : ""}${work ? `<ul class="bxf-place__work">${work}</ul>` : ""}</div>`;
}
