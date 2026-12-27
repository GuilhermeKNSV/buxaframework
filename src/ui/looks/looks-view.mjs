import { esc } from "../../core/html.mjs";
import { ANIMS, ORIGINAL_LOOK } from "../../core/looks/looks.mjs";
import { SWAP_SHADERS } from "../../core/looks/swap-shaders.mjs";
import { GLOW, SIZE, ZOOM, lookOfForm } from "../../core/looks/worn.mjs";
import { thumbOf, thumbStyle } from "../../core/items/thumb.mjs";
import { cross, flip, seg, step } from "../base/kit.mjs";

/**
 * The Looks window's HTML (owner 2026-12-27): the character on a stage, its looks in a strip below, and beside the stage
 * the pages of the chosen look. m: { L, F, gm, name, looks, card (null = the character's own look), page, forms, gear,
 *   resources, songs: { turn, theme } each { title, list, playing } | null, npc, img, token }
 */
export const PAGES = Object.freeze(["pictures", "token", "change", "music", "when"]);
export const pagesOf = (m) => (m.card ? PAGES.filter((p) => p !== "music" || m.gm) : m.gm ? ["music"] : []);

const img = (src, cls = "") => (src ? `<img src="${esc(src)}" alt="" draggable="false"${cls ? ` class="${cls}"` : ""}>` : "");
const row = (label, body, cls = "") => `<div class="bxf-wd__row${cls ? ` ${cls}` : ""}"><span class="bxf-wd__lbl">${esc(label)}</span>${body}</div>`;

/** Why a look comes on by itself, in a few words (under its name in the strip). */
export function whenText(m, c) {
  const w = c.when, out = [];
  for (const id of w.forms) { const f = m.forms.find((x) => x.id === id); if (f) out.push(f.name); }
  if (w.below) out.push(`${m.resources.find((r) => r.id === w.below.resource)?.label ?? w.below.resource} < ${w.below.pct}%`);
  if (w.item) { const g = m.gear.find((x) => x.id === w.item); if (g) out.push(g.name); }
  if (w.fight) out.push(m.L("BUXA.Lk.When.fightShort"));
  if (c.pool) out.push(m.L("BUXA.Lk.When.poolShort"));
  return out.join(", ");
}

function strip(m) {
  const { looks: l, L } = m;
  const one = (id, c, name, note, more = "") => `<button type="button" class="bxf-wd__card${m.sel === id ? " is-on" : ""}" data-key="${esc(id)}" data-look="${esc(id)}" aria-pressed="${m.sel === id}"${more}>
<span class="bxf-wd__cardart">${img(c.art || c.token, c.art ? "" : "is-token")}</span><b>${esc(name)}</b><small>${esc(note)}</small>${(id === ORIGINAL_LOOK ? l.worn === null : l.worn === id) ? `<em>${esc(L("BUXA.Lk.Worn"))}</em>` : ""}</button>`;
  return `<div class="bxf-wd__strip" data-key="strip">${one(ORIGINAL_LOOK, m.own, L("BUXA.Lk.Original"), "")}
<div class="bxf-wd__cards" data-key="cards">${l.cards.map((c) => one(c.id, c, c.name, whenText(m, c), ' data-sort')).join("")}</div>
<div class="bxf-wd__add" data-key="add"><button type="button" class="bxf-k-btn" data-act="add"${m.full ? " disabled" : ""}>${esc(L("BUXA.Lk.New"))}</button><button type="button" class="bxf-k-btn" data-act="copy"${m.full ? " disabled" : ""}>${esc(L("BUXA.Lk.CopyFrom"))}</button></div></div>`;
}

function stage(m) {
  const { card: c, L } = m, now = c ?? m.own, worn = c ? m.looks.worn === c.id : m.looks.worn === null;
  const glow = c?.glow ? ` style="--glow:${esc(c.glow.color)}"` : "";
  const big = now.art || now.token;
  return `<div class="bxf-wd__stage${c?.glow ? " is-lit" : ""}" data-key="stage"${glow}>
<div class="bxf-wd__body" data-key="body-${esc(m.sel)}">${big ? img(big, now.art ? "" : "is-token") : `<button type="button" class="bxf-wd__nobody" data-act="pic" data-field="art">${esc(L("BUXA.Lk.PickBody"))}</button>`}</div>
<div class="bxf-wd__who" data-key="who">${c ? `<input type="text" class="bxf-wd__name" data-text="name" value="${esc(c.name)}" maxlength="40" aria-label="${esc(L("BUXA.Lk.Name"))}">
<input type="text" class="bxf-wd__as" data-text="charName" value="${esc(c.charName)}" maxlength="120" placeholder="${esc(m.name)}" aria-label="${esc(L("BUXA.Lk.CharName"))}">` : `<b class="bxf-wd__name">${esc(m.own.name || m.name)}</b>`}</div>
<div class="bxf-wd__foot" data-key="foot">
<div class="bxf-lk__stage bxf-wd__tok" data-own data-key="tok-${esc(m.sel)}-${esc(now.token ?? "")}"><span class="bxf-lk__tk" data-bxf-look-preview>${img(now.token)}</span><canvas aria-hidden="true"></canvas></div>
<div class="bxf-wd__do">${c ? `<button type="button" class="bxf-wd__quiet" data-act="play">${esc(L("BUXA.Lk.Play"))}</button><button type="button" class="bxf-wd__quiet" data-act="duplicate"${m.full ? " disabled" : ""}>${esc(L("BUXA.Lk.Duplicate"))}</button><button type="button" class="bxf-wd__quiet is-danger" data-act="delete">${esc(L("BUXA.Lk.Delete"))}</button>` : ""}</div>
<button type="button" class="bxf-btn bxf-btn--primary bxf-wd__wear" data-act="wear"${worn || (!c && !m.looks.base) ? " disabled" : ""}>${esc(L(worn ? "BUXA.Lk.Wearing" : "BUXA.Lk.Wear"))}</button></div></div>`;
}

function pictures(m) {
  const { card: c, L } = m;
  const slot = (field, label, swap = true) => `<div class="bxf-wd__slot is-${field}" data-key="${field}"${swap ? ` data-slot="${field}"` : ""}><button type="button" class="bxf-wd__pic" data-act="pic" data-field="${field}" aria-label="${esc(label)}">${c[field] ? `<span class="bxf-wd__im">${img(c[field])}</span>` : `<span class="bxf-wd__im is-none">${esc(L(field === "tracker" ? "BUXA.Lk.UsesBody" : "BUXA.Lk.Pick"))}</span>`}</button><b>${esc(label)}</b>${c[field] ? cross("nopic", L("BUXA.Lk.Remove"), ` data-field="${field}"`) : ""}</div>`;
  const src = c.tracker || c.art, t = { ...thumbOf({ thumb: c.banner }) };
  const frame = src ? `<div class="bxf-wd__frame" data-key="frame-${esc(src)}"><div class="bxf-thumbed is-banner" data-thumb-ed data-zoom="${t.zoom}" data-x="${t.x}" data-y="${c.banner ? t.y : 0}" data-rot="${t.rot}" data-fit="${esc(t.fit)}">
<div class="bxf-thumb bxf-thumbed__big" data-thumb-drag style="${c.banner ? thumbStyle({ thumb: c.banner }) : ""}">${img(src)}</div><div class="bxf-thumbed__ctl"><b class="bxf-wd__lbl">${esc(L("BUXA.Lk.Card"))}</b>
<label class="bxf-looks__slide"><span>${esc(L("BUXA.Thumb.Zoom"))}<em data-thumb-val>${t.zoom}%</em></span><input type="range" min="25" max="400" step="5" data-thumb-zoom value="${t.zoom}" aria-label="${esc(L("BUXA.Thumb.Zoom"))}"></label>
<label class="bxf-looks__slide"><span>${esc(L("BUXA.Thumb.Turn"))}<em data-thumb-rotval>${t.rot}°</em></span><input type="range" min="-180" max="180" step="1" data-thumb-rot value="${t.rot}" aria-label="${esc(L("BUXA.Thumb.Turn"))}"></label>
${c.banner ? `<button type="button" class="bxf-btn bxf-btn--quiet" data-thumb-reset>${esc(L("BUXA.Thumb.Reset"))}</button>` : ""}</div></div></div>` : "";
  return `<div class="bxf-wd__slots" data-key="slots">${slot("token", L("BUXA.Lk.Token"))}${slot("art", L("BUXA.Lk.Art"))}${slot("show", L("BUXA.Lk.Entrance"))}${slot("tracker", L("BUXA.Lk.Card"), false)}</div>
${c.show || c.art ? `<button type="button" class="bxf-k-btn bxf-wd__sc" data-key="sc" data-act="showcase">${esc(L("BUXA.Lk.PlaceEntrance"))}</button>` : ""}${frame}`;
}

function token(m) {
  const { card: c, L } = m;
  return `${row(L("BUXA.Lk.Size"), `<div class="bxf-wd__two">${step("size", c.size, { min: SIZE.min, max: SIZE.max, by: 0.5, label: L("BUXA.Lk.Size"), more: ' data-frac', empty: L("BUXA.Lk.Same") })}${c.size !== null ? `<button type="button" class="bxf-wd__quiet" data-act="nosize">${esc(L("BUXA.Lk.Same"))}</button>` : ""}</div>`)}
${row(L("BUXA.Lk.Zoom"), `<label class="bxf-wd__range"><input type="range" min="${ZOOM.min}" max="${ZOOM.max}" step="5" data-range="zoom" value="${c.zoom}" aria-label="${esc(L("BUXA.Lk.Zoom"))}"><output>${c.zoom}%</output></label>`)}
${flip("flip", c.flip, L("BUXA.Lk.Mirror"))}
${flip("glow", Boolean(c.glow), L("BUXA.Lk.Glow"))}
${c.glow ? `<div class="bxf-wd__sub" data-key="glow"><input type="color" data-glow="color" value="${esc(c.glow.color)}" aria-label="${esc(L("BUXA.Lk.GlowColor"))}">${step("range", c.glow.range, { min: 1, max: GLOW.max, by: 5, label: L("BUXA.Lk.GlowRange"), unit: m.unit })}</div>` : ""}`;
}

function change(m) {
  const { card: c, L } = m;
  const set = (ids, label) => `<div class="bxf-wd__group"><span class="bxf-wd__lbl">${esc(label)}</span><div class="bxf-wd__anims" role="radiogroup" aria-label="${esc(label)}">${ids.map((id) => `<button type="button" role="radio" aria-checked="${id === c.anim}" data-anim="${id}">${esc(L(`BUXA.Lk.Anims.${id}.Name`))}</button>`).join("")}</div></div>`;
  return `${set(ANIMS.filter((id) => !SWAP_SHADERS[id]), L("BUXA.Lk.AnimSet.move"))}${set(ANIMS.filter((id) => SWAP_SHADERS[id]), L("BUXA.Lk.AnimSet.blend"))}
${row(L("BUXA.Lk.Sfx"), song({ key: "sfx", act: "sfx", title: c.sfx ? decodeURIComponent(c.sfx.split("/").pop()).replace(/\.\w+$/, "") : "", playing: m.playing === c.sfx && Boolean(c.sfx) }, L), "is-wide")}`;
}

/** One sound: its name opens the picker, then listen and remove. */
function song({ key, act, title, list = "", playing = false }, L) {
  return `<div class="bxf-wd__song${title ? " is-set" : ""}" data-key="song-${key}"><button type="button" class="bxf-wd__songname" data-act="${act}" data-slot-key="${key}"><b>${esc(title || L("BUXA.Lk.Music.none"))}</b>${list ? `<small>${esc(list)}</small>` : ""}</button>${title ? `<button type="button" class="bxf-wd__quiet" data-act="listen" data-slot-key="${key}">${esc(L(playing ? "BUXA.Lk.Music.stop" : "BUXA.Lk.Music.listen"))}</button>${cross("nosong", L("BUXA.Lk.Remove"), ` data-slot-key="${key}"`)}` : ""}</div>`;
}

function music(m) {
  const { L } = m, s = m.card ? m.card.songs : m.looks.own;
  const one = (key) => song({ key, act: "song", ...(m.songs[key] ?? {}), playing: Boolean(s[key]) && m.playing === s[key] }, L);
  return `${row(L("BUXA.Lk.Music.turn"), one("turn"), "is-wide")}${row(L("BUXA.Lk.Music.theme"), one("theme"), "is-wide")}
${s.theme ? row(L("BUXA.Lk.Music.when"), seg("in", ["fight", "always"].map((x) => [x, L(`BUXA.Lk.Music.in.${x}`)]), s.in, { label: L("BUXA.Lk.Music.when") })) : ""}`;
}

function when(m) {
  const { card: c, L } = m, w = c.when;
  // A form can name this look in its own setup: shown as on, and changed there.
  const byForm = (f) => !w.forms.includes(f.id) && lookOfForm(m.looks.cards, f)?.id === c.id;
  const opts = (list, value, none) => `<option value="">${esc(none)}</option>${list.map((x) => `<option value="${esc(x.id)}"${x.id === value ? " selected" : ""}>${esc(x.label ?? x.name)}</option>`).join("")}`;
  return `<div class="bxf-wd__group" data-key="forms"><span class="bxf-wd__lbl">${esc(L("BUXA.Lk.When.forms"))}</span>${m.forms.length ? m.forms.map((f) => `<button type="button" class="bxf-k-flip bxf-wd__form" role="switch" aria-checked="${lookOfForm(m.looks.cards, f)?.id === c.id}"${byForm(f) ? " disabled" : ""} data-form="${esc(f.id)}" data-key="f-${esc(f.id)}">${img(f.img)}<span>${esc(f.name)}${byForm(f) ? ` <small>${esc(L("BUXA.Lk.When.byForm"))}</small>` : ""}</span><i aria-hidden="true"></i></button>`).join("") : `<p class="bxf-wd__none">${esc(L("BUXA.Lk.When.noForms"))}</p>`}</div>
${row(L("BUXA.Lk.When.below"), `<div class="bxf-wd__two"><select data-sel="below" aria-label="${esc(L("BUXA.Lk.When.below"))}">${opts(m.resources, w.below?.resource, L("BUXA.Lk.When.never"))}</select>${w.below ? step("pct", w.below.pct, { min: 1, max: 99, by: 5, unit: "%", label: L("BUXA.Lk.When.below") }) : ""}</div>`)}
${row(L("BUXA.Lk.When.item"), `<select data-sel="item" aria-label="${esc(L("BUXA.Lk.When.item"))}">${opts(m.gear, w.item, L("BUXA.Lk.When.never"))}</select>`)}
${flip("fight", w.fight, L("BUXA.Lk.When.fight"))}${m.gm && m.npc ? flip("pool", c.pool, L("BUXA.Lk.When.pool")) : ""}`;
}

export function looksHtml(m) {
  const pages = pagesOf(m), page = pages.includes(m.page) ? m.page : pages[0];
  return `<div class="bxf-wd" data-key="wd">${stage(m)}<div class="bxf-wd__side" data-key="side">
${pages.length > 1 ? `<nav class="bxf-wd__tabs" role="tablist" data-key="tabs">${pages.map((p) => `<button type="button" role="tab" aria-selected="${p === page}" data-page="${p}">${esc(m.L(`BUXA.Lk.Page.${p}`))}</button>`).join("")}</nav>` : page ? `<b class="bxf-wd__only" data-key="tabs">${esc(m.L(`BUXA.Lk.Page.${page}`))}</b>` : ""}
<div class="bxf-wd__page is-${page ?? "none"}" data-key="page-${page}-${esc(m.sel)}">${page ? { pictures, token, change, music, when }[page](m) : ""}</div></div>${strip(m)}</div>`;
}
