import { esc } from "../../core/html.mjs";
import { MOD_FIELDS, headsIn, groupNow } from "../../core/city/city.mjs";
import { btn, cross, flip, seg, step } from "../base/kit.mjs";
import { formFor, textField } from "./config-form.mjs";

/** The GM's Configure tab: a page for each kind of thing, a list on it, and the picked one open beside the list. */
export const PAGES = Object.freeze(["city", "groups", "kinds", "stores", "costs", "mods", "rules"]);
const LIST = { groups: "groups", stores: "groups", kinds: "kinds", costs: "costs", mods: "mods", rules: "rules" };
export const listOf = (page) => LIST[page] ?? null;
export const entriesOf = (city, page) => (page === "groups" || page === "stores" ? city.groups.filter((g) => g.side === (page === "stores" ? "store" : "town")) : city[LIST[page]] ?? []);

function cityPage(m, f) {
  const { w, city } = m;
  const special = city.people.filter((p) => p.times !== 1);
  return `<div class="bxf-city__ident" data-key="ident"><button type="button" class="bxf-city__img" data-act="city-image" aria-label="${esc(w.L("Picture"))}">${w.pic(m.actor.img)}</button><div>${f.row(w.L("Name"), `<input class="bxf-k-in" type="text" maxlength="80" data-city-name value="${esc(m.actor.name)}" aria-label="${esc(w.L("Name"))}">`, "name")}${f.row(w.L("BaseCap"), step("city/cap", city.cap, { min: 0, max: 1e6, label: w.L("BaseCap") }), "cap")}${f.row(w.L("DayNow"), step("city/day", city.day, { min: 0, max: 1e6, label: w.L("DayNow") }), "day")}</div></div>
<div class="bxf-city__f is-wide" data-key="text"><span>${esc(w.L("Description"))}</span><div data-own data-key="rich-city"><textarea class="bxf-k-in" data-rich rows="3" maxlength="4000" data-text="city/text" aria-label="${esc(w.L("Description"))}">${esc(city.text)}</textarea></div></div>
<div class="bxf-city__f" data-key="build">${flip("city/build", city.build, w.L("PlayersBuild"))}</div>
<h4 data-key="sh">${esc(w.L("Special"))}</h4><div class="bxf-city__lines" data-key="special">${special.map((p) => `<div class="bxf-city__lrow" data-key="${p.id}"><span class="bxf-city__who">${w.pic(m.look(p).img)}${esc(p.qty > 1 ? `${p.qty}× ${m.look(p).name}` : m.look(p).name)}</span>${step(`people/${p.id}/times`, p.times, { min: 0, max: 1000, label: w.L("CountsAs"), unit: w.L("CountsAs"), more: " data-dec" })}${cross("special-del", w.L("Remove"), ` data-id="${p.id}"`)}</div>`).join("")}${city.people.length ? btn("special-add", w.L("AddSpecial"), { kind: "is-quiet" }) : `<p class="bxf-city__none">${esc(w.L("NobodyInTown"))}</p>`}</div>
<h4 data-key="mh">${esc(w.L("Maps"))}</h4><div class="bxf-city__lines" data-key="maps">${mapsHtml(m)}</div>`;
}

/** The maps that open this city for the players who enter them. */
function mapsHtml(m) {
  const { w } = m;
  const linked = m.maps().filter((s) => s.mine), free = m.maps().filter((s) => !s.mine);
  return `${linked.map((s) => `<div class="bxf-city__lrow is-map" data-key="${s.id}"><span class="bxf-city__who">${esc(s.name)}</span>${flip(`map-open:${s.id}`, s.open, w.L("Scene.OnEnter"))}${cross("map-del", w.L("Remove"), ` data-id="${s.id}"`)}</div>`).join("")}${free.length ? `<select class="bxf-k-in" data-key="add-${linked.length}" data-map-add aria-label="${esc(w.L("Scene.Add"))}"><option value="">${esc(w.L("Scene.Add"))}</option>${free.map((s) => `<option value="${s.id}">${esc(s.here ? w.F("Scene.Here", { name: s.name }) : s.name)}</option>`).join("")}</select>` : ""}`;
}

const BODY = {
  groups: (m, f, e) => `${m.city.kinds.length ? f.row(m.w.L("Type"), f.select(`groups/${e.id}/kind`, m.city.kinds.map((k) => [k.id, k.name || m.w.L("NoName")]), e.kind, m.w.L("Type"), m.w.L("NoType")), "kind") : ""}${f.identity("groups", e, m.city.kinds.find((k) => k.id === e.kind))}<div class="bxf-city__f" data-key="hidden">${flip(`groups/${e.id}/hidden`, e.hidden, m.w.L("OnlyGmSees"))}</div><div class="bxf-city__f" data-key="off">${flip(`groups/${e.id}/off`, e.off, m.w.L("SwitchedOff"))}</div>${f.parts("groups", e, "town")}`,
  stores: (m, f, e) => `${f.identity("groups", e)}<div class="bxf-city__f" data-key="hidden">${flip(`groups/${e.id}/hidden`, e.hidden, m.w.L("OnlyGmSees"))}</div>${f.parts("groups", e, "store")}`,
  kinds: (m, f, e) => `${f.identity("kinds", e)}<div class="bxf-city__f" data-key="hidden">${flip(`kinds/${e.id}/hidden`, e.hidden, m.w.L("OnlyGmBuilds"))}</div>${f.parts("kinds", e, "town")}`,
  costs: (m, f, e) => `${f.row(m.w.L("Name"), textField(`costs/${e.id}/name`, e.name, m.w.L("Name")), "name")}${f.row(m.w.L("PaidFor"), seg(`costs/${e.id}/per`, [["person", m.w.L("EachPerson")], ["city", m.w.L("WholeCity")]], e.per, { label: m.w.L("PaidFor") }), "per")}${f.fields([{ k: "every", t: "every" }, { k: "options", t: "options" }], e, `costs/${e.id}`)}${e.options.length > 1 ? f.row(m.w.L("WhichFirst"), seg(`costs/${e.id}/by`, [["order", m.w.L("InOrder")], ["players", m.w.L("PlayersPick")]], e.by, { label: m.w.L("WhichFirst") }), "by") : ""}<div class="bxf-city__f" data-key="off">${flip(`costs/${e.id}/off`, e.off, m.w.L("SwitchedOff"))}</div>`,
  mods: (m, f, e) => `${f.row(m.w.L("Name"), textField(`mods/${e.id}/name`, e.name, m.w.L("Name")), "name")}${f.fields(MOD_FIELDS, e, `mods/${e.id}`)}<div class="bxf-city__f" data-key="off">${flip(`mods/${e.id}/off`, e.off, m.w.L("SwitchedOff"))}</div>`,
  rules: (m, f, e) => `${f.row(m.w.L("Name"), textField(`rules/${e.id}/name`, e.name, m.w.L("Name")), "name")}${f.row(m.w.L("TurnsInto"), f.thing(`rules/${e.id}/to`, e.to, m.w.L("PickItem")), "to")}<div class="bxf-city__f is-wide" data-key="from"><span>${esc(m.w.L("FromItems"))}</span><div class="bxf-city__lines" data-drop-from="rules/${e.id}/from">${e.from.map((r) => `<div class="bxf-city__lrow is-ratio" data-key="${r.id}">${step(`rules/${e.id}/from/${r.id}/n`, r.n, { min: 1, max: 9999, label: m.w.L("Amount") })}${f.thing(`rules/${e.id}/from/${r.id}/thing`, r.thing, m.w.L("PickItem"))}<em>=</em>${step(`rules/${e.id}/from/${r.id}/gives`, r.gives, { min: 1, max: 9999, label: m.w.L("Gives") })}${cross("path-del", m.w.L("Remove"), ` data-path="rules/${e.id}/from/${r.id}"`)}</div>`).join("")}${btn("from-add", m.w.L("AddItems"), { kind: "is-quiet", more: ` data-path="rules/${e.id}/from"` })}</div></div>${f.fields([{ k: "needs", t: "needs" }], e, `rules/${e.id}`)}<div class="bxf-city__f" data-key="off">${flip(`rules/${e.id}/off`, e.off, m.w.L("SwitchedOff"))}</div>`
};

function entryRow(m, page, e, on) {
  const { w, city } = m;
  const g = LIST[page] === "groups" ? groupNow(city, e) : e;
  const sub = page === "groups" ? [g.type?.name, w.F("NPeople", { n: headsIn(city, e.id) })].filter(Boolean).join(", ")
    : page === "kinds" ? w.F("NBuilt", { n: city.groups.filter((x) => x.kind === e.id).length })
      : page === "rules" ? (e.to && e.from.length ? (e.from.length === 1 ? w.L("OnePile") : w.F("NItems", { n: e.from.length })) : w.L("NotDone")) : page === "costs" ? w.period(e.every) : page === "mods" ? `${e.n > 0 ? "+" : "−"}${Math.abs(e.n)}${e.as === "percent" ? "%" : ""}` : "";
  return `<div class="bxf-city__erow${e.off ? " is-off" : ""}" data-key="r-${e.id}" data-id="${e.id}"${g.color ? ` style="--c:${g.color}"` : ""}><i class="bxf-city__grip fa-solid fa-grip-vertical" aria-hidden="true"></i><button type="button" data-act="open-entry" data-id="${e.id}" aria-pressed="${on}">${g.img !== undefined ? w.pic(g.img) : ""}<span><b>${esc(g.name || w.L("NoName"))}</b><small>${esc(sub)}</small></span></button></div>`;
}

export function configHtml(m) {
  const { w, city } = m;
  const page = m.view.page;
  const f = formFor(m);
  const nav = `<nav class="bxf-city__nav" data-key="nav">${PAGES.map((p) => `<button type="button" data-act="page" data-id="${p}" aria-current="${p === page}"><span>${esc(w.L(`Page.${p}`))}</span>${p === "city" ? "" : `<small>${entriesOf(city, p).length || ""}</small>`}</button>`).join("")}</nav>`;
  if (page === "city") return `<div class="bxf-city__conf" data-key="conf">${nav}<div class="bxf-city__edit is-solo" data-key="ed-city">${cityPage(m, f)}</div></div>`;
  const list = entriesOf(city, page);
  const e = list.find((x) => x.id === m.view.entry) ?? list[0] ?? null;
  return `<div class="bxf-city__conf" data-key="conf">${nav}<div class="bxf-city__list" data-key="list-${page}"><div class="bxf-city__entries" data-key="entries">${list.map((x) => entryRow(m, page, x, x === e)).join("")}</div>${btn("entry-add", w.L(`New.${page}`), { kind: list.length ? "" : "is-go" })}</div>
<div class="bxf-city__edit" data-key="ed-${e?.id ?? page}">${e ? `${BODY[page](m, f, e)}<div class="bxf-city__btns is-end" data-key="end">${btn("entry-copy", w.L("Duplicate"), { kind: "is-quiet", more: ` data-id="${e.id}"` })}${btn("entry-del", w.L("Remove"), { kind: "is-danger", more: ` data-id="${e.id}"` })}</div>` : `<p class="bxf-city__empty">${esc(w.L(`None.${page}`))}</p>`}</div></div>`;
}
