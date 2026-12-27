import { esc } from "../../core/html.mjs";
import { CARD_PARTS } from "../../core/npc/card.mjs";
import { btn, cross, flip, step } from "../base/kit.mjs";
import { richHtml } from "../base/text-tools.mjs";

/** The NPC card and its Configure window: HTML only. d: { L, F, actor, card, stats, skills, homes, gm, view } */
const rich = (text) => (text ? `<div class="bxf-rich">${richHtml(text)}</div>` : "");
const n1 = (n) => (Number.isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: 1 }) : "0");

/** The proficiencies this NPC has and the world still knows. */
export const workOn = (d) => d.card.work.map((w) => ({ ...w, name: d.skills.find((s) => s.id === w.id)?.name ?? "" })).filter((w) => w.name);
const top = (list) => Math.max(10, ...list.map((w) => w.level));

const PART = {
  work(d) {
    const list = workOn(d);
    const max = top(list);
    return list.length ? `<ul class="bxf-npc__work">${list.map((w) => `<li data-key="${w.id}"><span>${esc(w.name)}</span><i style="--p:${Math.min(1, w.level / max)}"></i><b data-roll>${n1(w.level)}</b></li>`).join("")}</ul>` : "";
  },
  resources: (d) => { const l = d.stats.resources.filter((r) => !d.card.hide.includes(`r:${r.id}`)); return l.length ? `<ul class="bxf-npc__res">${l.map((r) => `<li data-key="${r.id}" style="--c:${esc(r.color)}"><span>${esc(r.label)}</span><i style="--p:${r.max ? Math.min(1, Math.max(0, r.value / r.max)) : 0}"></i><b>${n1(r.value)} / ${n1(r.max)}</b></li>`).join("")}</ul>` : ""; },
  attributes: (d) => { const l = d.stats.attributes.filter((a) => !d.card.hide.includes(`a:${a.id}`)); return l.length ? `<ul class="bxf-npc__attr">${l.map((a) => `<li data-key="${a.id}"${a.color ? ` style="--c:${esc(a.color)}"` : ""}><span>${esc(a.label)}</span><b>${n1(a.value)}</b></li>`).join("")}</ul>` : ""; },
  profs: (d) => { const l = d.stats.profs.filter((p) => !d.card.hide.includes(`p:${p.id}`)); return l.length ? `<ul class="bxf-npc__facts">${l.map((p) => `<li data-key="${p.id}"><span>${esc(p.label)}</span><b>${p.value >= 0 ? "+" : "−"}${n1(Math.abs(p.value))}</b></li>`).join("")}</ul>` : ""; },
  facts: (d) => { const l = d.card.facts.filter((f) => f.label || f.value); return l.length ? `<ul class="bxf-npc__facts">${l.map((f) => `<li data-key="${f.id}"><span>${esc(f.label)}</span><b>${esc(f.value)}</b></li>`).join("")}</ul>` : ""; },
  city: (d) => (d.homes.length ? `<ul class="bxf-npc__facts">${d.homes.map((h) => `<li data-key="${h.key}"><button type="button" data-act="city" data-uuid="${esc(h.uuid)}" data-id="${esc(h.group)}">${esc(h.city)}</button><b>${esc(h.place)}</b></li>`).join("")}</ul>` : "")
};

export function cardHtml(d) {
  const { L, actor, card } = d;
  const parts = CARD_PARTS.filter((k) => card.shows[k]).map((k) => [k, PART[k](d)]).filter(([, html]) => html);
  return `<div class="bxf-npc__pic" data-key="pic"><img src="${esc(actor.img)}" alt=""></div>
<div class="bxf-npc__body" data-key="body"><header data-key="head"><h2>${esc(actor.name)}</h2>${card.subtitle ? `<p>${esc(card.subtitle)}</p>` : ""}</header>
${card.text ? `<section class="bxf-npc__text" data-key="text">${rich(card.text)}</section>` : ""}
${parts.map(([k, html]) => `<section data-key="s-${k}"><h3>${esc(L(`Part.${k}`))}</h3>${html}</section>`).join("")}
${parts.length || card.text || !d.gm ? "" : `<p class="bxf-npc__none" data-key="none">${esc(L("Empty"))}</p>`}</div>
${d.gm ? `<footer data-key="foot">${btn("sheet", L("OpenSheet"), { kind: "is-quiet" })}${btn("configure", L("Configure"))}</footer>` : ""}`;
}

/** Hovering someone. more: what the place that asks adds (HTML) */
export function tipHtml({ L, F, card, skills, name, img, more = "" }) {
  const work = card.shows.work ? workOn({ card, skills }) : [];
  void L;
  return `<div class="bxf-city-tip"${card.color ? ` style="--c:${card.color}"` : ""}><header><img src="${esc(img)}" alt=""><span><b>${esc(name)}</b>${card.subtitle ? `<small>${esc(card.subtitle)}</small>` : ""}</span></header>${rich(card.hover)}${work.length ? `<p class="bxf-city-tip__work">${work.map((w) => `<span>${esc(F("Level", { name: w.name, n: n1(w.level) }))}</span>`).join("")}</p>` : ""}${more}</div>`;
}

export const CONF_PAGES = Object.freeze(["look", "work", "shows", "facts"]);
const box = (label, control, key) => `<div class="bxf-city__f" data-key="${key}"><span>${esc(label)}</span>${control}</div>`;
const input = (field, value, label) => `<input class="bxf-k-in" type="text" maxlength="200" data-field="${field}" value="${esc(value)}" aria-label="${esc(label)}">`;
const area = (field, value, label, id) => `<div class="bxf-city__f is-wide" data-key="${field}"><span>${esc(label)}</span><div data-own data-key="own-${field}-${id}"><textarea class="bxf-k-in" data-rich rows="4" maxlength="8000" data-field="${field}" aria-label="${esc(label)}">${esc(value)}</textarea></div></div>`;

const PAGE = {
  look: (d) => `${box(d.L("Subtitle"), input("subtitle", d.card.subtitle, d.L("Subtitle")), "sub")}${box(d.L("Color"), `<span class="bxf-city__color"><input type="color" data-field="color" value="${d.card.color || "#c8a04a"}" aria-label="${esc(d.L("Color"))}">${d.card.color ? btn("no-color", d.L("Clear"), { kind: "is-quiet" }) : ""}</span>`, "color")}${area("text", d.card.text, d.L("Text"), d.actor.id)}${area("hover", d.card.hover, d.L("Hover"), d.actor.id)}`,
  work(d) {
    const rest = d.skills.filter((s) => !d.card.work.some((w) => w.id === s.id));
    return `<div class="bxf-city__lines" data-key="lines">${workOn(d).map((w) => `<div class="bxf-city__lrow" data-key="${w.id}"><span class="bxf-city__who">${esc(w.name)}</span>${step(`work:${w.id}`, w.level, { min: 0, max: 9999, label: w.name })}${cross("work-del", d.L("Remove"), ` data-id="${w.id}"`)}</div>`).join("")}</div>
${rest.length ? `<div class="bxf-city__ticks" data-key="rest">${rest.map((s) => `<button type="button" class="bxf-city__tick" data-act="work-add" data-id="${s.id}" aria-pressed="false" data-key="${s.id}">${esc(s.name)}</button>`).join("")}</div>` : ""}${d.skills.length ? "" : `<p class="bxf-city__none" data-key="none">${esc(d.L("NoSkills"))}</p>`}<div class="bxf-city__btns" data-key="btns">${btn("work-list", d.L("EditList"), { kind: "is-quiet" })}</div>`;
  },
  shows: (d) => CARD_PARTS.map((k) => {
    const pre = { attributes: "a", resources: "r", profs: "p" }[k];
    const all = pre ? d.stats[k] : [];
    return `<section class="bxf-city__part${d.card.shows[k] ? " is-on" : ""}" data-key="${k}">${flip(`shows:${k}`, d.card.shows[k], d.L(`Part.${k}`))}${d.card.shows[k] && all.length ? `<div class="bxf-city__ticks">${all.map((x) => `<button type="button" class="bxf-city__tick" data-act="hide" data-id="${pre}:${x.id}" aria-pressed="${!d.card.hide.includes(`${pre}:${x.id}`)}" data-key="${x.id}">${esc(x.label)}</button>`).join("")}</div>` : ""}</section>`;
  }).join(""),
  facts: (d) => `<div class="bxf-city__lines">${d.card.facts.map((f) => `<div class="bxf-city__lrow is-fact" data-key="${f.id}">${input(`fact:${f.id}:label`, f.label, d.L("FactName"))}${input(`fact:${f.id}:value`, f.value, d.L("FactValue"))}${cross("fact-del", d.L("Remove"), ` data-id="${f.id}"`)}</div>`).join("")}${btn("fact-add", d.L("AddFact"), { kind: "is-quiet" })}</div>`
};
export const confHtml = (d) => `<div class="bxf-city__conf is-npc" data-key="conf"><nav class="bxf-city__nav" data-key="nav">${CONF_PAGES.map((p) => `<button type="button" data-act="page" data-id="${p}" aria-current="${p === d.view.page}"><span>${esc(d.L(`Page.${p}`))}</span></button>`).join("")}</nav><div class="bxf-city__edit is-solo" data-key="ed-${d.view.page}">${PAGE[d.view.page](d)}</div></div>`;
