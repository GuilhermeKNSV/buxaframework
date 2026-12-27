import { esc } from "../../core/html.mjs";
import { btn } from "../base/kit.mjs";
import { patch } from "../base/patch.mjs";

/**
 * The Party Sheet's Cities tab (docs/CITY_PLAN.md): every city the group knows, opened from anywhere, with or without a
 * scene. GM: makes new ones here. deps: { env, city (ui/city/city-setup) }
 */
export function createPartyCities({ env, city }) {
  const L = (k) => env.game.i18n.localize(`BUXA.City.${k}`);
  const F = (k, d) => env.game.i18n.format(`BUXA.City.${k}`, d);
  function draw(sheet) {
    const el = sheet.element?.querySelector("[data-party-cities]");
    if (!el) return;
    const list = city.list();
    patch(el, `${env.game.user.isGM ? `<div class="bxf-city__bar" data-key="bar">${btn("new-city", L("NewCity"), { kind: list.length ? "" : "is-go" })}</div>` : ""}
<div class="bxf-city-list" data-key="list">${list.map((c) => `<button type="button" class="bxf-city-card" data-key="${esc(c.uuid)}" data-act="open-city" data-uuid="${esc(c.uuid)}"><img src="${esc(c.img)}" alt=""><b>${esc(c.name)}</b><span>${esc(F("CardFacts", { people: c.max ? F("OfMax", { n: c.now, max: c.max }) : F("NPeople", { n: c.now }), day: c.day }))}</span></button>`).join("") || `<p class="bxf-city__empty" data-key="none">${esc(L(env.game.user.isGM ? "NoCitiesGm" : "NoCities"))}</p>`}</div>`);
  }
  return {
    context: () => ({}),
    afterRender: draw,
    wire(sheet) {
      sheet.bxfScope.listen(sheet.element, "click", (e) => {
        const b = e.target.closest("[data-party-cities] [data-act]");
        if (b?.dataset.act === "open-city") city.open(b.dataset.uuid);
        if (b?.dataset.act === "new-city") city.create(b.getBoundingClientRect());
      });
      for (const h of ["createActor", "updateActor", "deleteActor"]) {
        const id = env.Hooks.on(h, (a) => { if (sheet.tab === "cities" && city.cities.isCity(a)) draw(sheet); });
        sheet.bxfScope.add(() => env.Hooks.off(h, id));
      }
    }
  };
}
