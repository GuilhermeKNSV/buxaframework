import { isStorage } from "../../core/loot/floor.mjs";
import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { isPickable } from "../base/buxa-items.mjs";

/**
 * The list beside the map while the Place tool is on: Actors | Items, a search, and what is picked. It is drawn when the tool
 * opens or the tab changes; searching and picking only change classes, so a long list never flickers or loses its place.
 * deps: { env, el, place (place-tool) }
 */
const words = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export function createPlacePanel({ env, el, place }) {
  let tab = "token", find = "", run = 0;
  const byName = (a, b) => a.name.localeCompare(b.name);
  const actors = () => (env.game.actors?.contents ?? []).filter((a) => a.type !== "group" && a.type !== "encounter").sort(byName).map((a) => ({ uuid: a.uuid, name: a.name, img: a.img }));
  // Only what can lie on the ground: Buxa items that are things, not skills.
  const items = () => (env.game.items?.contents ?? []).filter((i) => isPickable(i) && i._source.system?.quantity !== undefined).sort(byName).map((i) => ({ uuid: i.uuid, name: i.name, img: i.img }));

  function filter() {
    const q = words(find);
    let n = 0;
    for (const b of el.querySelectorAll("[data-uuid]")) { const hit = !q || words(b.dataset.name).includes(q); b.hidden = !hit; n += hit ? 1 : 0; }
    const none = el.querySelector(".bxf-med__none");
    if (none) none.hidden = n > 0;
  }
  /** The picked row, and the size and turn of what is in hand. */
  function mark() {
    const a = place.armed;
    for (const b of el.querySelectorAll("[data-uuid]")) { const on = b.dataset.uuid === a?.uuid; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); }
    for (const b of el.querySelectorAll("[data-size], [data-turn]")) b.disabled = !a;
    const put = (k, v) => { const o = el.querySelector(`[data-out=${k}]`); if (o) o.textContent = v; };
    put("size", a ? (a.type === "token" ? `${Number(a.scale.toFixed(2))}×` : `${a.scale}%`) : "–");
    put("turn", a ? `${a.rot}°` : "–");
  }
  async function draw() {
    const mine = (run += 1), rows = tab === "token" ? actors() : items();
    const html = await env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/mapping/place.hbs`, { p: { token: tab === "token", find, rows, show: place.show, fix: place.fix } });
    if (mine !== run) return;
    el.innerHTML = html;
    filter();
    mark();
  }
  async function pick(uuid) {
    if (place.armed?.uuid === uuid) { place.drop(); return; }
    const d = await env.foundry.utils.fromUuid(uuid);
    if (!d) return;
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
    if (b.dataset.tab) { if (b.dataset.tab === tab) return; tab = b.dataset.tab; find = ""; place.drop(); draw(); } else if (b.dataset.uuid) pick(b.dataset.uuid);
    else if (b.dataset.size) place.size(Number(b.dataset.size)); else if (b.dataset.turn) place.turn(Number(b.dataset.turn));
  });
  el.addEventListener("input", (e) => { if (e.target.name === "find") { find = e.target.value; filter(); } });
  el.addEventListener("change", (e) => { if (e.target.name === "show") place.setShow(e.target.checked); if (e.target.name === "fix") place.setFix(e.target.checked); });
  el.addEventListener("keydown", (e) => { if (e.key !== "Enter" || e.target.name !== "find") return; const first = el.querySelector("[data-uuid]:not([hidden])"); if (first) { e.target.blur(); if (place.armed?.uuid !== first.dataset.uuid) pick(first.dataset.uuid); } });
  return { mark, open() { el.hidden = false; return draw(); }, close() { run += 1; el.hidden = true; el.replaceChildren(); } };
}
