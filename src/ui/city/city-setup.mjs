import { MODULE_ID } from "../../data/module.mjs";
import { isActive, peopleOf, population } from "../../core/city/city.mjs";
import { workLevel } from "../../core/npc/card.mjs";
import { AuthorityRejection } from "../../services/authority.mjs";
import { createCities } from "../../services/city.mjs";
import { addItemPort } from "../../services/item-ports.mjs";
import { itemInfoHtml } from "../base/item-info.mjs";
import { formulaScope } from "../base/formula-context.mjs";
import { floatAsk } from "../base/float-ask.mjs";
import { notices } from "../base/notices.mjs";
import { registerSettingsRun } from "../apps/settings-runs.mjs";
import { createNpcCard } from "../npc/npc-card.mjs";
import { createCityModel } from "./city-model.mjs";
import { createCityWindow } from "./city-window.mjs";
import { createCityPlaces } from "./city-places.mjs";

/**
 * Cities, wired (docs/CITY_PLAN.md): the service with the GM's authority, the city sheet (registered as a sheet for the
 * city's actor, so links and the Actors list open it), the NPC card and the deaths a city writes on its board.
 * deps: { env, gateway, authority, BuxaAppMixin, registry, inventory, progression, loot (services/loot, with its shop and buttonShop), events, logger, myActor }
 */
export function setupCity({ env, gateway, authority, BuxaAppMixin, registry, inventory, progression, loot, events, logger, myActor }) {
  const applications = env.foundry.applications;
  const fromUuid = (uuid) => { try { return env.foundry.utils.fromUuidSync?.(uuid) ?? null; } catch { return null; } };
  const cities = createCities({
    gateway, authority, inventory, shop: loot.shop, deliver: loot.buttonShop.deliver, reject: (reason) => { throw new AuthorityRejection(reason); }, logger,
    docs: { all: () => [...(env.game.actors ?? [])], create: (data) => env.getDocumentClass("Actor").create(data), byUuid: fromUuid },
    batch: (operations) => env.foundry.documents.modifyBatch(operations),
    worldItem: (uuid) => env.fromUuid(uuid),
    users: (id) => env.game.users.get(id), getEconomy: () => registry.get("economy"),
    workOf: (actor, skill) => workLevel(actor?._source?.flags?.[MODULE_ID]?.card, skill),
    resolverOf(actor) {
      const scope = formulaScope(actor);
      return actor ? (r) => (r.kind === "w" ? workLevel(actor._source?.flags?.[MODULE_ID]?.card, r.id) : scope?.resolve(r) ?? 0) : null;
    },
    newId: () => env.foundry.utils.randomID(), sheetClass: `${MODULE_ID}.BuxaCitySheet`
  });

  /** Where someone lives: every city the user can open that has them. */
  const homesOf = (uuid) => cities.all().filter((a) => a.visible !== false).flatMap((a) => {
    const city = cities.read(a);
    return city.people.filter((p) => p.uuid === uuid).map((p) => { const g = city.groups.find((x) => x.id === p.group); return { key: `${a.id}-${p.id}`, uuid: a.uuid, city: a.name, group: g?.id ?? "", place: g?.hidden && !env.game.user.isGM ? "" : g?.name ?? "" }; });
  });
  const card = createNpcCard({ env, gateway, registry, applications, BuxaAppMixin, progression, homesOf, openCity: (uuid, group) => open(uuid, { group }) });
  const modelOf = createCityModel({ env, cities, getSkills: card.skills, myActor });
  const { CitySheet, PlaceSheet } = createCityWindow({ env, gateway, applications, BuxaAppMixin, cities, card, modelOf, myActor, infoHtml: itemInfoHtml, openCity: (uuid, group) => open(uuid, { group }) });
  addItemPort((el) => applications.instances.get(el.closest(".application.bxf-city")?.id)?.acts?.portAt(el) ?? null);
  applications.apps.DocumentSheetConfig.registerSheet(env.CONFIG.Actor.documentClass, MODULE_ID, CitySheet, { types: ["group"], makeDefault: false, label: "BUXA.City.Sheet" });

  /** Opens a city, on one of its groups when asked. */
  function open(uuid, { group = "" } = {}) {
    const actor = fromUuid(uuid);
    if (!cities.isCity(actor)) { notices.warn(env.game.i18n.localize("BUXA.City.Why.gone")); return undefined; }
    const sheet = actor.sheet;
    if (group) sheet.focusGroup?.(group);
    return sheet.render({ force: true });
  }
  const places = createCityPlaces({ env, cities, modelOf, PlaceSheet, fromUuid });
  /** GM: names a new city and opens it. then(actor): once it exists. */
  function create(at, then = null) {
    const L = (k) => env.game.i18n.localize(`BUXA.City.${k}`);
    floatAsk({ env, at, title: L("NewCity"), save: L("Create"), close: L("Close"), done: async (name) => { if (!name.trim()) return; const actor = await cities.create(name.trim()); if (!actor) return; if (then) await then(actor); else actor.sheet.render({ force: true }); } });
  }
  /** What a list of cities shows of each. */
  const list = () => cities.all().filter((a) => env.game.user.isGM || a.testUserPermission(env.game.user, "LIMITED")).map((a) => { const c = cities.read(a); const pop = population(c); return { uuid: a.uuid, name: a.name, img: a.img, day: c.day, now: pop.now, max: pop.max, places: c.groups.filter((g) => g.side === "town" && !g.hidden).length }; }).sort((x, y) => x.name.localeCompare(y.name));

  registerSettingsRun("openNpcWork", () => card.openWork());
  env.Hooks.once("ready", () => {
    cities.register();
    // Someone killed on the map is dead in every city they live in (their own document, or a token of it).
    events?.on("kill:changed", ({ sceneId, tokenId, action }) => {
      if (action !== "kill-roll" || env.game.user?.isActiveGM !== true) return;
      const token = env.game.scenes.get(sceneId)?.tokens.get(tokenId);
      if (!token?.actorId) return;
      cities.died(`Actor.${token.actorId}`).catch((e) => logger?.warn("city death failed", e));
    });
  });
  return { cities, card, open, ...places, create, list, isActive, peopleOf, CitySheet };
}
