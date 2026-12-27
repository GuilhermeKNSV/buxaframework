import { btn, cross, flip, seg } from "../base/kit.mjs";

/**
 * A teleport zone's own settings (GM drawer, Zones; board 115 A): where it leads as a card (map picture, zone, map), and
 * when linked, what a token that stops in it sees (a question or a button, its words, a black screen between maps).
 * t: createTeleportLinks().target(region) · z: readZone(region flag) | null. Pure HTML.
 */
export function teleportFields(t, z, { L, esc }) {
  if (!t) return `<button type="button" class="bxf-gmd__lead is-empty" data-act="tp-link">${esc(L("BUXA.TpLink.Pick"))}</button>`;
  const where = t.gone ? "" : t.here ? L("BUXA.TpLink.ThisMap") : t.map;
  const card = `<div class="bxf-gmd__lead${t.gone ? " is-gone" : ""}"><span class="bxf-gmd__thumb"${t.img ? ` style="background-image:url('${esc(t.img)}')"` : ""}></span>`
    + `<span class="bxf-gmd__two"><b>${esc(t.name)}</b>${where ? `<small>${esc(where)}</small>` : ""}</span>${btn("tp-link", L("BUXA.TpLink.Change"))}${cross("tp-unlink", L("BUXA.TpLink.Unlink"))}</div>`;
  if (t.gone || !z) return card;
  const field = z.type === "ask" ? "text" : "button";
  return `${card}<div class="bxf-gmd__stack"><span>${esc(L("BUXA.TpLink.When"))}</span>${seg("tp-type", ["instant", "ask", "button"].map((k) => [k, L(`BUXA.Zone.Type.${k}`)]), z.type, { label: L("BUXA.TpLink.When") })}</div>
${z.type === "instant" ? "" : `<label class="bxf-gmd__field"><span>${esc(L(field === "text" ? "BUXA.Zone.Text" : "BUXA.Zone.Button"))}</span><input class="bxf-k-in" type="text" data-text="tp-${field}" value="${esc(z[field])}" maxlength="120" placeholder="${esc(L(field === "text" ? "BUXA.Zone.Ask" : "BUXA.Zone.Go"))}"></label>`}${flip("tp-fade", z.fade, L("BUXA.Zone.Fade"))}`;
}
