import { MODULE_ID } from "../../data/module.mjs";
import { readArea } from "../../core/scene/areas.mjs";
import { readSceneCity } from "../../core/scene/places.mjs";
import { createPlaceEditor } from "../scene/place-editor.mjs";
import { createPlacesOnMap } from "../scene/places-on-map.mjs";

/**
 * A city and its maps: places drawn over the buildings (kind `place` of the Zones) and the city a scene opens for players who
 * enter it. The scene only points at the city (scene flag `city`), so deleting a map never touches one.
 * Verified V14: Hooks "canvasReady", "preCreateRegion"(document, data) with document.updateSource.
 * deps: { env, gateway, registry, city (setupCity), zonesPage (ui/gm/page-zones) }
 */
export function setupCityMaps({ env, gateway, registry, city, zonesPage }) {
  const L = (k) => env.game.i18n.localize(k);
  const editor = createPlaceEditor({ env, gateway, registry, cities: city.cities, openPlace: city.openPlace, create: city.create, L });
  zonesPage?.setPlaces(editor);
  const overlay = createPlacesOnMap({ env, registry, placeAt: city.placeAt, placeInfo: city.placeInfo, openPlace: city.openPlace, L });
  overlay.mount();

  // Drawn in the map editor: it starts in the scene's own city, like one drawn from the Zones page.
  env.Hooks.on("preCreateRegion", (region) => {
    const place = readArea(region._source?.flags?.[MODULE_ID]?.area)?.place;
    if (place && !place.city) region.updateSource({ [`flags.${MODULE_ID}.area.place`]: { ...place, ...editor.fresh() } });
  });

  // Once per arrival: changing floor or redrawing the map is not one, and neither is reloading the page.
  const KEY = "bxf-city-scene";
  env.Hooks.on("canvasReady", () => {
    const scene = env.canvas.scene;
    if (!scene || env.sessionStorage?.getItem(KEY) === scene.id) return;
    env.sessionStorage?.setItem(KEY, scene.id);
    const link = readSceneCity(scene._source?.flags?.[MODULE_ID]?.city);
    if (link?.open && !env.game.user.isGM && city.canOpen(link.uuid)) city.open(link.uuid);
  });
  return { editor, overlay };
}
