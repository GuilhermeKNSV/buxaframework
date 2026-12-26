import { esc } from "../../core/html.mjs";

/**
 * Hovering a summon (the GM or its summoner): whose it is, turns left, what it costs, and its aura rings. It only
 * tells; Dismiss is on the summon's token card, in the Summons space of its summoner's inventory and, for a picture,
 * on its bar. deps: { env, summonedOf, setupOf, resourceOf(actor)(id), centerOf(tokenDoc), hostOf(tokenDoc) }
 */
export function createSummonLabel({ env, summonedOf, setupOf, resourceOf, centerOf, hostOf }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const doc = env.document;
  let label = null;
  let hovering = null;
  const hide = () => { label?.remove(); label = null; };

  env.Hooks.on("hoverToken", async (token, hovered) => {
    const s = summonedOf(token.document);
    if (!s) return;
    hovering = hovered ? token : null;
    if (!hovered) { hide(); return; }
    const by = await env.foundry.utils.fromUuid(s.by);
    // The mouse left while the summoner was loading: no label (bug hunt 2026-12-06).
    if (hovering !== token || !(env.game.user.isGM || by?.isOwner)) return;
    hide();
    const scale = env.canvas.stage.scale.x;
    const g = token.document.parent.grid.size;
    const middle = centerOf(token.document);
    const c = env.canvas.clientCoordinatesFromCanvas(middle);
    const top = env.canvas.clientCoordinatesFromCanvas({ x: token.center.x, y: token.document.y });
    const reach = (hostOf?.(token.document) ?? token.document).getSize?.().width ?? g;
    const res = s.upkeep ? (resourceOf(by)(s.upkeep.resource)?.label ?? s.upkeep.resource) : "";
    const auras = setupOf(token.actor).auras;
    label = doc.createElement("div");
    label.className = "bxf bxf-summonui";
    label.innerHTML = `${auras.map((a, i) => { const r = (a.range * g + Math.max(g, reach) / 2) * scale; return `<span class="bxf-summonui__ring" style="left:${c.x - r}px;top:${c.y - r}px;width:${2 * r}px;height:${2 * r}px;--a: var(--bxf-rarity-${["uncommon", "special", "rare", "epic", "legendary"][i % 5]}-name)"></span>`; }).join("")}
<div class="bxf-summonui__tag" style="left:${top.x}px;top:${Math.max(64, top.y)}px"><b>${esc(token.document.name)}</b><span>${esc([by?.name, s.left ? F("BUXA.Summon.TurnsLeft", { n: s.left }) : "", s.upkeep ? F("BUXA.Summon.Each", { n: s.upkeep.amount, res }) : ""].filter(Boolean).join(" · "))}</span>
${auras.map((a) => `<span class="bxf-summonui__aura">${esc(a.name || L("BUXA.Summon.Aura"))} · ${esc(L(`BUXA.Summon.Who.${a.who}`))} · ${a.range}</span>`).join("")}</div>`;
    doc.body.append(label);
  });
  env.Hooks.on("canvasPan", hide);
  env.Hooks.on("deleteToken", hide);
  return { hide };
}
