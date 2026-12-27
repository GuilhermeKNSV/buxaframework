import { esc } from "../../core/html.mjs";
import { deepClone } from "../../core/deep.mjs";
import { activeCurrencies } from "../../core/economy/economy.mjs";
import { sceneCityFlag } from "../../core/scene/places.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { opAt, opFollow, opPart, valueAt } from "../../core/city/paths.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { openPicker } from "../base/doc-picker.mjs";
import { floatPick } from "../base/float-ask.mjs";
import { entriesOf, listOf } from "./config-view.mjs";

/**
 * What the GM does on the Configure page. Changes are paths into the city; each is saved the moment it is made, one after the
 * other, and always on the city as it is then (never on what the page showed when the field was opened).
 */
export function createCityConfig({ env, app, cities, gateway }) {
  const L = (k) => env.game.i18n.localize(`BUXA.City.${k}`);
  const newId = () => env.foundry.utils.randomID();
  const city = () => cities.read(app.document);
  const send = (op) => (op ? cities.edit({ cityUuid: app.document.uuid, op }).then((r) => { if (!r.ok) { env.ui?.notifications?.warn?.(L("Why.write-failed")); app.draw(); } return r; }) : Promise.resolve({ ok: false }));
  let line = Promise.resolve();
  /** The next change waits for the one before it, so its starting point is always saved. make(city) → op */
  const change = (make) => (line = line.then(() => send(make(city()))).catch((e) => console.error("Buxa | city setup", e)));
  const at = (path, fn) => change((c) => opAt(c, path, fn));

  const waiting = new Map();
  /** Saves a little later: a value that is still moving (a held − / +, a text being written) is one write, not twenty. */
  function later(path, value, ms = 700) {
    env.clearTimeout(waiting.get(path)?.timer);
    waiting.set(path, { value, timer: env.setTimeout(() => { waiting.delete(path); at(path, () => value); }, ms) });
  }
  function flush() { for (const [path, w] of waiting) { env.clearTimeout(w.timer); at(path, () => w.value); } waiting.clear(); }
  function set(path, value, { slow = false } = {}) {
    if (slow) { later(path, value, 350); return; }
    if (waiting.has(path)) { env.clearTimeout(waiting.get(path).timer); waiting.delete(path); }
    if (valueAt(city(), path) !== value) at(path, () => value);
  }

  const asThing = (uuid) => { const d = env.foundry.utils.fromUuidSync?.(uuid); return d ? { kind: "item", uuid, name: d.name, img: d.img ?? "", type: d.type ?? "" } : null; };
  const isLine = (path) => /\/(lines|take|give)\/[^/]+$/.test(path);
  function putThing(path, thing) { at(path, (was) => (isLine(path) ? { id: was.id, n: was.n, ...thing } : thing)); }
  /** One item, or a coin where a coin makes sense. */
  async function pickThing(b) {
    const path = b.dataset.path;
    const onlyItems = /^rules\//.test(path);
    const { econ, w } = app.m;
    const pickItem = async () => { const got = await openPicker({ tab: "items" }); const t = got && asThing(got[0].uuid); if (t) putThing(path, t); };
    const coins = onlyItems || econ.mode === "items" ? [] : activeCurrencies(econ);
    if (!coins.length) { pickItem(); return; }
    floatPick({ env, at: b.getBoundingClientRect(), title: w.L("ItemOrCoin"), find: w.L("FindItem"), close: w.L("Close"), items: [{ id: "", name: w.L("AnItem"), icon: "fa-solid fa-box-open" }, ...coins.map((c) => ({ id: c.id, name: c.name, img: c.img }))], pick: (id) => (id ? putThing(path, { kind: "coin", coin: id }) : pickItem()) });
  }
  const addLines = (path, uuids) => at(path, (list) => [...(list ?? []), ...uuids.map(asThing).filter(Boolean).filter((t) => !(list ?? []).some((l) => l.uuid === t.uuid)).map((t) => ({ id: newId(), n: 1, ...t }))]);
  const addFrom = (path, uuids) => at(path, (list) => [...list, ...uuids.map(asThing).filter(Boolean).filter((t) => !list.some((f) => f.thing.uuid === t.uuid)).map((thing) => ({ id: newId(), thing, n: 1, gives: 1 }))]);
  function dropped(zone, uuid) {
    if (zone.dataset.dropThing) { const t = asThing(uuid); if (t) putThing(zone.dataset.dropThing, t); } else if (zone.dataset.dropLine) addLines(zone.dataset.dropLine, [uuid]);
    else addFrom(zone.dataset.dropFrom, [uuid]);
  }

  async function addNeed(b) {
    const { path, type } = b.dataset;
    if (type !== "actor") { at(path, (list) => [...list, type === "kind" ? { id: newId(), type, kind: "", n: 1 } : { id: newId(), type, skill: app.m.skills[0]?.id ?? "", level: 1 }]); return; }
    const got = await openPicker({ tab: "people", toggle: true });
    if (got?.length) at(path, (list) => [...list, ...got.map((g) => asThing(g.uuid)).filter((t) => t && !list.some((n) => n.uuid === t.uuid)).map((t) => ({ id: newId(), type, uuid: t.uuid, name: t.name, img: t.img }))]);
  }

  /** A row starts with every field at its default: the reader fills them in. */
  const NEW = {
    groups: () => ({ side: "town", name: L("NewName.groups"), parts: {} }), stores: () => ({ side: "store", name: L("NewName.stores"), parts: {} }),
    kinds: () => ({ name: L("NewName.kinds"), parts: { building: { on: true } } }),
    costs: () => ({ name: L("NewName.costs"), per: "person", every: 1, options: [{ id: newId(), lines: [] }] }), mods: () => ({ name: L("NewName.mods") }), rules: () => ({ name: L("NewName.rules"), from: [] })
  };
  function add(page, value = NEW[page]()) {
    const id = newId();
    app.view.entry = id;
    app.view.fresh = id;
    return change(() => ({ do: "add", in: listOf(page), value: { ...value, id } })).then(() => {
      const box = app.element?.querySelector(".bxf-city__edit [data-text$='/name']");
      box?.focus();
      box?.select();
    });
  }
  async function remove(where, id) {
    const { w } = app.m;
    const c = city();
    const e = c[where].find((x) => x.id === id);
    if (!e) return;
    const people = where === "groups" ? c.people.filter((p) => p.group === id).length : 0;
    const things = where === "groups" && e.side === "store" ? app.m.lines.filter((l) => l.store === id).length : 0;
    const built = where === "kinds" ? c.groups.filter((g) => g.kind === id).length : 0;
    const more = people ? w.L("RemovePeople") : things ? w.L("RemoveThings") : built ? w.L("RemoveBuilt") : "";
    const name = where === "groups" ? w.h.group(id) : e.name;
    const ok = await env.foundry.applications.api.DialogV2.confirm({ classes: ["bxf", "bxf-dialog"], window: { title: w.L("Remove") }, content: `<p>${esc(w.F("RemoveAsk", { name }))}${more ? ` ${esc(more)}` : ""}</p>` });
    if (ok) change(() => ({ do: "del", in: where, id }));
  }

  async function image(path) {
    const src = await pickImage({ current: path ? valueAt(city(), path) : app.document.img, type: "image", last: true, allowNone: Boolean(path) });
    if (src === null) return;
    if (path) at(path, () => src); else app.document.update({ img: src, "prototypeToken.texture.src": src });
  }

  /** Which city a map opens is the map's own flag. open: null takes the link away. */
  const linkMap = (id, open) => { const s = env.game.scenes.get(id); return s && gateway.update(s, { [`flags.${MODULE_ID}.city`]: open === null ? new env.foundry.data.operators.ForcedDeletion() : sceneCityFlag(app.document.uuid, open) }, { context: { action: "city-map" } }); };

  const RUN = {
    part: (b) => change((c) => opPart(c, b.dataset.in, b.dataset.id, b.dataset.part)), follow: (b) => change((c) => opFollow(c, b.dataset.id, b.dataset.part)),
    thing: pickThing, "line-add": async (b) => { const got = await openPicker({ tab: "items", toggle: true }); if (got?.length) addLines(b.dataset.path, got.map((g) => g.uuid)); },
    "coin-add": (b) => { const coins = activeCurrencies(app.m.econ); const put = (coin) => at(b.dataset.path, (list) => (list.some((l) => l.coin === coin) ? list : [...list, { id: newId(), kind: "coin", coin, n: 1 }])); if (coins.length === 1) put(coins[0].id); else floatPick({ env, at: b.getBoundingClientRect(), title: app.m.w.L("AddCoins"), find: app.m.w.L("FindItem"), close: app.m.w.L("Close"), items: coins.map((c) => ({ id: c.id, name: c.name, img: c.img })), pick: put }); },
    "from-add": async (b) => { const got = await openPicker({ tab: "items", toggle: true }); if (got?.length) addFrom(b.dataset.path, got.map((g) => g.uuid)); },
    "option-add": (b) => at(b.dataset.path, (list) => [...list, { id: newId(), lines: [] }]), "row-add": (b) => at(b.dataset.path, (list) => [...list, { id: newId() }]), "need-add": addNeed,
    "path-del": (b) => at(b.dataset.path, () => null), tick: (b) => at(b.dataset.path, (list) => (list.includes(b.dataset.id) ? list.filter((x) => x !== b.dataset.id) : [...list, b.dataset.id])),
    "no-color": (b) => at(b.dataset.path, () => ""), image: (b) => image(b.dataset.path), "city-image": () => image(""),
    "entry-add": () => add(app.view.page), "entry-del": (b) => remove(listOf(app.view.page), b.dataset.id),
    "entry-copy": (b) => { const e = city()[listOf(app.view.page)].find((x) => x.id === b.dataset.id); if (e) add(app.view.page, { ...deepClone(e), name: `${e.name || app.m.w.h.group(e.id)} 2` }); },
    "new-group": (b) => { const page = b.dataset.side === "store" ? "stores" : "groups"; app.show({ tab: "config", page }); add(page); },
    "special-add": (b) => { const { w, look } = app.m; floatPick({ env, at: b.getBoundingClientRect(), title: w.L("AddSpecial"), find: w.L("FindPerson"), close: w.L("Close"), items: city().people.filter((p) => p.times === 1).map((p) => ({ id: p.id, name: look(p).name, img: look(p).img, sub: p.group ? w.h.group(p.group) : "" })), pick: (id) => at(`people/${id}/times`, () => 2) }); },
    "map-del": (b) => linkMap(b.dataset.id, null),
    "special-del": (b) => at(`people/${b.dataset.id}/times`, () => 1)
  };
  const run = (b) => RUN[b.dataset.act]?.(b);
  /** The list was dragged into another order: the one that moved goes to its new place among all the city's own. */
  function order(ids) {
    const page = app.view.page;
    change((c) => {
      const was = entriesOf(c, page).map((x) => x.id);
      const i = ids.findIndex((x, n) => x !== was[n]);
      if (i < 0) return null;
      const id = ids[i] === was[i + 1] ? was[i] : ids[i];
      const rest = c[listOf(page)].filter((x) => x.id !== id);
      const after = ids[ids.indexOf(id) - 1];
      return { do: "move", in: listOf(page), id, to: after ? rest.findIndex((x) => x.id === after) + 1 : rest.findIndex((x) => x.id === ids[1]) };
    });
  }
  const rename = (name) => { const n = name.trim(); if (n && n !== app.document.name) app.document.update({ name: n }); };
  return { set, later, flush, run, order, dropped, remove, rename, add, linkMap };
}
