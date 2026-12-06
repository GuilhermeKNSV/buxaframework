/**
 * A teleport zone's part of the Zones panel editor (board 115 A): "Goes to" as a card (map picture, map · zone) or
 * "+ Pick where it leads"; when linked, what a token that stops in it sees (Ask / Button, its text, Black screen).
 * t: createTeleportLinks().target(region) · z: readZone(region flag) | null. Pure HTML.
 */
export function teleportFields(t, z, { L, esc }) {
  const cap = (k) => `<span class="bxf-zp__cap">${esc(L(k))}</span>`;
  if (!t) return `${cap("BUXA.TpLink.GoesTo")}<button type="button" class="bxf-tpcard is-empty" data-zp-link>${esc(L("BUXA.TpLink.Pick"))}</button>`;
  const where = t.gone ? "" : t.here ? L("BUXA.TpLink.ThisMap") : t.map;
  const card = `<div class="bxf-tpcard${t.gone ? " is-gone" : ""}"><button type="button" class="bxf-tpcard__main" data-zp-link>`
    + `<span class="bxf-tpcard__thumb"${t.img ? ` style="background-image:url('${esc(t.img)}')"` : ""}></span>`
    + `<span class="bxf-tpcard__txt"><b>${esc(t.name)}</b>${where ? `<small>${esc(where)}</small>` : ""}</span><span class="bxf-tpcard__change">${esc(L("BUXA.TpLink.Change"))}</span></button>`
    + `<button type="button" class="bxf-tpcard__x" data-zp-unlink aria-label="${esc(L("BUXA.TpLink.Unlink"))}">✕</button></div>`;
  if (t.gone || !z) return `${cap("BUXA.TpLink.GoesTo")}${card}`;
  const chip = (on, attr, label) => `<button type="button" class="bxf-zp__chip${on ? " is-on" : ""}" ${attr} aria-pressed="${on}">${esc(L(label))}</button>`;
  const types = ["ask", "button"].map((k) => chip(z.type === k, `data-zp-tptype="${k}"`, `BUXA.Zone.Type.${k}`)).join("");
  const isAsk = z.type === "ask";
  const text = `<input type="text" class="bxf-zp__input" data-zp-tptext="${isAsk ? "text" : "button"}" value="${esc(isAsk ? z.text : z.button)}" maxlength="120" placeholder="${esc(L(isAsk ? "BUXA.Zone.Ask" : "BUXA.Zone.Go"))}" aria-label="${esc(L(isAsk ? "BUXA.Zone.Text" : "BUXA.Zone.Button"))}">`;
  return `${cap("BUXA.TpLink.GoesTo")}${card}${cap("BUXA.TpLink.When")}<div class="bxf-zp__chips">${types}${chip(z.fade, "data-zp-tpfade", "BUXA.Zone.Fade")}</div>${text}`;
}
