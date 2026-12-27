import { MODULE_ID } from "../../data/module.mjs";
import { groupById, sideOf } from "../../core/city/city.mjs";
import { AREA_KINDS, areaFlag, readArea } from "../../core/scene/areas.mjs";
import { rangeOf, readPlace, readSceneCity } from "../../core/scene/places.mjs";
import { isDefaultZoneName } from "../../core/scene/zones.mjs";
import { esc } from "../../core/html.mjs";
import { btn, flip, step } from "../base/kit.mjs";

/**
 * A city place's own settings, in the GM drawer's Zones and on the map editor's card: which city, which of its groups, and from
 * how far players see it. The link is the group's id, so renaming the group never breaks it.
 * deps: { env, gateway, registry, cities (services/city), openPlace(link), create(at, then), L }
 */
export function createPlaceEditor({ env, gateway, registry, cities, openPlace, create, L }) {
  const T = (k) => L(`BUXA.City.Place.${k}`);
  const linkOf = (r) => readArea(r?._source?.flags?.[MODULE_ID]?.area)?.place ?? readPlace(null);
  const all = () => cities.all().sort((a, b) => a.name.localeCompare(b.name));
  const cityOf = (link) => all().find((a) => a.uuid === link.city) ?? null;
  const groupsOf = (actor, side) => (actor ? sideOf(cities.read(actor), side) : []);
  const groupOf = (link) => { const a = cityOf(link); return a ? groupById(cities.read(a), link.group) : null; };
  const range = () => registry.get("placeRange")?.range;
  const write = (r, change, more = {}) => gateway.update(r, { [`flags.${MODULE_ID}.area`]: areaFlag("place", { place: { ...linkOf(r), ...change } }), ...more }, { context: { action: "zone-place" } });

  const option = (value, label, on) => `<option value="${esc(value)}"${on ? " selected" : ""}>${esc(label)}</option>`;
  const pick = (name, label, inner) => `<div class="bxf-gmd__line"><span>${esc(label)}</span><select class="bxf-k-in" data-text="place.${name}" aria-label="${esc(label)}">${inner}</select></div>`;

  function fields(r) {
    const link = linkOf(r), actor = cityOf(link), list = all();
    if (!list.length) return `<div class="bxf-gmd__btns">${btn("place-new", L("BUXA.City.NewCity"), { kind: "is-go" })}</div>`;
    const side = (s) => { const g = groupsOf(actor, s); return g.length ? `<optgroup label="${esc(L(`BUXA.City.Tab.${s}`))}">${g.map((x) => option(x.id, x.name, x.id === link.group)).join("")}</optgroup>` : ""; };
    const unit = env.canvas?.scene?.grid?.units ?? "";
    return `${pick("city", T("City"), `${actor ? "" : option("", T("PickCity"), true)}${list.map((a) => option(a.uuid, a.name, a === actor)).join("")}`)}
${actor ? pick("group", T("Group"), `${groupOf(link) ? "" : option("", T("PickGroup"), true)}${side("town")}${side("store")}`) : ""}
<div class="bxf-gmd__line"><span>${esc(T("Range"))}</span>${step("place.range", rangeOf(link, range()), { min: 5, max: 5000, by: 5, label: T("Range"), unit })}</div>
${flip("place.all", !link.range, T("RangeAll"))}${groupOf(link) ? `<div class="bxf-gmd__btns">${btn("place-open", T("Look"))}</div>` : ""}`;
  }

  async function on(name, value, r) {
    const link = linkOf(r);
    if (name === "place-new") { create(undefined, (actor) => write(r, { city: actor.uuid, group: "" })); return false; }
    if (name === "place-open") { openPlace(link); return false; }
    if (name === "place.city") await write(r, { city: value, group: "" });
    if (name === "place.group") {
      // A zone nobody named yet is called like what it leads to in the GM's list; players always read the group's own name.
      const g = groupOf({ ...link, group: value });
      await write(r, { group: value }, g && isDefaultZoneName(r.name, AREA_KINDS.map((k) => L(`BUXA.Area.Kind.${k}`))) ? { name: g.name || r.name } : {});
    }
    if (name === "place.all") await write(r, { range: value ? 0 : rangeOf(link, range()) });
    if (name === "place.range" && value !== null) await (link.range ? write(r, { range: value }) : registry.set("placeRange", { schemaVersion: 1, range: value }));
    return true;
  }

  return {
    fields, on,
    /** One row's second line. */
    status: (r) => { const link = linkOf(r), g = groupOf(link); return g ? `${g.name}, ${cityOf(link).name}` : T("NoLink"); },
    /** A new place starts in the scene's own city, or in the only one there is. */
    fresh: () => { const own = readSceneCity(env.canvas?.scene?._source?.flags?.[MODULE_ID]?.city)?.uuid, list = all(); return { city: list.find((a) => a.uuid === own)?.uuid ?? (list.length === 1 ? list[0].uuid : "") }; }
  };
}
