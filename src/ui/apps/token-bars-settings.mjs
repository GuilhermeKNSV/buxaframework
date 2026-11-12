import { MODULE_ID } from "../../data/module.mjs";
import { readBar, BAR_STYLES, BAR_SIDES, NUMBER_POS, BAR_VISIBILITY } from "../../core/hud/bars.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * Token bars settings for one actor (M8, board 32; spec R32, R35): per resource a LIVE/OFF switch, style, side,
 * numbers, who sees it and size. Saved in one update that skips unchanged values. Owners and the GM only (R51).
 * deps: { env, progression, gateway }
 */
export async function openTokenBarsSettings(actor, { env, progression, gateway }) {
  if (!actor?.isOwner) return;
  const L = (k) => env.game.i18n.localize(k);
  const hud = actor._source.flags?.[MODULE_ID]?.resourceHud ?? {};
  const st = progression.state(actor);
  const players = (env.game.users?.contents ?? []).filter((u) => !u.isGM);
  const chips = (name, list, cur, labelOf) => `<div class="bxf-tbset__chips">${list.map((v) => `<label class="bxf-tbset__chip"><input type="radio" name="${name}" value="${v}" ${v === cur ? "checked" : ""}><span>${esc(labelOf(v))}</span></label>`).join("")}</div>`;
  const section = (r) => {
    const b = readBar(hud.bars?.[r.id], actor.type);
    const on = hud.tracked?.[r.id] === true;
    const p = (k) => `${r.id}.${k}`;
    return `<section class="bxf-tbset__res"><header class="bxf-tbset__head"><label class="bxf-tbset__on"><input type="checkbox" name="${p("on")}" ${on ? "checked" : ""}><b>${esc(r.label)}</b></label><span class="bxf-tbset__badge ${on ? "is-live" : ""}">${on ? "LIVE" : "OFF"}</span></header>
      <div class="bxf-tbset__row"><span>${esc(L("BUXA.TBar.Style"))}</span>${chips(p("style"), BAR_STYLES, b.style, (v) => L(`BUXA.TBar.Styles.${v}`))}</div>
      <div class="bxf-tbset__row"><span>${esc(L("BUXA.TBar.Side"))}</span>${chips(p("side"), BAR_SIDES, b.side, (v) => L(`BUXA.TBar.Sides.${v}`))}</div>
      <div class="bxf-tbset__row"><span>${esc(L("BUXA.TBar.Shows"))}</span><div class="bxf-tbset__chips">${["value", "max", "label"].map((k) => `<label class="bxf-tbset__chip"><input type="checkbox" name="${p(k)}" ${b[k] ? "checked" : ""}><span>${esc(L(`BUXA.TBar.Show.${k}`))}</span></label>`).join("")}</div></div>
      <div class="bxf-tbset__row"><span>${esc(L("BUXA.TBar.Number"))}</span>${chips(p("numberPos"), NUMBER_POS, b.numberPos, (v) => L(`BUXA.TBar.Pos.${v}`))}</div>
      <div class="bxf-tbset__row"><span>${esc(L("BUXA.TBar.Who"))}</span>${chips(p("visibility"), BAR_VISIBILITY, b.visibility, (v) => L(`BUXA.TBar.Vis.${v}`))}</div>
      <div class="bxf-tbset__row"><span></span><div class="bxf-tbset__chips">${players.map((u) => `<label class="bxf-tbset__chip"><input type="checkbox" name="${p("user")}" value="${u.id}" ${b.users.includes(u.id) ? "checked" : ""}><span>${esc(u.name)}</span></label>`).join("")}</div></div>
      <div class="bxf-tbset__row"><span>${esc(L("BUXA.TBar.Size"))}</span><div class="bxf-tbset__nums">
        <label>${esc(L("BUXA.TBar.Scale"))}<input type="number" name="${p("scale")}" min="0.5" max="2.5" step="0.1" value="${b.scale}"></label>
        <label>${esc(L("BUXA.TBar.Thickness"))}<input type="number" name="${p("thickness")}" min="4" max="28" value="${b.thickness}"></label>
        <label>${esc(L("BUXA.TBar.Opacity"))}<input type="number" name="${p("opacity")}" min="0.2" max="1" step="0.02" value="${b.opacity}"></label>
        <label>X<input type="number" name="${p("x")}" min="-250" max="250" value="${b.x}"></label>
        <label>Y<input type="number" name="${p("y")}" min="-250" max="250" value="${b.y}"></label></div></div>
    </section>`;
  };
  const content = `<div class="bxf-tbset">${st.resources.map(section).join("") || `<p>${esc(L("BUXA.TBar.None"))}</p>`}</div>`;
  const form = await env.foundry.applications.api.DialogV2.prompt({
    window: { title: `${L("BUXA.TBar.Title")} · ${actor.name}` }, classes: ["bxf", "bxf-dialog", "bxf-tbset-dialog"], position: { width: 560 }, content,
    ok: { label: L("BUXA.TBar.Save"), icon: "", callback: (_e, b) => b.form },
    rejectClose: false
  }).catch(() => null);
  if (!form) return;
  const fd = new FormData(form);
  const tracked = {};
  const bars = {};
  for (const r of st.resources) {
    const g = (k) => fd.get(`${r.id}.${k}`);
    tracked[r.id] = g("on") === "on";
    bars[r.id] = readBar({
      style: g("style"), side: g("side"), value: g("value") === "on", max: g("max") === "on", label: g("label") === "on",
      numberPos: g("numberPos"), visibility: g("visibility"), users: fd.getAll(`${r.id}.user`),
      scale: Number(g("scale")), thickness: Number(g("thickness")), opacity: Number(g("opacity")), x: Number(g("x")), y: Number(g("y"))
    }, actor.type);
  }
  // One update; the gateway sends only what differs (R32).
  await gateway.update(actor, { flags: { [MODULE_ID]: { resourceHud: { ...hud, tracked, bars } } } }, { context: { action: "token-bars" } });
}
