import { groupById } from "../../core/city/city.mjs";
import { placeCard } from "./place-view.mjs";

/**
 * A place of a city as this user may see it: its window and the card its outline shows on a map. link: { city: uuid, group: id }.
 * deps: { env, cities, modelOf, PlaceSheet, fromUuid(uuid) → document | null }
 */
export function createCityPlaces({ env, cities, modelOf, PlaceSheet, fromUuid }) {
  /** A place's group as this user may see it: → { actor, group, model() } | null */
  function placeAt({ city, group }) {
    const actor = fromUuid(city);
    if (!cities.isCity(actor)) return null;
    const g = groupById(cities.read(actor), group);
    return g && (env.game.user.isGM || (!g.hidden && actor.testUserPermission(env.game.user, "LIMITED"))) ? { actor, group: g } : null;
  }
  /** Opens one place in a window of its own (its outline on a map); a second time brings the same window forward. */
  const placeWindows = new Map();
  function openPlace(link) {
    const at = placeAt(link);
    if (!at) return undefined;
    const key = `${link.city}|${link.group}`;
    let app = placeWindows.get(key);
    if (!app?.rendered) placeWindows.set(key, (app = new PlaceSheet({ document: at.actor, group: link.group })));
    return app.render({ force: true });
  }
  /** What the outline's card says. → HTML | "" */
  const placeInfo = (link) => {
    const at = placeAt(link);
    const m = at && modelOf(at.actor, { tab: "town" });
    const g = m && [...m.town, ...m.stores].find((x) => x.id === link.group);
    return g ? placeCard(m, g) : "";
  };
  const canOpen = (uuid) => { const a = fromUuid(uuid); return cities.isCity(a) && a.testUserPermission(env.game.user, "LIMITED"); };
  return { placeAt, openPlace, placeInfo, canOpen };
}
