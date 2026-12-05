/**
 * GM drawer, Scene tab: teleport zones (owner 2026-11-29). Every Region of the scene is listed; a click opens its
 * form under it: name, the zone it goes to (linking sets both ways), ask or button, texts, black screen. Pure HTML.
 * Owner 2026-12-05: "Goes to" lists this scene's regions, then each other scene's (a zone may lead to another scene).
 * rows: [{ id, name, zone: { to, type, text, button, fade } | null, toName }]
 * targets(regionId)? → [{ label, opts: [{ value, name }] }] (without it: this scene's rows only)
 */
export function zoneSection({ rows, open, targets = null, L, esc }) {
  const head = `<span class="bxf-gmd__cap">${L("BUXA.Zone.Cap")}</span>`;
  if (!rows.length) return `${head}<p class="bxf-gmd__empty">${L("BUXA.Zone.None")}</p>`;
  return head + rows.map((r) => {
    const sub = r.zone ? `${L(`BUXA.Zone.Type.${r.zone.type}`)} → ${esc(r.toName)}` : L("BUXA.Zone.NotZone");
    const btn = `<button type="button" class="bxf-gmd__tool" data-zone="${esc(r.id)}" aria-expanded="${open === r.id}"><span><b>${esc(r.name)}</b><small>${sub}</small></span></button>`;
    return open === r.id ? btn + zoneForm(r, targets ? targets(r.id) : [{ label: L("BUXA.Zone.ThisScene"), opts: rows.filter((x) => x.id !== r.id).map((x) => ({ value: x.id, name: x.name })) }], L, esc) : btn;
  }).join("");
}

function zoneForm(r, groups, L, esc) {
  const z = r.zone ?? { to: "", type: "ask", text: "", button: "", fade: false };
  const opt = (v, label, on) => `<option value="${esc(v)}"${on ? " selected" : ""}>${esc(label)}</option>`;
  const targets = [opt("", L("BUXA.Zone.Nowhere"), !z.to), ...groups.map((g) => `<optgroup label="${esc(g.label)}">${g.opts.map((x) => opt(x.value, x.name, x.value === z.to)).join("")}</optgroup>`)].join("");
  const types = ["ask", "button"].map((t) => opt(t, L(`BUXA.Zone.Type.${t}`), t === z.type)).join("");
  return `<form class="bxf-gmd__form" data-gmform="zone"><input type="hidden" name="id" value="${esc(r.id)}">
<label><span>${L("BUXA.Zone.Name")}</span><input type="text" name="name" value="${esc(r.name)}" maxlength="80"></label>
<label><span>${L("BUXA.Zone.To")}</span><select name="to">${targets}</select></label>
<label><span>${L("BUXA.Zone.TypeCap")}</span><select name="type">${types}</select></label>
<label><span>${L("BUXA.Zone.Text")}</span><input type="text" name="text" value="${esc(z.text)}" maxlength="120" placeholder="${esc(L("BUXA.Zone.Ask"))}"></label>
<label><span>${L("BUXA.Zone.Button")}</span><input type="text" name="button" value="${esc(z.button)}" maxlength="120" placeholder="${esc(L("BUXA.Zone.Go"))}"></label>
<label class="bxf-gmd__check"><span>${L("BUXA.Zone.Fade")}</span><input type="checkbox" name="fade"${z.fade ? " checked" : ""}></label>
<div class="bxf-gmd__formfoot"><button type="button" data-gmcancel>${L("BUXA.Gm.Cancel")}</button><button type="submit" class="is-primary">${L("BUXA.Gm.Apply")}</button></div></form>`;
}
