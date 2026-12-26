import { VISION_KINDS, VISION_LIMITS } from "../../core/scene/vision.mjs";
import { esc } from "../../core/html.mjs";
import { btn, cross, flip, step } from "../base/kit.mjs";

/**
 * GM drawer, World (board 122 A): looting, whose rolls are hidden, vision for everyone of a kind, the summons out now, and
 * the way to Buxa's own windows.
 * deps: { env, L, F, actions (gm-actions), lootRules(), hideRolls, summons }
 */
export function createWorldPage({ env, L, F, actions, lootRules, hideRolls, summons }) {
  const sight = { kind: "all", range: null, angle: null };
  const section = (key, body) => `<section class="bxf-gmd__part" data-key="${key}"><h4>${esc(L(`BUXA.Gmd.World.${key}`))}</h4>${body}</section>`;

  function rolls() {
    if (!hideRolls) return "";
    const s = hideRolls.state();
    return section("Rolls", `${s.kinds.map((k) => flip(`hide:${k.key}`, k.on, k.label)).join("")}${flip("hide:gm", s.gm, L("BUXA.Hide.Gm"))}${flip("hide:players", s.players, L("BUXA.Hide.Players"))}
${s.actors.map((a) => `<div class="bxf-gmd__line" data-key="${esc(a.uuid)}" data-id="${esc(a.uuid)}"><span>${esc(a.name)}</span>${cross("unhide", F("BUXA.Gmd.World.Unhide", { name: a.name }))}</div>`).join("")}<div class="bxf-gmd__btns">${btn("hide-pick", L("BUXA.Gmd.World.HidePicked"))}</div>`);
  }

  function html() {
    const r = lootRules();
    const out = summons?.active() ?? [];
    return `<div class="bxf-gmd__list is-pad" data-key="list">${section("Looting", `${flip("looting", r.looting, L("BUXA.Gm.Tool.looting"))}<div class="bxf-gmd__line"><span>${esc(L("BUXA.Gmd.World.Reach"))}</span>${step("distance", r.lootDistance, { max: 10000, by: 5, unit: "ft", label: L("BUXA.Gmd.World.Reach") })}</div>`)}
${out.length ? section("Summons", out.map((s) => `<div class="bxf-gmd__row is-still" data-key="${esc(s.id)}" data-id="${esc(s.id)}"><img src="${esc(s.img)}" alt=""><b>${esc(s.name)}</b><small>${esc([s.by, s.left ? F("BUXA.Gmd.Party.Turns", { n: s.left }) : "", s.upkeep].filter(Boolean).join(", "))}</small>${btn("dismiss", L("BUXA.Gmd.World.Dismiss"))}</div>`).join("")) : ""}
${rolls()}${section("Vision", `<div class="bxf-gmd__line"><span>${esc(L("BUXA.Vision.Who"))}</span><select class="bxf-k-in" data-text="sight-kind" aria-label="${esc(L("BUXA.Vision.Who"))}">${["all", ...VISION_KINDS].map((k) => `<option value="${k}"${k === sight.kind ? " selected" : ""}>${esc(L(`BUXA.Vision.Kind.${k}`))}</option>`).join("")}</select></div>
${[["range", 5, "ft"], ["angle", 15, "°"]].map(([k, by, unit]) => `<div class="bxf-gmd__line"><span>${esc(L(`BUXA.Gmd.World.Sight.${k}`))}</span>${step(`sight-${k}`, sight[k], { min: VISION_LIMITS[k][0], max: VISION_LIMITS[k][1], by, unit, label: L(`BUXA.Gmd.World.Sight.${k}`), empty: L("BUXA.Gmd.World.Same") })}</div>`).join("")}
<div class="bxf-gmd__btns">${btn("vision", L("BUXA.Gmd.World.SetVision"), { disabled: sight.range === null && sight.angle === null })}</div>`)}
${section("Windows", `<div class="bxf-gmd__thirds">${["settings", "effects", "layout"].map((k) => btn(k, L(`BUXA.Gmd.World.Open.${k}`))).join("")}</div>`)}</div>`;
  }

  let busy = false;
  async function on({ kind, name, value, id }) {
    if (name === "sight-kind") { sight.kind = value; return true; }
    if (name === "sight-range" || name === "sight-angle") { sight[name.slice(6)] = value; return true; }
    if (busy) return false;
    busy = true;
    try {
      if (name.startsWith("hide:")) await hideRolls.toggle(name.slice(5));
      else if (name === "hide-pick") await hideRolls.pick();
      else if (name === "unhide") await hideRolls.unpick(id);
      else if (name === "dismiss") await summons.dismissById(id);
      else if (name === "distance") { if (value !== null) await actions.act("distance", { d: value }); } else if (name === "vision") await actions.act("vision", { kind: sight.kind, range: sight.range ?? "", angle: sight.angle ?? "" });
      else if (kind === "flip" || kind === "act") await actions.act(name, {});
    } finally { busy = false; }
    return true;
  }

  const scene = (t) => t?.parent?.id === env.canvas?.scene?.id;
  return { id: "world", html, on, hooks: [["updateSetting", () => {}], ["createSetting", () => {}], ["createToken", scene], ["updateToken", (t, c) => scene(t) && c.flags !== undefined], ["deleteToken", scene], ["canvasReady", () => {}]] };
}
