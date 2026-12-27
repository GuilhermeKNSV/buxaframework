import { esc } from "../../core/html.mjs";
import { headsIn, isActive, population } from "../../core/city/city.mjs";
import { buildProblem, buildable, nextKind, priceOf } from "../../core/city/build.mjs";
import { btn, cross, seg } from "../base/kit.mjs";
import { rarityOf, rarityStyle } from "./city-words.mjs";

/** The Town tab and building. HTML only; m is the window's model (city-window.mjs), m.w the city's words. */
const tint = (g) => (g.color ? ` style="--c:${g.color}"` : "");
/** The group's own picture, faint behind its name. */
export const backdrop = (g) => (g.img ? `<img class="bxf-city__back" src="${esc(g.img)}" alt="" loading="lazy">` : "");
export const seen = (m, g) => m.gm || !g.hidden;

export function personHtml(m, p) {
  const { w } = m;
  const off = !isActive(m.city, p);
  const label = p.dead ? w.L("Dead") : p.off ? w.L("Off") : "";
  return `<button type="button" class="bxf-city__one${p.named ? " is-named" : p.qty > 1 ? " is-stack" : ""}${off ? " is-off" : ""}${p.dead ? " is-dead" : ""}" data-key="p-${p.id}" data-person="${p.id}"${m.canMove(p) ? ' draggable="true"' : ""}>`
    + `<span class="bxf-city__face">${w.pic(m.look(p).img)}${p.named ? "" : `<i data-roll>×${p.qty}</i>`}</span><b>${esc(m.look(p).name)}</b>${label ? `<small>${esc(label)}</small>` : ""}</button>`;
}

/** A group without its head: what can be done, who is in it. A place's own window shows this too. */
export function groupBody(m, g) {
  const { w } = m;
  const up = m.gm || m.city.build ? nextKind(m.city, g.id) : null;
  const people = m.city.people.filter((p) => p.group === g.id);
  return `${m.gm || up ? `<div class="bxf-city__gacts" data-key="acts">${up ? btn("upgrade", w.F("UpgradeTo", { name: up.name }), { kind: "is-quiet", more: ` data-id="${g.id}"` }) : ""}${m.gm ? btn("people", w.L("AddPeople"), { kind: "is-quiet", more: ` data-id="${g.id}"` }) : ""}</div>` : ""}
<div class="bxf-city__people" data-key="people">${people.map((p) => personHtml(m, p)).join("") || `<p class="bxf-city__none" data-key="none">${esc(w.L("Nobody"))}</p>`}</div>`;
}

function groupHtml(m, g) {
  const { w } = m;
  const n = headsIn(m.city, g.id);
  const max = g.parts.people?.max ?? 0;
  const lands = m.prods.filter((p) => p.group === g.id);
  const count = max ? w.F("OfMax", { n, max }) : n === 1 ? w.L("OnePerson") : w.F("NPeople", { n });
  return `<section class="bxf-city__group${g.off ? " is-off" : ""}${g.hidden ? " is-hidden" : ""}" data-key="g-${g.id}" data-drop-group="${g.id}"${tint(g)}>
<header class="bxf-city__ghead" data-group-card="${g.id}" tabindex="0">${backdrop(g)}${w.pic(g.img)}<span><b>${esc(g.name || w.L("NoName"))}</b><small>${esc([count, g.hidden ? w.L("HiddenGm") : "", g.off ? w.L("Off") : ""].filter(Boolean).join(", "))}</small></span></header>
${groupBody(m, g)}
${lands.length ? `<footer data-key="foot">${lands.map((p) => `<span class="bxf-city__land${p.n ? "" : " is-idle"}" data-key="${p.row}">${w.amount(p.what, p.n, { sign: true, tone: p.n ? "good" : "" })} ${esc(w.period(p.every))}</span>`).join("")}</footer>` : ""}</section>`;
}

export function townHtml(m) {
  const { w, city } = m;
  const pop = population(city);
  const groups = m.town.filter((g) => seen(m, g));
  const lost = city.people.filter((p) => !m.town.some((g) => g.id === p.group));
  const full = pop.max > 0 && pop.now > pop.max;
  return `<div class="bxf-city__bar" data-key="bar"><div class="bxf-city__pop${full ? " is-over" : ""}"><span>${esc(w.L("Population"))}</span><b data-roll>${w.fmt(pop.now)}</b>${pop.max ? `<small${m.gm ? ' data-edit="cap"' : ""}>/ ${w.fmt(pop.max)}</small><i style="--p:${Math.min(1, pop.now / pop.max)}"></i>` : ""}</div>
<span class="bxf-city__gap"></span>${buildable(city).some((k) => m.gm || !k.hidden) && (m.gm || city.build) ? btn("build", w.L("Build"), { kind: "is-go" }) : ""}${m.gm ? btn("new-group", w.L("AddGroup"), { more: ' data-side="town"' }) : ""}</div>
<div class="bxf-city__groups" data-key="groups">${groups.map((g) => groupHtml(m, g)).join("")}${m.gm && lost.length ? `<section class="bxf-city__group is-lost" data-key="g-lost" data-drop-group=""><header class="bxf-city__ghead"><span><b>${esc(w.L("NoGroup"))}</b></span></header><div class="bxf-city__people">${lost.map((p) => personHtml(m, p)).join("")}</div></section>` : ""}
${groups.length || lost.length ? "" : `<p class="bxf-city__empty" data-key="empty">${esc(w.L(m.gm ? "TownEmptyGm" : "TownEmpty"))}</p>`}</div>`;
}

/** The hover card of a group: its words, then what it does, then what it brings in now. */
export function groupCard(m, g) {
  const { w } = m;
  const lands = m.prods.filter((p) => p.group === g.id);
  return `<div class="bxf-city-tip"${tint(g)}><header>${w.pic(g.img)}<b>${esc(g.name)}</b></header>${w.rich(g.text)}<ul class="bxf-city__facts">${w.facts(g.parts)}</ul>${lands.some((p) => p.percent || p.flat) ? `<ul class="bxf-city__facts">${lands.filter((p) => p.n).map((p) => `<li class="bxf-city__fact is-good"><span>${esc(w.L("WithBonus"))}</span>${w.amount(p.what, p.n)} <span>${esc(w.period(p.every))}</span></li>`).join("")}</ul>` : ""}</div>`;
}

/** One bill next to what there is to pay it with. have(line) → number */
function billHtml(m, lines, have) {
  const { w } = m;
  return `<ul class="bxf-city__bill">${lines.map((l) => { const x = w.now(l); const got = have(l); return `<li class="${got >= l.n ? "is-ok" : "is-short"}">${x.pic}<span>${esc(x.name)}</span><b>${w.fmt(Math.min(got, 1e9))} / ${w.fmt(l.n)}</b></li>`; }).join("")}</ul>`;
}

/** Create a building, or upgrade one. m.build: { kind, option, from, group, name } */
export function buildHtml(m) {
  const { w, city } = m;
  const s = m.build;
  const list = s.group ? [nextKind(city, s.group)].filter(Boolean) : buildable(city).filter((k) => m.gm || !k.hidden);
  const k = list.find((x) => x.id === s.kind) ?? list[0];
  if (!k) return "";
  const why = buildProblem(city, k.id, m.ctx, { gm: m.gm });
  const price = priceOf(city, k.id, s.group);
  const option = price.find((o) => o.id === s.option) ?? price[0] ?? null;
  const free = s.from === "free" || !option?.lines.length;
  const have = (l) => (s.from === "me" ? m.held(l) : m.stock.total(l));
  const enough = free || option.lines.every((l) => have(l) >= l.n) || (s.from !== "me" && m.stock.canPay(option.lines));
  const from = [["city", w.L("Tab.store")], ...(m.me ? [["me", m.me.name]] : []), ...(m.gm ? [["free", w.L("Free")]] : [])];
  const say = why ? (why.reason === "needs" ? w.F("Fact.needs", { needs: esc(w.h.needs(why.needs)) }) : esc(w.L(`Why.${why.reason}`))) : "";
  return `<div class="bxf-city__build" data-key="build"><header data-key="head"><h3>${esc(s.group ? w.F("UpgradeTo", { name: k.name }) : w.L("Build"))}</h3>${cross("build-close", w.L("Close"))}</header>
${list.length > 1 ? `<div class="bxf-city__kinds" data-key="kinds">${list.map((x) => { const no = buildProblem(city, x.id, m.ctx, { gm: m.gm }); return `<button type="button" class="bxf-city__kind${no ? " is-locked" : ""}" data-key="k-${x.id}" data-act="build-pick" data-id="${x.id}" aria-pressed="${x.id === k.id}"${tint(x)}>${w.pic(x.img)}<b>${esc(x.name)}</b></button>`; }).join("")}</div>` : ""}
<div class="bxf-city__plan" data-key="plan-${k.id}"${tint(k)}><div class="bxf-city__pbig">${w.pic(k.img)}</div><div class="bxf-city__pinfo"><h4>${esc(k.name)}</h4>${w.rich(k.text)}<ul class="bxf-city__facts">${w.facts(k.parts, { only: (f) => !(f.part === "building" && f.k === "needs") })}</ul></div>
<div class="bxf-city__pay" data-key="pay">${option?.lines.length ? `${from.length > 1 ? seg("build-from", from, s.from, { label: w.L("PayFrom") }) : ""}${s.from === "free" ? "" : `${price.length > 1 ? `<div class="bxf-city__opts">${price.map((o) => `<button type="button" class="bxf-city__opt" data-act="build-option" data-id="${o.id}" aria-pressed="${o.id === option.id}">${w.lines(o.lines)}</button>`).join("")}</div>` : ""}${billHtml(m, option.lines, have)}`}` : `<p class="bxf-city__none">${esc(w.L("CostsNothing"))}</p>`}
${s.group ? "" : `<input class="bxf-k-in" type="text" maxlength="80" data-build-name value="${esc(s.name ?? "")}" placeholder="${esc(k.name)}" aria-label="${esc(w.L("Name"))}">`}${say ? `<p class="bxf-city__why">${say}</p>` : ""}${btn("build-go", w.L(s.group ? "Upgrade" : "Build"), { kind: "is-go", more: ` data-id="${k.id}" data-option="${option?.id ?? ""}"`, disabled: Boolean(why) || !enough || m.busy })}</div></div></div>`;
}

/** The piles in the warehouse. */
export function slotHtml(m, l) {
  const { w } = m;
  const item = m.actor.items.get(l.id);
  const r = rarityOf(m.env, { uuid: item?.uuid }) || "common";
  return `<button type="button" class="bxf-city__slot${l.n < 0 ? " is-owed" : ""}" data-key="s-${l.id}" data-stock="${l.id}" data-uuid="${esc(item?.uuid ?? "")}"${m.canTake(l) || m.gm ? ' draggable="true"' : ""} style="${rarityStyle(r)}" aria-label="${esc(`${l.name}: ${w.fmt(l.n)}`)}"><bxf-material mode="tile" r="${esc(r)}" data-key="m-${esc(r)}"></bxf-material>${w.pic(l.img)}${l.own ? "" : `<i data-roll>${esc(w.fmt(l.n))}</i>`}</button>`;
}
