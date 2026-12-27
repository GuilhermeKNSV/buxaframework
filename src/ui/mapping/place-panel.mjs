import { findIn, pathTo, pickTree, recentWith } from "../../core/mapping/pick-tree.mjs";
import { isStorage } from "../../core/loot/floor.mjs";
import { cleanRarity } from "../../core/rarity.mjs";
import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { buxaRulesOf, isPickable } from "../base/buxa-items.mjs";

/**
 * The list beside the map while the Place tool is on: Actors | Items, a search, the last things picked, and the sidebar's own
 * folders opened in place. It is drawn when the tool opens or the tab changes; opening, searching and picking only change
 * classes, so a long list never flickers or loses its place. Open folders, the last picks and the view are kept in this browser.
 * deps: { env, el, place (place-tool) }
 */
const DIRECTORY = { token: "bxf.dir.actors", item: "bxf.dir.items" };
export function createPlacePanel({ env, el, place }) {
  const STORE = `bxf.place.${env.game.world?.id ?? ""}`, L = (k) => env.game.i18n.localize(k);
  const read = (key) => { try { return JSON.parse(env.localStorage?.getItem(key) ?? "{}") ?? {}; } catch { return {}; } };
  const kept = read(STORE), sides = Object.fromEntries(["token", "item"].map((k) => [k, { open: new Set(kept[k]?.open ?? []), recent: kept[k]?.recent ?? [], top: 0 }]));
  let tab = kept.tab === "item" ? "item" : "token", tiles = kept.tiles === true, find = "", run = 0, shut = new Set(), tree = { folders: [], entries: [] };
  const keep = () => { try { env.localStorage?.setItem(STORE, JSON.stringify({ tab, tiles, ...Object.fromEntries(Object.entries(sides).map(([k, s]) => [k, { open: [...s.open], recent: s.recent }])) })); } catch { /* private window: until the editor closes */ } };
  const base = (d) => ({ uuid: d.uuid, name: d.name, img: d.img, folder: d._source.folder ?? null, sort: d.sort ?? 0, created: d._stats?.createdTime ?? 0 });
  const actors = () => (env.game.actors?.contents ?? []).filter((a) => a.type !== "group" && a.type !== "encounter").map((a) => ({ ...base(a), words: L(env.CONFIG?.Actor?.typeLabels?.[a.type] ?? "") }));
  // Only what can lie on the ground: Buxa items that are things, not skills.
  const items = () => (env.game.items?.contents ?? []).filter((i) => isPickable(i) && i._source.system?.quantity !== undefined).map((i) => {
    const rules = buxaRulesOf(i), rarity = cleanRarity(rules?.rarity, "common");
    return { ...base(i), rarity, color: `var(--bxf-rarity-${rarity}-name)`, words: `${L(`BUXA.Rarity.${rarity}`)} ${rules?.typeLabel ?? ""}` };
  });
  const folders = () => [...(env.game.folders ?? [])].map((f) => ({ id: f.id, name: f.name, parent: f._source.folder ?? null, type: f.type, sort: f.sort ?? 0, color: f.color?.css ?? "", flag: f._source.flags?.[MODULE_ID]?.directory }));
  const list = () => el.querySelector(".bxf-med__list");

  /** Which folders are open and which rows show: what was opened by hand, or while searching every folder with a hit. */
  function show() {
    const hits = findIn(tree, find), { open } = sides[tab];
    for (const s of el.querySelectorAll("[data-fold]")) {
      const id = s.dataset.fold, n = hits ? hits.counts.get(id) : Number(s.dataset.count), on = hits ? n > 0 && !shut.has(id) : open.has(id), head = s.firstElementChild;
      s.hidden = n === 0;
      s.classList.toggle("is-open", on);
      head.setAttribute("aria-expanded", String(on));
      head.querySelector("small").textContent = n;
      head.firstElementChild.className = `fa-solid ${on ? "fa-folder-open" : "fa-folder"}`;
      s.lastElementChild.hidden = !on;
    }
    for (const b of el.querySelectorAll(".bxf-med__thing")) b.hidden = Boolean(hits) && !hits.things.has(b.dataset.uuid);
    const none = el.querySelector(".bxf-med__none"), strip = el.querySelector(".bxf-med__recent"), fold = el.querySelector("[data-fold-all]");
    if (none) none.hidden = hits ? hits.things.size > 0 : tree.folders.length + tree.entries.length > 0;
    if (strip) strip.hidden = Boolean(hits) || !strip.childElementCount;
    if (fold) fold.disabled = Boolean(hits) || !open.size;
    return hits;
  }
  function toggle(id) {
    const { open } = sides[tab], box = list(), s = el.querySelector(`[data-fold="${CSS.escape(id)}"]`);
    // Closed from its stuck header: the list goes back to where that folder starts, not somewhere below it.
    const over = s.getBoundingClientRect().top - s.firstElementChild.getBoundingClientRect().top;
    // While searching, a folder is only folded in what was found.
    const set = find ? shut : open;
    if (!set.delete(id)) set.add(id);
    show(); keep();
    if (over < -1) box.scrollTop += over;
  }
  function search(v) {
    const was = find;
    find = v; shut.clear();
    const a = place.armed?.uuid;
    // The search is over and something was picked in it: its folder stays open, so the next one is found by hand.
    if (was && !find && a) for (const id of pathTo(tree, a)) sides[tab].open.add(id);
    show();
    if (find) list().scrollTop = 0; else if (was && a) { keep(); el.querySelector(`.bxf-med__thing[data-uuid="${CSS.escape(a)}"]`)?.scrollIntoView({ block: "center" }); }
  }
  const recent = () => sides[tab].recent.map((u) => { const d = env.foundry.utils.fromUuidSync(u); return d && { uuid: u, name: d.name, img: d.img }; }).filter(Boolean);
  /** The picked row, and the size and turn of what is in hand. */
  function mark() {
    const a = place.armed;
    for (const b of el.querySelectorAll("[data-uuid]")) { const on = b.dataset.uuid === a?.uuid; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); }
    for (const b of el.querySelectorAll("[data-size], [data-turn]")) b.disabled = !a;
    const put = (k, v) => { const o = el.querySelector(`[data-out=${k}]`); if (o) o.textContent = v; };
    put("size", a ? (a.type === "token" ? `${Number(a.scale.toFixed(2))}×` : `${a.scale}%`) : "–");
    put("turn", a ? `${a.rot}°` : "–");
  }
  const template = (name, data) => env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/mapping/${name}.hbs`, data);
  async function draw() {
    const mine = (run += 1), token = tab === "token", side = sides[tab];
    tree = pickTree(folders(), token ? actors() : items(), token ? "Actor" : "Item", { sort: read(DIRECTORY[tab]).sort, mainName: L("BUXA.Dir.Main") });
    const html = await template("place", { p: { token, find, tree, tiles, recent: recent(), show: place.show, fix: place.fix } });
    if (mine !== run) return;
    el.innerHTML = html;
    show();
    mark();
    list().scrollTop = side.top;
    list().addEventListener("scroll", (e) => { if (!find) side.top = e.target.scrollTop; }, { passive: true });
  }
  function remember(uuid) {
    const side = sides[tab], next = recentWith(side.recent, uuid);
    if (next === side.recent) return;
    side.recent = next; keep();
    const strip = el.querySelector(".bxf-med__recent"), d = env.foundry.utils.fromUuidSync(uuid);
    if (!strip || !d) return;
    const b = env.document.createElement("button"), img = env.document.createElement("img");
    Object.assign(b, { type: "button", title: d.name }); b.dataset.uuid = uuid; img.src = d.img; img.alt = d.name; b.append(img);
    strip.prepend(b);
    while (strip.childElementCount > 8) strip.lastElementChild.remove();
    strip.hidden = Boolean(find);
  }
  async function pick(uuid) {
    if (place.armed?.uuid === uuid) { place.drop(); return; }
    const d = await env.foundry.utils.fromUuid(uuid);
    if (!d) return;
    remember(uuid);
    if (d.documentName === "Actor") {
      const t = d.prototypeToken, src = t.randomImg ? d.img : t.texture.src;
      place.arm({ type: "token", uuid, name: d.name, img: src, w: t.width, h: t.height, scale: Math.max(t.width, t.height), rot: 0, art: Math.abs(t.texture.scaleX) || 1 });
    } else {
      const look = d._source.flags?.buxaframework?.item?.scene ?? {};
      place.arm({ type: "item", uuid, name: d.name, img: look.img || d.img, w: 1, h: 1, scale: look.scale ?? 100, rot: look.rot ?? 0, storage: isStorage(d._source) });
    }
  }

  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.tab) { if (d.tab === tab) return; tab = d.tab; find = ""; keep(); place.drop(); draw(); } else if (d.uuid) pick(d.uuid);
    else if (d.open) toggle(d.open);
    else if ("view" in d) { tiles = !tiles; keep(); list().classList.toggle("is-tiles", tiles); b.setAttribute("aria-pressed", String(tiles)); } else if ("foldAll" in d) { sides[tab].open.clear(); keep(); show(); list().scrollTop = 0; }
    else if (d.size) place.size(Number(d.size)); else if (d.turn) place.turn(Number(d.turn));
  });
  el.addEventListener("input", (e) => { if (e.target.name === "find") search(e.target.value); });
  el.addEventListener("change", (e) => { if (e.target.name === "show") place.setShow(e.target.checked); if (e.target.name === "fix") place.setFix(e.target.checked); });
  el.addEventListener("keydown", (e) => { if (e.key !== "Enter" || e.target.name !== "find") return; const first = findIn(tree, find)?.first; if (first) { e.target.blur(); if (place.armed?.uuid !== first) pick(first); } });
  return { mark, open() { el.hidden = false; return draw(); }, close() { run += 1; el.hidden = true; el.replaceChildren(); } };
}
