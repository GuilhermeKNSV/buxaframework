import { isActive, sideOf } from "../../core/city/city.mjs";
import { moveProblem } from "../../core/city/needs.mjs";
import { productions } from "../../core/city/days.mjs";
import { createStock } from "../../core/city/stock.mjs";
import { readSceneCity } from "../../core/scene/places.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { linesOf, moneyOf } from "../../services/city-stock.mjs";
import { cityWords } from "./city-words.mjs";

const GP = { pp: 10, gp: 1, ep: 0.5, sp: 0.1, cp: 0.01 };

/**
 * What a city's screens draw from, read fresh each time: the city window, a place's own window and the card over the map.
 * deps: { env, cities, getSkills(), myActor() } → modelOf(actor, view, bagOf) → the model | null
 */
export function createCityModel({ env, cities, getSkills, myActor }) {
  return function modelOf(actor, v, bagOf = () => []) {
    const city = cities.read(actor);
    if (!city) return null;
    const gm = env.game.user.isGM;
    const ctx = cities.ctx();
    const skills = getSkills();
    // A thing dragged in from someone's bag is theirs, also when the GM drags it.
    const me = (v.deposit?.actor && env.foundry.utils.fromUuidSync?.(v.deposit.actor)) || myActor();
    const lines = linesOf(actor);
    const money = moneyOf(actor);
    const econ = ctx.econ;
    if (!gm && v.tab === "config") v.tab = "town";
    const w = cityWords({ env, city, econ, skills });
    const looks = new Map();
    const m = { env, w, actor, city, gm, ctx, skills, me, lines, money, econ, view: v, build: v.build, busy: v.busy,
      stock: createStock({ lines, money, econ }), town: sideOf(city, "town"), stores: sideOf(city, "store"),
      prods: productions(city, ctx), log: v.tab === "board" ? cities.log(actor) : [], pace: v.tab === "economy" ? cities.pace(actor, v.period) : [],
      look: (p) => { if (!looks.has(p.uuid)) { const a = env.foundry.utils.fromUuidSync?.(p.uuid); looks.set(p.uuid, { name: a?.name ?? p.name, img: a?.img ?? p.img }); } return looks.get(p.uuid); },
      canMove: (p) => gm || (isActive(city, p) && !(city.groups.find((g) => g.id === p.group)?.parts.people?.move === "gm") && city.groups.some((g) => g.id !== p.group && g.side === "town" && (moveProblem(city, p.id, g.id, ctx, { qty: 1 })?.reason ?? "ok") !== "gm-only")),
      canTake: (l) => (sideOf(city, "store").find((g) => g.id === l.store)?.parts.doors?.take ?? "players") === "players",
      priceOf: (id) => { const p = actor.items.get(id)?._source.system?.price; return (Number(p?.value) || 0) * (GP[p?.denomination] ?? 1); } };
    const mine = me && (v.build || v.deposit) ? createStock({ lines: linesOf(me), money: moneyOf(me), econ }) : null;
    m.held = (l) => mine?.total(l) ?? 0;
    m.bag = bagOf;
  m.maps = () => [...(env.game.scenes ?? [])].map((s) => { const link = readSceneCity(s._source?.flags?.[MODULE_ID]?.city); return { id: s.id, name: s.name, mine: link?.uuid === actor.uuid, open: link?.open === true, here: s.id === env.canvas?.scene?.id }; }).sort((a, b) => b.here - a.here || a.name.localeCompare(b.name));
    m.canTurn = (item, n) => cities.conversion(actor, item, n);
    return m;
  }
}
